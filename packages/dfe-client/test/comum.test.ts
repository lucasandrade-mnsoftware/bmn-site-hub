import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gzipSync } from "node:zlib";
import { descompactar, escaparXml, mascararDocumentos } from "../src/comum.ts";

describe("descompactar", () => {
  it("base64 de gzip → texto UTF-8", () => {
    const b64 = gzipSync(Buffer.from("<a>Serviço</a>", "utf8")).toString("base64");
    assert.equal(descompactar(b64), "<a>Serviço</a>");
  });

  it("sem assinatura de gzip, devolve o conteúdo como veio", () => {
    assert.equal(descompactar(Buffer.from("<a/>").toString("base64")), "<a/>");
  });
});

describe("mascararDocumentos", () => {
  it("esconde CPF, CNPJ e chave, mantém números curtos", () => {
    assert.equal(
      mascararDocumentos("CNPJ 41230567000131, CPF 52998224725, código 656"),
      "CNPJ <doc>, CPF <doc>, código 656",
    );
  });
});

describe("escaparXml", () => {
  it("escapa os caracteres reservados", () => {
    assert.equal(escaparXml(`a&b<c>"d"`), "a&amp;b&lt;c&gt;&quot;d&quot;");
  });
});
