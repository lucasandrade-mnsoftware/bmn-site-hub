import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { totalDebitoDeclaracaoPgdas } from "../src/pgdasd.ts";

// Trecho fictício no formato do PDF da declaração (seção 2.8).
const texto = (linha: string) => `2.8) Total Geral da Empresa
Total do Débito Declarado (exigível + suspenso) (R$)
IRPJ CSLL COFINS PIS/Pasep INSS/CPP ICMS IPI ISS Total
${linha}
Total do Débito com Exigibilidade Suspensa (R$)`;

describe("totalDebitoDeclaracaoPgdas", () => {
  it("mês zerado", () => {
    assert.equal(
      totalDebitoDeclaracaoPgdas(texto("0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00")),
      0,
    );
  });
  it("mês com débito", () => {
    assert.equal(
      totalDebitoDeclaracaoPgdas(texto("10,00 5,00 20,00 4,00 80,00 0,00 0,00 1.000,00 1.119,00")),
      1119,
    );
  });
  it("sem a seção: null", () => {
    assert.equal(totalDebitoDeclaracaoPgdas("nada"), null);
  });
});
