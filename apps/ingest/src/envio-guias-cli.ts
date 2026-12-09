/**
 * Manda AGORA as guias de parcelamento do mês (sem esperar o dia 10). Mesmo envio do
 * worker: registra em `envios_guia` e não repete o que já foi enviado.
 *
 *   pnpm --filter @zen/ingest envio:guias                  # todos os parcelamentos ativos
 *   pnpm --filter @zen/ingest envio:guias --cnpj <CNPJ>    # um cliente
 *   pnpm --filter @zen/ingest envio:guias --mes 2026-12
 *
 * Respeita o modo do .env: sem ENVIO_GUIAS_MODO=real, tudo vai para ENVIO_NUMERO_ENSAIO.
 * Cada guia custa consultas no Integra Contador (lista de parcelas + emissão).
 */
import { parseArgs } from "node:util";
import { createDb } from "@zen/db";
import { limparCnpj, validarCnpj } from "@zen/shared";
import { rotuloCnpj } from "./cadastro-zen.ts";
import { configurarEnvio, pausaEntreEnvios } from "./config-envio.ts";
import { enviarGuia, pedidosDoMes } from "./envio-guias.ts";

const { values } = parseArgs({
  options: { cnpj: { type: "string" }, mes: { type: "string" } },
  strict: true,
});

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife" }).format(new Date());
const mes = values.mes ?? hoje.slice(0, 7);
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) sair("--mes deve ser AAAA-MM.");
const cnpj = values.cnpj ? limparCnpj(values.cnpj) : undefined;
if (cnpj && !validarCnpj(cnpj)) sair("CNPJ inválido.");

const { DATABASE_URL } = process.env;
if (!DATABASE_URL) sair("Defina DATABASE_URL no .env.");
const { db, fechar } = createDb(DATABASE_URL);
const envio = await configurarEnvio(process.env, db);
if (!envio.ok) {
  await fechar();
  sair(`Envio de guias desligado: ${envio.motivo}.`);
}
let falhas = 0;
try {
  const pedidos = await pedidosDoMes(db, mes, cnpj);
  console.log(envio.aviso);
  console.log(`${pedidos.length} parcelamento(s) ativo(s), guias de ${mes}.`);
  for (const [i, p] of pedidos.entries()) {
    const rotulo = `${rotuloCnpj(p.cnpj)} ${p.sistema}`;
    try {
      const r = await enviarGuia({ db, ...envio.deps }, p);
      console.log(`${rotulo}: ${r}.`);
      if (r === "enviado" && i < pedidos.length - 1) await pausaEntreEnvios();
    } catch (e) {
      falhas++;
      console.warn(`${rotulo}: falhou (detalhe em envios_guia).`, (e as Error).name);
    }
  }
} finally {
  envio.fechar();
  await fechar();
}
if (falhas > 0) process.exitCode = 1;
