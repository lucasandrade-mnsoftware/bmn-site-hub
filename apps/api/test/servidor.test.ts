import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import type { ClienteIntegra } from "@zen/dfe-client";
import { lerDebitos, lerPagamentos, parcelasRestantes } from "../src/services/parcelamentos.ts";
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

  it("parcelas restantes: consolidação original ou reconsolidação mais recente", () => {
    const pag = (mes: number, arrec: number) => ({
      mesDaParcela: mes,
      vencimentoDoDas: arrec,
      dataDeArrecadacao: arrec,
      valorPago: 10,
    });
    const pagamentos = [pag(202601, 20260130), pag(202602, 20260227), pag(202603, 20260331)];
    assert.equal(
      parcelasRestantes({
        consolidacaoOriginal: { quantidadeParcelas: 20 },
        demonstrativoPagamentos: pagamentos,
      }),
      17,
    );
    assert.equal(
      parcelasRestantes({
        consolidacaoOriginal: { quantidadeParcelas: 20 },
        alteracoesDivida: [
          { dataAlteracaoDivida: 20260101, parcelasRemanescentes: 30 },
          { dataAlteracaoDivida: 20260301, parcelasRemanescentes: 12 },
        ],
        demonstrativoPagamentos: pagamentos,
      }),
      11,
    );
    assert.equal(parcelasRestantes({}), null);
  });

  it("sem detalhe (encerrado): listas vazias", () => {
    assert.deepEqual(lerPagamentos(null), []);
    assert.deepEqual(lerDebitos(null), []);
  });
});

describe("api – Simples Nacional (validações, sem banco nem Integra)", () => {
  const naoChamar = new Proxy({} as ClienteIntegra, {
    get() {
      throw new Error("o teste não deveria chamar o Integra");
    },
  });
  const CLIENTE = "41230567000131";
  const calculo = (estabelecimentos: unknown) => ({
    periodo: "2026-10",
    tipoDeclaracao: "original",
    estabelecimentos,
  });

  it("GET /simples/:cnpj com CNPJ inválido: 400", async () => {
    const r = await criarServidor(semBanco).inject({
      method: "GET",
      url: "/simples/12345678000100",
    });
    assert.equal(r.statusCode, 400);
  });

  it("GET /simples com ano fora do intervalo: 400", async () => {
    const r = await criarServidor(semBanco).inject({ method: "GET", url: "/simples?ano=1990" });
    assert.equal(r.statusCode, 400);
  });

  it("POSTs sem Integra configurado: 503 sem consultar o banco", async () => {
    const pedidos = [
      { url: `/simples/${CLIENTE}/das`, payload: { periodo: "2026-10" } },
      { url: `/simples/${CLIENTE}/extrato`, payload: { numeroDas: "07202628900000001" } },
      {
        url: `/simples/${CLIENTE}/declaracao`,
        payload: { periodo: "2026-10", documento: "recibo" },
      },
      {
        url: `/simples/${CLIENTE}/calcular`,
        payload: calculo([{ cnpj: CLIENTE, atividades: [{ idAtividade: 11, valor: 100 }] }]),
      },
    ];
    for (const p of pedidos) {
      const r = await criarServidor(semBanco).inject({ method: "POST", ...p });
      assert.equal(r.statusCode, 503, p.url);
    }
  });

  it("corpo inválido: 400 antes de tudo", async () => {
    const app = criarServidor(semBanco, { integra: naoChamar });
    const casos = [
      { url: `/simples/${CLIENTE}/das`, payload: { periodo: "2026-13" } },
      { url: `/simples/${CLIENTE}/extrato`, payload: { numeroDas: "123" } },
      { url: `/simples/${CLIENTE}/declaracao`, payload: { periodo: "2026-10", documento: "darf" } },
      {
        url: `/simples/${CLIENTE}/calcular`,
        payload: calculo([{ cnpj: CLIENTE, atividades: [{ idAtividade: 44, valor: 1 }] }]),
      },
      {
        url: `/simples/${CLIENTE}/calcular`,
        payload: calculo([{ cnpj: CLIENTE, atividades: [{ idAtividade: 1, valor: -1 }] }]),
      },
    ];
    for (const c of casos) {
      const r = await app.inject({ method: "POST", ...c });
      assert.equal(r.statusCode, 400, `${c.url} ${JSON.stringify(c.payload)}`);
    }
  });

  it("calcular com estabelecimento de outra raiz: 400 sem banco nem Integra", async () => {
    const r = await criarServidor(semBanco, { integra: naoChamar }).inject({
      method: "POST",
      url: `/simples/${CLIENTE}/calcular`,
      payload: calculo([{ cnpj: "52871034000155", atividades: [] }]),
    });
    assert.equal(r.statusCode, 400);
    assert.match(r.json().erro, /mesma raiz/);
  });
});

describe("api – cliente de demonstração do Simples", () => {
  it("botões no cliente do trial: 422 explicando, sem banco nem Integra", async () => {
    const r = await criarServidor(semBanco).inject({
      method: "POST",
      url: "/simples/00000000000000/das",
      payload: { periodo: "2018-01" },
    });
    assert.equal(r.statusCode, 422);
    assert.match(r.json().erro, /demonstração/);
  });
});

describe("api – tarefas (validações, sem banco)", () => {
  const casos: { method: "GET" | "POST" | "PATCH" | "PUT"; url: string; payload?: object }[] = [
    { method: "GET", url: "/tarefas?competencia=2026-13" },
    { method: "POST", url: "/tarefas/gerar", payload: { competencia: "2026-1" } },
    { method: "PATCH", url: "/tarefas/1", payload: { status: "feita" } },
    { method: "PATCH", url: "/tarefas/abc", payload: { status: "concluida" } },
    { method: "POST", url: "/equipe", payload: { nome: "Ana", departamento: "vendas" } },
    { method: "POST", url: "/equipe", payload: { departamento: "fiscal" } },
    {
      method: "POST",
      url: "/servicos",
      payload: {
        codigo: "X",
        nome: "X",
        departamento: "fiscal",
        recorrencia: "semanal",
        mesesAposCompetencia: 1,
        diaPrazo: 20,
        checklist: [],
        baixaAutomatica: null,
      },
    },
    {
      method: "POST",
      url: "/servicos",
      payload: {
        codigo: "X",
        nome: "X",
        departamento: "fiscal",
        recorrencia: "mensal",
        mesesAposCompetencia: 1,
        diaPrazo: 32,
        checklist: [],
        baixaAutomatica: null,
      },
    },
    {
      method: "PUT",
      url: "/atribuicoes",
      payload: { cliente: "12345678000100", servicoId: 1, responsavelId: null, ativo: true },
    },
  ];

  it("corpo, parâmetro ou valor inválido: 400 sem consultar o banco", async () => {
    for (const c of casos) {
      const r = await criarServidor(semBanco).inject(c);
      assert.equal(r.statusCode, 400, `${c.method} ${c.url} ${JSON.stringify(c.payload ?? {})}`);
    }
  });
});

describe("lerChecklist", () => {
  it("lê o jsonb guardado e ignora o que não reconhece", async () => {
    const { lerChecklist } = await import("../src/services/tarefas.ts");
    assert.deepEqual(
      lerChecklist([{ texto: "Transmitir", feito: true }, { texto: "Enviar" }, "lixo", null]),
      [
        { texto: "Transmitir", feito: true },
        { texto: "Enviar", feito: false },
      ],
    );
    assert.deepEqual(lerChecklist(null), []);
  });
});
