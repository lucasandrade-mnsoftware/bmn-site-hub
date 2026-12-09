import { clientes, type Db, simplesConsultas, simplesOperacoes } from "@zen/db";
import {
  type ClienteIntegra,
  calcularPgdas,
  consultarExtratoDas,
  consultarUltimaDeclaracaoPgdas,
  gerarDasPgdas,
} from "@zen/dfe-client";
import {
  type CalculoSimples,
  type MesSimples,
  nomeTributoSimples,
  type OperacaoSimples,
  type PedidoCalculoSimples,
  receitasPorMercado,
  resumirMesSimples,
  type SimplesDoCliente,
  type SimplesResumo,
} from "@zen/shared";
import { and, desc, eq, inArray, like } from "drizzle-orm";

type LinhaOperacao = typeof simplesOperacoes.$inferSelect;

function paraOperacao(l: LinhaOperacao): OperacaoSimples {
  return {
    tipo: l.tipo,
    declaracao: l.declaracao,
    numero: l.numero,
    data: l.data.toISOString(),
    malha: l.malha,
    dasPago: l.dasPago,
  };
}

/** Operações agrupadas por período, períodos mais recentes primeiro. */
function porPeriodo(linhas: LinhaOperacao[]): { mes: MesSimples; operacoes: OperacaoSimples[] }[] {
  const grupos = new Map<string, OperacaoSimples[]>();
  for (const l of linhas) {
    const lista = grupos.get(l.periodo) ?? [];
    lista.push(paraOperacao(l));
    grupos.set(l.periodo, lista);
  }
  return [...grupos.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([periodo, operacoes]) => ({
      mes: resumirMesSimples(periodo, operacoes),
      operacoes: operacoes.sort((a, b) => (a.data ?? "").localeCompare(b.data ?? "")),
    }));
}

/** Anos já consultados (de todos os clientes), mais recentes primeiro. */
export async function anosSincronizados(db: Db, cliente?: string): Promise<number[]> {
  const linhas = await db
    .selectDistinct({ ano: simplesConsultas.ano })
    .from(simplesConsultas)
    .where(cliente ? eq(simplesConsultas.cliente, cliente) : undefined)
    .orderBy(desc(simplesConsultas.ano));
  return linhas.map((l) => l.ano);
}

/** Quadro do ano: um item por cliente consultado nesse ano, com os meses que têm operação. */
export async function listarSimples(db: Db, ano: number): Promise<SimplesResumo[]> {
  const consultados = await db
    .select({
      cliente: simplesConsultas.cliente,
      clienteNome: clientes.nome,
      sincronizadoEm: simplesConsultas.sincronizadoEm,
    })
    .from(simplesConsultas)
    .leftJoin(clientes, eq(clientes.cnpj, simplesConsultas.cliente))
    .where(eq(simplesConsultas.ano, ano));
  if (consultados.length === 0) return [];

  const linhas = await db
    .select()
    .from(simplesOperacoes)
    .where(
      and(
        inArray(
          simplesOperacoes.cliente,
          consultados.map((c) => c.cliente),
        ),
        like(simplesOperacoes.periodo, `${ano}-%`),
      ),
    );

  return consultados
    .map((c) => ({
      cliente: c.cliente,
      clienteNome: c.clienteNome,
      ano,
      meses: porPeriodo(linhas.filter((l) => l.cliente === c.cliente))
        .map((p) => p.mes)
        .sort((a, b) => a.periodo.localeCompare(b.periodo)),
      sincronizadoEm: c.sincronizadoEm.toISOString(),
    }))
    .sort((a, b) => (a.clienteNome ?? a.cliente).localeCompare(b.clienteNome ?? b.cliente));
}

/** Detalhe de um cliente num ano (padrão: o ano mais recente consultado). Null se nunca consultado. */
export async function simplesDoCliente(
  db: Db,
  cliente: string,
  ano?: number,
): Promise<SimplesDoCliente | null> {
  const anos = await anosSincronizados(db, cliente);
  const alvo = ano ?? anos[0];
  if (alvo === undefined || !anos.includes(alvo)) return null;

  const [consulta] = await db
    .select({ sincronizadoEm: simplesConsultas.sincronizadoEm, clienteNome: clientes.nome })
    .from(simplesConsultas)
    .leftJoin(clientes, eq(clientes.cnpj, simplesConsultas.cliente))
    .where(and(eq(simplesConsultas.cliente, cliente), eq(simplesConsultas.ano, alvo)));
  const linhas = await db
    .select()
    .from(simplesOperacoes)
    .where(and(eq(simplesOperacoes.cliente, cliente), like(simplesOperacoes.periodo, `${alvo}-%`)));

  return {
    cliente,
    clienteNome: consulta?.clienteNome ?? null,
    ano: alvo,
    anosSincronizados: anos,
    sincronizadoEm: consulta?.sincronizadoEm.toISOString() ?? new Date(0).toISOString(),
    periodos: porPeriodo(linhas),
  };
}

