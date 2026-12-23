import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { lerPagamento, mesDoPeriodo } from "../src/pagtoweb.ts";

describe("mesDoPeriodo", () => {
  it("aceita os formatos conhecidos", () => {
    assert.equal(mesDoPeriodo("2026-03-31"), "2026-03");
    assert.equal(mesDoPeriodo("03/2026"), "2026-03");
    assert.equal(mesDoPeriodo("31/03/2026"), "2026-03");
    assert.equal(mesDoPeriodo("202603"), "2026-03");
    assert.equal(mesDoPeriodo("qualquer"), null);
  });
});

describe("lerPagamento", () => {
  it("lê um DAS fictício no formato da documentação", () => {
    const p = lerPagamento({
      numeroDocumento: "07202600000000001",
      tipo: {
        codigo: "02",
        descricao: "Documento de Arrecadação do Simples",
        descricaoAbreviada: "DAS",
      },
      periodoApuracao: "2026-03-31",
      dataArrecadacao: "2026-04-20T00:00:00Z",
      receitaPrincipal: { codigo: "3333", descricao: "SIMPLES" },
      valorTotal: 1234.56,
    });
    assert.equal(p?.tipo, "DAS");
    assert.equal(p?.periodo, "2026-03");
    assert.equal(p?.dataArrecadacao, "2026-04-20");
    assert.equal(p?.valorTotal, 1234.56);
  });
  it("sem número do documento: ignora", () => {
    assert.equal(lerPagamento({ valorTotal: 1 }), null);
  });
});
