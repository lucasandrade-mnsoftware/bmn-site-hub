import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  booleanoZen,
  cnpjZen,
  dataBr,
  dataIso,
  dataParaZen,
  decimalBr,
  documentoOpcionalZen,
  documentoZen,
  valorZen,
} from "../src/schemas/conversores.ts";

// Os conversores são internos ao pacote (não saem pelo index.ts), por isso o import direto.

/** Valida e devolve o dado convertido, ou "ERRO" se o schema recusar. */
function converter(
  schema: { safeParse(v: unknown): { success: boolean; data?: unknown } },
  v: unknown,
) {
  const r = schema.safeParse(v);
  return r.success ? r.data : "ERRO";
}

describe("booleanoZen", () => {
  it('"True" → true', () => assert.equal(converter(booleanoZen, "True"), true));
  it('"False" → false', () => assert.equal(converter(booleanoZen, "False"), false));

  // Estrito de propósito: qualquer outra forma indica mudança no Zen e deve falhar.
  for (const v of ["true", "1", "yes", "", true]) {
    it(`recusa ${JSON.stringify(v)}`, () => assert.equal(converter(booleanoZen, v), "ERRO"));
  }
});

describe("dataBr", () => {
  it('"14/07/2022" → "2022-07-14"', () =>
    assert.equal(converter(dataBr, "14/07/2022"), "2022-07-14"));
  it("recusa data impossível (31/02)", () => assert.equal(converter(dataBr, "31/02/2022"), "ERRO"));
  it("recusa formato ISO", () => assert.equal(converter(dataBr, "2022-07-14"), "ERRO"));
  it("recusa dia/mês sem zero", () => assert.equal(converter(dataBr, "1/7/2022"), "ERRO"));
});

describe("decimalBr", () => {
  const casos: [string, number][] = [
    ["395,2", 395.2],
    ["1.234,56", 1234.56],
    ["1.000.000", 1_000_000],
    ["0", 0],
    ["-10,5", -10.5],
  ];
  for (const [entrada, esperado] of casos) {
    it(`${JSON.stringify(entrada)} → ${esperado}`, () =>
      assert.equal(converter(decimalBr, entrada), esperado));
  }

  // "395.2" é ambíguo (decimal americano ou milhar mal posto): melhor recusar.
  for (const v of ["395.2", "abc", "", 395.2]) {
    it(`recusa ${JSON.stringify(v)}`, () => assert.equal(converter(decimalBr, v), "ERRO"));
  }
});

describe("cnpjZen", () => {
  it("limpa a máscara", () =>
    assert.equal(converter(cnpjZen, "31.240.566/0001-14"), "31240566000114"));
  it("aceita alfanumérico", () =>
    assert.equal(converter(cnpjZen, "12.ABC.345/01DE-35"), "12ABC34501DE35"));
  it("recusa DV errado", () => assert.equal(converter(cnpjZen, "31240566000115"), "ERRO"));
  it("recusa CPF", () => assert.equal(converter(cnpjZen, "30888073828"), "ERRO"));
});

describe("documentoZen", () => {
  const validos: [string, string][] = [
    ["30888073828", "30888073828"],
    ["308.880.738-28", "30888073828"],
    ["97103493000127", "97103493000127"],
    ["12.ABC.345/01DE-35", "12ABC34501DE35"],
  ];
  for (const [entrada, esperado] of validos) {
    it(`${JSON.stringify(entrada)} → ${JSON.stringify(esperado)}`, () =>
      assert.equal(converter(documentoZen, entrada), esperado));
  }

  const invalidos: [string, string][] = [
    ["30888073829", "CPF com DV errado"],
    ["", "vazio"],
    ["111/444/777-35", "barra num CPF"],
    ["1114447773500", "13 caracteres"],
  ];
  for (const [entrada, motivo] of invalidos) {
    it(`recusa ${motivo}`, () => assert.equal(converter(documentoZen, entrada), "ERRO"));
  }
});

describe("documentoOpcionalZen", () => {
  it("documento válido passa como no documentoZen", () =>
    assert.equal(converter(documentoOpcionalZen, "111.444.777-35"), "11144477735"));
  it('"" → null', () => assert.equal(converter(documentoOpcionalZen, ""), null));
  it("null → null", () => assert.equal(converter(documentoOpcionalZen, null), null));

  // Opcional não é "qualquer coisa": documento presente continua sendo validado.
  for (const v of ["11144477736", "123", " ", undefined]) {
    it(`recusa ${JSON.stringify(v)}`, () =>
      assert.equal(converter(documentoOpcionalZen, v), "ERRO"));
  }
});

describe("dataIso", () => {
  it('aceita "2022-05-02"', () => assert.equal(converter(dataIso, "2022-05-02"), "2022-05-02"));
  for (const v of ["2022-02-30", "02/05/2022", "2022-05-02T00:00:00"]) {
    it(`recusa ${JSON.stringify(v)}`, () => assert.equal(converter(dataIso, v), "ERRO"));
  }
});

describe("valorZen", () => {
  it("arredonda o float32 do Zen (1040.4000244140625 → 1040.4)", () =>
    assert.equal(converter(valorZen, 1040.4000244140625), 1040.4));
  it("mantém valores já exatos", () => assert.equal(converter(valorZen, 395.2), 395.2));
  it("aceita negativo", () => assert.equal(converter(valorZen, -10.5), -10.5));

  // Texto com vírgula é trabalho do decimalBr; um não deve engolir o formato do outro.
  for (const v of ["395,2", Number.NaN, Number.POSITIVE_INFINITY]) {
    it(`recusa ${String(v)}`, () => assert.equal(converter(valorZen, v), "ERRO"));
  }
});

describe("dataParaZen", () => {
  it('"2022-01-31" → "31/01/2022"', () => assert.equal(dataParaZen("2022-01-31"), "31/01/2022"));
  it("aceita 29/02 em ano bissexto", () => assert.equal(dataParaZen("2024-02-29"), "29/02/2024"));

  // A data vem do nosso código: inválida é bug nosso, e deve lançar na hora.
  for (const v of ["2023-02-29", "31/01/2022", ""]) {
    it(`lança para ${JSON.stringify(v)}`, () => assert.throws(() => dataParaZen(v)));
  }
});
