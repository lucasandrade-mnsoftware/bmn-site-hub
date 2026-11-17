// Valores no formato do trial do Integra Contador (dados de demonstração do SERPRO).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DetalheParcelamento, PedidoParcelamento } from "@zen/dfe-client";
import { parcelamentoParaLinha } from "../src/parcelamentos.ts";

const CLIENTE = "41230567000131";

const pedido: PedidoParcelamento = {
  numero: 9001,
  dataPedido: "2017-10-02",
  situacao: "Em parcelamento",
  dataSituacao: "2017-10-07",
};

const pagamento = (mes: string, dataArrecadacao: string, valor: number) => ({
  mes,
  vencimento: `${mes}-28`,
  dataArrecadacao,
  valor,
});

describe("parcelamentoParaLinha", () => {
  it("sem detalhe: só as colunas do pedido", () => {
    assert.deepEqual(parcelamentoParaLinha(CLIENTE, "PARCMEI-ESP", pedido, null), {
      cliente: CLIENTE,
      sistema: "PARCMEI-ESP",
      numero: 9001,
      dataPedido: "2017-10-02",
      situacao: "Em parcelamento",
      dataSituacao: "2017-10-07",
    });
  });

  it("com detalhe: resume os pagamentos e guarda o original", () => {
    const original = { numero: 9001, qualquer: "coisa" };
    const detalhe: DetalheParcelamento = {
      ...pedido,
      // Fora de ordem de propósito; 0,1 + 0,2 testa a soma em centavos.
      pagamentos: [
        pagamento("2017-11", "2017-11-28", 0.2),
        pagamento("2017-12", "2017-12-20", 50.85),
        pagamento("2017-10", "2017-10-04", 0.1),
      ],
      original,
    };
    const l = parcelamentoParaLinha(CLIENTE, "PARCMEI-ESP", pedido, detalhe);
    assert.equal(l.parcelasPagas, 3);
    assert.equal(l.valorPago, 51.15);
    assert.equal(l.ultimaParcelaPaga, "2017-12");
    assert.equal(l.ultimoPagamento, "2017-12-20");
    assert.equal(l.valorUltimaParcela, 50.85);
    assert.equal(l.detalhe, original);
    assert.ok(l.detalhadoEm instanceof Date);
  });

  it("parcela paga depois de uma mais nova: última paga é a de maior mês", () => {
    const detalhe: DetalheParcelamento = {
      ...pedido,
      pagamentos: [pagamento("2018-03", "2018-03-10", 10), pagamento("2018-01", "2018-04-02", 12)],
      original: {},
    };
    const l = parcelamentoParaLinha(CLIENTE, "PARCSN", pedido, detalhe);
    assert.equal(l.ultimaParcelaPaga, "2018-03");
    assert.equal(l.valorUltimaParcela, 10);
    assert.equal(l.ultimoPagamento, "2018-04-02");
  });

  it("detalhe sem pagamentos", () => {
    const l = parcelamentoParaLinha(CLIENTE, "PARCSN", pedido, {
      ...pedido,
      pagamentos: [],
      original: {},
    });
    assert.equal(l.parcelasPagas, 0);
    assert.equal(l.valorPago, 0);
    assert.equal(l.ultimaParcelaPaga, null);
    assert.equal(l.ultimoPagamento, null);
  });
});
