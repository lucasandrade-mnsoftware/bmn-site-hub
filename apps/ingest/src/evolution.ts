/**
 * Envio de mensagens pelo WhatsApp com a Evolution API (v2). Só o que o painel usa:
 * mandar um PDF com legenda.
 *
 * POST {url}/message/sendMedia/{instancia}, cabeçalho `apikey`, corpo com number,
 * mediatype "document", mimetype, caption, media (base64) e fileName (obrigatório para
 * base64). Conferido na documentação v2 em 09/12/2026.
 *
 * A chave fica no .env (EVOLUTION_TOKEN) e nunca vai para log ou mensagem de erro.
 */
import { mascararDocumentos } from "@zen/dfe-client";

export type ConfigEvolution = {
  url: string;
  instancia: string;
  token: string;
  timeoutMs?: number;
};

/** Nome antigo, mantido para quem importa. */
export type Evolution = CanalEnvio;

export class EvolutionError extends Error {}

/** Canal que manda o PDF + texto pelo WhatsApp (Evolution ou Digisac). */
export type CanalEnvio = {
  enviarPdf(envio: {
    /** Só dígitos, com 55 (ver numeroWhatsapp do @zen/shared). */
    numero: string;
    pdf: Buffer;
    nomeArquivo: string;
    legenda: string;
  }): Promise<void>;
};

export function criarEvolution(config: ConfigEvolution): CanalEnvio {
  const base = config.url.replace(/\/+$/, "");
  const token = config.token; // em closure: não aparece em nada que sai daqui
  return {
    async enviarPdf({ numero, pdf, nomeArquivo, legenda }) {
      let r: Response;
      try {
        r = await fetch(`${base}/message/sendMedia/${encodeURIComponent(config.instancia)}`, {
          method: "POST",
          headers: { apikey: token, "Content-Type": "application/json" },
          body: JSON.stringify({
            number: numero,
            mediatype: "document",
            mimetype: "application/pdf",
            caption: legenda,
            media: pdf.toString("base64"),
            fileName: nomeArquivo,
          }),
          signal: AbortSignal.timeout(config.timeoutMs ?? 60_000),
        });
      } catch (e) {
        throw new EvolutionError(`Evolution API fora do ar ou lenta (${(e as Error).name}).`);
      }
      if (!r.ok) {
        // O corpo pode repetir o número: mascarado e encurtado.
        const texto = mascararDocumentos((await r.text().catch(() => "")).slice(0, 200));
        throw new EvolutionError(`Evolution API respondeu ${r.status}: ${texto}`);
      }
    },
  };
}
