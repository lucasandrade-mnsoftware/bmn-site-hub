/**
 * Tarefas do escritório: equipe, catálogo de serviços, atribuições, geração mensal e
 * baixa automática. As regras de prazo/recorrência vêm de @zen/shared (tarefas.ts).
 */
import {
  clienteServicos,
  clientes,
  colaboradores,
  type Db,
  servicos,
  simplesOperacoes,
  tarefas,
} from "@zen/db";
import {
  type AlteracaoTarefa,
  type Atribuicao,
  type Colaborador,
  competenciaGeraTarefa,
  type ItemChecklist,
  NOME_BAIXA,
  type PainelTarefas,
  prazoDaTarefa,
  type ResultadoGeracaoTarefas,
  SERVICOS_PADRAO,
  type ServicoCatalogo,
  somarMeses,
  type Tarefa,
} from "@zen/shared";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

// ---------------------------------------------------------------------------
// Equipe
// ---------------------------------------------------------------------------

export type DadosColaborador = Omit<Colaborador, "id" | "ativo"> & { ativo?: boolean };

export async function listarEquipe(db: Db): Promise<Colaborador[]> {
  return db
    .select({
      id: colaboradores.id,
      nome: colaboradores.nome,
      email: colaboradores.email,
      departamento: colaboradores.departamento,
      ativo: colaboradores.ativo,
    })
    .from(colaboradores)
    .orderBy(desc(colaboradores.ativo), asc(colaboradores.nome));
}

export async function criarColaborador(db: Db, d: DadosColaborador): Promise<Colaborador> {
  const [linha] = await db
    .insert(colaboradores)
    .values({ nome: d.nome.trim(), email: d.email?.trim() || null, departamento: d.departamento })
    .returning();
  if (!linha) throw new Error("Falha ao gravar o colaborador.");
  return { ...linha };
}

export async function alterarColaborador(
  db: Db,
  id: number,
  d: Partial<DadosColaborador>,
): Promise<Colaborador | null> {
  const [linha] = await db
    .update(colaboradores)
    .set({
      ...(d.nome !== undefined ? { nome: d.nome.trim() } : {}),
      ...(d.email !== undefined ? { email: d.email?.trim() || null } : {}),
      ...(d.departamento !== undefined ? { departamento: d.departamento } : {}),
      ...(d.ativo !== undefined ? { ativo: d.ativo } : {}),
    })
    .where(eq(colaboradores.id, id))
    .returning();
  return linha ? { ...linha } : null;
}

// ---------------------------------------------------------------------------
// Catálogo de serviços
// ---------------------------------------------------------------------------

export type DadosServico = Omit<ServicoCatalogo, "id" | "ativo"> & { ativo?: boolean };

const colunasServico = {
  id: servicos.id,
  codigo: servicos.codigo,
  nome: servicos.nome,
  departamento: servicos.departamento,
  recorrencia: servicos.recorrencia,
  mesesAposCompetencia: servicos.mesesAposCompetencia,
  diaPrazo: servicos.diaPrazo,
  mesCompetenciaAnual: servicos.mesCompetenciaAnual,
  checklist: servicos.checklist,
  baixaAutomatica: servicos.baixaAutomatica,
  ativo: servicos.ativo,
};

export async function listarServicos(db: Db): Promise<ServicoCatalogo[]> {
  return db
    .select(colunasServico)
    .from(servicos)
    .orderBy(desc(servicos.ativo), asc(servicos.departamento), asc(servicos.nome));
}

const limparChecklist = (itens: string[]) => itens.map((i) => i.trim()).filter(Boolean);

export async function criarServico(db: Db, d: DadosServico): Promise<ServicoCatalogo> {
  const [linha] = await db
    .insert(servicos)
    .values({
      ...d,
      codigo: d.codigo.trim().toUpperCase(),
      nome: d.nome.trim(),
      checklist: limparChecklist(d.checklist),
      mesCompetenciaAnual: d.recorrencia === "anual" ? (d.mesCompetenciaAnual ?? 12) : null,
    })
    .returning(colunasServico);
  if (!linha) throw new Error("Falha ao gravar o serviço.");
  return linha;
}

export async function alterarServico(
  db: Db,
  id: number,
  d: Partial<DadosServico>,
): Promise<ServicoCatalogo | null> {
  const [linha] = await db
    .update(servicos)
    .set({
      ...d,
      ...(d.codigo !== undefined ? { codigo: d.codigo.trim().toUpperCase() } : {}),
      ...(d.nome !== undefined ? { nome: d.nome.trim() } : {}),
      ...(d.checklist !== undefined ? { checklist: limparChecklist(d.checklist) } : {}),
    })
    .where(eq(servicos.id, id))
    .returning(colunasServico);
  return linha ?? null;
}

