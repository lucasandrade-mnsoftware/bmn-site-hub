import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatarReais } from "../src/index.ts";

// O Intl separa "R$" do número com espaço não separável (U+00A0), não espaço comum.
// fromCharCode em vez de um escape unicode na string: o Biome troca o escape pelo caractere invisível.
const NBSP = String.fromCharCode(0xa0);

describe("formatarReais", () => {
  it("formata valor positivo com milhar e centavos", () => {
    assert.equal(formatarReais(1234.56), `R$${NBSP}1.234,56`);
  });

  it("formata valor negativo", () => {
    assert.equal(formatarReais(-1234.5), `-R$${NBSP}1.234,50`);
  });

  it("formata zero", () => {
    assert.equal(formatarReais(0), `R$${NBSP}0,00`);
  });

  it("formata milhões", () => {
    assert.equal(formatarReais(1_000_000), `R$${NBSP}1.000.000,00`);
  });

  describe("arredondamento", () => {
    it("arredonda 1.005 para cima (toFixed daria 1.00)", () => {
      assert.equal(formatarReais(1.005), `R$${NBSP}1,01`);
    });

    it("absorve o erro de ponto flutuante de 0.1 + 0.2", () => {
      assert.equal(formatarReais(0.1 + 0.2), `R$${NBSP}0,30`);
    });
  });

  describe("menos zero", () => {
    for (const valor of [-0, -0.001, -0.004999]) {
      it(`${Object.is(valor, -0) ? "-0" : valor} não mostra sinal`, () => {
        assert.equal(formatarReais(valor), `R$${NBSP}0,00`);
      });
    }

    it("-0.005 é um centavo de verdade e mantém o sinal", () => {
      assert.equal(formatarReais(-0.005), `-R$${NBSP}0,01`);
    });
  });

  describe("valores não finitos", () => {
    for (const valor of [NaN, Infinity, -Infinity]) {
      it(`${valor} vira "—"`, () => assert.equal(formatarReais(valor), "—"));
    }
  });
});
