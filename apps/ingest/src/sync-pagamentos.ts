/**
 * Pagamentos federais (PAGTOWEB, Integra Contador) → tabela `pagamentos`. Cobrado: uma
 * consulta por página de 100 pagamentos. Padrão: de 1º/jan do ano anterior até hoje.
 *
 *   pnpm --filter @zen/ingest sync:pagamentos --cnpj <CNPJ> [--cnpj <outro>]
 */
import { parseArgs } from "node:util";
import { clientes, createDb } from "@zen/db";
import { limparCnpj, validarCnpj } from "@zen/shared";
import { eq } from "drizzle-orm";
import { configurarIntegra } from "./config-envio.ts";
import { sincronizarPagamentosCliente } from "./integra-cliente.ts";

const { values } = parseArgs({ options: { cnpj: { type: "string", multiple: true } } });
const cnpjs = (values.cnpj ?? []).map(limparCnpj);
if (cnpjs.length === 0 || !cnpjs.every(validarCnpj)) {
  console.error("Use: sync:pagamentos --cnpj <CNPJ> [--cnpj <outro>]");
  process.exit(1);
}

const { db, fechar } = createDb(process.env.DATABASE_URL as string);
const ig = await configurarIntegra(process.env, db);
if (!ig.ok) {
  console.error(`Integra indisponível: ${ig.motivo}`);
  process.exit(1);
}
const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife" }).format(new Date());
for (const cnpj of cnpjs) {
  // Confere antes de gastar a consulta: os pagamentos só gravam para cliente cadastrado.
  const [existe] = await db
    .select({ cnpj: clientes.cnpj })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  if (!existe) {
    console.error(`…${cnpj.slice(-4)}: não está cadastrado no painel; cadastre o cliente antes.`);
    continue;
  }
  try {
    const n = await sincronizarPagamentosCliente(db, ig.integra, cnpj, hoje);
    console.log(`…${cnpj.slice(-4)}: ${n} pagamento(s) gravado(s).`);
  } catch (e) {
    console.error(`…${cnpj.slice(-4)}: falhou (${(e as Error).message.slice(0, 200)})`);
  }
}
ig.fechar();
await fechar();
