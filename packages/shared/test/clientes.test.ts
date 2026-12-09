import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sugerirRegime } from "../src/clientes.ts";

describe("sugerirRegime", () => {
  const formas = [
    { ano: 2023, forma: "LUCRO REAL" },
    { ano: 2024, forma: "LUCRO PRESUMIDO" },
  ];

  it("MEI e Simples pela opção vigente, antes da forma de tributação", () => {
    assert.equal(sugerirRegime({ mei: true, simples: true, formasPorAno: formas }).regime, "mei");
    assert.equal(
      sugerirRegime({ mei: false, simples: true, formasPorAno: formas }).regime,
      "simples",
    );
  });

  it("senão, a forma do ano mais recente", () => {
    const r = sugerirRegime({ mei: false, simples: false, formasPorAno: formas });
    assert.equal(r.regime, "presumido");
    assert.match(r.motivo ?? "", /2024/);
    assert.equal(
      sugerirRegime({
        mei: false,
        simples: false,
        formasPorAno: [{ ano: 2024, forma: "IMUNE DO IRPJ" }],
      }).regime,
      "outro",
    );
  });

  it("sem dados, sem sugestão", () => {
    assert.deepEqual(sugerirRegime({ mei: false, simples: false, formasPorAno: [] }), {
      regime: null,
      motivo: null,
    });
  });
});
