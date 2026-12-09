/**
 * Monta, a partir do .env, o que o envio de guias precisa: Integra Contador (emitir a guia)
 * e o canal de WhatsApp (CANAL_ENVIO=digisac ou evolution). Devolve null + motivo se faltar
 * algo, para o worker seguir funcionando (sincronização de clientes) sem o envio.
 *
 * Modo: ENVIO_GUIAS_MODO=real manda aos clientes. Qualquer outro valor (ou vazio) é TESTE
 * (ensaio): tudo vai para ENVIO_NUMERO_ENSAIO. O padrão é teste de propósito.
 */
import { type Db, fonteCertificadoDoBanco } from "@zen/db";
import {
  type ClienteIntegra,
  configCofre,
  criarCofreInfisical,
  criarIntegraComFonte,
  fonteCertificadoIntegra,
} from "@zen/dfe-client";
import { numeroWhatsapp } from "@zen/shared";
import { criarDigisac } from "./digisac.ts";
import type { DependenciasEnvio } from "./envio-guias.ts";
import { type CanalEnvio, criarEvolution } from "./evolution.ts";

export type Canal = "digisac" | "evolution";

/** Só o canal de WhatsApp (sem Integra): para o teste de envio, que não emite guia. */
export function configurarCanal(
  env: NodeJS.ProcessEnv,
): { ok: true; canal: Canal; envio: CanalEnvio } | { ok: false; motivo: string } {
  const canal: Canal = env.CANAL_ENVIO === "evolution" ? "evolution" : "digisac";
  const exigidas =
    canal === "digisac"
      ? ["DIGISAC_URL", "DIGISAC_TOKEN", "DIGISAC_SERVICE_ID"]
      : ["EVOLUTION_URL", "EVOLUTION_INSTANCIA", "EVOLUTION_TOKEN"];
  const faltam = exigidas.filter((n) => !env[n]);
  if (faltam.length > 0) return { ok: false, motivo: `faltam no .env: ${faltam.join(", ")}` };
  const envio =
    canal === "digisac"
      ? criarDigisac({
          url: env.DIGISAC_URL as string,
          token: env.DIGISAC_TOKEN as string,
          serviceId: env.DIGISAC_SERVICE_ID as string,
          semTicket: env.DIGISAC_SEM_TICKET !== "false",
        })
      : criarEvolution({
          url: env.EVOLUTION_URL as string,
          instancia: env.EVOLUTION_INSTANCIA as string,
          token: env.EVOLUTION_TOKEN as string,
        });
  return { ok: true, canal, envio };
}

/** Modo e número de teste. Teste sem número válido é erro (para não mandar a cliente). */
export function configurarModo(
  env: NodeJS.ProcessEnv,
):
  | { ok: true; modo: "real" | "teste"; numeroEnsaio: string | null }
  | { ok: false; motivo: string } {
  const modo = env.ENVIO_GUIAS_MODO === "real" ? "real" : "teste";
  const numeroEnsaio = numeroWhatsapp(env.ENVIO_NUMERO_ENSAIO ?? env.EVOLUTION_NUMERO_ENSAIO);
  if (modo === "teste" && !numeroEnsaio) {
    return {
      ok: false,
      motivo:
        "modo teste sem ENVIO_NUMERO_ENSAIO válido no .env " +
        "(ponha o seu WhatsApp com DDD, ou ENVIO_GUIAS_MODO=real para mandar aos clientes)",
    };
  }
  return { ok: true, modo, numeroEnsaio: modo === "teste" ? numeroEnsaio : null };
}

/** Linha de aviso para o console, bem visível, dizendo para onde as mensagens vão. */
export function avisoModo(
  modo: "real" | "teste",
  canal: Canal,
  numeroEnsaio: string | null,
): string {
  return modo === "teste"
    ? `🧪 MODO TESTE (${canal}): nenhuma mensagem vai para clientes; tudo vai para o seu número ` +
        `(final ${numeroEnsaio?.slice(-4)}). Para enviar aos clientes: ENVIO_GUIAS_MODO=real no .env.`
    : `🚨 MODO REAL (${canal}): as guias vão para o WhatsApp dos CLIENTES.`;
}

/**
 * Integra Contador (produção). O certificado (e-CNPJ do escritório) vem do banco, cifrado
 * no Infisical (com `db` e INFISICAL_*); sem ele, de INTEGRA_CERTIFICADO_PFX(_BASE64).
 * Trocar o certificado em Configurações vale na próxima chamada.
 */
export async function configurarIntegra(
  env: NodeJS.ProcessEnv,
  db?: Db,
): Promise<
  { ok: true; integra: ClienteIntegra; fechar: () => void } | { ok: false; motivo: string }
> {
  const faltam = ["INTEGRA_CONSUMER_KEY", "INTEGRA_CONSUMER_SECRET", "INTEGRA_CONTRATANTE"].filter(
    (n) => !env[n],
  );
  if (faltam.length > 0) return { ok: false, motivo: `faltam no .env: ${faltam.join(", ")}` };
  const configDoCofre = configCofre(env);
  const cofre = configDoCofre ? criarCofreInfisical(configDoCofre) : null;
  const fonte = fonteCertificadoIntegra({
    banco: db && cofre ? fonteCertificadoDoBanco(db, null, cofre.decifrar) : undefined,
    env,
  });
  if (!(await fonte.versao())) {
    return {
      ok: false,
      motivo:
        "sem certificado do escritório (envie em Configurações, com INFISICAL_* no ambiente, " +
        "ou defina INTEGRA_CERTIFICADO_PFX_BASE64 e INTEGRA_CERTIFICADO_SENHA)",
    };
  }
  const integra = criarIntegraComFonte(
    {
      ambiente: "producao",
      contratante: env.INTEGRA_CONTRATANTE as string,
      consumerKey: env.INTEGRA_CONSUMER_KEY,
      consumerSecret: env.INTEGRA_CONSUMER_SECRET,
      intervaloMinimoMs: 1_000,
    },
    fonte,
  );
  return { ok: true, integra, fechar: integra.fechar };
}

export async function configurarEnvio(
  env: NodeJS.ProcessEnv,
  db?: Db,
): Promise<
  | {
      ok: true;
      deps: Omit<DependenciasEnvio, "db">;
      modo: "real" | "teste";
      canal: Canal;
      aviso: string;
      fechar: () => void;
    }
  | { ok: false; motivo: string }
> {
  const canal = configurarCanal(env);
  if (!canal.ok) return canal;
  const modo = configurarModo(env);
  if (!modo.ok) return modo;
  const ig = await configurarIntegra(env, db);
  if (!ig.ok) return ig;
  const { integra } = ig;
  return {
    ok: true,
    modo: modo.modo,
    canal: canal.canal,
    aviso: avisoModo(modo.modo, canal.canal, modo.numeroEnsaio),
    deps: { integra, evolution: canal.envio, numeroEnsaio: modo.numeroEnsaio },
    fechar: ig.fechar,
  };
}

/** Pausa aleatória entre mensagens (20 a 60 s): envio em rajada arrisca banimento do número. */
export function pausaEntreEnvios(minMs = 20_000, maxMs = 60_000): Promise<void> {
  const ms = minMs + Math.random() * (maxMs - minMs);
  return new Promise((ok) => setTimeout(ok, ms));
}
