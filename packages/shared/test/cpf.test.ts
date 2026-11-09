import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatarCpf, limparCpf, validarCpf } from "../src/index.ts";

// 111.444.777-35: exemplo clássico, conferido à mão (somas 162 e 204).
// 308.880.738-28: destinatário real de uma NFC-e da collection do Zen.
const VALIDOS = ["111.444.777-35", "11144477735", "308.880.738-28"];

const INVALIDOS: [string, string][] = [
  ["111.444.777-36", "segundo DV errado"],
  ["111.444.777-25", "primeiro DV errado"],
  ["", "vazio"],
  ["1114447773", "10 dígitos"],
  ["111444777355", "12 dígitos"],
  ["111 444 777 35", "espaços no lugar da máscara"],
  ["11144477735 ", "espaço no fim"],
  ["111.444.777-3A", "letra"],
  ["111/444/777-35", "barra não faz parte da máscara do CPF"],
];

describe("validarCpf", () => {
  describe("válidos", () => {
    for (const cpf of VALIDOS) {
      it(cpf, () => assert.equal(validarCpf(cpf), true));
    }
  });

  describe("inválidos", () => {
    for (const [cpf, motivo] of INVALIDOS) {
      it(`${motivo}: ${JSON.stringify(cpf)}`, () => assert.equal(validarCpf(cpf), false));
    }
  });

  // Todos os 10 passam no cálculo dos DVs; são inválidos por convenção da Receita.
  describe("dígitos repetidos", () => {
    for (let d = 0; d <= 9; d++) {
      const cpf = String(d).repeat(11);
      it(cpf, () => assert.equal(validarCpf(cpf), false));
    }
  });
});

describe("limparCpf", () => {
  it("remove . e -", () => {
    assert.equal(limparCpf("111.444.777-35"), "11144477735");
  });

  it("mantém outros caracteres para a validação rejeitar", () => {
    assert.equal(limparCpf("111 444#777"), "111 444#777");
  });
});

describe("formatarCpf", () => {
  it("aplica a máscara", () => {
    assert.equal(formatarCpf("11144477735"), "111.444.777-35");
  });

  it("é idempotente com CPF já formatado", () => {
    assert.equal(formatarCpf("111.444.777-35"), "111.444.777-35");
  });

  it("devolve o valor original quando não tem 11 caracteres", () => {
    assert.equal(formatarCpf("123"), "123");
  });
});
