import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  analisarPrestacoesPgfn,
  type LinhaPrestacaoPgfn,
  lerValorSispar,
  situacaoPrestacaoPgfn,
} from "../src/index.ts";

const linha = (prestacao: string, vencimento: string, saldo: number, paga: boolean) =>
  ({ prestacao, vencimento, saldo, paga }) satisfies LinhaPrestacaoPgfn;

describe("lerValorSispar", () => {
  it("lê valor brasileiro", () => {
    assert.equal(lerValorSispar("24.623,80"), 24623.8);
    assert.equal(lerValorSispar("0,00"), 0);
    assert.equal(lerValorSispar("—"), null);
  });
});

describe("analisarPrestacoesPgfn", () => {
  const base = [
    linha("0013", "30/10/2026", 0, true),
    linha("0014", "30/11/2026", 24623.8, false),
    linha("0015", "30/12/2026", 24623.8, false),
    linha("0016", "29/01/2027", 24623.8, false),
  ];

  it("parcela anterior em aberto = com pendências (futuras não contam)", () => {
    const a = analisarPrestacoesPgfn(base, "2026-12");
    assert.equal(a?.situacao, "com_pendencias");
    assert.equal(a?.mesPago, false);
    assert.deepEqual(a?.pendencias, [
      { prestacao: "0014", vencimento: "30/11/2026", valor: 24623.8 },
    ]);
  });

  it("sem atraso e mês em aberto = a pagar", () => {
    assert.equal(analisarPrestacoesPgfn(base, "2026-11")?.situacao, "mes_a_pagar");
  });

  it("mês pago sem atraso = paga", () => {
    const a = analisarPrestacoesPgfn(base, "2026-10");
    assert.equal(a?.situacao, "mes_pago");
    assert.equal(a?.mesPago, true);
  });

  it("pendência manda no status mesmo com o mês pago", () => {
    const a = analisarPrestacoesPgfn(
      [linha("1", "30/11/2026", 10, false), linha("2", "30/12/2026", 0, true)],
      "2026-12",
    );
    assert.equal(a?.situacao, "com_pendencias");
    assert.equal(a?.mesPago, true);
  });

  it("restantes = prestações sem pagamento (atrasadas, a do mês e as seguintes)", () => {
    assert.equal(analisarPrestacoesPgfn(base, "2026-12")?.restantes, 3);
  });

  it("sem a prestação do mês = null", () => {
    assert.equal(analisarPrestacoesPgfn(base, "2030-01"), null);
  });
});

describe("situacaoPrestacaoPgfn", () => {
  const p = (vencimento: string, saldo: number | null) => ({
    prestacao: "1",
    vencimento,
    valor: 258.81,
    saldo,
    pagamento: null,
  });
  it("saldo 0 = paga; vencida com saldo = em atraso; senão a pagar", () => {
    assert.equal(situacaoPrestacaoPgfn(p("30/11/2026", 0), "2026-12-29"), "paga");
    assert.equal(situacaoPrestacaoPgfn(p("30/11/2026", 258.81), "2026-12-29"), "em_atraso");
    assert.equal(situacaoPrestacaoPgfn(p("29/01/2027", 258.81), "2026-12-29"), "a_pagar");
    assert.equal(situacaoPrestacaoPgfn(p("29/12/2026", 258.81), "2026-12-29"), "a_pagar");
  });
});
