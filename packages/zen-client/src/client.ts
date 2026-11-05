import { setTimeout as esperar } from "node:timers/promises";
import { ZenError } from "./errors.ts";

export type ZenClientConfig = {
  url: string;
  token: string;
  timeoutMs?: number;
  intervaloMinimoMs?: number;
  tentativas?: number;
  atrasoBaseMs?: number;
};

type Metodo = "GET" | "POST";

const STATUS_TEMPORARIOS = new Set([408, 429, 500, 502, 503, 504]);

function isTemporario(erro: unknown): boolean {
  return (
    erro instanceof ZenError && (erro.status === undefined || STATUS_TEMPORARIOS.has(erro.status))
  );
}

/** Aceita "dominio.com.br" ou "https://dominio.com.br/" e devolve "https://dominio.com.br". */
function normalizarBase(url: string): string {
  const comProtocolo = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return new URL(comProtocolo).origin;
}

export function createZenClient(config: ZenClientConfig) {
  const base = normalizarBase(config.url);
  const token = config.token;
  if (!token) throw new Error("Token do Zen não informado.");

  const {
    timeoutMs = 30_000,
    intervaloMinimoMs = 500,
    tentativas = 3,
    atrasoBaseMs = 1_000,
  } = config;

  const ocultarToken = (texto: string) => texto.replaceAll(token, "***");

  let fila: Promise<void> = Promise.resolve();
  let ultimoInicio = Number.NEGATIVE_INFINITY;

  function aguardarVez(): Promise<void> {
    const minhaVez = fila.then(async () => {
      const espera = ultimoInicio + intervaloMinimoMs - Date.now();
      if (espera > 0) await esperar(espera);
      ultimoInicio = Date.now();
    });
    fila = minhaVez;
    return minhaVez;
  }

  async function tentarUmaVez(metodo: Metodo, endpoint: string, body?: unknown): Promise<unknown> {
    const url = `${base}/api/v1/${encodeURIComponent(token)}/${endpoint}`;

    let resposta: Response;
    let texto: string;
    try {
      resposta = await fetch(url, {
        method: metodo,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      texto = await resposta.text();
    } catch (erro) {
      const motivo =
        erro instanceof Error && erro.name === "TimeoutError"
          ? `Tempo esgotado (${timeoutMs} ms)`
          : "Falha de rede";
      throw new ZenError(`${motivo} em ${endpoint}.`, { endpoint, cause: erro });
    }

    if (!resposta.ok) {
      throw new ZenError(
        `HTTP ${resposta.status} em ${endpoint}: ${ocultarToken(texto.slice(0, 200))}`,
        { endpoint, status: resposta.status },
      );
    }

    try {
      return JSON.parse(texto);
    } catch {
      throw new ZenError(
        `Resposta não é JSON em ${endpoint}: ${ocultarToken(texto.slice(0, 200))}`,
        { endpoint, status: resposta.status },
      );
    }
  }

  async function request(metodo: Metodo, endpoint: string, body?: unknown): Promise<unknown> {
    for (let tentativa = 1; ; tentativa++) {
      await aguardarVez();
      try {
        return await tentarUmaVez(metodo, endpoint, body);
      } catch (erro) {
        if (tentativa >= tentativas || !isTemporario(erro)) throw erro;
        await esperar(atrasoBaseMs * 2 ** (tentativa - 1));
      }
    }
  }

  return { request };
}
