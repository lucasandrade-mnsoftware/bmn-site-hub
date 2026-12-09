/**
 * Regras das tarefas do escritório (serviços e obrigações por cliente e competência).
 * Funções puras: o banco e a API usam as mesmas regras, e o painel também.
 */

export const DEPARTAMENTOS = ["fiscal", "pessoal", "contabil", "societario", "outro"] as const;
export type Departamento = (typeof DEPARTAMENTOS)[number];

export const NOME_DEPARTAMENTO: Record<Departamento, string> = {
  fiscal: "Fiscal",
  pessoal: "Pessoal",
  contabil: "Contábil",
  societario: "Societário",
  outro: "Outro",
};

export const RECORRENCIAS = ["mensal", "trimestral", "anual"] as const;
export type Recorrencia = (typeof RECORRENCIAS)[number];

export const STATUS_TAREFA = ["pendente", "em_andamento", "concluida", "dispensada"] as const;
export type StatusTarefa = (typeof STATUS_TAREFA)[number];

/**
 * Baixa automática: de onde o sistema descobre sozinho que a tarefa foi feita.
 * - pgdas_declarado: há declaração do PGDAS-D do mês (sync:simples);
 * - das_pago: há DAS do mês com pagamento (sync:simples).
 */
export const BAIXAS_AUTOMATICAS = ["pgdas_declarado", "das_pago"] as const;
export type BaixaAutomatica = (typeof BAIXAS_AUTOMATICAS)[number];

export const NOME_BAIXA: Record<BaixaAutomatica, string> = {
  pgdas_declarado: "PGDAS-D declarado (Receita)",
  das_pago: "DAS do Simples pago (Receita)",
};

/** O que é preciso saber do serviço para calcular prazo e recorrência. */
export type RegraPrazo = {
  recorrencia: Recorrencia;
  /** Quantos meses depois da competência vence (0 = no próprio mês). */
  mesesAposCompetencia: number;
  /** Dia do vencimento (1 a 31; dia maior que o mês = último dia do mês). */
  diaPrazo: number;
  /** Só anual: mês da competência que gera a tarefa (ex.: 12 = ano-calendário). */
  mesCompetenciaAnual?: number;
};

const ehMes = (mes: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);

