/**
 * Confere os XMLs de NFS-e baixados pelo probe contra o leitor (lerNfse/lerEventoNfse).
 * Imprime só contagens e caminhos de erro, nunca valores.
 *
 *   node scripts/conferir-nfse.ts
 */
import { readdir, readFile } from "node:fs/promises";
import { ZodError } from "zod";
import { lerEventoNfse, lerNfse, raizXml } from "../src/index.ts";

const raiz = new URL("../probe-output/", import.meta.url);
const contagem = new Map<string, number>();
const somar = (k: string) => contagem.set(k, (contagem.get(k) ?? 0) + 1);

for (const pasta of await readdir(raiz)) {
  for (const arquivo of await readdir(new URL(`${pasta}/`, raiz))) {
    if (!arquivo.startsWith("nfse-")) continue;
    const xml = await readFile(new URL(`${pasta}/${arquivo}`, raiz), "utf8");
    const tipo = raizXml(xml) ?? "?";
    try {
      if (tipo === "NFSe") {
        const n = lerNfse(xml);
        somar(
          `NFSe ok (emitida por ${n.emitidaPor}, ISS ${n.tributacaoIss}, retido ${n.issRetido})`,
        );
      } else if (tipo === "evento") {
        const e = lerEventoNfse(xml);
        somar(`evento ${e.tipo} ok (cancela: ${e.cancela})`);
      } else somar(`raiz desconhecida: ${tipo}`);
    } catch (erro) {
      if (erro instanceof ZodError) {
        for (const i of erro.issues) somar(`${tipo} ERRO ${i.path.join(".")}: ${i.code}`);
      } else somar(`${tipo} ERRO ${(erro as Error).message}`);
    }
  }
}
for (const [k, v] of [...contagem].sort()) console.log(`${String(v).padStart(3)}  ${k}`);
