import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { nfseSchema } from "../src/schemas/qdrive/nfse.ts";

// Item de "Consultar NFS-e" na collection do Zen (dados de demonstração).
const exemplo = {
  Id: "628d0cf64f284c0a106c2591",
  Code: "17590",
  TakerName: "Teste ZEN",
  TakerCPFCNPJ: "00859889000167",
  ProviderName: "DOC9",
  ProviderCPFCNPJ: "97103493000127",
  EmissionDate: "2022-05-02",
  CompetenceDate: "2022-05-02",
  LiquidValue: 1040.4000244140625,
  CityHall: "Canoas",
  XmlStandardFileId: "628d0cf64f284c0a106c2592",
  XmlOriginalFileId: "681a7bf7915a3d0b64077cb1",
  PdfDanfseFileId: null,
  Canceled: "False",
  Type: 1,
};

function camposRecusados(item: unknown): string[] {
  const r = nfseSchema.safeParse(item);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
}

describe("nfseSchema", () => {
  it("converte o exemplo da collection", () => {
    assert.deepEqual(nfseSchema.parse(exemplo), {
      id: "628d0cf64f284c0a106c2591",
      numero: "17590",
      papel: "prestador",
      prestador: { nome: "DOC9", documento: "97103493000127" },
      tomador: { nome: "Teste ZEN", documento: "00859889000167" },
      dataEmissao: "2022-05-02",
      competencia: "2022-05-02",
      valorLiquido: 1040.4,
      municipio: "Canoas",
      xmlPadraoId: "628d0cf64f284c0a106c2592",
      xmlOriginalId: "681a7bf7915a3d0b64077cb1",
      pdfId: null,
      cancelada: false,
    });
  });

  it("Type 0 é serviço tomado pelo cliente", () => {
    assert.equal(nfseSchema.parse({ ...exemplo, Type: 0 }).papel, "tomador");
  });

  it("tomador sem documento (ex.: estrangeiro) vira null", () => {
    const n = nfseSchema.parse({ ...exemplo, TakerCPFCNPJ: "", TakerName: null });
    assert.deepEqual(n.tomador, { nome: null, documento: null });
  });

  it("formatos inesperados falham", () => {
    assert.deepEqual(camposRecusados({ ...exemplo, Type: 2 }), ["Type"]);
    assert.deepEqual(camposRecusados({ ...exemplo, Code: "NF-17" }), ["Code"]);
    assert.deepEqual(camposRecusados({ ...exemplo, Canceled: true }), ["Canceled"]);
    assert.deepEqual(camposRecusados({ ...exemplo, EmissionDate: "02/05/2022" }), ["EmissionDate"]);
    assert.deepEqual(camposRecusados({ ...exemplo, ProviderCPFCNPJ: "123" }), ["ProviderCPFCNPJ"]);
  });
});
