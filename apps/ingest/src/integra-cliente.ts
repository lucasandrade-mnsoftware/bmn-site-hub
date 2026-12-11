/**
 * Simples Nacional, MEI e parcelamentos de UM cliente, para a sincronização do cliente novo.
 * Toda consulta é cobrada, então é em cascata e para no primeiro grupo em que o cliente cai:
 *
 * 1. Regime presumido/real/outro: nenhuma consulta.
 * 2. Regime Simples ou em branco: consulta o PGDAS-D. Achou declaração → é Simples:
 *    consulta só os 4 parcelamentos do Simples e para (MEI não é consultado).
 * 3. Não achou (ou o regime é MEI): consulta a dívida ativa do MEI e os 4 parcelamentos do MEI.
 *    É MEI se o regime diz MEI ou se aparecer dívida ou parcelamento; senão, não caiu em
 *    nenhum dos dois e passa direto (nada mais é consultado nem gravado).
 *
 * Erro temporário (Receita fora, limite de pedidos) interrompe a cascata como "falhou", para
 * não gastar consultas de outro grupo à toa. Nada aqui derruba a sincronização do cliente.
 * Risco aceito: um ex-MEI que virou Simples não tem os parcelamentos antigos do MEI consultados.
 */
import { clientes, type Db, gravarMesDctfweb } from "@zen/db";
import {
  type ClienteIntegra,
  consultarDeclaracoesPgdas,
  consultarDividaAtivaMei,
  consultarReciboDctfweb,
  DfeError,
  type DividaAtivaMei,
  ehDeclaracaoEmAndamento,
  ehSemProcuracao,
  listarPedidosParcelamento,
  mascararDocumentos,
  obterParcelamento,
} from "@zen/dfe-client";
import {
  AVISO_DCTFWEB_EM_ANDAMENTO,
  AVISO_DCTFWEB_SEM_PROCURACAO,
  type GrupoParcelamento,
  parcelamentoAtivo,
  type Regime,
  type ResumoSincronizacao,
  SISTEMAS_POR_GRUPO,
} from "@zen/shared";
import { eq } from "drizzle-orm";
import { gravarDividasMei, gravarParcelamentos, gravarSimples } from "./gravar.ts";
import { parcelamentoParaLinha } from "./parcelamentos.ts";
import { operacoesParaLinhas } from "./simples.ts";

type ResumoSimples = NonNullable<ResumoSincronizacao["simples"]>;
type ResumoMei = NonNullable<ResumoSincronizacao["mei"]>;
type ResumoParcelamentos = NonNullable<ResumoSincronizacao["parcelamentos"]>;
export type ResumoIntegra = {
  simples: ResumoSimples;
  mei: ResumoMei;
  parcelamentos: ResumoParcelamentos;
};

const temporario = (e: unknown) => e instanceof DfeError && e.temporario;
const mensagem = (e: unknown) => mascararDocumentos((e as Error).message).slice(0, 200);

/** Anos do PGDAS-D: o atual e, em janeiro, também o anterior (dezembro se declara em janeiro). */
export function anosSimples(hoje: string): number[] {
  const ano = Number(hoje.slice(0, 4));
  return hoje.slice(5, 7) === "01" ? [ano, ano - 1] : [ano];
}

/** Anos da dívida ativa do MEI: os últimos 5, do atual para trás (uma consulta por ano). */
export const ANOS_DIVIDA_MEI = 5;
export function anosDividaMei(hoje: string): number[] {
  const ano = Number(hoje.slice(0, 4));
  return Array.from({ length: ANOS_DIVIDA_MEI }, (_, i) => ano - i);
}

export async function regimeDoCliente(db: Db, cnpj: string): Promise<Regime | null> {
  const [c] = await db
    .select({ regime: clientes.regimeTributario })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  return c?.regime ?? null;
}

