import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { paginaCertidoesSchema } from "../src/schemas/cnd/certidao.ts";

// Formato real visto no probe (pegarcertidoesmesanocnpj), com dados fictícios.
// Inclui campos que o schema ignora (inscrições estadual e municipal), como o Zen manda.
const certidao = {
  Id: "6a1b2c3d4e5f60718293a4b5",
  ClientId: "5f00aa11bb22cc33dd44ee55",
  ClientContactName: "EMPRESA DEMONSTRACAO LTDA",
  ClientContactFederalRegistration: "97103493000127",
  ClientContactStateRegistration: "0000000-00",
  ClientContactMunicipalRegistration: "0000000",
  CategoryId: "60aa11bb22cc33dd44ee55ff",
  CategoryDescription: "Pernambuco Regularidade Fiscal",
  CategoryOwnerDescription: "Estadual",
  Protocol: "2026.000000000000-00",
  Dateemission: "03/11/2026",
  Dateexpiration: "31/01/2027",
  Typerequest: "Manual",
  Situation: "1",
  Status: "Regular",
  Filename: "6a1b2c3d4e5f60718293a4b6",
  Conferred: "0",
  Current: "True",
};

/** Converte uma página com uma certidão só, trocando os campos informados. */
function converter(troca: Record<string, unknown> = {}) {
  return paginaCertidoesSchema.parse({ pages: 1, certificates: [{ ...certidao, ...troca }] })
    .certidoes[0];
}

/** Nomes dos campos recusados, ou [] se passou. */
function camposRecusados(troca: Record<string, unknown>): string[] {
  const r = paginaCertidoesSchema.safeParse({
    pages: 1,
    certificates: [{ ...certidao, ...troca }],
  });
  return r.success ? [] : r.error.issues.map((i) => String(i.path.at(-1)));
}

describe("paginaCertidoesSchema", () => {
  it("converte uma certidão no formato real", () => {
    assert.deepEqual(converter(), {
      id: "6a1b2c3d4e5f60718293a4b5",
      clienteId: "5f00aa11bb22cc33dd44ee55",
      clienteNome: "EMPRESA DEMONSTRACAO LTDA",
      cnpj: "97103493000127",
      categoriaId: "60aa11bb22cc33dd44ee55ff",
      categoria: "Pernambuco Regularidade Fiscal",
      esfera: "Estadual",
      protocolo: "2026.000000000000-00",
      dataEmissao: "2026-11-03",
      dataValidade: "2027-01-31",
      tipoSolicitacao: "manual",
      situacao: "negativa",
      status: "Regular",
      arquivoId: "6a1b2c3d4e5f60718293a4b6",
      conferida: false,
      vigente: true,
    });
  });

  it("página vazia (mês sem certidões) → lista vazia", () => {
    assert.deepEqual(paginaCertidoesSchema.parse({ pages: 0, certificates: [] }), {
      totalPaginas: 0,
      certidoes: [],
    });
  });

  // Confirmado com os PDFs: Situation diz se consta algo; Status diz se está em dia.
  describe("situacao", () => {
    it('"1" → negativa (nada consta)', () =>
      assert.equal(converter({ Situation: "1" })?.situacao, "negativa"));
    it('"0" → positiva (consta algo), mesmo com Status "Regular"', () => {
      const c = converter({ Situation: "0", Status: "Regular" });
      assert.deepEqual([c?.situacao, c?.status], ["positiva", "Regular"]);
    });
  });

  it('"Automatico" (sem acento) → tipoSolicitacao "automatica"', () =>
    assert.equal(converter({ Typerequest: "Automatico" })?.tipoSolicitacao, "automatica"));

  it('Conferred "1" e Current "False"', () => {
    const c = converter({ Conferred: "1", Current: "False" });
    assert.deepEqual([c?.conferida, c?.vigente], [true, false]);
  });

  // Status fica texto livre: a certidão irregular é justamente a que o dashboard precisa mostrar.
  it("aceita Status diferente de Regular", () =>
    assert.equal(converter({ Status: "Irregular" })?.status, "Irregular"));

  const invalidos: [string, Record<string, unknown>, string][] = [
    ["Situation fora de 0/1", { Situation: "2" }, "Situation"],
    ["Situation como número", { Situation: 1 }, "Situation"],
    ['Typerequest "Automático" com acento', { Typerequest: "Automático" }, "Typerequest"],
    ["data de emissão em ISO", { Dateemission: "2026-11-03" }, "Dateemission"],
    ["validade impossível (31/11)", { Dateexpiration: "31/11/2026" }, "Dateexpiration"],
    [
      "CNPJ com DV errado",
      { ClientContactFederalRegistration: "97103493000128" },
      "ClientContactFederalRegistration",
    ],
    ["Current como boolean", { Current: true }, "Current"],
  ];
  for (const [motivo, troca, campo] of invalidos) {
    it(`recusa ${motivo}`, () => assert.deepEqual(camposRecusados(troca), [campo]));
  }
});