/** Insere os serviços do catálogo padrão que ainda não existem (pelo código). */
export async function carregarServicosPadrao(db: Db): Promise<number> {
  const inseridos = await db
    .insert(servicos)
    .values(
      SERVICOS_PADRAO.map((s) => ({
        codigo: s.codigo,
        nome: s.nome,
        departamento: s.departamento,
        recorrencia: s.recorrencia,
        mesesAposCompetencia: s.mesesAposCompetencia,
        diaPrazo: s.diaPrazo,
        mesCompetenciaAnual: s.mesCompetenciaAnual ?? null,
        checklist: s.checklist,
        baixaAutomatica: s.baixaAutomatica,
      })),
    )
    .onConflictDoNothing({ target: servicos.codigo })
    .returning({ id: servicos.id });
  return inseridos.length;
}

// ---------------------------------------------------------------------------
// Clientes e atribuições
// ---------------------------------------------------------------------------

export async function listarAtribuicoes(
  db: Db,
  filtro: { cliente?: string; servicoId?: number } = {},
): Promise<Atribuicao[]> {
  const condicoes = [
    filtro.cliente ? eq(clienteServicos.cliente, filtro.cliente) : undefined,
    filtro.servicoId ? eq(clienteServicos.servicoId, filtro.servicoId) : undefined,
  ].filter((c) => c !== undefined);
  return db
    .select({
      cliente: clienteServicos.cliente,
      clienteNome: clientes.nome,
      servicoId: clienteServicos.servicoId,
      responsavelId: clienteServicos.responsavelId,
      ativo: clienteServicos.ativo,
    })
    .from(clienteServicos)
    .leftJoin(clientes, eq(clientes.cnpj, clienteServicos.cliente))
    .where(condicoes.length > 0 ? and(...condicoes) : undefined)
    .orderBy(asc(clientes.nome), asc(clienteServicos.cliente));
}

/** Cria ou atualiza a atribuição (cliente × serviço). */
export async function salvarAtribuicao(db: Db, a: Omit<Atribuicao, "clienteNome">): Promise<void> {
  await db
    .insert(clienteServicos)
    .values(a)
    .onConflictDoUpdate({
      target: [clienteServicos.cliente, clienteServicos.servicoId],
      set: { responsavelId: a.responsavelId, ativo: a.ativo },
    });
}

// ---------------------------------------------------------------------------
// Geração das tarefas e baixa automática
// ---------------------------------------------------------------------------

/**
 * Cria as tarefas da competência para cada atribuição ativa (de cliente ativo e serviço
 * ativo) que vence nessa competência. Não duplica (cliente + serviço + competência é único) e não mexe em
 * tarefas já existentes. Depois aplica a baixa automática.
 */
export async function gerarTarefas(db: Db, competencia: string): Promise<ResultadoGeracaoTarefas> {
  const base = await db
    .select({
      cliente: clienteServicos.cliente,
      responsavelId: clienteServicos.responsavelId,
      servico: colunasServico,
    })
    .from(clienteServicos)
    .innerJoin(servicos, eq(servicos.id, clienteServicos.servicoId))
    // Sem chave estrangeira para clientes: atribuição de cliente fora do cadastro conta como ativa.
    .leftJoin(clientes, eq(clientes.cnpj, clienteServicos.cliente))
    .where(
      and(
        eq(clienteServicos.ativo, true),
        eq(servicos.ativo, true),
        sql`coalesce(${clientes.ativo}, true)`,
      ),
    );

  const novas = base
    .filter((b) => competenciaGeraTarefa(paraRegra(b.servico), competencia))
    .map((b) => ({
      cliente: b.cliente,
      servicoId: b.servico.id,
      competencia,
      prazo: prazoDaTarefa(paraRegra(b.servico), competencia),
      responsavelId: b.responsavelId,
      checklist: b.servico.checklist.map((texto): ItemChecklist => ({ texto, feito: false })),
    }));

  let criadas = 0;
  if (novas.length > 0) {
    const r = await db
      .insert(tarefas)
      .values(novas)
      .onConflictDoNothing({ target: [tarefas.cliente, tarefas.servicoId, tarefas.competencia] })
      .returning({ id: tarefas.id });
    criadas = r.length;
  }
  const baixadas = await aplicarBaixasAutomaticas(db, competencia);
  return { competencia, criadas, baixadas };
}

const paraRegra = (s: ServicoCatalogo) => ({
  recorrencia: s.recorrencia,
  mesesAposCompetencia: s.mesesAposCompetencia,
  diaPrazo: s.diaPrazo,
  mesCompetenciaAnual: s.mesCompetenciaAnual ?? undefined,
});

/**
 * Conclui as tarefas abertas da competência cuja baixa automática já aconteceu na Receita
 * (dados do sync:simples). Devolve quantas foram concluídas.
 */
