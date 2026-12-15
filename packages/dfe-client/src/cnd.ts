/**
 * Consulta CND do SERPRO: certidão federal (RFB/PGFN) de PJ. Produto separado do Integra
 * Contador, com chaves próprias (OAuth client_credentials, sem certificado nem procuração:
 * a certidão é pública). Formato confirmado no trial em 15/12/2026.
 *
 * POST {base}/v1/certidao { TipoContribuinte: 1, ContribuinteConsulta, CodigoIdentificacao:
 * "9001", GerarCertidaoPdf } → { Status, Mensagem, Chave?, Certidao? }.
 * Status: 1 encontrada, 2 emitida, 3 não emitida (pendência), 4 situação cadastral
 * impeditiva (todos 200, cobrados); 5/6 tentar de novo (202, não cobrados); 7 em
 * processamento: repetir com a Chave (201, cobrado); 8 CNPJ não cadastrado (404).
 * Filial é consultada pela matriz. Validade de 180 dias.
 */
import { z } from "zod";
import { DfeError } from "./erros.ts";

const GATEWAY = "https://gateway.apiserpro.serpro.gov.br";
const BASES = {
  producao: `${GATEWAY}/consulta-cnd/v1`,
  trial: `${GATEWAY}/consulta-cnd-trial/v1`,
} as const;
/** Token público do ambiente de demonstração (documentação do SERPRO). */
const TOKEN_TRIAL_CND = "06aef429-a981-3ec5-a1f8-71d38d86481e";

export type AmbienteCnd = keyof typeof BASES;

export type ConfigCnd =
  | { ambiente: "trial" }
  | { ambiente: "producao"; consumerKey: string; consumerSecret: string };

/** Chaves do .env: CND_CONSUMER_KEY/SECRET; CND_AMBIENTE=trial para a demonstração. */
export function configCnd(env: NodeJS.ProcessEnv): ConfigCnd | null {
  if (env.CND_AMBIENTE === "trial") return { ambiente: "trial" };
  const { CND_CONSUMER_KEY, CND_CONSUMER_SECRET } = env;
  if (!CND_CONSUMER_KEY || !CND_CONSUMER_SECRET) return null;
  return {
    ambiente: "producao",
    consumerKey: CND_CONSUMER_KEY,
    consumerSecret: CND_CONSUMER_SECRET,
  };
}

const resposta = z.object({
  Status: z.number(),
  Mensagem: z.string().nullish(),
  Chave: z.string().nullish(),
  Certidao: z
    .object({
      TipoCertidao: z.number().nullish(),
      CodigoControle: z.string().nullish(),
      DataEmissao: z.string().nullish(),
      DataValidade: z.string().nullish(),
      DocumentoPdf: z.string().nullish(),
    })
    .nullish(),
});

export type ResultadoCnd = {
  /** emitida = certidão válida (encontrada ou nova); nao_emitida = pendência; impeditiva = situação cadastral. */
  situacao: "emitida" | "nao_emitida" | "impeditiva" | "nao_cadastrado";
  status: number;
  mensagem: string | null;
  /** negativa | positiva_efeito_negativa */
  tipo: "negativa" | "positiva_efeito_negativa" | null;
  codigoControle: string | null;
  /** ISO (sem fuso, como a Receita manda) e AAAA-MM-DD. */
  emitidaEm: string | null;
  validaAte: string | null;
  pdf: Buffer | null;
};

export type ClienteCnd = { consultarFederal(cnpj: string): Promise<ResultadoCnd> };

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function criarCnd(config: ConfigCnd, fetchFn: typeof fetch = fetch): ClienteCnd {
  const base = BASES[config.ambiente];
  let token: string | null = config.ambiente === "trial" ? TOKEN_TRIAL_CND : null;

  async function obterToken(): Promise<string> {
    if (token) return token;
    if (config.ambiente !== "producao") throw new Error("Sem chaves da Consulta CND.");
    const basic = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString("base64");
    const r = await fetchFn(`${GATEWAY}/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) {
      // Nunca a chave ou o segredo na mensagem.
      throw new DfeError(`Consulta CND: falha ao obter o token (HTTP ${r.status}).`, {
        servico: "Consulta CND",
        status: r.status,
        temporario: r.status >= 500,
      });
    }
    const corpo = (await r.json()) as { access_token?: string };
    if (!corpo.access_token) throw new Error("Consulta CND: token sem access_token.");
    token = corpo.access_token;
    return token;
  }

  async function chamar(cnpj: string, chave?: string, renovou = false) {
    const r = await fetchFn(`${base}/certidao`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await obterToken()}`,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        TipoContribuinte: 1,
        ContribuinteConsulta: cnpj,
        CodigoIdentificacao: "9001",
        GerarCertidaoPdf: true,
        ...(chave ? { Chave: chave } : {}),
      }),
      signal: AbortSignal.timeout(60_000),
    }).catch((e: unknown) => {
      throw new DfeError(`Consulta CND: falha de rede (${(e as Error).name}).`, {
        servico: "Consulta CND",
        temporario: true,
      });
    });
    if (r.status === 401 && config.ambiente === "producao" && !renovou) {
      token = null;
      return chamar(cnpj, chave, true);
    }
    const texto = await r.text();
    const lido = resposta.safeParse(texto ? JSON.parse(texto) : null);
    if (!lido.success) {
      throw new DfeError(`Consulta CND: resposta inesperada (HTTP ${r.status}).`, {
        servico: "Consulta CND",
        status: r.status,
        temporario: r.status >= 500 || r.status === 429,
      });
    }
    return lido.data;
  }

  return {
    async consultarFederal(cnpj) {
      let chave: string | undefined;
      // 7 = em processamento (repetir com a chave); 5/6 = tentar de novo. Limite de tentativas.
      for (let tentativa = 0; tentativa < 12; tentativa++) {
        const d = await chamar(cnpj, chave);
        if (d.Status === 7 && d.Chave) {
          chave = d.Chave;
          await espera(1_500);
          continue;
        }
        if (d.Status === 5 || d.Status === 6) {
          chave = undefined;
          await espera(3_000);
          continue;
        }
        const c = d.Certidao;
        const situacao =
          d.Status === 1 || d.Status === 2
            ? "emitida"
            : d.Status === 3
              ? "nao_emitida"
              : d.Status === 4
                ? "impeditiva"
                : d.Status === 8
                  ? "nao_cadastrado"
                  : null;
        if (!situacao) {
          throw new DfeError(
            `Consulta CND: status ${d.Status}${d.Mensagem ? ` (${d.Mensagem})` : ""}.`,
            { servico: "Consulta CND", temporario: d.Status === 99 },
          );
        }
        return {
          situacao,
          status: d.Status,
          mensagem: d.Mensagem ?? null,
          tipo:
            c?.TipoCertidao === 1
              ? "negativa"
              : c?.TipoCertidao === 2
                ? "positiva_efeito_negativa"
                : null,
          codigoControle: c?.CodigoControle ?? null,
          emitidaEm: c?.DataEmissao ?? null,
          validaAte: c?.DataValidade?.slice(0, 10) ?? null,
          pdf: c?.DocumentoPdf ? Buffer.from(c.DocumentoPdf, "base64") : null,
        };
      }
      throw new DfeError("Consulta CND: a Receita não concluiu a certidão a tempo.", {
        servico: "Consulta CND",
        temporario: true,
      });
    },
  };
}
