/**
 * Sincroniza as NFS-e do ADN para o banco, continuando do cursor salvo de cada CNPJ.
 *
 *   pnpm --filter @zen/ingest sync:nfse --cnpj <CNPJ> [--cnpj <outro>] [--max-lotes 100]
 *
 * Usa CERTIFICADO_PFX/CERTIFICADO_SENHA e DATABASE_URL do .env da raiz. O certificado
 * precisa ser da mesma raiz do CNPJ consultado (ou ter procuração dele).
 * Pode rodar quantas vezes quiser: o que já foi gravado não volta, e um erro no meio
 * não perde nada (cada lote é uma transação com o cursor).
 *
 * Por enquanto é um comando manual; o agendamento (pg-boss) vem depois.
 */
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createDb } from "@zen/db";
import {
  criarAgente,
  criarDistribuicaoNfse,
  DfeError,
  sincronizarNfse,
  transporteHttps,
} from "@zen/dfe-client";
import { limparCnpj, validarCnpj } from "@zen/shared";
import { gravarLoteNfse, lerCursor } from "./gravar.ts";
import { converterLoteNfse } from "./nfse.ts";

const { values } = parseArgs({
  options: {
    cnpj: { type: "string", multiple: true },
    "max-lotes": { type: "string", default: "100" },
  },
  strict: true,
});

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

const cnpjs = (values.cnpj ?? []).map(limparCnpj);
if (cnpjs.length === 0) sair("Informe ao menos um --cnpj.");
for (const c of cnpjs) if (!validarCnpj(c)) sair(`CNPJ inválido: ${c}`);
const maxLotes = Number(values["max-lotes"]);
if (!Number.isSafeInteger(maxLotes) || maxLotes < 1) sair("--max-lotes deve ser inteiro >= 1.");

const { CERTIFICADO_PFX, CERTIFICADO_SENHA, DATABASE_URL } = process.env;
if (!CERTIFICADO_PFX || CERTIFICADO_SENHA === undefined) {
  sair("Defina CERTIFICADO_PFX e CERTIFICADO_SENHA no .env.");
}
if (!DATABASE_URL) sair("Defina DATABASE_URL no .env.");

const agente = criarAgente({ pfx: await readFile(CERTIFICADO_PFX), senha: CERTIFICADO_SENHA });
const consultar = criarDistribuicaoNfse({
  transporte: transporteHttps(agente),
  ambiente: "producao",
});
const { db, fechar } = createDb(DATABASE_URL);

/** Só o final do CNPJ no console: o resto é dado de cliente. */
const rotulo = (cnpj: string) => `CNPJ …${cnpj.slice(-6)}`;

let falhou = false;
try {
  for (const cnpj of cnpjs) {
    const inicio = await lerCursor(db, "nfse", cnpj);
    let notas = 0;
    let eventos = 0;
    try {
      const r = await sincronizarNfse(consultar, {
        interessado: { cnpj },
        ultNSU: inicio,
        maxLotes,
        pausaEntreLotesMs: 1_000,
        aoReceberLote: async (documentos, ultNSU) => {
          const lote = converterLoteNfse(cnpj, documentos);
          await gravarLoteNfse(db, cnpj, lote, ultNSU);
          notas += lote.notas.length;
          eventos += lote.eventos.length;
        },
      });
      console.log(
        `${rotulo(cnpj)}: NSU ${inicio} → ${r.ultNSU} | ${r.lotes} lote(s) | ` +
          `${notas} nota(s), ${eventos} evento(s) | ` +
          (r.fimDaFila ? "fila em dia" : "ainda há documentos: rode de novo"),
      );
    } catch (erro) {
      falhou = true;
      const extra =
        erro instanceof DfeError
          ? ` [${erro.codigo ?? erro.status ?? ""}${erro.temporario ? ", temporário" : ""}]`
          : "";
      console.error(`${rotulo(cnpj)}: ${(erro as Error).message}${extra}`);
      console.error(
        `  (gravado até onde deu; ${notas} nota(s) e ${eventos} evento(s) nesta rodada)`,
      );
    }
  }
} finally {
  await fechar();
  agente.destroy();
}
if (falhou) process.exit(1);
