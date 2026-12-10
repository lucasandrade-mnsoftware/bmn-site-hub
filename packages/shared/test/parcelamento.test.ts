import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ehSistemaParcelamento,
  NOME_SISTEMA_PARCELAMENTO,
  parcelamentoAtivo,
  SISTEMAS_PARCELAMENTO,
} from "../src/parcelamento.ts";

describe("parcelamentoAtivo", () => {
  it("situações vistas no trial do Integra Contador", () => {
    assert.equal(parcelamentoAtivo("Em parcelamento"), true);
    assert.equal(parcelamentoAtivo("Encerrado a Pedido do Contribuinte"), false);
    assert.equal(parcelamentoAtivo("Encerrado Pedido do Contribuinte"), false);
    assert.equal(parcelamentoAtivo("Encerrado por Rescisão"), false);
  });

  it("situação desconhecida conta como ativa (não some da lista)", () => {
    assert.equal(parcelamentoAtivo("Aguardando pagamento da primeira parcela"), true);
  });

  it("ignora caixa e espaços no início", () => {
    assert.equal(parcelamentoAtivo("  ENCERRADO por rescisão"), false);
  });
});

describe("sistemas de parcelamento", () => {
  it("todo sistema tem nome", () => {
    for (const s of SISTEMAS_PARCELAMENTO) assert.ok(NOME_SISTEMA_PARCELAMENTO[s]);
  });

  it("reconhece só os idSistema do Integra", () => {
    assert.equal(ehSistemaParcelamento("PARCSN-ESP"), true);
    assert.equal(ehSistemaParcelamento("PARCSN_ESP"), false);
    assert.equal(ehSistemaParcelamento("PGFN"), false);
  });
});

describe("grupoParcelamento", () => {
  it("as quatro *MEI são do MEI; as outras, do Simples", async () => {
    const { SISTEMAS_POR_GRUPO, tipoGuiaParcelamento } = await import("../src/parcelamento.ts");
    assert.deepEqual(SISTEMAS_POR_GRUPO.mei, ["PARCMEI", "PARCMEI-ESP", "PERTMEI", "RELPMEI"]);
    assert.deepEqual(SISTEMAS_POR_GRUPO.simples, ["PARCSN", "PARCSN-ESP", "PERTSN", "RELPSN"]);
    assert.equal(tipoGuiaParcelamento("PERTMEI"), "parcelamento_mei");
    assert.equal(tipoGuiaParcelamento("RELPSN"), "parcelamento_simples");
  });
});
