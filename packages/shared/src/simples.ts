/**
 * Tabelas do PGDAS-D (Simples Nacional) usadas pelo Integra Contador.
 * Fonte: "Dados de domínio" do PGDAS-D na documentação do Integra Contador (SERPRO),
 * página de 25/02/2026, consultada em 19/11/2026.
 */
import type { MesSimples } from "./contratos.ts";
import { proximoDiaUtil } from "./feriados.ts";

/** Códigos de tributo do PGDAS-D. */
export const TRIBUTOS_SIMPLES: Record<number, string> = {
  1001: "IRPJ",
  1002: "CSLL",
  1004: "COFINS",
  1005: "PIS",
  1006: "INSS/CPP",
  1007: "ICMS",
  1008: "IPI",
  1010: "ISS",
};

export const nomeTributoSimples = (codigo: number) =>
  TRIBUTOS_SIMPLES[codigo] ?? `Tributo ${codigo}`;

export type AtividadeSimples = { id: number; descricao: string };
export type GrupoAtividadesSimples = { grupo: string; atividades: AtividadeSimples[] };

/** Atividades (idAtividade) agrupadas como no PGDAS-D. */
export const ATIVIDADES_SIMPLES: GrupoAtividadesSimples[] = [
  {
    grupo: "Revenda de mercadorias, exceto para o exterior",
    atividades: [
      {
        id: 1,
        descricao: "Sem substituição tributária / monofásica / antecipação com encerramento",
      },
      {
        id: 2,
        descricao: "Com substituição tributária / monofásica / antecipação com encerramento",
      },
    ],
  },
  {
    grupo: "Revenda de mercadorias para o exterior",
    atividades: [{ id: 3, descricao: "Revenda de mercadorias para o exterior" }],
  },
  {
    grupo: "Venda de mercadorias industrializadas pelo contribuinte, exceto para o exterior",
    atividades: [
      {
        id: 4,
        descricao: "Sem substituição tributária / monofásica / antecipação com encerramento",
      },
      {
        id: 5,
        descricao: "Com substituição tributária / monofásica / antecipação com encerramento",
      },
    ],
  },
  {
    grupo: "Venda de mercadorias industrializadas para o exterior",
    atividades: [{ id: 6, descricao: "Venda de industrializados para o exterior" }],
  },
  {
    grupo: "Locação de bens móveis",
    atividades: [
      { id: 7, descricao: "Locação de bens móveis, exceto para o exterior" },
      { id: 8, descricao: "Locação de bens móveis para o exterior" },
    ],
  },
  {
    grupo: "Prestação de serviços, exceto para o exterior",
    atividades: [
      { id: 9, descricao: "Escritório contábil com ISS em valor fixo no Município" },
      { id: 10, descricao: "Fator “r”, sem retenção de ISS, ISS devido a outro Município" },
      { id: 11, descricao: "Fator “r”, sem retenção de ISS, ISS devido ao próprio Município" },
      { id: 12, descricao: "Fator “r”, com retenção/substituição de ISS" },
      { id: 13, descricao: "Anexo III sem fator “r”, sem retenção, ISS a outro Município" },
      { id: 14, descricao: "Anexo III sem fator “r”, sem retenção, ISS ao próprio Município" },
      { id: 15, descricao: "Anexo III sem fator “r”, com retenção/substituição de ISS" },
      { id: 16, descricao: "Anexo IV, sem retenção de ISS, ISS devido a outro Município" },
      { id: 17, descricao: "Anexo IV, sem retenção de ISS, ISS devido ao próprio Município" },
      { id: 18, descricao: "Anexo IV, com retenção/substituição de ISS" },
    ],
  },
  {
    grupo: "Construção civil (subitens 7.02 e 7.05 da LC 116), exceto para o exterior",
    atividades: [
      { id: 19, descricao: "Anexo III, sem retenção de ISS, ISS devido a outro Município" },
      { id: 20, descricao: "Anexo III, sem retenção de ISS, ISS devido ao próprio Município" },
      { id: 21, descricao: "Anexo III, com retenção/substituição de ISS" },
      { id: 22, descricao: "Anexo IV, sem retenção de ISS, ISS devido a outro Município" },
      { id: 23, descricao: "Anexo IV, sem retenção de ISS, ISS devido ao próprio Município" },
      { id: 24, descricao: "Anexo IV, com retenção/substituição de ISS" },
    ],
  },
  {
    grupo: "Transporte coletivo municipal de passageiros",
    atividades: [
      { id: 25, descricao: "Sem retenção de ISS, ISS devido a outro Município" },
      { id: 26, descricao: "Sem retenção de ISS, ISS devido ao próprio Município" },
      { id: 27, descricao: "Com retenção/substituição de ISS" },
    ],
  },
  {
    grupo: "Prestação de serviços para o exterior",
    atividades: [
      { id: 28, descricao: "Escritório contábil com ISS em valor fixo no Município" },
      { id: 29, descricao: "Sujeitos ao fator “r”" },
      { id: 30, descricao: "Não sujeitos ao fator “r”, Anexo III" },
      { id: 31, descricao: "Sujeitos ao Anexo IV" },
      { id: 32, descricao: "Construção civil (7.02 e 7.05), Anexo III" },
      { id: 33, descricao: "Construção civil (7.02 e 7.05), Anexo IV" },
    ],
  },
  {
    grupo: "Comunicação e transporte intermunicipal/interestadual, exceto para o exterior",
    atividades: [
      { id: 34, descricao: "Transporte sem substituição tributária de ICMS" },
      { id: 35, descricao: "Transporte com substituição tributária de ICMS" },
      { id: 36, descricao: "Comunicação sem substituição tributária de ICMS" },
      { id: 37, descricao: "Comunicação com substituição tributária de ICMS" },
    ],
  },
  {
    grupo: "Comunicação e transporte intermunicipal/interestadual para o exterior",
    atividades: [
      { id: 38, descricao: "Transporte" },
      { id: 39, descricao: "Comunicação" },
    ],
  },
  {
    grupo: "Incidência simultânea de IPI e ISS",
    atividades: [
      { id: 40, descricao: "Sem retenção de ISS, ISS devido a outro Município" },
      { id: 41, descricao: "Sem retenção de ISS, ISS devido ao próprio Município" },
      { id: 42, descricao: "Com retenção/substituição de ISS" },
      { id: 43, descricao: "Para o exterior" },
    ],
  },
];

