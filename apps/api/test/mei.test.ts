import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import { criarServidor } from "../src/servidor.ts";

const semBanco = new Proxy({} as Db, {
  get() {
    throw new Error("o teste não deveria acessar o banco");
  },
});

describe("POST /mei/:cnpj/das", () => {
  const app = () => criarServidor(semBanco);

  it("mês no formato AAAA-MM passa da validação (sem Integra: 503, sem tocar no banco)", async () => {
    const r = await app().inject({
      method: "POST",
      url: "/mei/11222333000181/das",
      payload: { periodo: "2026-12" },
    });
    assert.equal(r.statusCode, 503);
  });

  it("mês fora do formato: 400", async () => {
    for (const periodo of ["202612", "2026-13", "26-12"]) {
      const r = await app().inject({
        method: "POST",
        url: "/mei/11222333000181/das",
        payload: { periodo },
      });
      assert.equal(r.statusCode, 400, periodo);
    }
  });
});

describe("POST /dctfweb/:cnpj/recibo e /guia", () => {
  it("sem Integra: 503; mês fora do formato: 400 (sem tocar no banco)", async () => {
    const app = criarServidor(semBanco);
    for (const acao of ["recibo", "guia"]) {
      const ok = await app.inject({
        method: "POST",
        url: `/dctfweb/11222333000181/${acao}`,
        payload: { periodo: "2026-11" },
      });
      assert.equal(ok.statusCode, 503, acao);
      const ruim = await app.inject({
        method: "POST",
        url: `/dctfweb/11222333000181/${acao}`,
        payload: { periodo: "202611" },
      });
      assert.equal(ruim.statusCode, 400, acao);
    }
  });
});

describe("POST /fgts/:cnpj/emitir", () => {
  it("sem fila do worker: 503; competência fora do formato: 400 (sem tocar no banco)", async () => {
    const app = criarServidor(semBanco);
    const ok = await app.inject({
      method: "POST",
      url: "/fgts/11222333000181/emitir",
      payload: { competencia: "2026-11" },
    });
    assert.equal(ok.statusCode, 503);
    const ruim = await app.inject({
      method: "POST",
      url: "/fgts/11222333000181/emitir",
      payload: { competencia: "11/2026" },
    });
    assert.equal(ruim.statusCode, 400);
  });
});
