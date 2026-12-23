/**
 * PGDAS-D (Simples Nacional) → banco. Fica no db para o worker (sync) e a API (botão
 * "Atualizar da Receita") gravarem igual. Só recebe os campos (o db não conhece o dfe-client).
 */
import { sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import {
  type NovaSimplesOperacao,
  simplesConsultas,
  simplesOperacoes,
  simplesSemValor,
} from "./schema.ts";

/** Mesmo formato do `PeriodoPgdas` do dfe-client. */
export type PeriodoPgdasLido = {
  periodo: string;
  operacoes: {
    tipo: string;
    declaracao: boolean;
    numero: string;
    /** ISO com fuso. */
    data: string;
    malha: string | null;
    dasPago: boolean | null;
  }[];
};

/**
 * Uma linha por operação. Se a Receita repetir a mesma operação (mesmo número e tipo de
 * série), fica a última: a chave do banco não aceita duas no mesmo insert.
 */
export function operacoesParaLinhas(
  cliente: string,
  periodos: PeriodoPgdasLido[],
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

/** Grava as operações do ano (upsert) e marca o ano como consultado, na mesma transação. */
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
          set: {
            periodo: sql`excluded.periodo`,
            tipo: sql`excluded.tipo`,
            data: sql`excluded.data`,
            malha: sql`excluded.malha`,
            dasPago: sql`excluded.das_pago`,
            sincronizadoEm: sql`now()`,
          },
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

/** Marca o mês como declarado sem valor devido (idempotente). */
export async function marcarMesSemValorSimples(
  db: Db,
  cliente: string,
  periodo: string,
): Promise<void> {
  await db.insert(simplesSemValor).values({ cliente, periodo }).onConflictDoNothing();
}