/** "2026-11" + 2 → "2027-01". */
export function somarMeses(mes: string, n: number): string {
  if (!ehMes(mes)) throw new Error(`Competência inválida: ${mes}`);
  const total = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

const diasNoMes = (mes: string) =>
  new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();

/**
 * A competência gera tarefa deste serviço? Mensal: sempre; trimestral: só no último mês
 * do trimestre (03, 06, 09, 12); anual: só no mês configurado (padrão 12).
 */
export function competenciaGeraTarefa(regra: RegraPrazo, competencia: string): boolean {
  if (!ehMes(competencia)) throw new Error(`Competência inválida: ${competencia}`);
  const mes = Number(competencia.slice(5, 7));
  if (regra.recorrencia === "mensal") return true;
  if (regra.recorrencia === "trimestral") return mes % 3 === 0;
  return mes === (regra.mesCompetenciaAnual ?? 12);
}

/**
 * Prazo da tarefa (AAAA-MM-DD). Não antecipa nem adia por fim de semana ou feriado:
 * serve para organizar a agenda; o prazo legal exato continua sendo responsabilidade
 * de quem cadastra o serviço.
 */
export function prazoDaTarefa(regra: RegraPrazo, competencia: string): string {
  const mes = somarMeses(competencia, regra.mesesAposCompetencia);
  const dia = Math.min(Math.max(1, Math.trunc(regra.diaPrazo)), diasNoMes(mes));
  return `${mes}-${String(dia).padStart(2, "0")}`;
}

export type SituacaoPrazo =
  | "concluida"
  | "dispensada"
  | "atrasada"
  | "vence-hoje"
  | "proxima"
  | "no-prazo";

/** Dias de antecedência para "próxima do prazo". */
export const DIAS_ALERTA_TAREFA = 3;

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/** Situação da tarefa em relação ao prazo. `hoje` em AAAA-MM-DD (Recife). */
export function situacaoPrazo(
  tarefa: { status: StatusTarefa; prazo: string },
  hoje: string,
): SituacaoPrazo {
  if (tarefa.status === "concluida") return "concluida";
  if (tarefa.status === "dispensada") return "dispensada";
  const faltam = diasEntre(hoje, tarefa.prazo);
  if (faltam < 0) return "atrasada";
  if (faltam === 0) return "vence-hoje";
  if (faltam <= DIAS_ALERTA_TAREFA) return "proxima";
  return "no-prazo";
}

/** Serviço sugerido no catálogo inicial. Os prazos são os gerais: confira e ajuste. */
export type ServicoPadrao = RegraPrazo & {
  codigo: string;
  nome: string;
  departamento: Departamento;
  checklist: string[];
  baixaAutomatica: BaixaAutomatica | null;
};

export const SERVICOS_PADRAO: ServicoPadrao[] = [
  {
    codigo: "PGDASD",
    nome: "PGDAS-D (declaração do Simples)",
    departamento: "fiscal",
    recorrencia: "mensal",
    mesesAposCompetencia: 1,
    diaPrazo: 20,
    checklist: [
      "Conferir notas de saída do mês",
      "Apurar receita por atividade",
      "Transmitir a declaração",
    ],
    baixaAutomatica: "pgdas_declarado",
  },
  {
    codigo: "DAS_SIMPLES",
    nome: "DAS do Simples (guia paga)",
    departamento: "fiscal",
    recorrencia: "mensal",
    mesesAposCompetencia: 1,
    diaPrazo: 20,
    checklist: ["Gerar o DAS", "Enviar ao cliente", "Confirmar pagamento"],
    baixaAutomatica: "das_pago",
  },
  {
    codigo: "ESOCIAL_FOLHA",
    nome: "eSocial: fechamento da folha",
    departamento: "pessoal",
    recorrencia: "mensal",
    mesesAposCompetencia: 1,
    diaPrazo: 15,
    checklist: ["Lançar eventos do mês", "Enviar S-1200/S-1210", "Fechar (S-1299)"],
    baixaAutomatica: null,
  },
  {
    codigo: "DCTFWEB",
    nome: "DCTFWeb",
    departamento: "pessoal",
    recorrencia: "mensal",
    mesesAposCompetencia: 1,
    diaPrazo: 15,
    checklist: ["Conferir débitos vindos do eSocial/Reinf", "Transmitir", "Enviar DARF ao cliente"],
    baixaAutomatica: null,
  },
  {
    codigo: "FGTS_DIGITAL",
    nome: "FGTS Digital (guia)",
    departamento: "pessoal",
    recorrencia: "mensal",
    mesesAposCompetencia: 1,
    diaPrazo: 20,
    checklist: ["Emitir a guia no FGTS Digital", "Enviar ao cliente"],
    baixaAutomatica: null,
  },
  {
    codigo: "EFD_REINF",
    nome: "EFD-Reinf",
    departamento: "fiscal",
    recorrencia: "mensal",
    mesesAposCompetencia: 1,
    diaPrazo: 15,
    checklist: ["Lançar retenções e serviços tomados", "Transmitir e fechar"],
    baixaAutomatica: null,
  },
  {
    codigo: "DESTDA",
    nome: "DeSTDA",
    departamento: "fiscal",
    recorrencia: "mensal",
    mesesAposCompetencia: 1,
    diaPrazo: 28,
    checklist: ["Apurar ICMS ST/DIFAL", "Transmitir"],
    baixaAutomatica: null,
  },
  {
    codigo: "DEFIS",
    nome: "DEFIS (anual do Simples)",
    departamento: "fiscal",
    recorrencia: "anual",
    mesCompetenciaAnual: 12,
    mesesAposCompetencia: 3,
    diaPrazo: 31,
    checklist: ["Reunir informações socioeconômicas", "Transmitir"],
    baixaAutomatica: null,
  },
  {
    codigo: "DASN_SIMEI",
    nome: "DASN-SIMEI (anual do MEI)",
    departamento: "fiscal",
    recorrencia: "anual",
    mesCompetenciaAnual: 12,
    mesesAposCompetencia: 5,
    diaPrazo: 31,
    checklist: ["Somar o faturamento do ano", "Transmitir"],
    baixaAutomatica: null,
  },
];
