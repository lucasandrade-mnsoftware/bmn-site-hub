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
import { mascararDocumentos } from "@zen/dfe-client";
import { limparCnpj, validarCnpj, validarCpf } from "@zen/shared";
import { createZen } from "@zen/zen-client";
import { eq } from "drizzle-orm";
import { gravarDocumentosFiscais, gravarNfseZen } from "./gravar.ts";
import {
  cteParaLinha,
  MODELOS,
  type ModeloSync,
  mesesDoPeriodo,
  nfceParaLinha,
  nfeParaLinha,
  nfseParaLinha,
  semRepetidos,
} from "./notas.ts";

const NOME: Record<ModeloSync, string> = {
  nfe: "NF-e",
  nfce: "NFC-e",
  cte: "CT-e",
  nfse: "NFS-e",
};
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

  let total = 0;
  let falhas = 0;
  for (const janela of mesesDoPeriodo(inicio, fim)) {
    for (const modelo of modelos) {
      const rotulo = `${NOME[modelo]} ${janela.inicio.slice(0, 7)}`;
      try {
        const periodo = { emissaoInicio: janela.inicio, emissaoFim: janela.fim };
        let quantidade = 0;
        if (modelo === "nfse") {
          // Um cliente por vez: o Type da NFS-e é do ponto de vista do cliente consultado.
          for (const documento of documentos) {
            const notas = await zen.buscarNfse({ documento, ...periodo });
            const porId = new Map(notas.map((n) => [n.id, nfseParaLinha(documento, n)]));
            await gravarNfseZen(db, [...porId.values()]);
            quantidade += porId.size;
          }
        } else {
          const filtro = { documentos, ...periodo };
          const linhas =
            modelo === "nfe"
              ? (await zen.buscarNfe(filtro)).map(nfeParaLinha)
              : modelo === "nfce"
                ? (await zen.buscarNfce(filtro)).map(nfceParaLinha)
                : (await zen.buscarCte(filtro)).map(cteParaLinha);
          const unicas = semRepetidos(linhas);
          await gravarDocumentosFiscais(db, unicas);
          quantidade = unicas.length;
        }
        total += quantidade;
        // Só contagens no console: nada de dado de cliente.
        console.log(`${rotulo}: ${quantidade} registro(s).`);
      } catch (erro) {
        falhas++;
        // ZenError não leva o token; CPF/CNPJ que aparecer na mensagem é mascarado.
        console.warn(`${rotulo}: falhou (${mascararDocumentos((erro as Error).message)}).`);
      }
    }
  }

  console.log(`Pronto: ${total} registro(s) gravado(s), ${falhas} consulta(s) com falha.`);
  if (falhas > 0) process.exitCode = 1;
} finally {
  await fechar();
}