/** PGDAS-D dos anos. "consultado" = achou declaração (o cliente é do Simples). */
export async function sincronizarSimplesCliente(
  db: Db,
  integra: ClienteIntegra,
  cnpj: string,
  anos: number[],
): Promise<ResumoSimples> {
  const consultados: number[] = [];
  let recusa: string | undefined;
  for (const ano of anos) {
    try {
      const periodos = await consultarDeclaracoesPgdas(integra, cnpj, ano);
      // Nenhum período: não está no Simples nesse ano. Não grava (fica fora da página).
      if (periodos.length === 0) continue;
      await gravarSimples(db, cnpj, ano, operacoesParaLinhas(cnpj, periodos));
      consultados.push(ano);
    } catch (e) {
      if (temporario(e)) return { situacao: "falhou", anos: consultados, erro: mensagem(e) };
      // Recusa da Receita (não optante, sem procuração...): não é do Simples.
      recusa = mensagem(e);
    }
  }
  if (consultados.length > 0) return { situacao: "consultado", anos: consultados };
  return { situacao: "fora-do-simples", anos: [], ...(recusa ? { erro: recusa } : {}) };
}

/** Dívida ativa do MEI dos anos; grava só o que veio (anos recusados ficam como estavam). */
export async function sincronizarDividaMeiCliente(
  db: Db,
  integra: ClienteIntegra,
  cnpj: string,
  anos: number[],
): Promise<ResumoMei> {
  const dividas: DividaAtivaMei[] = [];
  const consultados: number[] = [];
  for (const ano of anos) {
    try {
      const r = await consultarDividaAtivaMei(integra, cnpj, ano);
      dividas.push(...r.dividas);
      consultados.push(ano);
    } catch (e) {
      if (temporario(e)) {
        await gravarDividasMei(db, cnpj, consultados, dividas);
        return { situacao: "falhou", dividas: dividas.length, erro: mensagem(e) };
      }
      // Recusa (não é MEI, sem procuração...): segue para o próximo ano.
    }
  }
  await gravarDividasMei(db, cnpj, consultados, dividas);
  return { situacao: "consultado", dividas: dividas.length };
}

/** Parcelamentos de um grupo (as 4 modalidades do Simples ou as 4 do MEI). */
export async function sincronizarParcelamentosCliente(
  db: Db,
  integra: ClienteIntegra,
  cnpj: string,
  grupo: GrupoParcelamento,
): Promise<ResumoParcelamentos> {
  let total = 0;
  let ativos = 0;
  const erros: string[] = [];
  for (const sistema of SISTEMAS_POR_GRUPO[grupo]) {
    try {
      const lista = await listarPedidosParcelamento(integra, sistema, cnpj);
      const linhas = [];
      for (const pedido of lista) {
        // Só os ativos são detalhados: cada consulta respondida é cobrada.
        const ativo = parcelamentoAtivo(pedido.situacao);
        const detalhe = ativo
          ? await obterParcelamento(integra, sistema, cnpj, pedido.numero)
          : null;
        if (ativo) ativos++;
        linhas.push(parcelamentoParaLinha(cnpj, sistema, pedido, detalhe));
      }
      await gravarParcelamentos(db, linhas);
      total += lista.length;
    } catch (e) {
      // Modalidade sem pedidos ou recusada: segue para a próxima.
      if (temporario(e)) erros.push(`${sistema}: ${mensagem(e)}`);
    }
  }
  return erros.length > 0
    ? { situacao: "falhou", grupo, total, ativos, erro: erros.slice(0, 3).join(" | ") }
    : { situacao: "consultado", grupo, total, ativos };
}

