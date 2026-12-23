/**
 * Envio pelo WhatsApp com a API do Digisac. Só o que o painel usa: mandar um PDF com texto.
 *
 * POST {url}/api/v1/messages, Authorization: Bearer <token>, corpo com number + serviceId
 * (a conexão de WhatsApp) + text + file { base64 (sem prefixo data:), mimetype, name }.
 * O caminho /api/v1 foi confirmado na conta da BMN (GET /api/v1/services respondeu 200 em
 * 09/12/2026); o formato do arquivo vem das integrações públicas (n8n-nodes-digisac).
 *
 * O token fica no .env (DIGISAC_TOKEN) e nunca vai para log ou mensagem de erro.
 */
import { mascararDocumentos } from "@zen/dfe-client";

/** Canal que manda o PDF + texto pelo WhatsApp. */
export type CanalEnvio = {
  enviarPdf(envio: {
    /** Só dígitos, com 55 (ver numeroWhatsapp do @zen/shared). */
    numero: string;
    pdf: Buffer;
    nomeArquivo: string;
    legenda: string;
  }): Promise<void>;
};

export type ConfigDigisac = {
  url: string;
  token: string;
  /** ID da conexão de WhatsApp que envia (GET /api/v1/services). */
  serviceId: string;
  /** true: pede para não abrir atendimento (ticket) a cada guia. */
  semTicket: boolean;
  timeoutMs?: number;
};

class DigisacError extends Error {}

export function criarDigisac(config: ConfigDigisac): CanalEnvio {
  const base = config.url.replace(/\/+$/, "");
  const token = config.token; // em closure: não aparece em nada que sai daqui
  return {
    async enviarPdf({ numero, pdf, nomeArquivo, legenda }) {
      let r: Response;
      try {
        r = await fetch(`${base}/api/v1/messages`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            number: numero,
            serviceId: config.serviceId,
            text: legenda,
            file: {
              base64: pdf.toString("base64"),
              mimetype: "application/pdf",
              name: nomeArquivo,
            },
            ...(config.semTicket ? { dontOpenTicket: true } : {}),
          }),
          signal: AbortSignal.timeout(config.timeoutMs ?? 60_000),
        });
      } catch (e) {
        throw new DigisacError(`Digisac fora do ar ou lento (${(e as Error).name}).`);
      }
      if (!r.ok) {
        // O corpo pode repetir o número: mascarado e encurtado.
        const texto = mascararDocumentos((await r.text().catch(() => "")).slice(0, 300));
        throw new DigisacError(`Digisac respondeu ${r.status}: ${texto}`);
      }
    },
  };
}
