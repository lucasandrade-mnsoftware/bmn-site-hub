import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import { dozeMesesAte } from "../src/services/faturamento.ts";
import { limitesDoMes } from "../src/services/notas.ts";
import { criarServidor } from "../src/servidor.ts";

const semBanco = new Proxy({} as Db, {
  get() {
    throw new Error("o teste não deveria acessar o banco");
  },
});

describe("GET /notas (validações, sem banco)", () => {
  const invalidos = [
    "/notas",
    "/notas?modelo=nfse",
    "/notas?modelo=nfe&mes=2026-13",
    "/notas?modelo=nfe&mes=11-2026",
    "/notas?modelo=cte&cliente=12345678000100",
    "/nfse?mes=2026-00",
    "/nfse?cliente=123",
    "/simples/123/faturamento",
    "/simples/11222333000181/faturamento?ate=2026-13",
  ];

  it("modelo, mês ou cliente inválido: 400 sem consultar o banco", async () => {
    for (const url of invalidos) {
      const r = await criarServidor(semBanco).inject({ method: "GET", url });
      assert.equal(r.statusCode, 400, url);
    }
  });
});

describe("limitesDoMes", () => {
  it("do dia 1 ao dia 1 do mês seguinte, virando o ano", () => {
    assert.deepEqual(limitesDoMes("2026-11"), ["2026-11-01", "2026-12-01"]);
    assert.deepEqual(limitesDoMes("2026-12"), ["2026-12-01", "2027-01-01"]);
    assert.deepEqual(limitesDoMes("2027-01"), ["2027-01-01", "2027-02-01"]);
  });
});

describe("dozeMesesAte", () => {
  it("12 meses terminando no mês pedido, virando o ano", () => {
    const m = dozeMesesAte("2026-03");
    assert.equal(m.length, 12);
    assert.equal(m[0], "2025-04");
    assert.equal(m[11], "2026-03");
  });
});