/** A cascata: Simples → MEI → nenhum (passa direto). */
export async function sincronizarIntegraCliente(
  db: Db,
  integra: ClienteIntegra,
  cnpj: string,
  regime: Regime | null,
  hoje: string,
): Promise<ResumoIntegra> {
  const vazio = { total: 0, ativos: 0 };
  if (regime === "presumido" || regime === "real" || regime === "outro") {
    return {
      simples: { situacao: "nao-simples", anos: [] },
      mei: { situacao: "nao-simples", dividas: 0 },
      parcelamentos: { situacao: "nao-simples", ...vazio },
    };
  }

  // 1. Simples (pula se o cadastro já diz MEI).
  const simples: ResumoSimples =
    regime === "mei"
      ? { situacao: "nao-simples", anos: [] }
      : await sincronizarSimplesCliente(db, integra, cnpj, anosSimples(hoje));
  if (simples.situacao === "consultado") {
    return {
      simples,
      mei: { situacao: "pulado", dividas: 0 },
      parcelamentos: await sincronizarParcelamentosCliente(db, integra, cnpj, "simples"),
    };
  }
  if (simples.situacao === "falhou") {
    return {
      simples,
      mei: { situacao: "pulado", dividas: 0 },
      parcelamentos: { situacao: "falhou", ...vazio, erro: "Simples não consultado." },
    };
  }

  // 2. MEI.
  const mei = await sincronizarDividaMeiCliente(db, integra, cnpj, anosDividaMei(hoje));
  if (mei.situacao === "falhou") {
    return { simples, mei, parcelamentos: { situacao: "falhou", ...vazio, erro: mei.erro } };
  }
  const parcelamentos = await sincronizarParcelamentosCliente(db, integra, cnpj, "mei");
  const ehMei = regime === "mei" || mei.dividas > 0 || parcelamentos.total > 0;
  // 3. Nenhum dos dois: passa direto.
  return ehMei
    ? { simples, mei, parcelamentos }
    : { simples, mei, parcelamentos: { situacao: "fora", ...vazio } };
}

// ---------------------------------------------------------------------------
// DCTFWeb previdenciária: paralela à cascata (Simples com funcionários também declara)
// ---------------------------------------------------------------------------

type ResumoDctfweb = NonNullable<ResumoSincronizacao["dctfweb"]>;

/** Mês anterior a hoje (AAAA-MM): a DCTFWeb de um mês é declarada no seguinte. */
export function mesAnteriorDctfweb(hoje: string): string {
  const [a, m] = hoje.split("-").map(Number) as [number, number];
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * Recibo da DCTFWeb do mês anterior, só para quem tem funcionários no cadastro (1 consulta).
 * Sem recibo (avisos ou recusa da Receita) = não declarada, com o motivo em `aviso`.
 */
export async function sincronizarDctfwebCliente(
  db: Db,
  integra: ClienteIntegra,
  cnpj: string,
  temFuncionarios: boolean | null,
  hoje: string,
): Promise<ResumoDctfweb> {
  if (temFuncionarios !== true) return { situacao: "sem-funcionarios" };
  const periodo = mesAnteriorDctfweb(hoje);
  try {
    const r = await consultarReciboDctfweb(integra, cnpj, periodo);
    const declarada = r.pdf !== null;
    const aviso = declarada ? null : r.avisos.map((a) => a.texto).join(" ") || null;
    await gravarMesDctfweb(db, cnpj, periodo, declarada, aviso);
    return { situacao: "consultado", periodo, declarada };
  } catch (e) {
    if (temporario(e)) return { situacao: "falhou", periodo, erro: mensagem(e) };
    const emAndamento = ehDeclaracaoEmAndamento(e);
    const aviso = emAndamento
      ? AVISO_DCTFWEB_EM_ANDAMENTO
      : ehSemProcuracao(e)
        ? AVISO_DCTFWEB_SEM_PROCURACAO
        : mensagem(e);
    await gravarMesDctfweb(db, cnpj, periodo, false, aviso);
    return { situacao: "consultado", periodo, declarada: false, emAndamento };
  }
}

export async function temFuncionariosDoCliente(db: Db, cnpj: string): Promise<boolean | null> {
  const [c] = await db
    .select({ tem: clientes.temFuncionarios })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  return c?.tem ?? null;
}
