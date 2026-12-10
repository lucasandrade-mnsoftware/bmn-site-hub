/** Guias do MEI: clientes de regime MEI e os DAS-MEI já gerados (tabela `guias`). */
import { clientes, type Db, dividasMei, listarGuias, registrarGuia } from "@zen/db";
import type { DasMei } from "@zen/dfe-client";
import type { ClienteMei, MeiDoCliente } from "@zen/shared";
import { asc, desc, eq } from "drizzle-orm";

export async function clienteMei(db: Db, cnpj: string) {
  const [c] = await db
    .select({ cnpj: clientes.cnpj, nome: clientes.nome, regime: clientes.regimeTributario })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  return c ?? null;
}

export async function listarMei(db: Db): Promise<ClienteMei[]> {
  const [lista, todas] = await Promise.all([
    db
      .select({ cnpj: clientes.cnpj, nome: clientes.nome, ativo: clientes.ativo })
      .from(clientes)
      .where(eq(clientes.regimeTributario, "mei"))
      .orderBy(desc(clientes.ativo), asc(clientes.nome)),
    listarGuias(db, { tipo: "das_mei" }),
  ]);
  return lista.map((c) => {
    const u = todas.find((g) => g.cliente === c.cnpj);
    return {
      ...c,
      ultimoDas: u
        ? { periodo: u.periodo, total: u.total, vencimento: u.vencimento, geradoEm: u.geradoEm }
        : null,
    };
  });
}

export async function meiDoCliente(db: Db, cnpj: string): Promise<MeiDoCliente | null> {
  const c = await clienteMei(db, cnpj);
  if (!c) return null;
  const [lista, dividas] = await Promise.all([
    listarGuias(db, { cliente: cnpj, tipo: "das_mei" }),
    db
      .select()
      .from(dividasMei)
      .where(eq(dividasMei.cliente, cnpj))
      .orderBy(desc(dividasMei.periodo), asc(dividasMei.tributo)),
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