export async function aplicarBaixasAutomaticas(db: Db, competencia: string): Promise<number> {
  const abertas = await db
    .select({ id: tarefas.id, cliente: tarefas.cliente, baixa: servicos.baixaAutomatica })
    .from(tarefas)
    .innerJoin(servicos, eq(servicos.id, tarefas.servicoId))
    .where(
      and(
        eq(tarefas.competencia, competencia),
        inArray(tarefas.status, ["pendente", "em_andamento"]),
        sql`${servicos.baixaAutomatica} is not null`,
      ),
    );
  if (abertas.length === 0) return 0;

  const ops = await db
    .select({
      cliente: simplesOperacoes.cliente,
      declaracao: simplesOperacoes.declaracao,
      dasPago: simplesOperacoes.dasPago,
      data: simplesOperacoes.data,
    })
    .from(simplesOperacoes)
    .where(
      and(
        eq(simplesOperacoes.periodo, competencia),
        inArray(simplesOperacoes.cliente, [...new Set(abertas.map((a) => a.cliente))]),
      ),
    );

  let baixadas = 0;
  for (const t of abertas) {
    const doCliente = ops.filter((o) => o.cliente === t.cliente);
    const prova =
      t.baixa === "pgdas_declarado"
        ? doCliente.filter((o) => o.declaracao)
        : t.baixa === "das_pago"
          ? doCliente.filter((o) => !o.declaracao && o.dasPago)
          : [];
    if (prova.length === 0 || !t.baixa) continue;
    // Data da prova mais antiga: a primeira declaração / o primeiro DAS pago do mês.
    const quando = prova.reduce((m, o) => (o.data < m ? o.data : m), prova[0]?.data ?? new Date());
    await db
      .update(tarefas)
      .set({
        status: "concluida",
        concluidaEm: quando,
        concluidaPor: `Automática: ${NOME_BAIXA[t.baixa]}`,
        atualizadoEm: sql`now()`,
      })
      .where(and(eq(tarefas.id, t.id), inArray(tarefas.status, ["pendente", "em_andamento"])));
    baixadas++;
  }
  return baixadas;
}

// ---------------------------------------------------------------------------
// Painel e alteração
// ---------------------------------------------------------------------------

const MES_RECIFE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Recife",
  year: "numeric",
  month: "2-digit",
});

/** Sem competência pedida: a mais recente com tarefas; sem nenhuma, o mês anterior. */
export async function painelTarefas(db: Db, competencia?: string): Promise<PainelTarefas> {
  const lista = await db
    .selectDistinct({ competencia: tarefas.competencia })
    .from(tarefas)
    .orderBy(desc(tarefas.competencia));
  const competencias = lista.map((l) => l.competencia);
  const alvo =
    competencia ?? competencias[0] ?? somarMeses(MES_RECIFE.format(new Date()).slice(0, 7), -1);

  const linhas = await db
    .select({
      id: tarefas.id,
      cliente: tarefas.cliente,
      clienteNome: clientes.nome,
      servicoId: tarefas.servicoId,
      servicoNome: servicos.nome,
      departamento: servicos.departamento,
      competencia: tarefas.competencia,
      prazo: tarefas.prazo,
      responsavelId: tarefas.responsavelId,
      responsavelNome: colaboradores.nome,
      status: tarefas.status,
      checklist: tarefas.checklist,
      observacao: tarefas.observacao,
      concluidaEm: tarefas.concluidaEm,
      concluidaPor: tarefas.concluidaPor,
      baixaAutomatica: servicos.baixaAutomatica,
    })
    .from(tarefas)
    .innerJoin(servicos, eq(servicos.id, tarefas.servicoId))
    .leftJoin(colaboradores, eq(colaboradores.id, tarefas.responsavelId))
    .leftJoin(clientes, eq(clientes.cnpj, tarefas.cliente))
    .where(eq(tarefas.competencia, alvo))
    .orderBy(asc(tarefas.prazo), asc(clientes.nome), asc(servicos.nome));

  return {
    competencia: alvo,
    competencias,
    tarefas: linhas.map(
      (l): Tarefa => ({
        ...l,
        checklist: lerChecklist(l.checklist),
        concluidaEm: l.concluidaEm?.toISOString() ?? null,
      }),
    ),
  };
}

/** jsonb guardado → lista de itens; ignora o que não reconhecer. */
export function lerChecklist(valor: unknown): ItemChecklist[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((i) =>
    i && typeof i === "object" && typeof (i as ItemChecklist).texto === "string"
      ? [{ texto: (i as ItemChecklist).texto, feito: (i as ItemChecklist).feito === true }]
      : [],
  );
}

/** Altera uma tarefa. Concluir grava quando e quem; reabrir limpa os dois. */
export async function alterarTarefa(db: Db, id: number, a: AlteracaoTarefa): Promise<boolean> {
  const conclusao =
    a.status === undefined
      ? {}
      : a.status === "concluida"
        ? { concluidaEm: new Date(), concluidaPor: a.autor?.trim() || "Manual" }
        : { concluidaEm: null, concluidaPor: null };
  const r = await db
    .update(tarefas)
    .set({
      ...(a.status !== undefined ? { status: a.status } : {}),
      ...(a.responsavelId !== undefined ? { responsavelId: a.responsavelId } : {}),
      ...(a.checklist !== undefined ? { checklist: a.checklist } : {}),
      ...(a.observacao !== undefined ? { observacao: a.observacao?.trim() || null } : {}),
      ...conclusao,
      atualizadoEm: sql`now()`,
    })
    .where(eq(tarefas.id, id))
    .returning({ id: tarefas.id });
  return r.length > 0;
}
