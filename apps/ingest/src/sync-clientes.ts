/**
 * Traz do Zen o cadastro (nome, endereço...) dos CNPJs informados para a tabela clientes.
 * É de lá que o painel tira o nome das empresas. Não consulta o Integra (sem custo).
 *
 *   pnpm --filter @zen/ingest sync:clientes --cnpj <CNPJ> [--cnpj <outro>]
 *
 * Usa ZEN_URL, ZEN_TOKEN e DATABASE_URL do .env. Atualiza quem já estiver gravado.
 */
import { parseArgs } from "node:util";
import { createDb } from "@zen/db";
import { limparCnpj, validarCnpj } from "@zen/shared";
import { trazerCadastroDoZen } from "./cadastro-zen.ts";

const { values } = parseArgs({
  options: { cnpj: { type: "string", multiple: true } },
  strict: true,
});

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

const cnpjs = [...new Set((values.cnpj ?? []).map(limparCnpj))];
if (cnpjs.length === 0) sair("Informe ao menos um --cnpj.");
for (const c of cnpjs) if (!validarCnpj(c)) sair(`CNPJ inválido: ${c}`);

const { ZEN_URL, ZEN_TOKEN, DATABASE_URL } = process.env;
if (!ZEN_URL || !ZEN_TOKEN) sair("Defina ZEN_URL e ZEN_TOKEN no .env.");
if (!DATABASE_URL) sair("Defina DATABASE_URL no .env.");

const { db, fechar } = createDb(DATABASE_URL);
try {
  const r = await trazerCadastroDoZen(db, cnpjs, { url: ZEN_URL, token: ZEN_TOKEN });
  console.log(
    `${r.gravados} cadastro(s) gravado(s), ${r.ausentes} fora do Zen, ${r.falhas} falha(s).`,
  );
  if (r.falhas > 0) process.exitCode = 1;
} finally {
  await fechar();
}
