/**
 * Onde ficam os arquivos gerados (PDFs de guias). O banco guarda só `armazenamento` + `caminho`:
 * - `local`: caminho absoluto no computador onde o robô rodou (hoje, o worker local da PGFN);
 * - `r2`: chave do objeto no bucket do Cloudflare R2 (ainda não implementado).
 * Quem grava e quem lê passa por `Armazenamento`, para trocar de um para o outro sem mexer
 * nas tabelas nem nas rotas.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";

/** Mesma união de `ArmazenamentoArquivo` no @zen/shared. */
export type ArmazenamentoArquivo = "local" | "r2";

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

/**
 * Escolhe pelo ambiente: `ARMAZENAMENTO=r2` (quando o R2 existir) ou local (padrão), na
 * `pastaLocal` informada.
 */
export function criarArmazenamento(env: NodeJS.ProcessEnv, pastaLocal: string): Armazenamento {
  if (env.ARMAZENAMENTO === "r2") {
    throw new Error("Armazenamento R2 ainda não implementado; remova ARMAZENAMENTO=r2.");
  }
  return armazenamentoLocal(pastaLocal);
}

/**
 * Lê um arquivo guardado. Local: só lê se estiver neste computador (null se não existir).
 * R2: ainda não implementado (null).
 */
export async function lerArquivoGuardado(a: ArquivoGuardado): Promise<Buffer | null> {
  if (a.armazenamento === "local") {
    if (!isAbsolute(a.caminho)) return null;
    return readFile(a.caminho).catch(() => null);
  }
  return null;
}
