import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import type { ValidarSessao } from "../src/services/autenticacao.ts";
import {
  CertificadoInvalido,
  documentoTitular,
  lerCertificado,
} from "../src/services/certificados.ts";
import { criarCofreInfisical } from "../src/services/cofre.ts";
import { criarServidor } from "../src/servidor.ts";

/**
 * Certificado autoassinado FICTÍCIO (openssl), no formato ICP-Brasil:
 * CN "EMPRESA FICTICIA LTDA:11222333000181" e otherName 2.16.76.1.3.3 com o CNPJ.
 * Senha: senha-teste-1. Não é de nenhum cliente.
 */
const PFX = Buffer.from(
  "MIIKPwIBAzCCCfUGCSqGSIb3DQEHAaCCCeYEggniMIIJ3jCCBEoGCSqGSIb3DQEHBqCCBDswggQ3AgEAMIIEMAYJKoZIhvcNAQcBMF8GCSqGSIb3DQEFDTBSMDEGCSqGSIb3DQEFDDAkBBBIvutB0/sGwqOZ9QR+9VG5AgIIADAMBggqhkiG9w0CCQUAMB0GCWCGSAFlAwQBKgQQJ4F/w2v4GC3nuknNiAZAloCCA8B/u2amrMDfyc41yOC7Tc5iawsmIRzGygi2NWqs+uCJGV88VdnTlr0ML5qKIheh80zNL5cpc7bzItFBZQ0aXzPafmuPt1o+VB9K6sprdreKaL3XbdMNkZzqvRjyR1oACk8hUCg7KxOyqrudtO4ZY/zHZvkziDDVK9kQAEEi6qHsw67oQTtaBADxJzKWdIcSEbq1xhPaU0KKwDk2j4r9yxE5D9fSZ2Ulv2N9ziDCAWryMlK87Sw0fBzajTC7O4vD/X6QhvGl+/5rFP4Lsu4txlpNiDn6+yFAkpjuJwZvGd2ZJ5UhideFBrN3gGcOApAsKCib8DmY7xLAyvzhzG1Ld2FAHzrhHOwKfBRyRmZjdEkbjPiLrx9iurzsv7HY6Dj7qewCD2cP9iy9ePWPi2F0ha+Br6d82u4madoNQ9Ho75EVQiuRCXGJFzHwbxhqjxJX0FWiQYxPMiQj4sTLgZz0EL4q7V4/JFtynkLQOtf3Bt7zeh3dkJ9fzLijinXjOCCoXSW4CpE8jKFR0eQ4mzp9F/QHxKoHADtpBNkobzgREQY0b9XLhOQwcnwZxlZhfHhNNNp8GXgSiinfnTMIkgY0Fw8g5roCWFOQtYcGvY6SbVqjY6bShZRTPkU1IboptwfjZV4vMw+f9blSgjgnboIb/lFHzc/PQW/6KYX8uKmsVrHx87u+PkpFgdu1GwozlvvR8Hd/JgIZu9DfETan1/4Yd/OVZtXSgWSXa9GK6ARveJFDu2+XX//6aKeVXCulfEzN6TXzPl/34wF3EYGwxzLwGKKEnhkRZBGxGVv6EQgDnat9og+Y7tdTLOzN218v1EVN5I4YtiKVjS/DNOnfdITmq4hah6uO9B5rw1sMXUetdgBxqtNEWjuahhSwxVwP1X/ew23YsNiZ0JdMcqEkdzkN450YV2KrFFISV7Kv6oo3ecNghDlMW6tyoWCJAshe/J3/FY5J5FuyMSNkVZ64B7Hc+pAmxE0fdTKWsGPNxMp4HJnpYH4JBbe24Lus0762Kbk7DP4+cIRnhLZzBiJghZk4B7Kgo37n5GBuyVZQ9QVZbmrkqvNdTL4BkcCHD2ZG9LgotoTxyvvAc4vyZ6sXd1kVgig9kUXXq5CzAOvMh0R4ZXsmYbKUvwFHOQNKHs13vsU6cxQ+YrM64SVb9kXlQ7E6s7m6KhdQBchEFgNtDLCpf+nt3cdGtsD8DtwrOJ15YefKpDULG/WH6D8Cdug82bpE7iiCm+81r9g4iqJ3VwDChy2WP6x9hlsBzcSixR9qU8H674UwggWMBgkqhkiG9w0BBwGgggV9BIIFeTCCBXUwggVxBgsqhkiG9w0BDAoBAqCCBTkwggU1MF8GCSqGSIb3DQEFDTBSMDEGCSqGSIb3DQEFDDAkBBDYD3VDyNbi/NBPtae24/mhAgIIADAMBggqhkiG9w0CCQUAMB0GCWCGSAFlAwQBKgQQ5TNxY1HbH9y/Jw2ZqOtjLwSCBNBEh08iJLQ9HJmPbBNKpVEjZOEq3n12AqHRSBIoBQZZjf/tlJr0wOgj3JwGxTbwrDVlUcE4g+ctDI1TCUKn/k2H8D4rSf4z1BgjD4Ecie7ZNeEFlMVlKU4LbnzOb7GXPtw0bLOO3dO9lVhHZ74X+cDuEYYexwBDXGFyNUVTOh5LngCenhrIO07B61AvSaGiPP4gAkYx5mMtMVu/I4yeAqfZ7/MOYPvRUjd878abnALvHfk9RHqKCsxXD7km/Pkcc+kSo86UqvqaX4Wy3HoNLvmZXZ2TRc40OTTLokyu9byX9z6aZD877o5cpLY/ArvJWeBZho27bgRkfqirmJG79JmhPqBXylJqTc4KTi1aNEXYesn4hTpwKXY4kGQdOBZkS2E8vaazyxilcq9xB2lA3fAgCnlJb7/IM2/5VnrINv5qUBq7JoB3nRyTD1/ST7ImwW3nSE/p84xgVzHfWoTNJd1t0aOIRrP9yhA7eNBVr1t0sx+2rA7MDTY6JJiG39uPUQsJlacDTpu5NEBeuvtQOiPa7osjGxVRYNKwvZ0G3QvKa8xjHGrhVfF6ri1j5X6ovahK2Bn6Kp7+vVidXp2ZH1KaNIaupVX2+/9FaYMpvFPLODWvEO/1rRm4DSHaIQBDmVAjq0XJ6s+mLAN8pXUvu2CwC6ooDkbGo/jOXCZWMkUW7nMcMCcM9M1ldk1JVxiw4rlAyYx8RM4ymJu7HBmEmM7BWMYudVmPE2d+r+BwcvVxbvXU0Wox3DsLTNgHc9SLiw8dSaB9L+C4FYnvTyQDqu1ftC/klwqGeEjrAXaOXyfSUJbGx6FTqMTJZO8sWjO8ZcGlq0Bzg4k1tLsFNmxrhyuxMmeWyniE+V7Rr40cRYG8XpZl3eWuyVKUBnXhcm8VuCMAYc0+qLCbiPVsOykAD1mwMkUTex6s4VrzbYrI6ZSfuxGz9b4sLojxmEn+/8L8WLR2z/+JJV1D3asQdZoAV/x/wtM7Sf+SjNMpZSMAWKkuILto00u244EqpqN6eglqrmKHHH8BEvsb/56Q8FiJBlkU7/x0iC+4OE1ojaxh4W0eQ41mTY6AtIJ0m4LLJrxgJ3HHo6IRIXiJE9iw+p46as0+byr0Yd8IVG4VtMSMzIDJ4ThW9p+ZXUDJ6jkXeEw1XmzgChxzfqSX3rQn283jwzpMeA8xdaCNE7e4YioMDfldnu99BiZmYtDPD4FoEIDmduQU1B8SZgJEnlVYUT0i7DYIM8BYxQL8Dx7/i4J4LIe9o/io0gI0bRt9PO6IFE0ntZlizLP/MMZNPeJB1G3jfnakMLIH73QJ0Yl43egdiQdlg772Yx/Y9BJ10bj0lVZYr5meoT0dNmsCIMlTBvqHaal+p/ftGJM0cLX6Psp3rbn8dVWg3ZuvCF5p9e/ObTEnpdYN2Bauhky4+o6zIdBLSm9hSpEsS3jkHFJtcaTmcmDGqD94NwJJnR/V8C2D4gQhwX2gjxtX0gpLcfoqEAUKz05aoJFVLL60FLerSz8CyLqtQN35KjHrWVhruExejH4FkEh6sS15GPQHtEXN1VMua9a04jdWRzQ/04wTPWqudySpvUav88jY40otsZIr6xCGb4RLsv0I9y4NTbc7X5Usw8gO3WYoG+CZ5JSmHYrzFEJIDTElMCMGCSqGSIb3DQEJFTEWBBTQlTnIyKMW0apv7kmj6euoKz/Z5DBBMDEwDQYJYIZIAWUDBAIBBQAEIBZ4y8p4DlLRzyqxLNzlbz5zozaIkDe+fcO4kAjcKg3HBAi8uAsEagPT5QICCAA=",
  "base64",
);
const SENHA = "senha-teste-1";

