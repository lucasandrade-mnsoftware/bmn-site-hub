/**
 * API do dashboard. Lê do banco; chamadas externas: o Integra Contador (parcelas, guias,
 * PGDAS-D) e a consulta pública de CNPJ (BrasilAPI) que preenche o cadastro de clientes.
 * Não conhece o token do Zen.
 *
 *   pnpm --filter @zen/api dev     # recarrega ao salvar
 */
import { readFile } from "node:fs/promises";
import { createDb } from "@zen/db";
import { type ClienteIntegra, criarAgente, criarIntegra, transporteHttps } from "@zen/dfe-client";
import { fonteBrasilApi } from "./services/receita-cnpj.ts";
import { criarServidor } from "./servidor.ts";

const env = process.env;
const { DATABASE_URL, API_PORT = "3333" } = env;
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
    INTEGRA_CERTIFICADO_PFX,
    INTEGRA_CERTIFICADO_SENHA,
  } = env;
  if (
    !INTEGRA_CONSUMER_KEY ||
    !INTEGRA_CONSUMER_SECRET ||
    !INTEGRA_CONTRATANTE ||
    !INTEGRA_CERTIFICADO_PFX ||
    INTEGRA_CERTIFICADO_SENHA === undefined
  ) {
    console.warn("Integra Contador não configurado (INTEGRA_*): guias de parcelamento desligadas.");
    return null;
  }
  const agente = criarAgente({
    pfx: await readFile(INTEGRA_CERTIFICADO_PFX),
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
const app = criarServidor(db, {
  log: true,
  integra: integra?.integra,
  fonteCnpj: fonteBrasilApi(),
});
app.addHook("onClose", async () => {
  integra?.fechar();
  await fechar();
});

// Só na máquina local enquanto não houver login.
await app.listen({ host: "127.0.0.1", port: Number(API_PORT) });

for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.once(sinal, () => void app.close().then(() => process.exit(0)));
}
