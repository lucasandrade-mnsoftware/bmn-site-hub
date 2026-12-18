import type { NaturezaPgfn } from "./contratos.ts";

export const NOME_NATUREZA_PGFN: Record<NaturezaPgfn, string> = {
  simples: "Simples Nacional",
  previdenciario: "Previdenciário",
  demais: "Demais débitos",
  outro: "Outro",
};
