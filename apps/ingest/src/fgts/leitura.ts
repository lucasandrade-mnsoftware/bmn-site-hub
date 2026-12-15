/**
 * Leitura dos textos do portal FGTS Digital (sem navegador, testável). Os ids da página
 * mudam a cada render; o robô só confia em texto, role e label.
 */

export type StatusGuiaFgts =
  | "EMITIDA"
  | "SEM DEBITO"
  | "SEM PROCURACAO"
  | "CERTIFICADO VENCIDO"
  | "LOGIN BLOQUEADO"
  | "ERRO";

export type ViaFgts = "PROCURACAO" | "ECNPJ";

/** Uma linha do retorno: uma por guia (ou uma por empresa, quando não há guia). */
export type LinhaGuiaFgts = {
  cnpj: string;
  razaoSocial: string | null;
  /** MM/AAAA, como no portal. */
  competencia: string;
  /** Mensal, Rescisório, Processo Trabalhista... (texto do bloco). */
  tipo: string | null;
  /** DD/MM/AAAA, como no portal. */
  vencimento: string | null;
  valor: number | null;
  pdf: Buffer | null;
  via: ViaFgts | null;
  status: StatusGuiaFgts;
  detalhe: string | null;
  /** Como o PDF chegou (para ajustar a captura no primeiro teste). */
  comoPdf?: "download" | "aba" | "embutido";
  /** Guia registrada em `guias` (o PDF fica em `guias_pdf`), quando há. */
  guiaId?: number | null;
};

/** MM/AAAA válido? */
export function ehCompetencia(valor: string): boolean {
  return /^(0[1-9]|1[0-2])\/\d{4}$/.test(valor);
}

/** MM/AAAA → AAAA-MM (como o resto do sistema guarda). */
export function competenciaParaPeriodo(competencia: string): string {
  const [mm, aaaa] = competencia.split("/");
  return `${aaaa}-${mm}`;
}

/** DD/MM/AAAA → AAAA-MM-DD. */
export function dataParaIso(data: string): string {
  const [dd, mm, aaaa] = data.split("/");
  return `${aaaa}-${mm}-${dd}`;
}

/** "Mensal - Vencimento da Guia: 20/01/2027" → { tipo, vencimento }. null se não casar. */
export function lerCabecalhoBloco(texto: string): { tipo: string; vencimento: string } | null {
  const m = /^\s*(.+?)\s*-\s*Vencimento da Guia:\s*(\d{2}\/\d{2}\/\d{4})/i.exec(texto);
  return m?.[1] && m[2] ? { tipo: m[1].trim(), vencimento: m[2] } : null;
}

/** Primeiro "R$ 1.234,56" do texto → 1234.56. null se não houver. */
export function lerValor(texto: string): number | null {
  const m = /R\$\s*([\d.]+,\d{2})/.exec(texto);
  if (!m?.[1]) return null;
  return Number(m[1].replaceAll(".", "").replace(",", "."));
}

/**
 * SEM DEBITO só com a frase explícita do portal. Timeout ou tela estranha NÃO é sem débito
 * (vira ERRO).
 */
export function telaDizSemDebito(texto: string): boolean {
  return /nenhum d[ée]bito|n[ãa]o foram encontrad/i.test(texto);
}

/** CAPTCHA no login: o robô não contorna, para e devolve LOGIN BLOQUEADO. */
// Só o texto visível: o gov.br carrega o script do hCaptcha em toda tela de login, mesmo sem
// mostrar desafio, então procurar no HTML dava falso alarme. O desafio visível (iframe) é
// conferido em portal.ts.
export function telaTemCaptcha(texto: string): boolean {
  return /n[ãa]o sou um rob[ôo]|resolva o captcha|verifica[çc][ãa]o de seguran[çc]a/i.test(texto);
}

/** CNPJ só com dígitos (14) presente no texto, com ou sem máscara. */
export function textoTemCnpj(texto: string, cnpj: string): boolean {
  return texto.replace(/\D/g, "").includes(cnpj);
}
