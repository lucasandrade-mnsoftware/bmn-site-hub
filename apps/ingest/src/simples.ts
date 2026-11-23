/**
 * PGDAS-D (Integra Contador) → linhas do banco. Só conversão: nada de rede nem de banco.
 */
import type { NovaSimplesOperacao } from "@zen/db";
import type { PeriodoPgdas } from "@zen/dfe-client";

/**
 * Uma linha por operação. Se a Receita repetir a mesma operação (mesmo número e tipo de
 * série), fica a última: a chave do banco não aceita duas no mesmo insert.
 */
export function operacoesParaLinhas(
  cliente: string,
  periodos: PeriodoPgdas[],
): NovaSimplesOperacao[] {
  const linhas = new Map<string, NovaSimplesOperacao>();
  for (const p of periodos) {
    for (const o of p.operacoes) {
      linhas.set(`${o.declaracao}|${o.numero}`, {
        cliente,
        declaracao: o.declaracao,
        numero: o.numero,
        periodo: p.periodo,
        tipo: o.tipo,
        data: new Date(o.data),
        malha: o.malha,
        dasPago: o.dasPago,
      });
    }
  }
  return [...linhas.values()];
}
