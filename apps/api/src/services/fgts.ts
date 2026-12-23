/** FGTS Digital: clientes com funcionários, pedidos de emissão e guias com PDF guardado. */
import { clientes, type Db, fgtsEmissoes, guiasComPdf, listarGuias, usuarios } from "@zen/db";
import type { ClienteFgts, EmissaoFgts, FgtsDoCliente, LinhaFgts } from "@zen/shared";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";

export async function clienteFgts(db: Db, cnpj: string) {
  const [c] = await db
    .select({ cnpj: clientes.cnpj, nome: clientes.nome, temFuncionarios: clientes.temFuncionarios })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  return c ?? null;
}

async function emissoes(db: Db, cnpj?: string): Promise<(EmissaoFgts & { cliente: string })[]> {
  const linhas = await db
    .select({
      id: fgtsEmissoes.id,
      cliente: fgtsEmissoes.cliente,
      competencia: fgtsEmissoes.competencia,
      status: fgtsEmissoes.status,
      linhas: fgtsEmissoes.linhas,
      erro: fgtsEmissoes.erro,
      pedidoEm: fgtsEmissoes.pedidoEm,
      terminadoEm: fgtsEmissoes.terminadoEm,
      pedidoPor: usuarios.nome,
    })
    .from(fgtsEmissoes)
    .leftJoin(usuarios, eq(usuarios.id, fgtsEmissoes.pedidoPor))
    .where(cnpj ? eq(fgtsEmissoes.cliente, cnpj) : undefined)
    .orderBy(desc(fgtsEmissoes.pedidoEm));
  return linhas.map((l) => ({
    ...l,
    linhas: (l.linhas ?? []) as LinhaFgts[],
    pedidoEm: l.pedidoEm.toISOString(),
    terminadoEm: l.terminadoEm?.toISOString() ?? null,
  }));
}

/** Quem tem funcionários no cadastro, mais quem já teve emissão pedida. */
export async function listarFgts(db: Db): Promise<ClienteFgts[]> {
  const todas = await emissoes(db);
  const comEmissao = [...new Set(todas.map((e) => e.cliente))];
  const lista = await db
    .select({
      cnpj: clientes.cnpj,
      nome: clientes.nome,
      ativo: clientes.ativo,
      temFuncionarios: clientes.temFuncionarios,
    })
    .from(clientes)
    .where(
      comEmissao.length > 0
        ? or(eq(clientes.temFuncionarios, true), inArray(clientes.cnpj, comEmissao))
        : eq(clientes.temFuncionarios, true),
    )
    .orderBy(desc(clientes.ativo), asc(clientes.nome));
  return lista.map((c) => {
    const u = todas.find((e) => e.cliente === c.cnpj);
    return {
      ...c,
      ultimaEmissao: u ? (({ cliente: _, ...e }) => e)(u) : null,
    };
  });
}

export async function fgtsDoCliente(db: Db, cnpj: string): Promise<FgtsDoCliente | null> {
  const c = await clienteFgts(db, cnpj);
  if (!c) return null;
  const [lista, guias] = await Promise.all([
    emissoes(db, cnpj),
    listarGuias(db, { cliente: cnpj, tipo: "fgts" }),
  ]);
  const comPdf = await guiasComPdf(
    db,
    guias.map((g) => g.id),
  );
  return {
    ...c,
    emissoes: lista.map(({ cliente: _, ...e }) => e),
    guias: guias.map(({ cliente: _, ...g }) => ({ ...g, temPdf: comPdf.has(g.id) })),
  };
}

/** Há pedido do mesmo cliente e competência ainda na fila ou rodando? */
export async function emissaoEmAndamento(db: Db, cnpj: string, competencia: string) {
  const [e] = await db
    .select({ id: fgtsEmissoes.id })
    .from(fgtsEmissoes)
    .where(
      and(
        eq(fgtsEmissoes.cliente, cnpj),
        eq(fgtsEmissoes.competencia, competencia),
        sql`${fgtsEmissoes.status} in ('na_fila', 'rodando')`,
      ),
    )
    .limit(1);
  return e?.id ?? null;
}

export async function criarEmissao(
  db: Db,
  cnpj: string,
  competencia: string,
  usuarioId: number | null,
): Promise<number> {
  const [e] = await db
    .insert(fgtsEmissoes)
    .values({ cliente: cnpj, competencia, pedidoPor: usuarioId })
    .returning({ id: fgtsEmissoes.id });
  if (!e) throw new Error("Falha ao criar o pedido de emissão.");
  return e.id;
}

/** Cancela um pedido na fila ou rodando (o worker vê e fecha o navegador do robô). */
export async function cancelarEmissaoFgts(db: Db, id: number): Promise<boolean> {
  const r = await db
    .update(fgtsEmissoes)
    .set({ status: "falhou", erro: "Cancelado no painel.", terminadoEm: new Date() })
    .where(and(eq(fgtsEmissoes.id, id), inArray(fgtsEmissoes.status, ["na_fila", "rodando"])))
    .returning({ id: fgtsEmissoes.id });
  return r.length > 0;
}

export async function marcarEmissaoFalhou(db: Db, id: number, erro: string): Promise<void> {
  await db
    .update(fgtsEmissoes)
    .set({ status: "falhou", erro, terminadoEm: new Date() })
    .where(eq(fgtsEmissoes.id, id));
}
