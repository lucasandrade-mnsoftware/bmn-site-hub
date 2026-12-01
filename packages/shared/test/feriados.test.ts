import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ehDiaUtil, feriadosNacionais, pascoa, proximoDiaUtil } from "../src/feriados.ts";

describe("pascoa", () => {
  it("datas conhecidas", () => {
    assert.equal(pascoa(2024), "2024-03-31");
    assert.equal(pascoa(2025), "2025-04-20");
    assert.equal(pascoa(2026), "2026-04-05");
    assert.equal(pascoa(2027), "2027-03-28");
  });
});

describe("feriadosNacionais", () => {
  it("2026: Carnaval, Sexta-feira Santa, Corpus Christi e 20/11", () => {
    const f = feriadosNacionais(2026);
    for (const dia of [
      "2026-02-16",
      "2026-02-17",
      "2026-04-03",
      "2026-06-04",
      "2026-11-20",
      "2026-12-25",
    ]) {
      assert.ok(f.has(dia), dia);
    }
  });

  it("20/11 só a partir de 2024", () => {
    assert.ok(!feriadosNacionais(2023).has("2023-11-20"));
    assert.ok(feriadosNacionais(2024).has("2024-11-20"));
  });
});

describe("proximoDiaUtil", () => {
  it("dia útil fica onde está", () => {
    assert.equal(proximoDiaUtil("2026-10-20"), "2026-10-20");
    assert.ok(ehDiaUtil("2026-10-20"));
  });

  it("20/11/2026 (feriado, sexta) vai para segunda 23/11", () => {
    assert.equal(proximoDiaUtil("2026-11-20"), "2026-11-23");
  });

  it("fim de semana vai para segunda", () => {
    assert.equal(proximoDiaUtil("2026-12-20"), "2026-12-21");
  });

  it("20/04/2025 (domingo) pula Tiradentes e vai para 22/04", () => {
    assert.equal(proximoDiaUtil("2025-04-20"), "2025-04-22");
  });
});