describe("lerCertificado", () => {
  it("abre com a senha e lê titular, validade e impressão digital", () => {
    const d = lerCertificado(PFX, SENHA);
    assert.equal(d.titularDocumento, "11222333000181");
    assert.equal(d.titularNome, "EMPRESA FICTICIA LTDA");
    assert.match(d.impressaoDigital, /^[0-9a-f]{64}$/);
    assert.match(d.validoAte, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(d.validoDe < d.validoAte);
  });

  it("senha errada e arquivo inválido viram CertificadoInvalido, sem a senha na mensagem", () => {
    assert.throws(
      () => lerCertificado(PFX, "errada"),
      (e: Error) => {
        assert.ok(e instanceof CertificadoInvalido);
        assert.match(e.message, /senha/i);
        assert.ok(!e.message.includes("errada"));
        return true;
      },
    );
    assert.throws(() => lerCertificado(Buffer.from("lixo"), SENHA), CertificadoInvalido);
  });

  it("documentoTitular cai no CN quando não há otherName", () => {
    assert.equal(documentoTitular(Buffer.alloc(10), "FULANO DE TAL:12345678909"), "12345678909");
    assert.equal(documentoTitular(Buffer.alloc(10), "SEM DOCUMENTO"), null);
  });
});

describe("cofre Infisical", () => {
  it("faz login uma vez, cifra e decifra; erro não expõe o segredo", async () => {
    const chamadas: string[] = [];
    const falso = (async (url: string, init: RequestInit) => {
      chamadas.push(String(url).replace("https://cofre.exemplo", ""));
      const corpo = JSON.parse(String(init.body));
      if (String(url).endsWith("/login")) {
        return Response.json({ accessToken: "tk", expiresIn: 3600 });
      }
      assert.equal(new Headers(init.headers).get("authorization"), "Bearer tk");
      if (String(url).endsWith("/encrypt"))
        return Response.json({ ciphertext: `c:${corpo.plaintext}` });
      return Response.json({ plaintext: String(corpo.ciphertext).slice(2) });
    }) as typeof fetch;
    const cofre = criarCofreInfisical(
      { url: "https://cofre.exemplo", clientId: "id", clientSecret: "segredo", chave: "k1" },
      falso,
    );
    const c = await cofre.cifrar(Buffer.from("abc"));
    assert.equal((await cofre.decifrar(c)).toString(), "abc");
    assert.deepEqual(chamadas, [
      "/api/v1/auth/universal-auth/login",
      "/api/v1/kms/keys/k1/encrypt",
      "/api/v1/kms/keys/k1/decrypt",
    ]);

    const negado = criarCofreInfisical(
      { url: "https://cofre.exemplo", clientId: "id", clientSecret: "segredo", chave: "k1" },
      (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch,
    );
    await assert.rejects(negado.cifrar(Buffer.from("x")), (e: Error) => {
      assert.ok(!e.message.includes("segredo"));
      return true;
    });
  });
});

describe("rotas de certificados", () => {
  const semBanco = new Proxy({} as Db, {
    get() {
      throw new Error("o teste não deveria acessar o banco");
    },
  });
  const sessao: ValidarSessao = async () => ({
    id: 1,
    email: "t@exemplo.com",
    nome: "Teste",
    admin: true,
  });
  const corpo = { pfxBase64: PFX.toString("base64"), senha: SENHA };

  it("sem cofre: upload responde 503 sem tocar no banco", async () => {
    const app = criarServidor(semBanco, { sessao });
    const r = await app.inject({
      method: "POST",
      url: "/certificados",
      headers: { authorization: "Bearer x" },
      payload: corpo,
    });
    assert.equal(r.statusCode, 503);
  });

  it("certificado do escritório sem ser admin: 403 sem tocar no banco", async () => {
    const comum: ValidarSessao = async () => ({
      id: 2,
      email: "c@exemplo.com",
      nome: "Comum",
      admin: false,
    });
    const app = criarServidor(semBanco, {
      sessao: comum,
      cofre: { chave: "k", cifrar: async () => "", decifrar: async () => Buffer.alloc(0) },
    });
    const r = await app.inject({
      method: "POST",
      url: "/certificados",
      headers: { authorization: "Bearer x" },
      payload: corpo,
    });
    assert.equal(r.statusCode, 403);
  });

  it("sem login: 401", async () => {
    const app = criarServidor(semBanco, { sessao });
    const r = await app.inject({ method: "POST", url: "/certificados", payload: corpo });
    assert.equal(r.statusCode, 401);
  });
});
