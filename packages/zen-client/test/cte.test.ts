import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { cteSchema } from "../src/schemas/qdrive/cte.ts";

// Primeiro item de "Consulta CT-e" na collection do Zen (dados de demonstração).
const exemplo = {
  Id: "628d1ca64f284c0a106c3beb",
  Key: "32220308427598000101570010000054771517803896",
  UfBegin: "ES",
  Issuer: "Nome Emitente",
  CnjpIssuer: "08427598000101",
  Recipient: "Questor - Empresa Simples Nacional-S.N",
  CnpjRecipient: "97103493000127",
  Value: "6364",
  DateEmission: "2022-03-13",
  Canceled: "False",
  File: "628d1ca64f284c0a106c3be9",
  Events: "",
  Type: "0",
  Serie: "001",
  UfEnd: "MG",
  Plates: "",
  Finality: "0",
  DateEntry: null,
  MovementType: "Entrada",
  CnjpClient: "97103493000127",
};

/** Nomes dos campos recusados, ou [] se o item passou. */
function camposRecusados(item: unknown): string[] {
  const r = cteSchema.safeParse(item);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
}

describe("cteSchema", () => {
  it("converte o exemplo da collection", () => {
    assert.deepEqual(cteSchema.parse(exemplo), {
      id: "628d1ca64f284c0a106c3beb",
      chave: "32220308427598000101570010000054771517803896",
      serie: 1,
      numero: 5477,
      cliente: "97103493000127",
      emitente: { nome: "Nome Emitente", documento: "08427598000101" },
      destinatario: {
        nome: "Questor - Empresa Simples Nacional-S.N",
        documento: "97103493000127",
      },
      valor: 6364,
      dataEmissao: "2022-03-13",
      dataEntrada: null,
      cancelada: false,
      movimento: "entrada",
      arquivoId: "628d1ca64f284c0a106c3be9",
      ufInicio: "ES",
      ufFim: "MG",
      placas: null,
      finalidade: "0",
    });
  });

  it("mantém as placas quando vêm preenchidas", () =>
    assert.equal(cteSchema.parse({ ...exemplo, Plates: "ABC1D23" }).placas, "ABC1D23"));

  const invalidos: [string, Record<string, unknown>, string][] = [
    ["UF em código IBGE (como na NFC-e)", { UfBegin: "32" }, "UfBegin"],
    ["UF minúscula", { UfEnd: "mg" }, "UfEnd"],
    ["finalidade fora de 0–3", { Finality: "4" }, "Finality"],
    ["finalidade numérica em vez de texto", { Finality: 0 }, "Finality"],
  ];
  for (const [motivo, troca, campo] of invalidos) {
    it(`recusa ${motivo}`, () =>
      assert.deepEqual(camposRecusados({ ...exemplo, ...troca }), [campo]));
  }
});
