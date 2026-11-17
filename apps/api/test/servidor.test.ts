import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import { criarServidor } from "../src/servidor.ts";

/** Banco falso: estes testes não devem chegar a consultar. */
const semBanco = new Proxy({} as Db, {
  get() {
    throw new Error("o teste não deveria acessar o banco");
  },
});

describe("api", () => {
  it("GET /saude", async () => {
    const r = await criarServidor(semBanco).inject({ method: "GET", url: "/saude" });
    assert.equal(r.statusCode, 200);
    assert.deepEqual(r.json(), { ok: true });
  });

  it("GET /nfse com cliente inválido responde 400 sem consultar o banco", async () => {
    const r = await criarServidor(semBanco).inject({
      method: "GET",
      url: "/nfse?cliente=12345678000100",
    });
    assert.equal(r.statusCode, 400);
  });
});
