/** DCTFWeb previdenciária: clientes com funcionários, situação dos meses e guias emitidas. */
import { clientes, type Db, dctfwebMeses, listarGuias } from "@zen/db";
import {
  type ClienteDctfweb,
  type DctfwebDoCliente,
  type MesDctfweb,
  saldoPorOrigemDctfweb,
  situacaoMesDctfweb,
} from "@zen/shared";
import { asc, desc, eq, inArray, or } from "drizzle-orm";

const debitosDe = (detalhe: unknown) =>
  (detalhe as { debitos?: NonNullable<MesDctfweb["debitos"]> } | null)?.debitos ?? null;

const paraMes = (l: typeof dctfwebMeses.$inferSelect): MesDctfweb => ({
  periodo: l.periodo,
  declarada: l.declarada,
  situacao: situacaoMesDctfweb(l.declarada, l.aviso),
  aviso: l.aviso,
  numeroRecibo: l.numeroRecibo,
  retificadora: l.retificadora,
  transmitidaEm: l.transmitidaEm?.toISOString() ?? null,
  debitosApurados: l.debitosApurados,
  saldoPagar: l.saldoPagar,
  tributos: (l.detalhe as { tributos?: MesDctfweb["tributos"] } | null)?.tributos ?? [],
  saldoPorOrigem: debitosDe(l.detalhe) ? saldoPorOrigemDctfweb(debitosDe(l.detalhe) ?? []) : null,
  debitos: debitosDe(l.detalhe),
  consultadoEm: l.consultadoEm.toISOString(),
});

export async function clienteDctfweb(db: Db, cnpj: string) {
  const [c] = await db
    .select({ cnpj: clientes.cnpj, nome: clientes.nome, temFuncionarios: clientes.temFuncionarios })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  return c ?? null;
}

/** Quem tem funcionários no cadastro, mais quem já teve algum mês consultado. */
export async function listarDctfweb(db: Db): Promise<ClienteDctfweb[]> {
  const meses = await db.select().from(dctfwebMeses).orderBy(desc(dctfwebMeses.periodo));
  const comMes = [...new Set(meses.map((m) => m.cliente))];
  const lista = await db
    .select({
      cnpj: clientes.cnpj,
      nome: clientes.nome,
      ativo: clientes.ativo,
      temFuncionarios: clientes.temFuncionarios,
    })
    .from(clientes)
    .where(
      comMes.length > 0
        ? or(eq(clientes.temFuncionarios, true), inArray(clientes.cnpj, comMes))
        : eq(clientes.temFuncionarios, true),
    )
    .orderBy(desc(clientes.ativo), asc(clientes.nome));
  return lista.map((c) => {
    const m = meses.find((x) => x.cliente === c.cnpj);
    return { ...c, ultimoMes: m ? paraMes(m) : null };
  });
}

export async function dctfwebDoCliente(db: Db, cnpj: string): Promise<DctfwebDoCliente | null> {
  const c = await clienteDctfweb(db, cnpj);
  if (!c) return null;
  const [meses, guias] = await Promise.all([
    db
      .select()
      .from(dctfwebMeses)
      .where(eq(dctfwebMeses.cliente, cnpj))
      .orderBy(desc(dctfwebMeses.periodo)),
    listarGuias(db, { cliente: cnpj, tipo: "dctfweb" }),
  ]);
  return {
    ...c,
    meses: meses.map(paraMes),
    guias: guias.map(({ cliente: _, ...g }) => g),
  };
}