const IDS_ATIVIDADE = new Set(ATIVIDADES_SIMPLES.flatMap((g) => g.atividades.map((a) => a.id)));

export const ehAtividadeSimples = (id: number) => IDS_ATIVIDADE.has(id);

/** Atividades "para o exterior": a receita delas é de mercado externo. */
const ATIVIDADES_EXTERIOR = new Set([3, 6, 8, 28, 29, 30, 31, 32, 33, 38, 39, 43]);

export const atividadeParaExterior = (id: number) => ATIVIDADES_EXTERIOR.has(id);

/** Receitas do mês (interna e externa) a partir dos valores por atividade, em centavos exatos. */
export function receitasPorMercado(atividades: { idAtividade: number; valor: number }[]): {
  interna: number;
  externa: number;
} {
  let interna = 0;
  let externa = 0;
  for (const a of atividades) {
    const centavos = Math.round(a.valor * 100);
    if (atividadeParaExterior(a.idAtividade)) externa += centavos;
    else interna += centavos;
  }
  return { interna: interna / 100, externa: externa / 100 };
}

/**
 * Tipos de operação que o PGDAS-D lista por período ("Original", "Retificadora",
 * "Geração de DAS", "DAS Avulso", "DAS Medida Judicial", "DAS Cobrança").
 */
export const ehOperacaoDeDeclaracao = (tipo: string) => /^(original|retificadora)$/i.test(tipo);

/** Situação do mês a partir das operações (declarações e DAS) do período. */
export function resumirMesSimples(
  periodo: string,
  operacoes: {
    declaracao: boolean;
    tipo: string;
    data: string | null;
    malha: string | null;
    dasPago: boolean | null;
  }[],
): MesSimples {
  const declaracoes = operacoes.filter((o) => o.declaracao);
  // A malha que vale é a da declaração mais recente.
  const ultima = declaracoes.reduce<(typeof declaracoes)[number] | null>(
    (maior, o) => (!maior || (o.data ?? "") > (maior.data ?? "") ? o : maior),
    null,
  );
  return {
    periodo,
    declarada: declaracoes.length > 0,
    retificada: declaracoes.some((o) => /^retificadora$/i.test(o.tipo)),
    malha: ultima?.malha ?? null,
    dasEmitidos: operacoes.filter((o) => !o.declaracao).length,
    pago: operacoes.some((o) => !o.declaracao && o.dasPago === true),
  };
}

export type EstadoMesSimples =
  | "pago"
  | "parcelado"
  | "sem-valor"
  | "sem-pagamento"
  | "malha"
  | "atrasada"
  | "a-declarar"
  | "futuro";

