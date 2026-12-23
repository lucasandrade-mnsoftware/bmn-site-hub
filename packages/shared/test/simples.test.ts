import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ATIVIDADES_SIMPLES,
  atividadeParaExterior,
  ehAtividadeSimples,
  ehOperacaoDeDeclaracao,
  estadoMesSimples,
  nomeTributoSimples,
  prazoDeclaracaoSimples,
  proximoVencimentoSimples,
  receitasPorMercado,
  resumirMesSimples,
  situacaoPagamentoSimples,
} from "../src/simples.ts";

describe("tabelas do PGDAS-D", () => {
  it("atividades de 1 a 43, sem repetição", () => {
    const ids = ATIVIDADES_SIMPLES.flatMap((g) => g.atividades.map((a) => a.id));
    assert.equal(ids.length, 43);
    assert.deepEqual(
      [...ids].sort((a, b) => a - b),
      Array.from({ length: 43 }, (_, i) => i + 1),
    );
    assert.equal(ehAtividadeSimples(43), true);
    assert.equal(ehAtividadeSimples(44), false);
  });

  it("nome do tributo, com reserva para código desconhecido", () => {
    assert.equal(nomeTributoSimples(1006), "INSS/CPP");
    assert.equal(nomeTributoSimples(9999), "Tributo 9999");
  });

  it("declaração x DAS pelo tipo de operação", () => {
    assert.equal(ehOperacaoDeDeclaracao("Original"), true);
    assert.equal(ehOperacaoDeDeclaracao("Retificadora"), true);
    assert.equal(ehOperacaoDeDeclaracao("Geração de DAS"), false);
    assert.equal(ehOperacaoDeDeclaracao("DAS Avulso"), false);
  });
});

describe("receitasPorMercado", () => {
  it("separa interna e externa pelas atividades, sem erro de centavos", () => {
    assert.equal(atividadeParaExterior(3), true);
    assert.equal(atividadeParaExterior(1), false);
    assert.deepEqual(
      receitasPorMercado([
        { idAtividade: 1, valor: 0.1 },
        { idAtividade: 11, valor: 0.2 },
        { idAtividade: 29, valor: 1000.55 },
      ]),
      { interna: 0.3, externa: 1000.55 },
    );
  });

  it("sem atividades, receitas zeradas", () => {
    assert.deepEqual(receitasPorMercado([]), { interna: 0, externa: 0 });
  });
});

describe("resumirMesSimples", () => {
  const op = (o: Partial<Parameters<typeof resumirMesSimples>[1][number]>) => ({
    declaracao: true,
    tipo: "Original",
    data: "2026-10-10T10:00:00-03:00",
    malha: null,
    dasPago: null,
    ...o,
  });

  it("mês sem operações", () => {
    assert.deepEqual(resumirMesSimples("2026-10", []), {
      periodo: "2026-10",
      declarada: false,
      retificada: false,
      malha: null,
      dasEmitidos: 0,
      pago: false,
    });
  });

  it("retificada, malha da declaração mais recente, DAS pago", () => {
    const r = resumirMesSimples("2026-10", [
      op({ malha: "Retida em Malha" }),
      op({ tipo: "Retificadora", data: "2026-10-20T10:00:00-03:00", malha: "Liberada" }),
      op({ declaracao: false, tipo: "Geração de DAS", dasPago: false }),
      op({ declaracao: false, tipo: "Geração de DAS", dasPago: true }),
    ]);
    assert.equal(r.declarada, true);
    assert.equal(r.retificada, true);
    assert.equal(r.malha, "Liberada");
    assert.equal(r.dasEmitidos, 2);
    assert.equal(r.pago, true);
  });
});

