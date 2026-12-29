/** Parcelamentos da PGFN (sem API): cadastro no painel e pedidos de guia para o robô local. */
import { clientes, type Db, pgfnEmissoes, pgfnParcelamentos } from "@zen/db";
import type {
  DetalheParcelamentoPgfn,
  EmissaoPgfn,
  NovoParcelamentoPgfn,
  ParcelamentoPgfn,
} from "@zen/shared";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

const paraEmissao = (e: typeof pgfnEmissoes.$inferSelect): EmissaoPgfn => ({
  id: e.id,
  competencia: e.competencia,
  status: e.status,
  armazenamento: e.armazenamento,
  arquivo: e.arquivo,
  erro: e.erro,
  situacao: e.situacao,
  pendencias: e.pendencias ?? [],
  parcelasRestantes: e.parcelasRestantes,
  valorPrestacao: e.valorPrestacao,
  enviadaCliente: e.enviadaCliente,
  enviadaEm: e.enviadaEm?.toISOString() ?? null,
  enviadaModo: e.enviadaModo,
  pedidoEm: e.pedidoEm.toISOString(),
  terminadoEm: e.terminadoEm?.toISOString() ?? null,
});

/** Um parcelamento (ativo ou não) com todas as guias pedidas. null se não existe. */
export async function detalheParcelamentoPgfn(
  db: Db,
  id: number,
): Promise<DetalheParcelamentoPgfn | null> {
  const [p] = await db
    .select({
      id: pgfnParcelamentos.id,
      cliente: pgfnParcelamentos.cliente,
      clienteNome: clientes.nome,
      numero: pgfnParcelamentos.numero,
      natureza: pgfnParcelamentos.natureza,
      observacao: pgfnParcelamentos.observacao,
      ativo: pgfnParcelamentos.ativo,
      criadoEm: pgfnParcelamentos.criadoEm,
    })
    .from(pgfnParcelamentos)
    .innerJoin(clientes, eq(clientes.cnpj, pgfnParcelamentos.cliente))
    .where(eq(pgfnParcelamentos.id, id));
  if (!p) return null;
  const linhas = await db
    .select()
    .from(pgfnEmissoes)
    .where(eq(pgfnEmissoes.parcelamento, id))
    .orderBy(desc(pgfnEmissoes.pedidoEm));
  const emissoes = linhas.map(paraEmissao);
  return {
    parcelamento: {
      ...p,
      criadoEm: p.criadoEm.toISOString(),
      ultimaEmissao: emissoes[0] ?? null,
      restantes: restantesDe(linhas),
    },
    emissoes,
    dataAdesao: linhas.find((x) => x.dataAdesao)?.dataAdesao ?? null,
    prestacoes: (() => {
      const e = linhas.find((x) => x.prestacoes?.length);
      return e?.prestacoes
        ? { lidaEm: (e.terminadoEm ?? e.pedidoEm).toISOString(), linhas: e.prestacoes }
        : null;
    })(),
  };
}

export async function listarParcelamentosPgfn(db: Db): Promise<ParcelamentoPgfn[]> {
  const lista = await db
    .select({
      id: pgfnParcelamentos.id,
      cliente: pgfnParcelamentos.cliente,
      clienteNome: clientes.nome,
      numero: pgfnParcelamentos.numero,
      natureza: pgfnParcelamentos.natureza,
      observacao: pgfnParcelamentos.observacao,
    })
    .from(pgfnParcelamentos)
    .innerJoin(clientes, eq(clientes.cnpj, pgfnParcelamentos.cliente))
    .where(eq(pgfnParcelamentos.ativo, true))
    .orderBy(asc(clientes.nome), asc(pgfnParcelamentos.numero));
  if (lista.length === 0) return [];

  const emissoes = await db
    .select()
    .from(pgfnEmissoes)
    .where(
      inArray(
        pgfnEmissoes.parcelamento,
        lista.map((p) => p.id),
      ),
    )
    .orderBy(desc(pgfnEmissoes.pedidoEm));
  const ultima = new Map<number, EmissaoPgfn>();
  for (const e of emissoes) {
    if (!ultima.has(e.parcelamento)) ultima.set(e.parcelamento, paraEmissao(e));
  }
  return lista.map((p) => ({
    ...p,
    ultimaEmissao: ultima.get(p.id) ?? null,
    restantes: restantesDe(emissoes.filter((e) => e.parcelamento === p.id)),
  }));
}

