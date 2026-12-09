import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { criarEvolution, EvolutionError } from "../src/evolution.ts";

// Evolution falsa: guarda o pedido e responde o status configurado.
let ultimo: { url: string; apikey: string | undefined; corpo: Record<string, unknown> } | null =
  null;
let status = 201;
let servidor: Server;
let url = "";

before(async () => {
  servidor = createServer((req, res) => {
    let texto = "";
    req.on("data", (p) => {
      texto += p;
    });
    req.on("end", () => {
      ultimo = {
        url: req.url ?? "",
        apikey: req.headers.apikey as string | undefined,
        corpo: JSON.parse(texto),
      };
      res.statusCode = status;
      res.end(
        JSON.stringify(
          status < 300 ? { key: { id: "x" } } : { erro: "número 5581999990000 inválido" },
        ),
      );
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/`;
});
after(() => servidor.close());

describe("criarEvolution", () => {
  const envio = {
    numero: "5581999990000",
    pdf: Buffer.from("%PDF-1.4 teste"),
    nomeArquivo: "guia.pdf",
    legenda: "Olá!",
  };

  it("manda o PDF em base64 como documento, com a chave no cabeçalho", async () => {
    status = 201;
    const evo = criarEvolution({ url, instancia: "Teste BMN", token: "CHAVE_TESTE" });
    await evo.enviarPdf(envio);
    assert.equal(ultimo?.url, "/message/sendMedia/Teste%20BMN");
    assert.equal(ultimo?.apikey, "CHAVE_TESTE");
    assert.deepEqual(ultimo?.corpo, {
      number: "5581999990000",
      mediatype: "document",
      mimetype: "application/pdf",
      caption: "Olá!",
      media: Buffer.from("%PDF-1.4 teste").toString("base64"),
      fileName: "guia.pdf",
    });
  });

  it("erro da API vira EvolutionError sem a chave e com o número mascarado", async () => {
    status = 400;
    const evo = criarEvolution({ url, instancia: "x", token: "CHAVE_TESTE" });
    await assert.rejects(evo.enviarPdf(envio), (e: Error) => {
      assert.ok(e instanceof EvolutionError);
      assert.match(e.message, /400/);
      assert.doesNotMatch(e.message, /CHAVE_TESTE|5581999990000/);
      return true;
    });
  });
});