describe("estadoMesSimples", () => {
  const mes = (m: Partial<ReturnType<typeof resumirMesSimples>>) => ({
    ...resumirMesSimples("2026-09", []),
    ...m,
  });
  const HOJE = "2026-11-19";

  it("prazo é dia 20 do mês seguinte, virando o ano", () => {
    assert.equal(prazoDeclaracaoSimples("2026-09"), "2026-10-20");
    assert.equal(prazoDeclaracaoSimples("2026-12"), "2027-01-20");
  });

  it("declarado: pago ou sem pagamento", () => {
    assert.equal(estadoMesSimples(mes({ declarada: true, pago: true }), "2026-09", HOJE), "pago");
    assert.equal(estadoMesSimples(mes({ declarada: true }), "2026-09", HOJE), "sem-pagamento");
  });

  it("malha vale mais que pagamento; liberada não é malha", () => {
    const retida = mes({ declarada: true, pago: true, malha: "Retida em Malha" });
    assert.equal(estadoMesSimples(retida, "2026-09", HOJE), "malha");
    const liberada = mes({ declarada: true, pago: true, malha: "Liberada" });
    assert.equal(estadoMesSimples(liberada, "2026-09", HOJE), "pago");
  });

  it("sem declaração: atrasada depois do prazo, a declarar antes, futuro no mês corrente", () => {
    assert.equal(estadoMesSimples(undefined, "2026-09", HOJE), "atrasada");
    assert.equal(estadoMesSimples(undefined, "2026-10", HOJE), "a-declarar");
    // 20/11/2026 é feriado (sexta): o prazo de outubro vai para segunda, 23/11.
    assert.equal(estadoMesSimples(undefined, "2026-10", "2026-11-21"), "a-declarar");
    assert.equal(estadoMesSimples(undefined, "2026-10", "2026-11-24"), "atrasada");
    assert.equal(estadoMesSimples(undefined, "2026-11", HOJE), "futuro");
    assert.equal(estadoMesSimples(undefined, "2026-12", HOJE), "futuro");
  });
});

describe("situacaoPagamentoSimples", () => {
  const hoje = "2026-12-01";
  it("agrupa os estados do mês", () => {
    assert.equal(situacaoPagamentoSimples("pago", "2026-10", hoje), "pago");
    assert.equal(situacaoPagamentoSimples("malha", "2026-10", hoje), "malha");
    assert.equal(situacaoPagamentoSimples("atrasada", "2026-09", hoje), "sem-declaracao");
    assert.equal(situacaoPagamentoSimples("a-declarar", "2026-11", hoje), "pendente");
    assert.equal(situacaoPagamentoSimples("futuro", "2026-12", hoje), null);
  });

  it("declarado sem DAS pago: pendente até o vencimento, depois DAS vencido", () => {
    assert.equal(situacaoPagamentoSimples("sem-pagamento", "2026-11", hoje), "pendente");
    assert.equal(situacaoPagamentoSimples("sem-pagamento", "2026-09", hoje), "das-vencido");
    // 20/11/2026 é feriado: o DAS de outubro vence em 23/11.
    assert.equal(situacaoPagamentoSimples("sem-pagamento", "2026-10", "2026-11-21"), "pendente");
    assert.equal(situacaoPagamentoSimples("sem-pagamento", "2026-10", "2026-11-24"), "das-vencido");
  });
});

describe("proximoVencimentoSimples", () => {
  it("até o vencimento: o do mês passado; depois: o do mês atual", () => {
    // 20/12/2026 é domingo: vence segunda, 21/12.
    assert.deepEqual(proximoVencimentoSimples("2026-12-01"), {
      periodo: "2026-11",
      vencimento: "2026-12-21",
    });
    assert.deepEqual(proximoVencimentoSimples("2026-12-21"), {
      periodo: "2026-11",
      vencimento: "2026-12-21",
    });
    assert.deepEqual(proximoVencimentoSimples("2026-12-22"), {
      periodo: "2026-12",
      vencimento: "2027-01-20",
    });
  });

  it("feriado: 20/11/2026 vira 23/11", () => {
    assert.deepEqual(proximoVencimentoSimples("2026-11-21"), {
      periodo: "2026-10",
      vencimento: "2026-11-23",
    });
  });

  it("vira o ano", () => {
    assert.deepEqual(proximoVencimentoSimples("2027-01-05"), {
      periodo: "2026-12",
      vencimento: "2027-01-20",
    });
  });
});

describe("estadoMesSimples: parcelado", () => {
  it("declarado sem DAS pago, mas parcelado = parcelado (conta como em dia)", () => {
    const mes = {
      periodo: "2026-01",
      declarada: true,
      retificada: false,
      malha: null,
      dasEmitidos: 1,
      pago: false,
      parcelado: true,
    };
    assert.equal(estadoMesSimples(mes, "2026-01", "2026-12-23"), "parcelado");
    assert.equal(situacaoPagamentoSimples("parcelado", "2026-01", "2026-12-23"), "pago");
  });
});

describe("estadoMesSimples: sem valor devido", () => {
  it("declarado zerado = sem-valor (conta como em dia)", () => {
    const mes = {
      periodo: "2026-01",
      declarada: true,
      retificada: false,
      malha: null,
      dasEmitidos: 0,
      pago: false,
      semValorDevido: true,
    };
    assert.equal(estadoMesSimples(mes, "2026-01", "2026-12-23"), "sem-valor");
    assert.equal(situacaoPagamentoSimples("sem-valor", "2026-01", "2026-12-23"), "pago");
  });
});
