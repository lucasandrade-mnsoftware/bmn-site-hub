/**
 * Faturamento do cliente pelas notas de saída gravadas pelo sync:notas: NF-e de saída,
 * NFC-e e NFS-e prestadas, sem canceladas, pela data de emissão. Estimativa para comparar
 * com o PGDAS-D: não desconta devoluções (o Zen não traz o CFOP).
 */
import { type Db, documentosFiscais, nfseZen, pagamentos } from "@zen/db";
import { type FaturamentoNotas, type FaturamentoNotasMes, mesAnteriorSimples } from "@zen/shared";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { limitesDoMes } from "./notas.ts";

/** Os 12 meses que terminam em `ate` (AAAA-MM), do mais antigo ao mais recente. */
export function dozeMesesAte(ate: string): string[] {
  const meses = [ate];
  while (meses.length < 12) meses.unshift(mesAnteriorSimples(meses[0] as string));
  return meses;
}

const centavos = (v: number) => Math.round(v * 100) / 100;

export async function faturamentoNotas(
  db: Db,
  cliente: string,
  ate: string,
): Promise<FaturamentoNotas> {
  const meses = dozeMesesAte(ate);
  const inicio = `${meses[0]}-01`;
  const [, fim] = limitesDoMes(ate);

  const mesNota = sql<string>`to_char(${documentosFiscais.dataEmissao}, 'YYYY-MM')`;
  const notas = await db
    .select({
      mes: mesNota,
      modelo: documentosFiscais.modelo,
      valor: sql<string>`sum(${documentosFiscais.valor})`,
      quantidade: sql<number>`count(*)::int`,
    })
    .from(documentosFiscais)
    .where(
      and(
        eq(documentosFiscais.cliente, cliente),
        eq(documentosFiscais.movimento, "saida"),
        eq(documentosFiscais.cancelada, false),
        inArray(documentosFiscais.modelo, ["nfe", "nfce"]),
        gte(documentosFiscais.dataEmissao, inicio),
        lt(documentosFiscais.dataEmissao, fim),
      ),
    )
    .groupBy(mesNota, documentosFiscais.modelo);

  const mesNfse = sql<string>`to_char(${nfseZen.dataEmissao}, 'YYYY-MM')`;
  const servicos = await db
    .select({
      mes: mesNfse,
      valor: sql<string>`sum(${nfseZen.valorLiquido})`,
      quantidade: sql<number>`count(*)::int`,
    })
    .from(nfseZen)
    .where(
      and(
        eq(nfseZen.cliente, cliente),
        eq(nfseZen.papel, "prestador"),
        eq(nfseZen.cancelada, false),
        gte(nfseZen.dataEmissao, inicio),
        lt(nfseZen.dataEmissao, fim),
      ),
    )
    .groupBy(mesNfse);

  const porMes = new Map<string, FaturamentoNotasMes>(
    meses.map((mes) => [mes, { mes, nfe: 0, nfce: 0, nfse: 0, total: 0, quantidade: 0 }]),
  );
  for (const n of notas) {
    const m = porMes.get(n.mes);
    if (!m) continue;
    m[n.modelo === "nfce" ? "nfce" : "nfe"] += Number(n.valor);
    m.quantidade += n.quantidade;
  }
  for (const s of servicos) {
    const m = porMes.get(s.mes);
    if (!m) continue;
    m.nfse += Number(s.valor);
    m.quantidade += s.quantidade;
  }
  const lista = [...porMes.values()].map((m) => ({
    ...m,
    nfe: centavos(m.nfe),
    nfce: centavos(m.nfce),
    nfse: centavos(m.nfse),
    total: centavos(m.nfe + m.nfce + m.nfse),
  }));
  const ano = ate.slice(0, 4);
  const acumuladoAno = centavos(
    lista.filter((m) => m.mes.startsWith(ano)).reduce((t, m) => t + m.total, 0),
  );
  // Recolhimento: DAS do Simples pagos por período de apuração (PAGTOWEB). Receita 3333 = DAS
  // do Simples (confirmado em produção; o tipo vem por extenso, não "DAS").
  const pagos = await db
    .select({ mes: pagamentos.periodo, valor: sql<string>`sum(${pagamentos.valorTotal})` })
    .from(pagamentos)
    .where(
      and(
        eq(pagamentos.cliente, cliente),
        inArray(pagamentos.periodo, meses),
        eq(pagamentos.codigoReceita, "3333"),
      ),
    )
    .groupBy(pagamentos.periodo);
  const pagoPorMes = new Map(pagos.map((p) => [p.mes, Number(p.valor)]));
  const recolhimento = meses.map((mes) => ({ mes, valor: centavos(pagoPorMes.get(mes) ?? 0) }));
  return { cliente, ate, meses: lista, acumuladoAno, recolhimento };
}
