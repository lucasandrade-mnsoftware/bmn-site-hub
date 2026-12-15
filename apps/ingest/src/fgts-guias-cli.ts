/**
 * Emite as guias do FGTS Digital (GFD) de um ou mais CNPJs numa competência e salva os PDFs.
 * Rode primeiro com UMA empresa e veja no log como o PDF chegou (download, aba ou embutido).
 *
 *   pnpm --filter @zen/ingest fgts:guias --cnpj <CNPJ> --competencia MM/AAAA [--saida pasta]
 *
 * Precisa de DATABASE_URL e das INFISICAL_* (certificados cifrados no banco) e do Chromium do
 * Playwright (uma vez: pnpm --filter @zen/ingest exec playwright install chromium).
 * Os PDFs e as evidências têm dados de clientes: ficam em pastas fora do git.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createDb } from "@zen/db";
import { configCofre, criarCofreInfisical } from "@zen/dfe-client";
import { limparCnpj, validarCnpj } from "@zen/shared";
import { rotuloCnpj } from "./cadastro-zen.ts";
import { emitirGuiasFgts } from "./fgts/emitir.ts";
import { ehCompetencia } from "./fgts/leitura.ts";

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    cnpj: { type: "string", multiple: true },
    competencia: { type: "string" },
    saida: { type: "string" },
  },
  strict: true,
});
const cnpjs = (values.cnpj ?? []).map(limparCnpj);
if (cnpjs.length === 0) sair("Informe ao menos um --cnpj.");
for (const c of cnpjs) if (!validarCnpj(c)) sair(`CNPJ inválido: ${rotuloCnpj(c)}`);
const competencia = values.competencia ?? "";
if (!ehCompetencia(competencia)) sair("Informe --competencia no formato MM/AAAA.");

const { DATABASE_URL } = process.env;
if (!DATABASE_URL) sair("Defina DATABASE_URL.");
const configDoCofre = configCofre(process.env);
if (!configDoCofre) sair("Defina as INFISICAL_* (os certificados ficam cifrados no Infisical).");

const pastaSaida = resolve(values.saida ?? "fgts-guias");
const { db, fechar } = createDb(DATABASE_URL);
try {
  const linhas = await emitirGuiasFgts(
    {
      db,
      cofre: criarCofreInfisical(configDoCofre),
      evidencias: join(pastaSaida, "evidencias"),
      log: (m) => console.log(m),
    },
    cnpjs,
    competencia,
  );
  await mkdir(pastaSaida, { recursive: true });
  for (const l of linhas) {
    let arquivo = "";
    if (l.pdf) {
      const nome = `fgts-${l.cnpj}-${competencia.replace("/", "-")}-${(l.tipo ?? "guia").replace(/\W+/g, "_")}-${(l.vencimento ?? "").replaceAll("/", "-")}.pdf`;
      arquivo = join(pastaSaida, nome);
      await writeFile(arquivo, l.pdf);
    }
    // Sem senha, PFX ou cookies: só o resultado de cada guia.
    console.log(
      [
        rotuloCnpj(l.cnpj),
        l.razaoSocial ?? "-",
        l.competencia,
        l.tipo ?? "-",
        l.vencimento ?? "-",
        l.valor === null ? "-" : `R$ ${l.valor.toFixed(2).replace(".", ",")}`,
        l.via ?? "-",
        l.status,
        l.comoPdf ? `PDF por ${l.comoPdf}` : "",
        arquivo,
        l.detalhe ?? "",
      ]
        .filter(Boolean)
        .join(" | "),
    );
  }
} finally {
  await fechar();
}
