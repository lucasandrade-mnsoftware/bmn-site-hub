import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { intervaloMeses, mesesAnteriores, situacaoMesMei } from "../src/index.ts";

describe("situacaoMesMei", () => {
  it("veio DAS = em aberto", () => {
    assert.equal(situacaoMesMei(true, []), "aberto");
  });
  it("sem DAS por não optante = fora do SIMEI", () => {
    assert.equal(situacaoMesMei(false, ["Contribuinte não optante pelo SIMEI."]), "nao_optante");
  });
  it("sem DAS por outro motivo = pago", () => {
    assert.equal(situacaoMesMei(false, []), "pago");
    assert.equal(situacaoMesMei(false, ["Não há valor a pagar."]), "pago");
  });
});

describe("mesesAnteriores", () => {
  it("vira o ano", () => {
    assert.deepEqual(mesesAnteriores("2026-02-10", 3), ["2026-01", "2025-12", "2025-11"]);
  });
});

describe("intervaloMeses", () => {
  it("vira o ano e aceita invertido", () => {
    assert.deepEqual(intervaloMeses("2026-11", "2027-02"), [
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
    assert.deepEqual(intervaloMeses("2027-01", "2026-12"), ["2026-12", "2027-01"]);
  });
  it("corta no limite", () => {
    assert.equal(intervaloMeses("2020-01", "2029-12").length, 24);
  });
});
