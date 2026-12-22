/**
 * Integra Contador (SERPRO, serviços da Receita Federal). Documentação oficial:
 * apicenter.estaleiro.serpro.gov.br/documentacao/api-integra-contador (páginas de
 * 10/04/2026 a 15/10/2026, consultadas em 17/11/2026).
 *
 * - Autenticação: POST /authenticate com mTLS (o e-CNPJ do contrato na Loja Serpro),
 *   Basic base64(consumerKey:consumerSecret), Role-Type: TERCEIROS e
 *   grant_type=client_credentials. Volta access_token e jwt_token; as duas vão em cada
 *   chamada. Expirou → o gateway responde 401 e pede-se outro token.
 * - Chamada: POST {base}/Consultar (ou Emitir, Declarar...) com contratante,
 *   autorPedidoDados, contribuinte e pedidoDados { idSistema, idServico, versaoSistema,
 *   dados }. `dados` é um JSON serializado dentro do JSON, nos dois sentidos.
 * - tipo: 1 = CPF, 2 = CNPJ. O contratante só pode ser 2.
 * - Sem procuração no e-CAC do contribuinte para o autor do pedido: 403.
 * - Não são cobrados 204, 304, 400, 401, 404, 429, 500, 503 e 504. Gateway com limite
 *   de 30 s; 504 não quer dizer que o pedido falhou.
 * - Trial: base integra-contador-trial, token público da documentação, sem certificado
 *   e sem jwt_token. Só responde para o número 00000000000000, com dados fixos.
 *   Em 17/11/2026 o trial deu 429 em chamadas seguidas: daí o intervalo mínimo.
 */
import { setTimeout as esperar } from "node:timers/promises";
import { limparCnpj, validarCnpj } from "@zen/shared";
import { z } from "zod";
import { mascararDocumentos } from "./comum.ts";
import { DfeError } from "./erros.ts";
import type { Transporte } from "./transporte.ts";

export type AmbienteIntegra = "producao" | "trial";

export const URL_INTEGRA: Record<AmbienteIntegra, string> = {
  producao: "https://gateway.apiserpro.serpro.gov.br/integra-contador/v1",
  trial: "https://gateway.apiserpro.serpro.gov.br/integra-contador-trial/v1",
};

export const URL_AUTENTICACAO_INTEGRA = "https://autenticacao.sapi.serpro.gov.br/authenticate";

/** Token da demonstração, publicado na própria documentação. Não serve em produção. */
export const TOKEN_TRIAL_INTEGRA = "06aef429-a981-3ec5-a1f8-71d38d86481e";

/** No trial, contratante, autor e contribuinte são sempre este número. */
export const CNPJ_TRIAL_INTEGRA = "00000000000000";

/**
 * Segundo número do trial: os cenários do PGDAS-D que geram DAS e declaram usam este
 * (nos três papéis). Qualquer outro número vira CNPJ_TRIAL_INTEGRA no trial.
 */
export const CNPJ_TRIAL_SIMPLES = "00000000000100";

const NUMEROS_TRIAL = new Set([CNPJ_TRIAL_INTEGRA, CNPJ_TRIAL_SIMPLES]);

const SERVICO = "Integra Contador";

export type ConfigIntegra = {
  transporte: Transporte;
  ambiente: AmbienteIntegra;
  /** CNPJ do escritório que contratou (vai como contratante e autor do pedido). */
  contratante: string;
  /** Chaves da Área do Cliente Serpro. Obrigatórias em produção. */
  consumerKey?: string;
  consumerSecret?: string;
  /** Pausa mínima entre duas chamadas. Padrão: 1 s. */
  intervaloMinimoMs?: number;
  /** Quantas vezes tentar em erro temporário (rede, 429, 5xx). Padrão: 3. */
  tentativas?: number;
  /** Padrão: 35 s (o gateway corta em 30 s). */
  timeoutMs?: number;
};

export type MensagemIntegra = { codigo: string; texto: string };

export type PedidoIntegra = {
  idSistema: string;
  idServico: string;
  versaoSistema?: string;
  /** Vai serializado em `dados`. Ausente = "" (alguns serviços recusam qualquer coisa). */
  dados?: Record<string, unknown>;
};

export type RespostaIntegra = {
  status: number;
  mensagens: MensagemIntegra[];
  /** `dados` da resposta já lido como JSON; null quando veio vazio. */
  dados: unknown;
};

export type EndpointIntegra = "Consultar" | "Emitir" | "Declarar";

export type ClienteIntegra = {
  ambiente: AmbienteIntegra;
  consultar(contribuinte: string, pedido: PedidoIntegra): Promise<RespostaIntegra>;
  /** Gera documento de arrecadação (cobrado como as consultas). */
  emitir(contribuinte: string, pedido: PedidoIntegra): Promise<RespostaIntegra>;
  /**
   * Endpoint Declarar, SÓ para simular: recusa (sem chamar a Receita) qualquer pedido
   * que não traga `indicadorTransmissao: false`. Este sistema não transmite declarações.
   */
  simular(contribuinte: string, pedido: PedidoIntegra): Promise<RespostaIntegra>;
  /**
   * Endpoint Declarar, SÓ para transmitir a DCTFWeb (TRANSDECLARACAO310), sem novas
   * tentativas. Qualquer outro serviço é recusado sem chamar a Receita.
   */
  transmitirDctfweb(contribuinte: string, pedido: PedidoIntegra): Promise<RespostaIntegra>;
  /** O certificado do escritório que assina (só o cliente com fonte de certificado tem). */
  certificado?(): Promise<{ pfx: Buffer; senha: string }>;
};

