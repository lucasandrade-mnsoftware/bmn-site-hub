/**
 * Formatação para exibição. Equivalentes do @zen/shared, que o web ainda não importa
 * (o tsconfig gerado pelo Next não aceita os imports .ts do shared).
 */

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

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

export function reais(valor: number): string {
  return Number.isFinite(valor) ? REAIS.format(valor) : "—";
}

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
  if (valor.length === 11) {
    return `${valor.slice(0, 3)}.${valor.slice(3, 6)}.${valor.slice(6, 9)}-${valor.slice(9)}`;
  }
  if (valor.length === 14) {
    return `${valor.slice(0, 2)}.${valor.slice(2, 5)}.${valor.slice(5, 8)}/${valor.slice(8, 12)}-${valor.slice(12)}`;
  }
  return valor;
}

/** "2026-11-14T08:30:00-03:00" → "14/11/2026 às 08:30" (horário como veio, sem converter fuso). */
export function dataHora(isoComHora: string): string {
  return `${data(isoComHora)} às ${isoComHora.slice(11, 16)}`;
}

export const NOME_MODELO = { nfe: "NF-e", nfce: "NFC-e", cte: "CT-e" } as const;