/**
 * Prazo do PGDAS-D/DAS (AAAA-MM-DD): dia 20 do mês seguinte ao período; sem expediente
 * bancário nesse dia, vai para o próximo dia útil (Manual do PGMEI, Receita Federal).
 * Considera fim de semana e feriados nacionais (`feriados.ts`), não os municipais.
 * Usamos o mesmo prazo para a declaração e o pagamento.
 */
export function prazoDeclaracaoSimples(periodo: string): string {
  const ano = Number(periodo.slice(0, 4));
  const mes = Number(periodo.slice(5, 7));
  const [a, m] = mes === 12 ? [ano + 1, 1] : [ano, mes + 1];
  return proximoDiaUtil(`${a}-${String(m).padStart(2, "0")}-20`);
}

/**
 * Estado do mês no quadro. `hoje` é AAAA-MM-DD (em Recife).
 * - malha: declaração mais recente retida/intimada/rejeitada (liberada não conta);
 * - pago / sem-pagamento: declarado, com ou sem DAS pago (mês sem imposto devido
 *   também aparece como sem-pagamento, porque não gera DAS);
 * - atrasada / a-declarar: sem declaração, depois / antes do prazo;
 * - futuro: o mês ainda não terminou.
 */
export function estadoMesSimples(
  mes: MesSimples | undefined,
  periodo: string,
  hoje: string,
): EstadoMesSimples {
  if (mes?.malha && !/^liberada/i.test(mes.malha.trim())) return "malha";
  if (mes?.declarada) {
    if (mes.pago) return "pago";
    if (mes.parcelado) return "parcelado";
    return mes.semValorDevido ? "sem-valor" : "sem-pagamento";
  }
  if (periodo >= hoje.slice(0, 7)) return "futuro";
  return hoje > prazoDeclaracaoSimples(periodo) ? "atrasada" : "a-declarar";
}

/**
 * Limites do Simples Nacional sobre a receita bruta do ano-calendário (RBA), pela LC
 * 123/2006 com a redação da LC 155/2016 (valores vigentes desde 2018):
 * - art. 3º, II: limite de R$ 4,8 milhões para ficar no Simples (EPP);
 * - arts. 19 e 20: sublimite de R$ 3,6 milhões para ICMS e ISS; acima dele, esses dois
 *   passam a ser recolhidos fora do DAS.
 * Empresa em início de atividade tem limites proporcionais aos meses: não tratado aqui.
 */
export const SUBLIMITE_SIMPLES = 3_600_000;
export const LIMITE_SIMPLES = 4_800_000;

/** Situação de pagamento de um mês, para o resumo do cliente (cards e rosca). */
export type SituacaoPagamentoSimples =
  | "pago"
  | "pendente"
  | "das-vencido"
  | "sem-declaracao"
  | "malha";

/**
 * Agrupa o estado do mês, separando problema de pagamento de problema de declaração:
 * - pago: declarado e com DAS pago;
 * - pendente: ainda dentro do prazo (declarado sem pagar, ou a declarar);
 * - das-vencido: declarado, prazo vencido e sem DAS pago (inclui mês sem imposto devido,
 *   que não gera DAS, e DAS pago dentro de parcelamento, que o PGDAS-D não marca);
 * - sem-declaracao: prazo vencido sem declaração;
 * - malha: declaração retida em malha.
 * Mês futuro não entra (null).
 */
export function situacaoPagamentoSimples(
  estado: EstadoMesSimples,
  periodo: string,
  hoje: string,
): SituacaoPagamentoSimples | null {
  switch (estado) {
    case "pago":
    case "parcelado":
    case "sem-valor":
      return "pago";
    case "malha":
      return "malha";
    case "atrasada":
      return "sem-declaracao";
    case "a-declarar":
      return "pendente";
    case "sem-pagamento":
      return hoje > prazoDeclaracaoSimples(periodo) ? "das-vencido" : "pendente";
    case "futuro":
      return null;
  }
}

/** Mês anterior a AAAA-MM. */
export function mesAnteriorSimples(mes: string): string {
  const n = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 2;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
}

/**
 * Próximo vencimento do PGDAS-D/DAS a partir de hoje (AAAA-MM-DD): o do mês passado se
 * o prazo dele (dia 20 ou o dia útil seguinte) ainda não passou; senão, o do mês atual.
 */
export function proximoVencimentoSimples(hoje: string): { periodo: string; vencimento: string } {
  const anterior = mesAnteriorSimples(hoje.slice(0, 7));
  const prazo = prazoDeclaracaoSimples(anterior);
  if (hoje <= prazo) return { periodo: anterior, vencimento: prazo };
  const atual = hoje.slice(0, 7);
  return { periodo: atual, vencimento: prazoDeclaracaoSimples(atual) };
}
