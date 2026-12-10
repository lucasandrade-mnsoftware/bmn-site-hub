import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import type { ValidarSessao } from "../src/services/autenticacao.ts";
import { criarServidor } from "../src/servidor.ts";

const semBanco = new Proxy({} as Db, {
  get() {
    throw new Error("o teste não deveria acessar o banco");
  },
});
const comoAdmin: ValidarSessao = async () => ({
  id: 1,
  email: "a@exemplo.com",
  nome: "A",
  admin: true,
});
const comoColaborador: ValidarSessao = async () => ({
  id: 2,
  email: "c@exemplo.com",
  nome: "C",
  admin: false,
});
const H = { authorization: "Bearer x" };
const novo = { email: "novo@exemplo.com", nome: "Novo", admin: false, senha: "SenhaBoa2026" };

describe("usuários do painel", () => {
  it("colaborador não lista, não cria e não altera (403, sem tocar no banco)", async () => {
    const app = criarServidor(semBanco, { sessao: comoColaborador });
    for (const [method, url, payload] of [
      ["GET", "/usuarios", undefined],
      ["POST", "/usuarios", novo],
      ["PATCH", "/usuarios/5", { admin: true }],
    ] as const) {
      const r = await app.inject({ method, url, headers: H, payload });
      assert.equal(r.statusCode, 403, `${method} ${url}`);
    }
  });

  it("senha fraca: 400 antes de gravar", async () => {
    const app = criarServidor(semBanco, { sessao: comoAdmin });
    const r = await app.inject({
      method: "POST",
      url: "/usuarios",
      headers: H,
      payload: { ...novo, senha: "curta" },
    });
    assert.equal(r.statusCode, 400);
    assert.ok(!r.body.includes("curta"));
  });

  it("e-mail inválido: 400 (campos extras, como senhaHash, são descartados pelo Fastify)", async () => {
    const app = criarServidor(semBanco, { sessao: comoAdmin });
    for (const payload of [
      { ...novo, email: "sem-arroba" },
      { ...novo, email: "a@b" },
    ]) {
      const r = await app.inject({ method: "POST", url: "/usuarios", headers: H, payload });
      assert.equal(r.statusCode, 400);
    }
  });

  it("admin não tira o próprio acesso (400, sem tocar no banco)", async () => {
    const app = criarServidor(semBanco, { sessao: comoAdmin });
    for (const payload of [{ admin: false }, { ativo: false }]) {
      const r = await app.inject({ method: "PATCH", url: "/usuarios/1", headers: H, payload });
      assert.equal(r.statusCode, 400);
    }
  });
});

describe("senhas", () => {
  it("redefinir a senha de outro sem a senha do admin: 401 (sem tocar no banco)", async () => {
    const app = criarServidor(semBanco, { sessao: comoAdmin });
    const r = await app.inject({
      method: "PATCH",
      url: "/usuarios/5",
      headers: H,
      payload: { senha: "SenhaNova2026" },
    });
    assert.equal(r.statusCode, 401);
  });

  it("admin não redefine a própria senha por /usuarios (usa Minha conta)", async () => {
    const app = criarServidor(semBanco, { sessao: comoAdmin });
    const r = await app.inject({
      method: "PATCH",
      url: "/usuarios/1",
      headers: H,
      payload: { senha: "SenhaNova2026", senhaAdmin: "x" },
    });
    assert.equal(r.statusCode, 400);
  });

  it("trocar a própria senha: nova fraca ou igual à atual = 400 (sem tocar no banco)", async () => {
    const app = criarServidor(semBanco, { sessao: comoColaborador });
    for (const payload of [
      { senhaAtual: "SenhaAtual2026", senhaNova: "curta" },
      { senhaAtual: "SenhaAtual2026", senhaNova: "SenhaAtual2026" },
    ]) {
      const r = await app.inject({ method: "POST", url: "/auth/senha", headers: H, payload });
      assert.equal(r.statusCode, 400);
    }
  });
});
