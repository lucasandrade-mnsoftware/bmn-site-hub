/**
 * Simples Nacional (PGDAS-D) e parcelamentos de UM cliente, para a sincronização do
 * cliente novo. Consultas cobradas: por isso o regime do cadastro decide o que consultar.
 *
 * - Regime presumido/real/outro: nenhuma consulta (não é Simples nem MEI).
 * - MEI: só parcelamentos (MEI não declara PGDAS-D).
 * - Simples ou regime em branco: PGDAS-D e parcelamentos.
 *
 * Cliente que não aparece no Simples (nenhum período, ou a Receita recusa) é ignorado nessa
 * categoria: nada é gravado e ele não entra na página do Simples. Só erro temporário conta
 * como falha. Nada aqui derruba a sincronização do cliente.
 */
import { clientes, type Db } from "@zen/db";
import {
  type ClienteIntegra,
  consultarDeclaracoesPgdas,
  DfeError,
  listarPedidosParcelamento,
  mascararDocumentos,
  obterParcelamento,
} from "@zen/dfe-client";
import {
  parcelamentoAtivo,
  type Regime,
  type ResumoSincronizacao,
  SISTEMAS_PARCELAMENTO,
} from "@zen/shared";
import { eq } from "drizzle-orm";
import { gravarParcelamentos, gravarSimples } from "./gravar.ts";
import { parcelamentoParaLinha } from "./parcelamentos.ts";
import { operacoesParaLinhas } from "./simples.ts";

type ResumoSimples = NonNullable<ResumoSincronizacao["simples"]>;
type ResumoParcelamentos = NonNullable<ResumoSincronizacao["parcelamentos"]>;

const temporario = (e: unknown) => e instanceof DfeError && e.temporario;
const mensagem = (e: unknown) => mascararDocumentos((e as Error).message).slice(0, 200);

/** Anos do PGDAS-D: o atual e, em janeiro, também o anterior (dezembro se declara em janeiro). */
export function anosSimples(hoje: string): number[] {
  const ano = Number(hoje.slice(0, 4));
  return hoje.slice(5, 7) === "01" ? [ano, ano - 1] : [ano];
}

export async function regimeDoCliente(db: Db, cnpj: string): Promise<Regime | null> {
  const [c] = await db
    .select({ regime: clientes.regimeTributario })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  return c?.regime ?? null;
}

const consultaSimples = (r: Regime | null) => r === null || r === "simples";
const consultaParcelamentos = (r: Regime | null) => r === null || r === "simples" || r === "mei";

export async function sincronizarSimplesCliente(
  db: Db,
  integra: ClienteIntegra,
  cnpj: string,
  regime: Regime | null,
  anos: number[],
): Promise<ResumoSimples> {
  if (!consultaSimples(regime)) return { situacao: "nao-simples", anos: [] };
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
      // Recusa da Receita (não optante, sem procuração...): ignora o Simples deste cliente.
      recusa = mensagem(e);
    }
  }
  if (consultados.length > 0) return { situacao: "consultado", anos: consultados };
  return { situacao: "fora-do-simples", anos: [], ...(recusa ? { erro: recusa } : {}) };
}

export async function sincronizarParcelamentosCliente(
  db: Db,
  integra: ClienteIntegra,
  cnpj: string,
  regime: Regime | null,
): Promise<ResumoParcelamentos> {
  if (!consultaParcelamentos(regime)) return { situacao: "nao-simples", total: 0, ativos: 0 };
  let total = 0;
  let ativos = 0;
  const erros: string[] = [];
  for (const sistema of SISTEMAS_PARCELAMENTO) {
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
    ? { situacao: "falhou", total, ativos, erro: erros.slice(0, 3).join(" | ") }
    : { situacao: "consultado", total, ativos };
}
