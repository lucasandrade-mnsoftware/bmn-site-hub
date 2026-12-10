/**
 * Gravação no banco. Cada lote é uma transação com os documentos E o cursor: se algo
 * falhar no meio, nem os documentos nem o cursor mudam, e o próximo sync repete o lote.
 */
import {
  clientes,
  cursoresDistribuicao,
  type Db,
  dividasMei,
  documentosFiscais,
  type NovaNfseZen,
  type NovaSimplesOperacao,
  type NovoCliente,
  type NovoDocumentoFiscal,
  type NovoParcelamento,
  nfse,
  nfseEventos,
  nfseZen,
  parcelamentos,
  simplesConsultas,
  simplesOperacoes,
} from "@zen/db";
import { and, eq, getTableColumns, inArray, type SQL, sql, type Table } from "drizzle-orm";
import type { LoteNfse } from "./nfse.ts";

type Fonte = (typeof cursoresDistribuicao.$inferInsert)["fonte"];

/** camelCase → snake_case, igual ao `casing: "snake_case"` do Drizzle. */
const snake = (nome: string) => nome.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`);

/**
 * `set` do ON CONFLICT DO UPDATE com o valor novo (excluded) de cada coluna, menos as
 * da chave e as listadas em `manter`; com `apenas`, só essas. sincronizadoEm vira now().
 */
function atualizarComExcluded(
  tabela: Table,
  chave: string[],
  manter: string[] = [],
  apenas?: string[],
): Record<string, SQL> {
  const set: Record<string, SQL> = {};
  for (const nome of Object.keys(getTableColumns(tabela))) {
    if (chave.includes(nome) || manter.includes(nome)) continue;
    if (apenas && !apenas.includes(nome) && nome !== "sincronizadoEm") continue;
    set[nome] = nome === "sincronizadoEm" ? sql`now()` : sql.raw(`excluded."${snake(nome)}"`);
  }
  return set;
}

export async function lerCursor(db: Db, fonte: Fonte, documento: string): Promise<number> {
  const [linha] = await db
    .select({ ultNsu: cursoresDistribuicao.ultNsu })
    .from(cursoresDistribuicao)
    .where(
      and(eq(cursoresDistribuicao.fonte, fonte), eq(cursoresDistribuicao.documento, documento)),
    );
  return linha?.ultNsu ?? 0;
}

export async function gravarLoteNfse(
  db: Db,
  consultado: string,
  lote: LoteNfse,
  ultNsu: number,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (lote.notas.length > 0) {
      await tx
        .insert(nfse)
        .values(lote.notas)
        .onConflictDoUpdate({
          target: [nfse.cliente, nfse.chave],
          // cancelada não vem do XML da nota: é recalculada pelos eventos logo abaixo.
          set: atualizarComExcluded(nfse, ["cliente", "chave"], ["cancelada"]),
        });
    }

    if (lote.eventos.length > 0) {
      // Evento não muda depois de registrado.
      await tx.insert(nfseEventos).values(lote.eventos).onConflictDoNothing();
    }

    // Nota e cancelamento podem chegar em lotes diferentes, em qualquer ordem.
    const chaves = [...new Set([...lote.notas, ...lote.eventos].map((d) => d.chave))];
    if (chaves.length > 0) {
      const canceladas = tx
        .select({ chave: nfseEventos.chave })
        .from(nfseEventos)
        .where(and(eq(nfseEventos.cancela, true), inArray(nfseEventos.chave, chaves)));
      await tx
        .update(nfse)
        .set({ cancelada: true, sincronizadoEm: sql`now()` })
        .where(and(eq(nfse.cancelada, false), inArray(nfse.chave, canceladas)));
    }

    await tx
      .insert(cursoresDistribuicao)
      .values({ fonte: "nfse", documento: consultado, ultNsu })
      .onConflictDoUpdate({
        target: [cursoresDistribuicao.fonte, cursoresDistribuicao.documento],
        // O cursor nunca anda para trás.
        set: {
          ultNsu: sql`greatest(${cursoresDistribuicao.ultNsu}, excluded.ult_nsu)`,
          atualizadoEm: sql`now()`,
        },
      });
  });
}

/** Colunas que vêm do PEDIDOSPARC; as demais só mudam quando há detalhe. */
const COLUNAS_DO_PEDIDO = ["dataPedido", "situacao", "dataSituacao"];
const CHAVE_PARCELAMENTO = ["cliente", "sistema", "numero"];

/**
 * Grava os parcelamentos de um cliente numa modalidade, numa transação. Linha sem detalhe
 * atualiza só o pedido: o detalhe consultado antes (ex.: quando ainda estava ativo) fica.
 * Parcelamento que sumiu da lista do Integra não é apagado.
 */
export async function gravarParcelamentos(db: Db, linhas: NovoParcelamento[]): Promise<void> {
  const comDetalhe = linhas.filter((l) => l.detalhadoEm);
  const soPedido = linhas.filter((l) => !l.detalhadoEm);
  const alvo = [parcelamentos.cliente, parcelamentos.sistema, parcelamentos.numero];

  await db.transaction(async (tx) => {
    if (comDetalhe.length > 0) {
      await tx
        .insert(parcelamentos)
        .values(comDetalhe)
        .onConflictDoUpdate({
          target: alvo,
          set: atualizarComExcluded(parcelamentos, CHAVE_PARCELAMENTO),
        });
    }
    if (soPedido.length > 0) {
      await tx
        .insert(parcelamentos)
        .values(soPedido)
        .onConflictDoUpdate({
          target: alvo,
          set: atualizarComExcluded(parcelamentos, CHAVE_PARCELAMENTO, [], COLUNAS_DO_PEDIDO),
        });
    }
  });
}

/** CNPJs da lista que ainda não estão no cadastro de clientes. */
export async function cnpjsSemCadastro(db: Db, cnpjs: string[]): Promise<string[]> {
  if (cnpjs.length === 0) return [];
  const existentes = await db
    .select({ cnpj: clientes.cnpj })
    .from(clientes)
    .where(inArray(clientes.cnpj, cnpjs));
  const tem = new Set(existentes.map((c) => c.cnpj));
  return cnpjs.filter((c) => !tem.has(c));
}

/** Linhas por INSERT: ~27 colunas × 500 fica longe do limite de 65 535 parâmetros. */
const TAMANHO_INSERT = 500;

/**
 * Grava NF-e, NFC-e e CT-e vindas do Zen numa transação. O Zen é a fonte das notas: o
 * upsert atualiza tudo (cancelamento e manifestação mudam com o tempo). Nota que sumiu
 * do Zen não é apagada.
 */
export async function gravarDocumentosFiscais(
  db: Db,
  linhas: NovoDocumentoFiscal[],
): Promise<void> {
  if (linhas.length === 0) return;
  await db.transaction(async (tx) => {
    for (let i = 0; i < linhas.length; i += TAMANHO_INSERT) {
      await tx
        .insert(documentosFiscais)
        .values(linhas.slice(i, i + TAMANHO_INSERT))
        .onConflictDoUpdate({
          target: [documentosFiscais.cliente, documentosFiscais.chave],
          set: atualizarComExcluded(documentosFiscais, ["cliente", "chave"]),
        });
    }
  });
}

/** NFS-e do Zen de um cliente num período, numa transação. Upsert que atualiza tudo. */
export async function gravarNfseZen(db: Db, linhas: NovaNfseZen[]): Promise<void> {
  if (linhas.length === 0) return;
  await db.transaction(async (tx) => {
    for (let i = 0; i < linhas.length; i += TAMANHO_INSERT) {
      await tx
        .insert(nfseZen)
        .values(linhas.slice(i, i + TAMANHO_INSERT))
        .onConflictDoUpdate({
          target: [nfseZen.cliente, nfseZen.zenId],
          set: atualizarComExcluded(nfseZen, ["cliente", "zenId"]),
        });
    }
  });
}

/** Colunas que são do Zen: o sync sempre sobrescreve. */
const COLUNAS_DO_ZEN = new Set(["codigo", "regime", "grupos"]);

/**
 * Grava ou atualiza o cadastro vindo do Zen. O painel manda: nas colunas que o usuário
 * edita, o Zen só preenche o que está vazio (coalesce). Código, regime e grupos do Zen
 * são sempre atualizados.
 */
export async function gravarCliente(db: Db, linha: NovoCliente): Promise<void> {
  const set: Record<string, SQL> = { sincronizadoEm: sql`now()` };
  for (const [nome, valor] of Object.entries(linha)) {
    if (nome === "cnpj" || valor === undefined) continue;
    const col = snake(nome);
    set[nome] = COLUNAS_DO_ZEN.has(nome)
      ? sql.raw(`excluded."${col}"`)
      : sql.raw(`coalesce("clientes"."${col}", excluded."${col}")`);
  }
  await db.insert(clientes).values(linha).onConflictDoUpdate({ target: clientes.cnpj, set });
}

/**
 * Grava as declarações e DAS de um cliente num ano, e registra que o ano foi consultado,
 * numa transação. dasPago e malha mudam com o tempo: o upsert atualiza tudo.
 * Operação que sumiu da resposta da Receita não é apagada.
 */
export async function gravarSimples(
  db: Db,
  cliente: string,
  ano: number,
  linhas: NovaSimplesOperacao[],
): Promise<void> {
  await db.transaction(async (tx) => {
    if (linhas.length > 0) {
      await tx
        .insert(simplesOperacoes)
        .values(linhas)
        .onConflictDoUpdate({
          target: [simplesOperacoes.cliente, simplesOperacoes.declaracao, simplesOperacoes.numero],
          set: atualizarComExcluded(simplesOperacoes, ["cliente", "declaracao", "numero"]),
        });
    }
    await tx
      .insert(simplesConsultas)
      .values({ cliente, ano })
      .onConflictDoUpdate({
        target: [simplesConsultas.cliente, simplesConsultas.ano],
        set: { sincronizadoEm: sql`now()` },
      });
  });
}

/** Dívida ativa do MEI: substitui as linhas dos anos consultados (o que saiu da lista foi pago). */
export async function gravarDividasMei(
  db: Db,
  cliente: string,
  anos: number[],
  dividas: { periodo: string; tributo: string; valor: number; ente: string; situacao: string }[],
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const ano of anos) {
      await tx
        .delete(dividasMei)
        .where(and(eq(dividasMei.cliente, cliente), sql`${dividasMei.periodo} like ${`${ano}-%`}`));
    }
    // Um débito por mês e tributo (a mesma chave duas vezes no lote derruba o upsert).
    const unicas = [...new Map(dividas.map((d) => [`${d.periodo}|${d.tributo}`, d])).values()];
    if (unicas.length > 0) {
      await tx
        .insert(dividasMei)
        .values(unicas.map((d) => ({ cliente, ...d })))
        .onConflictDoUpdate({
          target: [dividasMei.cliente, dividasMei.periodo, dividasMei.tributo],
          set: atualizarComExcluded(dividasMei, ["cliente", "periodo", "tributo"]),
        });
    }
  });
}
