/**
 * Onde ficam os arquivos gerados (PDFs de guias). O banco guarda só `armazenamento` + `caminho`:
 * - `local`: caminho absoluto no computador onde o robô rodou (hoje, o worker local da PGFN);
 * - `r2`: chave do objeto no bucket do Cloudflare R2 (ainda não implementado);
 * - `banco`: id na tabela `arquivos` (no Postgres; serve quando quem grava e quem lê são
 *   containers diferentes, como o worker e a API em produção).
 * Quem grava e quem lê passa por `Armazenamento`, para trocar de um para o outro sem mexer
 * nas tabelas nem nas rotas.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { eq } from "drizzle-orm";
import type { Db } from "./client.ts";
import { arquivos } from "./schema.ts";

/** Mesma união de `ArmazenamentoArquivo` no @zen/shared. */
export type ArmazenamentoArquivo = "local" | "r2" | "banco";

export type ArquivoGuardado = { armazenamento: ArmazenamentoArquivo; caminho: string };

export interface Armazenamento {
  readonly tipo: ArmazenamentoArquivo;
  /** Grava e devolve o que vai para o banco. `chave` é relativa (ex.: `pgfn/arquivo.pdf`). */
  salvar(chave: string, dados: Uint8Array): Promise<ArquivoGuardado>;
}

/** Pasta no disco local. O caminho gravado é absoluto, para ser achado de qualquer app. */
export function armazenamentoLocal(pasta: string): Armazenamento {
  const raiz = resolve(pasta);
  return {
    tipo: "local",
    async salvar(chave, dados) {
      const caminho = join(raiz, chave);
      await mkdir(dirname(caminho), { recursive: true });
      await writeFile(caminho, dados);
      return { armazenamento: "local", caminho };
    },
  };
}

/** No Postgres (tabela `arquivos`); o caminho gravado é o id. */
export function armazenamentoBanco(db: Db): Armazenamento {
  return {
    tipo: "banco",
    async salvar(chave, dados) {
      const [a] = await db
        .insert(arquivos)
        .values({ nome: chave, dados: Buffer.from(dados) })
        .returning({ id: arquivos.id });
      if (!a) throw new Error("Falha ao guardar o arquivo.");
      return { armazenamento: "banco", caminho: String(a.id) };
    },
  };
}

/**
 * Escolhe pelo ambiente: `ARMAZENAMENTO=banco` (produção: worker e API em containers
 * diferentes), `r2` (quando existir) ou local (padrão), na `pastaLocal` informada.
 */
export function criarArmazenamento(
  env: NodeJS.ProcessEnv,
  pastaLocal: string,
  db: Db,
): Armazenamento {
  if (env.ARMAZENAMENTO === "banco") return armazenamentoBanco(db);
  if (env.ARMAZENAMENTO === "r2") {
    throw new Error("Armazenamento R2 ainda não implementado; remova ARMAZENAMENTO=r2.");
  }
  return armazenamentoLocal(pastaLocal);
}

/**
 * Lê um arquivo guardado. Local: só lê se estiver neste computador (null se não existir).
 * R2: ainda não implementado (null).
 */
export async function lerArquivoGuardado(a: ArquivoGuardado, db: Db): Promise<Buffer | null> {
  if (a.armazenamento === "banco") {
    const id = Number(a.caminho);
    if (!Number.isInteger(id)) return null;
    const [r] = await db
      .select({ dados: arquivos.dados })
      .from(arquivos)
      .where(eq(arquivos.id, id));
    return r?.dados ?? null;
  }
  if (a.armazenamento === "local") {
    if (!isAbsolute(a.caminho)) return null;
    return readFile(a.caminho).catch(() => null);
  }
  return null;
}
