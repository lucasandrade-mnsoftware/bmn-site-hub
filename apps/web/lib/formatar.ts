/**
 * Formatação para exibição. Moeda e documentos vêm do @zen/shared (fonte única, testada);
 * aqui ficam só os formatos específicos da interface.
 */
import { formatarCnpj, formatarCpf, formatarReais } from "@zen/shared";

const REAIS_COMPACTO = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MESES_LONGOS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** 1234.5 → "R$ 1.234,50"; não finito → "—". */
export const reais = formatarReais;

/** 1234567 → "R$ 1,2 mi". Para eixos e indicadores, onde o centavo não importa. */
export function reaisCompacto(valor: number): string {
  return Number.isFinite(valor) ? REAIS_COMPACTO.format(valor) : "—";
}

/** "2026-11-14" → "14/11/2026". Sem Date: a data é só texto e não sofre com fuso. */
export function data(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** "2026-11" → "nov/26" */
export function mesCurto(anoMes: string): string {
  return `${MESES[Number(anoMes.slice(5, 7)) - 1]}/${anoMes.slice(2, 4)}`;
}

/** "2026-11" → "novembro de 2026" */
export function mesLongo(anoMes: string): string {
  return `${MESES_LONGOS[Number(anoMes.slice(5, 7)) - 1]} de ${anoMes.slice(0, 4)}`;
}

/** CPF (11) ou CNPJ (14, inclusive alfanumérico) com máscara; outro tamanho volta como veio. */
export function documento(valor: string): string {
  return valor.length === 11 ? formatarCpf(valor) : formatarCnpj(valor);
}

/** "2026-11-14T08:30:00-03:00" → "14/11/2026 às 08:30" (horário como veio, sem converter fuso). */
export function dataHora(isoComHora: string): string {
  return `${data(isoComHora)} às ${isoComHora.slice(11, 16)}`;
}

const DATA_RECIFE = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Recife" });

/** "2026-11-10T12:14:00.000Z" → "10/11/2026", no horário de Recife (a API manda em UTC). */
export function dataLocal(isoComHora: string): string {
  return DATA_RECIFE.format(new Date(isoComHora));
}

export const NOME_MODELO = { nfe: "NF-e", nfce: "NFC-e", cte: "CT-e" } as const;

const MES_RECIFE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Recife",
  year: "numeric",
  month: "2-digit",
});

/** Mês corrente em Recife, AAAA-MM. Chame no servidor, depois de buscar os dados. */
export function mesAtualRecife(): string {
  return MES_RECIFE.format(new Date()).slice(0, 7);
}

const DIA_RECIFE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Recife",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Hoje em Recife, AAAA-MM-DD. Chame no servidor, depois de buscar os dados. */
export function hojeRecife(): string {
  return DIA_RECIFE.format(new Date());
}