/** Leitura mais recente com parcelas restantes (emissões da mais nova para a mais antiga). */
function restantesDe(
  emissoes: (typeof pgfnEmissoes.$inferSelect)[],
): ParcelamentoPgfn["restantes"] {
  const e = emissoes.find((x) => x.parcelasRestantes !== null);
  return e?.parcelasRestantes != null
    ? {
        parcelas: e.parcelasRestantes,
        valorPrestacao: e.valorPrestacao,
        competencia: e.competencia,
      }
    : null;
}

export async function clienteExiste(db: Db, cnpj: string): Promise<boolean> {
  const [c] = await db
    .select({ cnpj: clientes.cnpj })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  return Boolean(c);
}

/** Cria (ou reativa, se o mesmo número já existia) o parcelamento. */
export async function criarParcelamentoPgfn(
  db: Db,
  novo: NovoParcelamentoPgfn,
  usuarioId: number | null,
): Promise<number> {
  const [p] = await db
    .insert(pgfnParcelamentos)
    .values({
      cliente: novo.cliente,
      numero: novo.numero,
      natureza: novo.natureza,
      observacao: novo.observacao ?? null,
      criadoPor: usuarioId,
    })
    .onConflictDoUpdate({
      target: [pgfnParcelamentos.cliente, pgfnParcelamentos.numero],
      set: { ativo: true, natureza: novo.natureza, observacao: novo.observacao ?? null },
    })
    .returning({ id: pgfnParcelamentos.id });
  if (!p) throw new Error("Falha ao gravar o parcelamento.");
  return p.id;
}

export async function desativarParcelamentoPgfn(db: Db, id: number): Promise<boolean> {
  const r = await db
    .update(pgfnParcelamentos)
    .set({ ativo: false })
    .where(eq(pgfnParcelamentos.id, id))
    .returning({ id: pgfnParcelamentos.id });
  return r.length > 0;
}

export async function parcelamentoPgfnAtivo(db: Db, id: number): Promise<boolean> {
  const [p] = await db
    .select({ id: pgfnParcelamentos.id })
    .from(pgfnParcelamentos)
    .where(and(eq(pgfnParcelamentos.id, id), eq(pgfnParcelamentos.ativo, true)));
  return Boolean(p);
}

export async function emissaoPgfnEmAndamento(db: Db, parcelamento: number): Promise<boolean> {
  const [e] = await db
    .select({ id: pgfnEmissoes.id })
    .from(pgfnEmissoes)
    .where(
      and(
        eq(pgfnEmissoes.parcelamento, parcelamento),
        sql`${pgfnEmissoes.status} in ('na_fila', 'rodando')`,
      ),
    )
    .limit(1);
  return Boolean(e);
}

export async function criarEmissaoPgfn(
  db: Db,
  parcelamento: number,
  competencia: string,
  usuarioId: number | null,
  incluirPendentes = false,
): Promise<number> {
  const [e] = await db
    .insert(pgfnEmissoes)
    .values({ parcelamento, competencia, pedidoPor: usuarioId, incluirPendentes })
    .returning({ id: pgfnEmissoes.id });
  if (!e) throw new Error("Falha ao criar o pedido.");
  return e.id;
}