// ---------------------------------------------------------------------------
// Conferências no banco antes de gastar uma chamada (cobrada) ao Integra
// ---------------------------------------------------------------------------

/** O cliente já foi consultado pelo sync em algum ano? */
export async function clienteConhecido(db: Db, cliente: string): Promise<boolean> {
  return (await anosSincronizados(db, cliente)).length > 0;
}

/** Há declaração do cliente nesse mês (AAAA-MM) no banco? */
export async function temDeclaracao(db: Db, cliente: string, periodo: string): Promise<boolean> {
  const linhas = await db
    .select({ numero: simplesOperacoes.numero })
    .from(simplesOperacoes)
    .where(
      and(
        eq(simplesOperacoes.cliente, cliente),
        eq(simplesOperacoes.periodo, periodo),
        eq(simplesOperacoes.declaracao, true),
      ),
    )
    .limit(1);
  return linhas.length > 0;
}

/** O DAS é deste cliente (está no banco)? */
export async function dasDoCliente(db: Db, cliente: string, numeroDas: string): Promise<boolean> {
  const linhas = await db
    .select({ numero: simplesOperacoes.numero })
    .from(simplesOperacoes)
    .where(
      and(
        eq(simplesOperacoes.cliente, cliente),
        eq(simplesOperacoes.declaracao, false),
        eq(simplesOperacoes.numero, numeroDas),
      ),
    )
    .limit(1);
  return linhas.length > 0;
}

// ---------------------------------------------------------------------------
// Chamadas ao Integra (cobradas)
// ---------------------------------------------------------------------------

export async function gerarDas(
  integra: ClienteIntegra,
  cliente: string,
  periodo: string,
  dataConsolidacao?: string,
): Promise<{ pdf: Buffer } | { avisos: string[] }> {
  const r = await gerarDasPgdas(integra, cliente, periodo, dataConsolidacao);
  return r.das ? { pdf: r.das.pdf } : { avisos: r.avisos.map((a) => a.texto) };
}

export async function extratoDas(
  integra: ClienteIntegra,
  cliente: string,
  numeroDas: string,
): Promise<{ pdf: Buffer } | { avisos: string[] }> {
  const r = await consultarExtratoDas(integra, cliente, numeroDas);
  return r.pdf ? { pdf: r.pdf } : { avisos: r.avisos.map((a) => a.texto) };
}

export async function documentoDaDeclaracao(
  integra: ClienteIntegra,
  cliente: string,
  periodo: string,
  documento: "declaracao" | "recibo",
): Promise<{ pdf: Buffer; numero: string } | { avisos: string[] }> {
  const r = await consultarUltimaDeclaracaoPgdas(integra, cliente, periodo);
  if (!r.resultado) return { avisos: r.avisos.map((a) => a.texto) };
  return { pdf: r.resultado[documento], numero: r.resultado.numeroDeclaracao };
}

/** Simulação: a declaração NÃO é transmitida (ClienteIntegra.simular recusa o contrário). */
export async function calcular(
  integra: ClienteIntegra,
  cliente: string,
  pedido: PedidoCalculoSimples,
): Promise<CalculoSimples> {
  const todas = pedido.estabelecimentos.flatMap((e) => e.atividades);
  const { interna, externa } = receitasPorMercado(todas);
  const r = await calcularPgdas(integra, cliente, {
    mes: pedido.periodo,
    tipoDeclaracao: pedido.tipoDeclaracao,
    receitaInterna: interna,
    receitaExterna: externa,
    estabelecimentos: pedido.estabelecimentos,
    folhasSalario: pedido.folhasSalario?.map((f) => ({ mes: f.periodo, valor: f.valor })),
  });

  const avisos = r.avisos.map((a) => a.texto);
  if (r.idDeclaracaoInesperado && integra.ambiente !== "trial") {
    // Não deveria acontecer: a trava manda indicadorTransmissao=false. Avisa em destaque.
    avisos.unshift(
      `ATENÇÃO: a Receita devolveu a declaração nº ${r.idDeclaracaoInesperado}, o que indica ` +
        "uma transmissão. Confira no PGDAS-D e avise o responsável pelo sistema.",
    );
  }
  const centavos = r.valores.reduce((t, v) => t + Math.round(v.valor * 100), 0);
  return {
    periodo: pedido.periodo,
    valores: r.valores.map((v) => ({
      codigoTributo: v.codigoTributo,
      tributo: nomeTributoSimples(v.codigoTributo),
      valor: v.valor,
    })),
    total: centavos / 100,
    avisos,
  };
}
