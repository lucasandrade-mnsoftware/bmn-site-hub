import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatarCnpj, limparCnpj, validarCnpj } from "../src/index.ts";

// Casos copiados do test.ts oficial do Serpro (cnpj-alfanumerico.zip).
const VALIDOS_SERPRO = [
  "12.ABC.345/01DE-35",
  "90.021.382/0001-22",
  "90.024.778/0001-23",
  "90.025.108/0001-21",
  "90.025.255/0001-00",
  "90.024.420/0001-09",
  "90.024.781/0001-47",
  "04.740.714/0001-97",
  "44.108.058/0001-29",
  "90.024.780/0001-00",
  "90.024.779/0001-78",
  "00000000000191",
  "ABCDEFGHIJKL80",
];

const INVALIDOS_SERPRO: [string, string][] = [
  ["", "vazio"],
  ["'!@#$%&*-_=+^~", "apenas caracteres não permitidos"],
  ["$0123456789ABC", "caractere não permitido no início"],
  ["0123456?789ABC", "caractere não permitido no meio"],
  ["0123456789ABC#", "caractere não permitido no fim"],
  ["12.ABc.345/01DE-35", "letra minúscula"],
  ["0000000000019", "dígitos a menos"],
  ["000000000001911", "dígitos a mais"],
  ["0000000000019L", "letra na posição do segundo DV"],
  ["000000000001P1", "letra na posição do primeiro DV"],
  ["00000000000192", "DV inválido"],
  ["ABCDEFGHIJKL81", "DV inválido (alfanumérico)"],
  ["00000000000000", "CNPJ zerado"],
  ["00.000.000/0000-00", "CNPJ zerado com máscara"],
];

describe("validarCnpj", () => {
  describe("casos oficiais do Serpro: válidos", () => {
    for (const cnpj of VALIDOS_SERPRO) {
      it(cnpj, () => assert.equal(validarCnpj(cnpj), true));
    }
  });

  describe("casos oficiais do Serpro: inválidos", () => {
    for (const [cnpj, motivo] of INVALIDOS_SERPRO) {
      it(`${motivo}: ${JSON.stringify(cnpj)}`, () => assert.equal(validarCnpj(cnpj), false));
    }
  });

  // Garantem que caracteres fora da máscara não são "limpos" silenciosamente.
  describe("lixo junto de um CNPJ válido", () => {
    for (const cnpj of ["11.222.333/0001-81!", "11 222 333 0001 81", "11222333#000181"]) {
      it(JSON.stringify(cnpj), () => assert.equal(validarCnpj(cnpj), false));
    }
  });
});

describe("limparCnpj", () => {
  it("remove apenas . / -", () => {
    assert.equal(limparCnpj("12.ABC.345/01DE-35"), "12ABC34501DE35");
  });

  it("mantém outros caracteres para a validação rejeitar", () => {
    assert.equal(limparCnpj("11 222#333"), "11 222#333");
  });
});

describe("formatarCnpj", () => {
  it("aplica a máscara em CNPJ numérico", () => {
    assert.equal(formatarCnpj("11222333000181"), "11.222.333/0001-81");
  });

  it("aplica a máscara em CNPJ alfanumérico", () => {
    assert.equal(formatarCnpj("12ABC34501DE35"), "12.ABC.345/01DE-35");
  });

  it("é idempotente com CNPJ já formatado", () => {
    assert.equal(formatarCnpj("11.222.333/0001-81"), "11.222.333/0001-81");
  });

  it("devolve o valor original quando não tem 14 caracteres", () => {
    assert.equal(formatarCnpj("123"), "123");
  });
});