const tokenSchema = z.object({
  access_token: z.string().min(1),
  jwt_token: z.string().min(1),
  /** Em segundos (a documentação mostra 2008 e não diz a unidade; ~33 min faz sentido). */
  expires_in: z.number().positive(),
});

/**
 * O resto do envelope (contratante etc.) é eco do pedido e é ignorado. `status` repete o
 * HTTP: a documentação diz Número, mas o trial manda texto ("200"). Vale o status HTTP.
 */
const envelopeSchema = z.object({
  status: z.union([z.number().int(), z.string().regex(/^\d{3}$/)]).nullish(),
  mensagens: z.array(z.object({ codigo: z.string(), texto: z.string() })).nullish(),
  dados: z.string().nullish(),
});

/** "[Aviso-PARCSN-ER_N008]" → "Aviso-PARCSN-ER_N008". */
const semColchetes = (codigo: string) => codigo.replace(/^\[|\]$/g, "");

/** Aviso é resposta de negócio ("não há parcelas"), não falha. */
export const ehAviso = (m: MensagemIntegra) => semColchetes(m.codigo).startsWith("Aviso-");

function lerEnvelope(corpo: string): z.output<typeof envelopeSchema> | null {
  try {
    const r = envelopeSchema.safeParse(JSON.parse(corpo));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Códigos e textos da Receita, sem números de documento (podem ir para log). */
function resumoMensagens(mensagens: MensagemIntegra[]): string {
  return mensagens
    .map((m) => `${semColchetes(m.codigo)} ${mascararDocumentos(m.texto)}`.trim())
    .join("; ");
}

function temporario(status: number): boolean {
  return status === 429 || status >= 500;
}

export function criarIntegra(config: ConfigIntegra): ClienteIntegra {
  const {
    transporte,
    ambiente,
    intervaloMinimoMs = 1_000,
    tentativas = 3,
    timeoutMs = 35_000,
  } = config;
  const trial = ambiente === "trial";

  const contratante = trial ? CNPJ_TRIAL_INTEGRA : limparCnpj(config.contratante);
  if (!trial) {
    if (!validarCnpj(contratante)) throw new Error("CNPJ do contratante inválido.");
    if (!config.consumerKey || !config.consumerSecret) {
      throw new Error("Informe consumerKey e consumerSecret do Integra Contador.");
    }
  }

  let token: { access: string; jwt: string; expiraEm: number } | null = null;
  let ultimaChamada = 0;

  async function aguardarVez(): Promise<void> {
    const falta = ultimaChamada + intervaloMinimoMs - Date.now();
    if (falta > 0) await esperar(falta);
    ultimaChamada = Date.now();
  }

  async function autenticar(): Promise<NonNullable<typeof token>> {
    if (token && Date.now() < token.expiraEm) return token;
    const basic = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString("base64");
    let r: Awaited<ReturnType<Transporte>>;
    try {
      r = await transporte({
        url: URL_AUTENTICACAO_INTEGRA,
        metodo: "POST",
        cabecalhos: {
          Authorization: `Basic ${basic}`,
          "Role-Type": "TERCEIROS",
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        corpo: "grant_type=client_credentials",
        timeoutMs,
      });
    } catch (erro) {
      throw new DfeError(`${SERVICO}: falha de rede na autenticação.`, {
        servico: SERVICO,
        temporario: true,
        cause: erro,
      });
    }
    // O corpo de erro não entra na mensagem: pode repetir a chave enviada.
    if (r.status !== 200) {
      throw new DfeError(
        `${SERVICO}: autenticação recusada (HTTP ${r.status}). Confira consumer key/secret ` +
          "e se o certificado é o mesmo e-CNPJ do contrato.",
        { servico: SERVICO, status: r.status, temporario: temporario(r.status) },
      );
    }
    let lido: z.output<typeof tokenSchema>;
    try {
      lido = tokenSchema.parse(JSON.parse(r.corpo));
    } catch (erro) {
      throw new DfeError(`${SERVICO}: resposta de autenticação em formato inesperado.`, {
        servico: SERVICO,
        status: r.status,
        cause: erro,
      });
    }
    // Um minuto de folga para não usar um token que vence no meio da chamada.
    const validadeMs = Math.max(lido.expires_in - 60, 30) * 1_000;
    token = { access: lido.access_token, jwt: lido.jwt_token, expiraEm: Date.now() + validadeMs };
    return token;
  }

  async function cabecalhos(): Promise<Record<string, string>> {
    const base = { "Content-Type": "application/json", Accept: "application/json" };
    if (trial) return { ...base, Authorization: `Bearer ${TOKEN_TRIAL_INTEGRA}` };
    const t = await autenticar();
    return { ...base, Authorization: `Bearer ${t.access}`, jwt_token: t.jwt };
  }

  async function chamar(
    endpoint: EndpointIntegra,
    numero: string,
    pedido: PedidoIntegra,
    // Transmissão: nunca repetir sozinho (um 504 pode ter transmitido).
    maxTentativas = tentativas,
  ): Promise<RespostaIntegra> {
    const numeroTrial = NUMEROS_TRIAL.has(numero) ? numero : CNPJ_TRIAL_INTEGRA;
    const contribuinte = trial ? numeroTrial : limparCnpj(numero);
    if (!trial && !validarCnpj(contribuinte)) throw new Error("CNPJ do contribuinte inválido.");
    // No trial, os três papéis usam o mesmo número do cenário.
    const quemPede = trial ? numeroTrial : contratante;

    const corpo = JSON.stringify({
      contratante: { numero: quemPede, tipo: 2 },
      autorPedidoDados: { numero: quemPede, tipo: 2 },
      contribuinte: { numero: contribuinte, tipo: 2 },
      pedidoDados: {
        idSistema: pedido.idSistema,
        idServico: pedido.idServico,
        versaoSistema: pedido.versaoSistema ?? "1.0",
        dados: pedido.dados === undefined ? "" : JSON.stringify(pedido.dados),
      },
    });
    const onde = `${SERVICO} ${pedido.idSistema}/${pedido.idServico}`;

    let renovouToken = false;
    for (let tentativa = 1; ; tentativa++) {
      await aguardarVez();
      let r: Awaited<ReturnType<Transporte>>;
      try {
        r = await transporte({
          url: `${URL_INTEGRA[ambiente]}/${endpoint}`,
          metodo: "POST",
          cabecalhos: await cabecalhos(),
          corpo,
          timeoutMs,
        });
      } catch (erro) {
        if (erro instanceof DfeError) throw erro; // veio da autenticação
        if (tentativa < maxTentativas) {
          await esperar(2_000 * 2 ** (tentativa - 1));
          continue;
        }
        throw new DfeError(`${onde}: falha de rede.`, {
          servico: SERVICO,
          temporario: true,
          cause: erro,
        });
      }

      // Token vencido: pede outro uma vez, sem gastar uma tentativa.
      if (r.status === 401 && !trial && !renovouToken) {
        token = null;
        renovouToken = true;
        tentativa--;
        continue;
      }

      const envelope = lerEnvelope(r.corpo);
      const mensagens = envelope?.mensagens ?? [];
      const sucesso = r.status >= 200 && r.status < 300;

      if (!sucesso && temporario(r.status) && tentativa < maxTentativas) {
        const pedida = Number(r.retryAfter);
        const pausa = Number.isFinite(pedida) && pedida > 0 ? pedida * 1_000 : 0;
        await esperar(Math.max(pausa, 2_000 * 2 ** (tentativa - 1)));
        continue;
      }

      const soAvisos = mensagens.length > 0 && mensagens.every(ehAviso);
      if (!sucesso && !soAvisos) {
        const detalhe = mensagens.length > 0 ? `: ${resumoMensagens(mensagens)}` : "";
        throw new DfeError(`${onde}: HTTP ${r.status}${detalhe}`, {
          servico: SERVICO,
          status: r.status,
          codigo: mensagens[0] ? semColchetes(mensagens[0].codigo) : undefined,
          temporario: temporario(r.status),
        });
      }
      if (sucesso && !envelope) {
        throw new DfeError(`${onde}: resposta em formato inesperado.`, {
          servico: SERVICO,
          status: r.status,
        });
      }

      const texto = envelope?.dados?.trim() ?? "";
      let dados: unknown = null;
      if (texto !== "") {
        try {
          dados = JSON.parse(texto);
        } catch (erro) {
          throw new DfeError(`${onde}: o campo dados não é JSON.`, {
            servico: SERVICO,
            status: r.status,
            cause: erro,
          });
        }
      }
      return { status: r.status, mensagens, dados };
    }
  }

  return {
    ambiente,
    consultar: (numero, pedido) => chamar("Consultar", numero, pedido),
    // Repetir uma emissão após 504 não duplica nada: o DAS é só gerado de novo.
    emitir: (numero, pedido) => chamar("Emitir", numero, pedido),
    simular: async (numero, pedido) => {
      // Trava: sem indicadorTransmissao === false, nem chega a sair daqui.
      if (pedido.dados?.indicadorTransmissao !== false) {
        throw new Error(
          "Este sistema não transmite declarações: envie indicadorTransmissao: false.",
        );
      }
      return chamar("Declarar", numero, pedido);
    },
    transmitirDctfweb: async (numero, pedido) => {
      if (pedido.idSistema !== "DCTFWEB" || pedido.idServico !== "TRANSDECLARACAO310") {
        throw new Error("Só a transmissão da DCTFWeb (TRANSDECLARACAO310) é permitida.");
      }
      return chamar("Declarar", numero, pedido, 1);
    },
  };
}
