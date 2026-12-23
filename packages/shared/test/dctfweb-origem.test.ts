import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ehPagamentoDctfweb, origemDaReceitaDctfweb, saldoPorOrigemDctfweb } from "../src/index.ts";

describe("origemDaReceitaDctfweb", () => {
  it("contribuições da folha = eSocial", () => {
    assert.equal(origemDaReceitaDctfweb("1138-01", "CP PATRONAL - EMPREGADOS/AVULSOS"), 1);
    assert.equal(origemDaReceitaDctfweb("1170-01", "CP TERCEIROS - SALÁRIO EDUCAÇÃO"), 1);
    assert.equal(origemDaReceitaDctfweb("0561-07", "IRRF - TRABALHO ASSALARIADO"), 1);
  });
  it("CPRB e retenção de 11% = Reinf CP", () => {
    assert.equal(origemDaReceitaDctfweb("2985-01", "CP PATRONAL - CPRB"), 6);
    assert.equal(origemDaReceitaDctfweb("1162-01", "CP RETIDA - CESSAO MAO DE OBRA"), 6);
  });
  it("retenções e IRRF de serviços = Reinf RET", () => {
    assert.equal(origemDaReceitaDctfweb("5952-07", "RET DE CONTRIBUICOES PAGT PJ A PJ"), 7);
    assert.equal(origemDaReceitaDctfweb("1708-06", "IRRF - REMUNER SERV PRESTADOS POR PJ"), 7);
  });
  it("tributos do MIT e desconhecidos", () => {
    assert.equal(origemDaReceitaDctfweb("2089-01", "IRPJ - LUCRO PRESUMIDO"), 8);
    assert.equal(origemDaReceitaDctfweb("9999-01", "ALGO NOVO"), null);
  });
});

describe("saldoPorOrigemDctfweb", () => {
  it("soma por origem e separa o que não se sabe", () => {
    assert.deepEqual(
      saldoPorOrigemDctfweb([
        { codigo: "1138-01", descricao: "CP PATRONAL", saldo: 100.1 },
        { codigo: "1646-01", descricao: "CP PATRONAL - GILRAT", saldo: 0.2 },
        { codigo: "1708-06", descricao: "IRRF - SERV PJ", saldo: 15 },
        { codigo: "9999-01", descricao: "ALGO NOVO", saldo: 5 },
      ]),
      { 1: 100.3, 7: 15, outros: 5 },
    );
  });
});

describe("ehPagamentoDctfweb", () => {
  const d = (codigo: string) => ({ receitaPrincipal: { codigo } });
  it("1410 ou 4444 com CP = guia da DCTFWeb", () => {
    assert.equal(ehPagamentoDctfweb("1410", [d("1099")]), true);
    assert.equal(ehPagamentoDctfweb("4444", [d("1082"), d("1099")]), true);
  });
  it("só a MAED (5440) ou outra receita = não", () => {
    assert.equal(ehPagamentoDctfweb("4444", [d("5440")]), false);
    assert.equal(ehPagamentoDctfweb("3333", [d("1099")]), false);
  });
});
