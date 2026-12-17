/** Certidão federal da Consulta CND (tabela `cnd_federais`): uma linha por consulta. */
import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { cndFederais } from "./schema.ts";

export type NovaCndFederal = Omit<typeof cndFederais.$inferInsert, "id" | "consultadaEm">;

export async function gravarCndFederal(db: Db, cnd: NovaCndFederal): Promise<number> {
  const [l] = await db.insert(cndFederais).values(cnd).returning({ id: cndFederais.id });
  if (!l) throw new Error("Falha ao gravar a certidão.");
  return l.id;
}

/** A consulta mais recente do cliente (sem o PDF), ou null. */
export async function ultimaCndFederal(db: Db, cliente: string) {
  const [l] = await db
    .select({
      id: cndFederais.id,
      situacao: cndFederais.situacao,
      mensagem: cndFederais.mensagem,
      tipo: cndFederais.tipo,
      codigoControle: cndFederais.codigoControle,
      emitidaEm: cndFederais.emitidaEm,
      validaAte: cndFederais.validaAte,
      // Só se existe: o PDF em si é lido em pdfCndFederal.
      temPdf: sql<boolean>`${cndFederais.pdf} is not null`,
      consultadaEm: cndFederais.consultadaEm,
    })
    .from(cndFederais)
    .where(eq(cndFederais.cliente, cliente))
    .orderBy(desc(cndFederais.consultadaEm))
    .limit(1);
  return l ?? null;
}

/** PDF de uma consulta do cliente, ou null. */
export async function pdfCndFederal(db: Db, cliente: string, id: number): Promise<Buffer | null> {
  const [l] = await db
    .select({ pdf: cndFederais.pdf })
    .from(cndFederais)
    .where(and(eq(cndFederais.id, id), eq(cndFederais.cliente, cliente)));
  return l?.pdf ?? null;
}

/**
 * Clientes ativos cuja certidão mais recente está emitida e vence até `ate` (AAAA-MM-DD,
 * inclusive): os que a renovação automática consulta de novo.
 */
export async function clientesCndARenovar(db: Db, ate: string): Promise<string[]> {
  const linhas = await db.execute<{ cliente: string }>(sql`
    select u.cliente from (
      select distinct on (cliente) cliente, situacao, valida_ate
      from ${cndFederais}
      order by cliente, consultada_em desc
    ) u
    join clientes c on c.cnpj = u.cliente and c.ativo
    where u.situacao = 'emitida' and u.valida_ate <= ${ate}
    order by u.valida_ate`);
  return linhas.rows.map((l) => l.cliente);
}
