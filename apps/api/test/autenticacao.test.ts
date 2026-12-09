import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import { limitadorDeTentativas, type ValidarSessao } from "../src/services/autenticacao.ts";
import { conferirSenha, gerarHashSenha, problemaSenha } from "../src/services/senha.ts";
import { criarServidor } from "../src/servidor.ts";

const semBanco = new Proxy({} as Db, {
  get() {
    throw new Error("o teste não deveria acessar o banco");
  },
});

/** Sessão falsa: só o token "valido" é aceito. */
const sessao: ValidarSessao = async (token) =>
  token === "valido" ? { id: 1, email: "teste@exemplo.com", nome: "Teste", admin: false } : null;

describe("login obrigatório", () => {
  const app = () => criarServidor(semBanco, { sessao });

  it("sem token, com token inválido ou mal formado: 401 sem tocar no banco", async () => {
    for (const headers of [{}, { authorization: "Bearer errado" }, { authorization: "valido" }]) {
      const r = await app().inject({ method: "GET", url: "/clientes", headers });
      assert.equal(r.statusCode, 401, JSON.stringify(headers));
    }
  });

  it("vale também para POST e rotas com parâmetro", async () => {
    const r = await app().inject({ method: "POST", url: "/tarefas/gerar", payload: {} });
    assert.equal(r.statusCode, 401);
  });

  it("/saude fica aberta", async () => {
    const r = await app().inject({ method: "GET", url: "/saude" });
    assert.equal(r.statusCode, 200);
  });

  it("com sessão válida passa pelo login (e chega na validação da rota)", async () => {
    const r = await app().inject({
      method: "GET",
      url: "/clientes/123",
      headers: { authorization: "Bearer valido" },
    });
    assert.equal(r.statusCode, 400); // CNPJ inválido: passou do login
    const eu = await app().inject({
      method: "GET",
      url: "/auth/eu",
      headers: { authorization: "Bearer valido" },
    });
    assert.equal(eu.json().email, "teste@exemplo.com");
  });

  it("login: corpo inválido é 400 sem tocar no banco", async () => {
    const r = await app().inject({ method: "POST", url: "/auth/entrar", payload: { email: "x" } });
    assert.equal(r.statusCode, 400);
  });
});

describe("senha", () => {
  it("hash confere com a senha certa e não com a errada", async () => {
    const hash = await gerarHashSenha("SenhaDeTeste123");
    assert.match(hash, /^scrypt\$/);
    assert.ok(!hash.includes("SenhaDeTeste123"));
    assert.equal(await conferirSenha("SenhaDeTeste123", hash), true);
    assert.equal(await conferirSenha("SenhaDeTeste124", hash), false);
    assert.equal(await conferirSenha("SenhaDeTeste123", "lixo"), false);
  });

  it("dois hashes da mesma senha são diferentes (sal aleatório)", async () => {
    assert.notEqual(await gerarHashSenha("Igual12345"), await gerarHashSenha("Igual12345"));
  });

  it("regras mínimas", () => {
    assert.ok(problemaSenha("curta1"));
    assert.ok(problemaSenha("semnumeroaqui"));
    assert.equal(problemaSenha("boaSenha2026"), null);
  });
});

describe("limitadorDeTentativas", () => {
  it("bloqueia depois de 5 erros e libera ao acertar", () => {
    const l = limitadorDeTentativas(5, 60_000);
    for (let i = 0; i < 5; i++) l.errou("a@b.c");
    assert.equal(l.bloqueado("a@b.c"), true);
    assert.equal(l.bloqueado("outro@b.c"), false);
    l.acertou("a@b.c");
    assert.equal(l.bloqueado("a@b.c"), false);
  });
});
