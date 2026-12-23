/**
 * Pagamentos (PAGTOWEB, Integra Contador): documentos de arrecadação federais pagos (DARF,
 * DAS, DAE, DJE) do contribuinte. PAGAMENTOS71 (Consultar, cobrado), filtro por data de
 * arrecadação, páginas de até 100. Procuração: serviço 00004 ("Pagamentos - Comprovante de
 * Arrecadação"). Formato da resposta lido da documentação, ainda não visto em produção: a
 * leitura aceita `dados` como texto JSON ou lista e guarda o documento cru em `bruto`.
 */
import { DfeError } from "./erros.ts";
import type { ClienteIntegra } from "./integra.ts";

const SISTEMA = "PAGTOWEB";
const PAGINA = 100;

export type PagamentoArrecadado = {
  numeroDocumento: string;
  /** Tipo do documento (ex.: "DAS", "DARF"), pela descrição abreviada ou código. */
  tipo: string | null;
  codigoReceita: string | null;
  /** AAAA-MM (período de apuração), quando a Receita informa num formato conhecido. */
  periodo: string | null;
  /** AAAA-MM-DD */
  dataArrecadacao: string | null;
  valorTotal: number;
  bruto: unknown;
};

/** "2026-03", "2026-03-31", "03/2026", "202603", "31/03/2026" → "2026-03". */
export function mesDoPeriodo(p: unknown): string | null {
  const t = typeof p === "string" ? p.trim() : typeof p === "number" ? String(p) : "";
  let m = /^(\d{4})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}`;
  m = /^(?:\d{2}\/)?(\d{2})\/(\d{4})$/.exec(t);
  if (m) return `${m[2]}-${m[1]}`;
  m = /^(\d{4})(\d{2})$/.exec(t);
  return m ? `${m[1]}-${m[2]}` : null;
}

type Bruto = Record<string, unknown>;
const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function lerPagamento(d: Bruto): PagamentoArrecadado | null {
  const numero = texto(d.numeroDocumento);
  if (!numero) return null;
  const tipo = (d.tipo ?? {}) as Bruto;
  const receita = (d.receitaPrincipal ?? {}) as Bruto;
  const data = texto(d.dataArrecadacao);
  return {
    numeroDocumento: numero,
    tipo: texto(tipo.descricaoAbreviada) ?? texto(tipo.codigo) ?? texto(tipo.descricao),
    codigoReceita: texto(receita.codigo),
    periodo: mesDoPeriodo(d.periodoApuracao),
    dataArrecadacao: data ? data.slice(0, 10) : null,
    valorTotal: Number(d.valorTotal ?? 0) || 0,
    bruto: d,
  };
}

/** Todos os pagamentos com data de arrecadação entre `inicio` e `fim` (AAAA-MM-DD). */
export async function consultarPagamentos(
  integra: ClienteIntegra,
  cnpj: string,
  inicio: string,
  fim: string,
): Promise<PagamentoArrecadado[]> {
  const todos: PagamentoArrecadado[] = [];
  for (let primeiro = 0; ; primeiro += PAGINA) {
    const r = await integra.consultar(cnpj, {
      idSistema: SISTEMA,
      idServico: "PAGAMENTOS71",
      dados: {
        intervaloDataArrecadacao: { dataInicial: inicio, dataFinal: fim },
        primeiroDaPagina: primeiro,
        tamanhoDaPagina: PAGINA,
      },
    });
    const dados = typeof r.dados === "string" ? JSON.parse(r.dados) : r.dados;
    if (dados !== null && dados !== undefined && !Array.isArray(dados)) {
      throw new DfeError(
        `Integra Contador ${SISTEMA}/PAGAMENTOS71: resposta em formato inesperado.`,
        {
          servico: "Integra Contador",
        },
      );
    }
    const pagina = (dados ?? []) as Bruto[];
    for (const d of pagina) {
      const p = lerPagamento(d);
      if (p) todos.push(p);
    }
    if (pagina.length < PAGINA) return todos;
  }
}
