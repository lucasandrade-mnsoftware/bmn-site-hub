/**
 * API do dashboard. Lê do banco; chamadas externas: o Integra Contador (parcelas, guias,
 * PGDAS-D) e a consulta pública de CNPJ (BrasilAPI) que preenche o cadastro de clientes.
 * Ao cadastrar um cliente, publica um pedido na fila (pg-boss) para o worker do ingest.
 * Não conhece o token do Zen.
 *
 *   pnpm --filter @zen/api dev     # recarrega ao salvar
 */
import { createDb, fonteCertificadoDoBanco } from "@zen/db";
import {
  configCnd,
  configCofre,
  criarCnd,
  criarCofreInfisical,
  criarIntegraComFonte,
  fonteCertificadoIntegra,
} from "@zen/dfe-client";
import { validadorDeSessao } from "./services/autenticacao.ts";
import { criarFilaPgBoss } from "./services/fila.ts";
import { fonteBrasilApi, fonteComReserva, fonteMinhaReceita } from "./services/receita-cnpj.ts";
import { criarServidor } from "./servidor.ts";

const env = process.env;
// Local: só 127.0.0.1. No container (Dockerfile), API_HOST=0.0.0.0 para a rede interna do
// Easypanel; a API NÃO deve ser publicada na internet (só o web é).
const { DATABASE_URL, API_PORT = "3333", API_HOST = "127.0.0.1" } = env;
if (!DATABASE_URL) {
  console.error("Defina DATABASE_URL no .env.");
  process.exit(1);
}

const { db, fechar } = createDb(DATABASE_URL);

// Cofre dos certificados (Infisical KMS). Sem INFISICAL_*, o upload responde 503 e o
// Integra usa só o certificado das variáveis de ambiente.
const configDoCofre = configCofre(env);
if (!configDoCofre) {
  console.warn("Infisical não configurado (INFISICAL_*): upload de certificados desligado.");
}
const cofre = configDoCofre ? criarCofreInfisical(configDoCofre) : undefined;

/**
 * Integra Contador se as chaves estiverem no .env. O certificado (e-CNPJ do escritório)
 * vem do banco, cadastrado em Configurações; sem ele, de INTEGRA_CERTIFICADO_PFX(_BASE64).
 * Trocar o certificado no painel vale na próxima chamada, sem reiniciar.
 */
function montarIntegra() {
  const { INTEGRA_CONSUMER_KEY, INTEGRA_CONSUMER_SECRET, INTEGRA_CONTRATANTE } = env;
  if (!INTEGRA_CONSUMER_KEY || !INTEGRA_CONSUMER_SECRET || !INTEGRA_CONTRATANTE) {
    console.warn("Integra Contador não configurado (INTEGRA_*): guias de parcelamento desligadas.");
    return null;
  }
  return criarIntegraComFonte(
    {
      ambiente: "producao",
      contratante: INTEGRA_CONTRATANTE,
      consumerKey: INTEGRA_CONSUMER_KEY,
      consumerSecret: INTEGRA_CONSUMER_SECRET,
    },
    fonteCertificadoIntegra({
      banco: cofre ? fonteCertificadoDoBanco(db, null, cofre.decifrar) : undefined,
      env,
    }),
  );
}

const integra = montarIntegra();
// Consulta CND do SERPRO (certidão federal, "Consultar agora" na ficha). Sem CND_*, 503.
const configDaCnd = configCnd(env);
if (!configDaCnd)
  console.warn("Consulta CND não configurada (CND_*): certidão federal só pelo worker.");
// Fila do pg-boss (mesmo Postgres). Se não ligar, a API sobe sem a sincronização automática.
const fila = await criarFilaPgBoss(DATABASE_URL).catch((e) => {
  console.warn(`Fila de sincronização desligada: ${(e as Error).message}`);
  return null;
});
const app = criarServidor(db, {
  log: true,
  integra: integra ?? undefined,
  // BrasilAPI recusa (403) IPs de datacenter: a Minha Receita (mesma base) fica de reserva.
  fonteCnpj: fonteComReserva(fonteBrasilApi(), fonteMinhaReceita()),
  fila: fila?.fila,
  filaFgts: fila?.filaFgts,
  filaPgfn: fila?.filaPgfn,
  filaEnvio: fila?.filaEnvio,
  cofre,
  cnd: configDaCnd ? criarCnd(configDaCnd) : undefined,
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
