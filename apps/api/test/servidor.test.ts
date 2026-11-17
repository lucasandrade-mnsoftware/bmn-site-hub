import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import type { ClienteIntegra } from "@zen/dfe-client";
import { lerDebitos, lerPagamentos } from "../src/services/parcelamentos.ts";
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

  it("GET /parcelamentos com cliente inválido responde 400 sem consultar o banco", async () => {
    const r = await criarServidor(semBanco).inject({
      method: "GET",
      url: "/parcelamentos?cliente=12345678000100",
    });
    assert.equal(r.statusCode, 400);
  });

  it("GET /parcelamentos com situação desconhecida responde 400", async () => {
    const r = await criarServidor(semBanco).inject({
      method: "GET",
      url: "/parcelamentos?situacao=encerrados",
    });
    assert.equal(r.statusCode, 400);
  });

  it("GET /parcelamentos/:cnpj com CNPJ inválido responde 400", async () => {
    const r = await criarServidor(semBanco).inject({
      method: "GET",
      url: "/parcelamentos/12345678000100",
    });
    assert.equal(r.statusCode, 400);
  });

  it("parcelas/guia sem Integra configurado: 503 sem consultar o banco", async () => {
    for (const url of [
      "/parcelamentos/41230567000131/PARCSN/parcelas",
      "/parcelamentos/41230567000131/PARCSN/guia",
    ]) {
      const r = await criarServidor(semBanco).inject({
        method: "POST",
        url,
        payload: { parcela: "2026-08" },
      });
      assert.equal(r.statusCode, 503, url);
    }
  });

  it("modalidade desconhecida: 400, sem chamar o Integra", async () => {
    const integra = new Proxy({} as ClienteIntegra, {
      get() {
        throw new Error("o teste não deveria chamar o Integra");
      },
    });
    const r = await criarServidor(semBanco, { integra }).inject({
      method: "POST",
      url: "/parcelamentos/41230567000131/PGFN/parcelas",
    });
    assert.equal(r.statusCode, 400);
  });

  it("guia exige parcela AAAA-MM no corpo", async () => {
    for (const payload of [{}, { parcela: "202608" }, { parcela: "2026-13" }]) {
      const r = await criarServidor(semBanco).inject({
        method: "POST",
        url: "/parcelamentos/41230567000131/PARCSN/guia",
        payload,
      });
      assert.equal(r.statusCode, 400, JSON.stringify(payload));
    }
  });

  it("GET de guia não existe (só POST, porque é cobrado)", async () => {
    const r = await criarServidor(semBanco).inject({
      method: "GET",
      url: "/parcelamentos/41230567000131/PARCSN/guia",
    });
    assert.equal(r.statusCode, 404);
  });
});

describe("detalhe guardado do parcelamento", () => {
  // Formato do OBTERPARC no trial do Integra Contador (dados de demonstração).
  const detalhe = {
    numero: 1,
    consolidacaoOriginal: {
      valorTotalConsolidado: 5127.39,
      detalhesConsolidacao: [
        {
          periodoApuracao: 201512,
          vencimento: 20160120,
          numeroProcesso: "",
          saldoDevedorOriginal: 1920.68,
          valorAtualizado: 2323.97,
        },
        {
          periodoApuracao: 201511,
          vencimento: 20151221,
          numeroProcesso: "12376094286201915",
          saldoDevedorOriginal: 2296.8,
          valorAtualizado: 2803.42,
        },
      ],
    },
    demonstrativoPagamentos: [
      {
        mesDaParcela: 201602,
        vencimentoDoDas: 20160215,
        dataDeArrecadacao: 20160212,
        valorPago: 301.61,
      },
      {
        mesDaParcela: 201603,
        vencimentoDoDas: 20160331,
        dataDeArrecadacao: 20160318,
        valorPago: 304.62,
      },
      { mesDaParcela: "lixo" },
    ],
  };

  it("pagamentos: mais recentes primeiro, datas ISO, ignora o que não reconhece", () => {
    assert.deepEqual(lerPagamentos(detalhe), [
      { mes: "2016-03", vencimento: "2016-03-31", dataArrecadacao: "2016-03-18", valor: 304.62 },
      { mes: "2016-02", vencimento: "2016-02-15", dataArrecadacao: "2016-02-12", valor: 301.61 },
    ]);
  });

  it("débitos da consolidação original, por período; processo vazio vira null", () => {
    const d = lerDebitos(detalhe);
    assert.deepEqual(
      d.map((x) => [x.periodoApuracao, x.vencimento, x.numeroProcesso]),
      [
        ["2015-11", "2015-12-21", "12376094286201915"],
        ["2015-12", "2016-01-20", null],
      ],
    );
  });

  it("sem detalhe (encerrado): listas vazias", () => {
    assert.deepEqual(lerPagamentos(null), []);
    assert.deepEqual(lerDebitos(null), []);
  });
});
