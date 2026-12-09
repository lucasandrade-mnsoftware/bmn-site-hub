/**
 * API do dashboard. Lê do banco; chamadas externas: o Integra Contador (parcelas, guias,
 * PGDAS-D) e a consulta pública de CNPJ (BrasilAPI) que preenche o cadastro de clientes.
 * Ao cadastrar um cliente, publica um pedido na fila (pg-boss) para o worker do ingest.
 * Não conhece o token do Zen.
 *
 *   pnpm --filter @zen/api dev     # recarrega ao salvar
 */
import { createDb } from "@zen/db";
import {
  type ClienteIntegra,
  criarAgente,
  criarIntegra,
  lerCertificadoIntegra,
  temCertificadoIntegra,
  transporteHttps,
} from "@zen/dfe-client";
import { validadorDeSessao } from "./services/autenticacao.ts";
import { configCofre, criarCofreInfisical } from "./services/cofre.ts";
import { criarFilaPgBoss } from "./services/fila.ts";
import { fonteBrasilApi } from "./services/receita-cnpj.ts";
import { criarServidor } from "./servidor.ts";

const env = process.env;
// Local: só 127.0.0.1. No container (Dockerfile), API_HOST=0.0.0.0 para a rede interna do
// Easypanel; a API NÃO deve ser publicada na internet (só o web é).
const { DATABASE_URL, API_PORT = "3333", API_HOST = "127.0.0.1" } = env;
if (!DATABASE_URL) {
  console.error("Defina DATABASE_URL no .env.");
  process.exit(1);
}

/** Integra Contador só se todas as variáveis estiverem no .env; senão a API sobe sem guias. */
async function montarIntegra(): Promise<{ integra: ClienteIntegra; fechar: () => void } | null> {
  const {
    INTEGRA_CONSUMER_KEY,
    INTEGRA_CONSUMER_SECRET,
    INTEGRA_CONTRATANTE,
    INTEGRA_CERTIFICADO_SENHA,
  } = env;
  if (
    !INTEGRA_CONSUMER_KEY ||
    !INTEGRA_CONSUMER_SECRET ||
    !INTEGRA_CONTRATANTE ||
    !temCertificadoIntegra(env) ||
    INTEGRA_CERTIFICADO_SENHA === undefined
  ) {
    console.warn("Integra Contador não configurado (INTEGRA_*): guias de parcelamento desligadas.");
    return null;
  }
  const agente = criarAgente({
    pfx: await lerCertificadoIntegra(env),
    senha: INTEGRA_CERTIFICADO_SENHA,
  });
  const integra = criarIntegra({
    transporte: transporteHttps(agente),
    ambiente: "producao",
    contratante: INTEGRA_CONTRATANTE,
    consumerKey: INTEGRA_CONSUMER_KEY,
    consumerSecret: INTEGRA_CONSUMER_SECRET,
  });
  return { integra, fechar: () => agente.destroy() };
}

const { db, fechar } = createDb(DATABASE_URL);
const integra = await montarIntegra();
// Fila do pg-boss (mesmo Postgres). Se não ligar, a API sobe sem a sincronização automática.
const fila = await criarFilaPgBoss(DATABASE_URL).catch((e) => {
  console.warn(`Fila de sincronização desligada: ${(e as Error).message}`);
  return null;
});
// Cofre de certificados (Infisical KMS). Sem INFISICAL_*, o upload responde 503.
const cofre = configCofre(env);
if (!cofre)
  console.warn("Infisical não configurado (INFISICAL_*): upload de certificados desligado.");
const app = criarServidor(db, {
  log: true,
  integra: integra?.integra,
  fonteCnpj: fonteBrasilApi(),
  fila: fila?.fila,
  cofre: cofre ? criarCofreInfisical(cofre) : undefined,
  // Login obrigatório em toda rota (menos /saude e /auth/entrar).
  sessao: validadorDeSessao(db),
});
app.addHook("onClose", async () => {
  integra?.fechar();
  await fila?.fechar();
  await fechar();
});

// Local: 127.0.0.1. No container: API_HOST=0.0.0.0, só na rede interna (login obrigatório).
await app.listen({ host: API_HOST, port: Number(API_PORT) });

for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.once(sinal, () => void app.close().then(() => process.exit(0)));
}
