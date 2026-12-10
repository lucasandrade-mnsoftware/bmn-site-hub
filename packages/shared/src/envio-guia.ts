/**
 * Envio mensal da guia de parcelamento (Simples/MEI) ao cliente pelo WhatsApp.
 * Regras puras: dia do envio, vencimento da parcela, número de WhatsApp e o texto.
 * Os modelos de mensagem foram aprovados pelo escritório em 09/12/2026.
 */
import { proximoDiaUtil, ultimoDiaUtil } from "./feriados.ts";
import { NOME_SISTEMA_PARCELAMENTO, type SistemaParcelamento } from "./parcelamento.ts";

/** Dia padrão do envio das guias, quando ENVIO_GUIAS_DIA não está definido. */
export const DIA_ENVIO_GUIAS_PADRAO = 10;

/**
 * Dia do mês configurado para o envio (ENVIO_GUIAS_DIA): 1 a 28, para existir em todo mês.
 * Vazio = padrão (10). Valor inválido = null (quem chama avisa e usa o padrão).
 */
export function lerDiaEnvioGuias(valor: string | undefined): number | null {
  if (valor === undefined || valor.trim() === "") return DIA_ENVIO_GUIAS_PADRAO;
  const dia = Number(valor.trim());
  return Number.isInteger(dia) && dia >= 1 && dia <= 28 ? dia : null;
}

/** Dia do envio no mês AAAA-MM: o dia configurado ou, se não for dia útil, o próximo dia útil. */
export function diaEnvioGuias(mes: string, dia: number = DIA_ENVIO_GUIAS_PADRAO): string {
  return proximoDiaUtil(`${mes}-${String(dia).padStart(2, "0")}`);
}

/**
 * Vencimento da parcela do mês: último dia útil do mês (Res. CGSN 140/2018).
 * Prorrogações pontuais (calamidade pública etc.) não são consideradas.
 */
export function vencimentoParcela(mes: string): string {
  return ultimoDiaUtil(mes);
}

/**
 * WhatsApp para a Evolution API: só dígitos, com 55 na frente. Aceita "(81) 99999-9999",
 * "+55 81 99999-9999" etc. Devolve null se não parecer um celular/telefone brasileiro.
 */
export function numeroWhatsapp(texto: string | null | undefined): string | null {
  const d = (texto ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d;
  return null;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-12" → "dez/2026" */
export function mesCurtoAno(mes: string): string {
  return `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;
}

const reais = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataBr = (iso: string) => iso.split("-").reverse().join("/");

/** "a", "a e b", "a, b e c" */
function juntar(itens: string[]): string {
  return itens.length <= 1
    ? (itens[0] ?? "")
    : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

export type DadosMensagemGuia = {
  clienteNome: string;
  sistema: SistemaParcelamento;
  numeroParcelamento: number;
  /** AAAA-MM da parcela enviada. */
  mes: string;
  valor: number;
  /** AAAA-MM das parcelas vencidas e não pagas (sem a do mês). */
  atrasadas: string[];
};

/** Texto da mensagem (o PDF da guia vai anexado). Negrito do WhatsApp: *texto*. */
export function mensagemGuia(d: DadosMensagemGuia): string {
  const cabecalho = [
    `Olá, ${d.clienteNome}! 👋`,
    "",
    `Segue a guia da parcela de *${mesCurtoAno(d.mes)}* do seu parcelamento do ` +
      `${NOME_SISTEMA_PARCELAMENTO[d.sistema]} (nº ${d.numeroParcelamento}).`,
    "",
    `💰 Valor: *R$ ${reais(d.valor)}*`,
    `📅 Vencimento: *${dataBr(vencimentoParcela(d.mes))}*`,
    "",
  ];
  const situacao =
    d.atrasadas.length === 0
      ? [
          "✅ Suas parcelas anteriores estão em dia. Obrigado!",
          "",
          "Qualquer dúvida, é só responder esta mensagem.",
        ]
      : [
          `⚠️ Identificamos *${d.atrasadas.length} parcela(s) em atraso*: ` +
            `${juntar([...d.atrasadas].sort().map(mesCurtoAno))}.`,
          "Se quiser, emitimos as guias atrasadas para você regularizar; é só responder esta mensagem.",
        ];
  return [...cabecalho, ...situacao, "", "BMN Contabilidade Estratégica"].join("\n");
}
