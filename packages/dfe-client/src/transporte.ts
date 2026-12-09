import { Agent, request } from "node:https";
import { createSecureContext } from "node:tls";

/**
 * Certificado digital ICP-Brasil A1 (.pfx/.p12). Todos os serviços oficiais usam
 * TLS mútuo: é o certificado que identifica quem consulta.
 */
export type Certificado = { pfx: Buffer; senha: string };

export type Requisicao = {
  url: string;
  metodo: "GET" | "POST";
  cabecalhos?: Record<string, string>;
  corpo?: string;
  timeoutMs: number;
};

export type Resposta = { status: number; corpo: string; retryAfter: string | undefined };

/** Faz uma requisição HTTP. Separado para os testes trocarem por um falso. */
export type Transporte = (requisicao: Requisicao) => Promise<Resposta>;

/**
 * Agente HTTPS com o certificado do cliente. Os servidores oficiais usam
 * certificados de CAs públicas (GlobalSign na SEFAZ, Let's Encrypt no ADN),
 * então a cadeia padrão do Node basta para conferir o servidor.
 */
export function criarAgente(certificado: Certificado): Agent {
  try {
    // Falha cedo, com mensagem clara, se a senha ou o arquivo estiverem errados.
    createSecureContext({ pfx: certificado.pfx, passphrase: certificado.senha });
  } catch (erro) {
    throw new Error(
      "Não foi possível abrir o certificado: senha errada ou arquivo .pfx inválido.",
      {
        cause: erro,
      },
    );
  }
  return new Agent({
    pfx: certificado.pfx,
    passphrase: certificado.senha,
    keepAlive: true,
    minVersion: "TLSv1.2",
  });
}

/** Sem agente, a requisição sai sem certificado (só o trial do Integra Contador aceita). */
export function transporteHttps(agente?: Agent): Transporte {
  return (req) =>
    new Promise((resolve, reject) => {
      const cabecalhos: Record<string, string | number> = { ...req.cabecalhos };
      if (req.corpo !== undefined) cabecalhos["Content-Length"] = Buffer.byteLength(req.corpo);

      const pedido = request(
        req.url,
        {
          method: req.metodo,
          agent: agente,
          headers: cabecalhos,
          signal: AbortSignal.timeout(req.timeoutMs),
        },
        (res) => {
          const partes: Buffer[] = [];
          res.on("data", (parte: Buffer) => partes.push(parte));
          res.on("error", reject);
          res.on("end", () => {
            const retry = res.headers["retry-after"];
            resolve({
              status: res.statusCode ?? 0,
              corpo: Buffer.concat(partes).toString("utf8"),
              retryAfter: Array.isArray(retry) ? retry[0] : retry,
            });
          });
        },
      );
      pedido.on("error", reject);
      if (req.corpo !== undefined) pedido.write(req.corpo);
      pedido.end();
    });
}
