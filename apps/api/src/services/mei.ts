/** Guias do MEI: clientes de regime MEI e os DAS-MEI já gerados (tabela `guias`). */
import { clientes, type Db, dividasMei, listarGuias, meiMeses, registrarGuia } from "@zen/db";
import type { DasMei } from "@zen/dfe-client";
import type { ClienteMei, MeiDoCliente } from "@zen/shared";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";

export async function clienteMei(db: Db, cnpj: string) {
  const [c] = await db
    .select({ cnpj: clientes.cnpj, nome: clientes.nome, regime: clientes.regimeTributario })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  return c ?? null;
}

export async function listarMei(db: Db): Promise<ClienteMei[]> {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife" }).format(new Date());
  const [lista, todas, meses, dividas] = await Promise.all([
    db
      .select({ cnpj: clientes.cnpj, nome: clientes.nome, ativo: clientes.ativo })
      .from(clientes)
      .where(eq(clientes.regimeTributario, "mei"))
      .orderBy(desc(clientes.ativo), asc(clientes.nome)),
    listarGuias(db, { tipo: "das_mei" }),
    db
      .select({
        cliente: meiMeses.cliente,
        vencidos: sql<number>`count(*) filter (where ${meiMeses.situacao} = 'aberto' and ${meiMeses.vencimento} < ${hoje})::int`,
      })
      .from(meiMeses)
      .groupBy(meiMeses.cliente),
    db
      .select({ cliente: dividasMei.cliente, n: sql<number>`count(*)::int` })
      .from(dividasMei)
      .groupBy(dividasMei.cliente),
  ]);
  return lista.map((c) => {
    const u = todas.find((g) => g.cliente === c.cnpj);
    return {
      ...c,
      vencidos: meses.find((m) => m.cliente === c.cnpj)?.vencidos ?? null,
      dividas: dividas.find((x) => x.cliente === c.cnpj)?.n ?? 0,
      ultimoDas: u
        ? { periodo: u.periodo, total: u.total, vencimento: u.vencimento, geradoEm: u.geradoEm }
        : null,
    };
  });
}

export async function meiDoCliente(db: Db, cnpj: string): Promise<MeiDoCliente | null> {
  const c = await clienteMei(db, cnpj);
  if (!c) return null;
  const [lista, dividas, meses] = await Promise.all([
    listarGuias(db, { cliente: cnpj, tipo: "das_mei" }),
    db
      .select()
      .from(dividasMei)
      .where(eq(dividasMei.cliente, cnpj))
      .orderBy(desc(dividasMei.periodo), asc(dividasMei.tributo)),
    db
      .select()
      .from(meiMeses)
      .where(and(eq(meiMeses.cliente, cnpj), ne(meiMeses.situacao, "nao_optante")))
      .orderBy(desc(meiMeses.periodo))
      .limit(12),
  ]);
  const ultima = dividas.reduce<Date | null>(
    (m, d) => (!m || d.sincronizadoEm > m ? d.sincronizadoEm : m),
    null,
  );
  return {
    cnpj: c.cnpj,
    nome: c.nome,
    guias: lista.map(({ cliente: _, ...g }) => g),
    dividas: dividas.map((d) => ({
      periodo: d.periodo,
      tributo: d.tributo,
      valor: d.valor,
      ente: d.ente,
      situacao: d.situacao,
    })),
    dividasConsultadasEm: ultima?.toISOString() ?? null,
    meses: meses.map((m) => ({
      periodo: m.periodo,
      situacao: m.situacao as "pago" | "aberto",
      valor: m.valor,
      vencimento: m.vencimento,
      consultadoEm: m.consultadoEm.toISOString(),
    })),
  };
}

export async function registrarDasMei(
  db: Db,
  cliente: string,
  periodo: string,
  das: DasMei,
  usuarioId: number | null,
): Promise<void> {
  await registrarGuia(db, {
    cliente,
    tipo: "das_mei",
    periodo,
    numeroDocumento: das.numeroDocumento,
    vencimento: das.vencimento,
    pagarAte: das.pagarAte,
    valores: das.valores,
    detalhe: { composicao: das.composicao },
    origem: "painel",
    geradoPor: usuarioId,
  });
}
