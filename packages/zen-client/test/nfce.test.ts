import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { nfceSchema } from "../src/schemas/qdrive/nfce.ts";

// Mesmo formato do exemplo "Consultar NFC-e" da collection, com dados fictícios:
// o exemplo original traz nomes e CPFs de consumidores, que não devem ir para o repositório.
// Chave: UF 41, 08/2021, CNPJ de demonstração da Questor, modelo 65, série 001, número 4670.
const exemplo = {
  Id: "61b8a2804f284c05600f4ceb",
  Key: "41210897103493000127650010000046701123456782",
  Uf: "41",
  Code: "4670",
  CnjpClient: "97103493000127",
  Issuer: "EMPRESA DEMONSTRACAO",
  CnjpIssuer: "97103493000127",
  Recipient: "CONSUMIDOR FICTICIO",
  CnpjRecipient: "52998224725",
  Value: "183",
  DateEmission: "2021-08-01",
  DateEntry: null,
  Canceled: "False",
  File: "61b8a2804f284c05600f4ce9",
  Events: "",
  Type: "1",
  Serie: "1",
  MovementType: "Saídas",
};

describe("nfceSchema", () => {
  it("converte o item no formato da collection", () => {
    assert.deepEqual(nfceSchema.parse(exemplo), {
      id: "61b8a2804f284c05600f4ceb",
      chave: "41210897103493000127650010000046701123456782",
      serie: 1,
      numero: 4670,
      cliente: "97103493000127",
      emitente: { nome: "EMPRESA DEMONSTRACAO", documento: "97103493000127" },
      destinatario: { nome: "CONSUMIDOR FICTICIO", documento: "52998224725" },
      valor: 183,
      dataEmissao: "2021-08-01",
      dataEntrada: null,
      cancelada: false,
      movimento: "saida",
      arquivoId: "61b8a2804f284c05600f4ce9",
    });
  });

  it("o número da chave bate com o Code", () => {
    assert.equal(nfceSchema.parse(exemplo).numero, Number(exemplo.Code));
  });

  // Consumidor que não informa CPF: o caso mais comum no varejo.
  // A collection não mostra o formato; aceitamos "" e null até o probe confirmar.
  describe("consumidor não identificado", () => {
    for (const vazio of ["", null]) {
      it(`documento e nome ${JSON.stringify(vazio)} → null`, () =>
        assert.deepEqual(
          nfceSchema.parse({ ...exemplo, CnpjRecipient: vazio, Recipient: vazio }).destinatario,
          { nome: null, documento: null },
        ));
    }
  });

  it("recusa CPF do consumidor com DV errado", () => {
    const r = nfceSchema.safeParse({ ...exemplo, CnpjRecipient: "52998224726" });
    assert.equal(r.success, false);
  });
});
