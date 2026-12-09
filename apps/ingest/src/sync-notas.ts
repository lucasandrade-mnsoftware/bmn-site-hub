/**
 * Traz do Q-Drive (Zen) as NF-e, NFC-e e CT-e dos clientes para `documentos_fiscais` e as
 * NFS-e para `nfse_zen` (a NFS-e é consultada um cliente por vez).
 *
 *   pnpm --filter @zen/ingest sync:notas                       # clientes ativos, mês passado até hoje
 *   pnpm --filter @zen/ingest sync:notas --cnpj <CNPJ> [--cnpj <outro>]
 *   pnpm --filter @zen/ingest sync:notas --inicio 2026-01-01 --fim 2026-06-30 [--modelo nfse]
 *
 * Usa ZEN_URL, ZEN_TOKEN e DATABASE_URL do .env. Pode rodar de novo à vontade (upsert):
 * o que mudou no Zen (cancelamento, manifestação) é atualizado. Consulta mês a mês; um
 * mês que falha não impede os outros, e o comando termina com erro para avisar.
 */
import { parseArgs } from "node:util";
import { clientes, createDb } from "@zen/db";
import { limparCnpj, validarCnpj, validarCpf } from "@zen/shared";
import { createZen } from "@zen/zen-client";
import { eq } from "drizzle-orm";
import { MODELOS, type ModeloSync } from "./notas.ts";
import { NOME_MODELO as NOME, sincronizarNotas } from "./notas-sync.ts";

const DATA = /^\d{4}-\d{2}-\d{2}$/;

const { values } = parseArgs({
  options: {
    cnpj: { type: "string", multiple: true },
    inicio: { type: "string" },
    fim: { type: "string" },
    modelo: { type: "string", multiple: true },
  },
  strict: true,
});

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

/** Hoje no fuso de Recife (AAAA-MM-DD). */
const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife" }).format(new Date());
/** Padrão: do dia 1 do mês passado até hoje (pega notas que chegam atrasadas no Zen). */
const mesPassado = (() => {
  const [a, m] = hoje.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10);
})();

const inicio = values.inicio ?? mesPassado;
const fim = values.fim ?? hoje;
if (!DATA.test(inicio) || !DATA.test(fim)) sair("Datas no formato AAAA-MM-DD.");
if (inicio > fim) sair("--inicio é posterior a --fim.");

const modelos = (values.modelo ?? [...MODELOS]) as ModeloSync[];
for (const m of modelos) if (!MODELOS.includes(m)) sair(`--modelo deve ser ${MODELOS.join(", ")}.`);

const informados = [...new Set((values.cnpj ?? []).map(limparCnpj))];
for (const c of informados) if (!validarCnpj(c) && !validarCpf(c)) sair(`CPF/CNPJ inválido: ${c}`);

const { ZEN_URL, ZEN_TOKEN, DATABASE_URL } = process.env;
if (!ZEN_URL || !ZEN_TOKEN) sair("Defina ZEN_URL e ZEN_TOKEN no .env.");
if (!DATABASE_URL) sair("Defina DATABASE_URL no .env.");

const { db, fechar } = createDb(DATABASE_URL);
const zen = createZen({ url: ZEN_URL, token: ZEN_TOKEN });

try {
  const documentos =
    informados.length > 0
      ? informados
      : (
          await db.select({ cnpj: clientes.cnpj }).from(clientes).where(eq(clientes.ativo, true))
        ).map((c) => c.cnpj);
  if (documentos.length === 0) {
    sair("Nenhum cliente ativo no cadastro. Cadastre em /clientes ou use --cnpj.");
  }

  console.log(
    `${documentos.length} cliente(s), ${modelos.map((m) => NOME[m]).join(", ")}, de ${inicio} a ${fim}.`,
  );

  const r = await sincronizarNotas(db, zen, {
    documentos,
    inicio,
    fim,
    modelos,
    // Só contagens no console: nada de dado de cliente.
    aoTerminarMes: (rotulo, quantidade) => console.log(`${rotulo}: ${quantidade} registro(s).`),
  });
  for (const f of r.falhas) console.warn(`${f.replace(": ", ": falhou (")}).`);
  const falhas = r.falhas.length;
  console.log(`Pronto: ${r.total} registro(s) gravado(s), ${falhas} consulta(s) com falha.`);
  if (falhas > 0) process.exitCode = 1;
} finally {
  await fechar();
}