/** Cancela um pedido na fila ou aberto (vira "falhou"). false se não está em andamento. */
export async function cancelarEmissaoPgfn(db: Db, id: number): Promise<boolean> {
  const r = await db
    .update(pgfnEmissoes)
    .set({ status: "falhou", erro: "Cancelado no painel.", terminadoEm: new Date() })
    .where(and(eq(pgfnEmissoes.id, id), sql`${pgfnEmissoes.status} in ('na_fila', 'rodando')`))
    .returning({ id: pgfnEmissoes.id });
  return r.length > 0;
}

export async function marcarEmissaoPgfnFalhou(db: Db, id: number, erro: string): Promise<void> {
  await db
    .update(pgfnEmissoes)
    .set({ status: "falhou", erro, terminadoEm: new Date() })
    .where(eq(pgfnEmissoes.id, id));
}

/**
 * O que o "Gerar todas do mês" precisa fazer na competência, por parcelamento ativo:
 * - `aGerar`: sem guia do mês (nem pedido na fila/aberto) → nova emissão;
 * - `aEnviar`: guia do mês já gerada (ok, com PDF) e ainda não enviada → só envia;
 * - o resto (na fila/aberto, já enviada ou mês já pago no SISPAR) é pulado.
 */
export async function planoPgfnDoMes(
  db: Db,
  competencia: string,
): Promise<{ aGerar: number[]; aEnviar: number[]; pulados: number }> {
  const ativos = await db
    .select({ id: pgfnParcelamentos.id })
    .from(pgfnParcelamentos)
    .where(eq(pgfnParcelamentos.ativo, true));
  if (ativos.length === 0) return { aGerar: [], aEnviar: [], pulados: 0 };
  const emissoes = await db
    .select({
      id: pgfnEmissoes.id,
      parcelamento: pgfnEmissoes.parcelamento,
      competencia: pgfnEmissoes.competencia,
      status: pgfnEmissoes.status,
      arquivo: pgfnEmissoes.arquivo,
      enviadaCliente: pgfnEmissoes.enviadaCliente,
      situacao: pgfnEmissoes.situacao,
    })
    .from(pgfnEmissoes)
    .where(
      and(
        inArray(
          pgfnEmissoes.parcelamento,
          ativos.map((a) => a.id),
        ),
        sql`(${pgfnEmissoes.status} in ('na_fila', 'rodando') or (${pgfnEmissoes.status} = 'ok' and ${pgfnEmissoes.competencia} = ${competencia}))`,
      ),
    )
    .orderBy(desc(pgfnEmissoes.pedidoEm));
  const aGerar: number[] = [];
  const aEnviar: number[] = [];
  let pulados = 0;
  for (const { id } of ativos) {
    const doParc = emissoes.filter((e) => e.parcelamento === id);
    // Só a guia mais recente do mês decide (as antigas podem ser testes ou leituras erradas).
    const ultima = doParc.find((e) => e.status === "ok");
    if (doParc.some((e) => e.status === "na_fila" || e.status === "rodando")) pulados++;
    else if (!ultima) aGerar.push(id);
    // Mês já pago no SISPAR, ou guia já enviada: nada a fazer.
    else if (ultima.situacao === "mes_pago" || ultima.enviadaCliente) pulados++;
    else if (ultima.arquivo) aEnviar.push(ultima.id);
    else aGerar.push(id);
  }
  return { aGerar, aEnviar, pulados };
}

/** Marca à mão se a guia foi enviada ao cliente. false se a emissão não existe. */
export async function marcarEnvioPgfn(db: Db, id: number, enviada: boolean): Promise<boolean> {
  const r = await db
    .update(pgfnEmissoes)
    .set(
      enviada
        ? { enviadaCliente: true, enviadaEm: new Date(), enviadaModo: "manual" }
        : { enviadaCliente: false, enviadaEm: null, enviadaModo: null },
    )
    .where(eq(pgfnEmissoes.id, id))
    .returning({ id: pgfnEmissoes.id });
  return r.length > 0;
}
