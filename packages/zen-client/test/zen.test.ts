import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, describe, it } from "node:test";

import { createZen } from "../src/zen.ts";

// Servidor HTTP falso que imita os endpoints de consulta do Zen. Ele registra cada pedido
// e responde conforme o comportamento observado no Zen real (pelo probe).

type Pedido = { endpoint: string; corpo: Record<string, unknown> };

const TOKEN = "TOKEN_DE_TESTE";
let pedidos: Pedido[] = [];
/** Quantas notas cada cliente "tem" no Q-Drive falso. */
let notasPorCliente = 0;
/** Quantas páginas de certidões o endpoint de CND falso informa. */
let paginasCnd = 1;

// NF-e mínima válida para o nfeSchema (dados de demonstração da collection).
const nfe = {
  Id: "id",
  Key: "43211297103493000127550000000245851555955421",
  CnjpClient: "97103493000127",
  Issuer: "EMPRESA DEMONSTRACAO QUESTOR",
  CnjpIssuer: "90996281000177",
  Recipient: "EMPRESA DEMONSTRACAO",
  CnpjRecipient: "97103493000127",
  Value: "395,2",
  DateEmission: "2022-01-03",
  DateEntry: null,
  Canceled: "False",
  MovementType: "Entrada",
  File: "arquivo",
  Manifestacao: "100",
  NfeOperationTypeId: null,
  NfeOperationTypeName: null,
  Observations: null,
};

// NFS-e mínima válida para o nfseSchema (dados de demonstração da collection).
const nfse = {
  Id: "id",
  Code: "17590",
  TakerName: "Teste ZEN",
  TakerCPFCNPJ: "00859889000167",
  ProviderName: "DOC9",
  ProviderCPFCNPJ: "97103493000127",
  EmissionDate: "2022-05-02",
  CompetenceDate: "2022-05-02",
  LiquidValue: 1040.4000244140625,
  CityHall: "Canoas",
  XmlStandardFileId: "x1",
  XmlOriginalFileId: "x2",
  PdfDanfseFileId: null,
  Canceled: "False",
  Type: 1,
};

function responder(endpoint: string, corpo: Record<string, unknown>): [number, unknown] {
  if (endpoint === "pegarcertidoesmesanocnpj") {
    // Igual ao Zen real: CNPJ em número dá 400.
    const cnpjs = corpo.Cnpj as unknown[];
    if (cnpjs.some((c) => typeof c !== "string")) {
      return [400, { title: "The JSON value could not be converted to System.String." }];
    }
    return [200, { pages: paginasCnd, certificates: [] }];
  }

  if (endpoint === "nfse/filter") {
    // NFS-e: corpo sem { search } (igual ao Zen real, pelo probe).
    const { Take, Skip } = corpo as { Take: number; Skip: number };
    const quantidade = Math.max(0, Math.min(Take, notasPorCliente - Skip));
    const items = Array.from({ length: quantidade }, (_, i) => ({ ...nfse, Id: `${Skip + i}` }));
    return [200, { items, metaData: { HasNextPage: Skip + quantidade < notasPorCliente } }];
  }

  // Q-Drive: devolve a fatia pedida por Take/Skip.
  const { Client, Take, Skip } = corpo.search as { Client: string[]; Take: number; Skip: number };
  const total = Client.length * notasPorCliente;
  const quantidade = Math.max(0, Math.min(Take, total - Skip));
  const items = Array.from({ length: quantidade }, (_, i) => ({ ...nfe, Id: `${Skip + i}` }));
  return [200, { items, metaData: { HasNextPage: Skip + quantidade < total } }];
}

let servidor: Server;
let zen: ReturnType<typeof createZen>;

before(async () => {
  servidor = createServer((req, res) => {
    let texto = "";
    req.on("data", (pedaco) => {
      texto += pedaco;
    });
    req.on("end", () => {
      const endpoint = (req.url ?? "").split(`/${TOKEN}/`)[1] ?? "";
      const corpo = texto ? JSON.parse(texto) : {};
      pedidos.push({ endpoint, corpo });
      const [status, resposta] = responder(endpoint, corpo);
      res.statusCode = status;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(resposta));
    });
  });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  const { port } = servidor.address() as AddressInfo;
  zen = createZen({
    url: `http://127.0.0.1:${port}`,
    token: TOKEN,
    intervaloMinimoMs: 0,
    tentativas: 1,
  });
});

after(() => servidor.close());

beforeEach(() => {
  pedidos = [];
  notasPorCliente = 0;
  paginasCnd = 1;
});

/** O `search` do pedido de índice i; falha com mensagem clara se o pedido não foi feito. */
function searchDo(i: number): Record<string, unknown> {
  const pedido = pedidos[i];
  assert.ok(pedido, `o pedido ${i} não foi feito`);
  return pedido.corpo.search as Record<string, unknown>;
}

/** CNPJs válidos e distintos (base 8 dígitos + 0001 + DV). */
const CNPJS = [
  "97103493000127",
  "90996281000177",
  "08427598000101",
  "79862363000196",
  "11222333000181",
  "11444777000161",
  "06990590000123",
  "33000167000101",
  "00000000000191",
  "60746948000112",
  "60701190000104",
  "00360305000104",
];

describe("buscarCertidoes", () => {
  it("manda o CNPJ como texto, sem máscara (em número o Zen dá 400)", async () => {
    await zen.buscarCertidoes({ cnpjs: ["97.103.493/0001-27"], mes: 10, ano: 2026 });
    assert.deepEqual(pedidos[0]?.corpo, {
      Cnpj: ["97103493000127"],
      Month: "10",
      Year: "2026",
      PageNumber: 1,
    });
  });

  it("aceita CNPJ alfanumérico", async () => {
    await zen.buscarCertidoes({ cnpjs: ["12.ABC.345/01DE-35"], mes: 1, ano: 2026 });
    assert.deepEqual(pedidos[0]?.corpo.Cnpj, ["12ABC34501DE35"]);
  });

  it("sem CNPJs pede todos os clientes (Cnpj: [])", async () => {
    await zen.buscarCertidoes({ mes: 1, ano: 2026 });
    assert.deepEqual(pedidos[0]?.corpo.Cnpj, []);
  });

  it("remove duplicados e divide em lotes de 10", async () => {
    await zen.buscarCertidoes({ cnpjs: [...CNPJS, "97.103.493/0001-27"], mes: 1, ano: 2026 });
    assert.deepEqual(
      pedidos.map((p) => (p.corpo.Cnpj as string[]).length),
      [10, 2],
    );
  });

  it("percorre todas as páginas informadas", async () => {
    paginasCnd = 3;
    await zen.buscarCertidoes({ cnpjs: [CNPJS[0] as string], mes: 1, ano: 2026 });
    assert.deepEqual(
      pedidos.map((p) => p.corpo.PageNumber),
      [1, 2, 3],
    );
  });

  const invalidos: [string, Parameters<typeof zen.buscarCertidoes>[0]][] = [
    ["CNPJ com DV errado", { cnpjs: ["97103493000128"], mes: 1, ano: 2026 }],
    ["CPF no lugar de CNPJ", { cnpjs: ["11144477735"], mes: 1, ano: 2026 }],
    ["mês 13", { mes: 13, ano: 2026 }],
    ["ano com 2 dígitos", { mes: 1, ano: 26 }],
  ];
  for (const [motivo, filtro] of invalidos) {
    it(`recusa ${motivo} sem chamar o Zen`, async () => {
      await assert.rejects(zen.buscarCertidoes(filtro));
      assert.equal(pedidos.length, 0);
    });
  }
});

describe("buscas do Q-Drive", () => {
  const periodo = { emissaoInicio: "2026-01-01", emissaoFim: "2026-01-31" };

  it("NF-e: monta o corpo dentro de { search }", async () => {
    await zen.buscarNfe({
      ...periodo,
      documentos: ["111.444.777-35", "97.103.493/0001-27"],
      movimento: "saida",
      operacoes: ["a", "b"],
    });
    assert.equal(pedidos[0]?.endpoint, "obternfeporfiltro");
    assert.deepEqual(pedidos[0]?.corpo, {
      search: {
        Client: ["11144477735", "97103493000127"],
        DateEmissionStart: "01/01/2026",
        DateEmissionEnd: "31/01/2026",
        Type: 1,
        QDriveOperationDescription: "a,b",
        Json: true,
        Take: 100,
        Skip: 0,
      },
    });
  });

  it("padrões: movimento ambos (Type 2) e operações vazias", async () => {
    await zen.buscarNfe({ ...periodo, documentos: [CNPJS[0] as string] });
    const search = searchDo(0);
    assert.equal(search.Type, 2);
    assert.equal(search.QDriveOperationDescription, "");
  });

  it("pagina com Skip pelo total recebido, sem perder nem repetir", async () => {
    notasPorCliente = 250;
    const notas = await zen.buscarNfe({ ...periodo, documentos: [CNPJS[0] as string] });
    assert.deepEqual(
      pedidos.map((p) => (p.corpo.search as { Skip: number }).Skip),
      [0, 100, 200],
    );
    assert.equal(new Set(notas.map((n) => n.id)).size, 250);
  });

  it("página cheia no fim gera uma requisição extra de confirmação", async () => {
    notasPorCliente = 200;
    const notas = await zen.buscarNfe({ ...periodo, documentos: [CNPJS[0] as string] });
    assert.equal(pedidos.length, 3);
    assert.equal(notas.length, 200);
  });

  it("divide em lotes de 10 clientes; cada lote recomeça no Skip 0", async () => {
    notasPorCliente = 1;
    await zen.buscarNfe({ ...periodo, documentos: CNPJS });
    const lotes = pedidos.map((p) => p.corpo.search as { Client: string[]; Skip: number });
    assert.deepEqual(
      lotes.map((l) => [l.Client.length, l.Skip]),
      [
        [10, 0],
        [2, 0],
      ],
    );
  });

  it("NFC-e usa o próprio endpoint e manda operações", async () => {
    await zen.buscarNfce({ ...periodo, documentos: [CNPJS[0] as string], operacoes: ["x"] });
    assert.equal(pedidos[0]?.endpoint, "obternfceporfiltro");
    assert.equal(searchDo(0).QDriveOperationDescription, "x");
  });

  it("CT-e usa o próprio endpoint e não manda QDriveOperationDescription", async () => {
    await zen.buscarCte({ ...periodo, documentos: [CNPJS[0] as string] });
    assert.equal(pedidos[0]?.endpoint, "obtercteporfiltro");
    assert.ok(!("QDriveOperationDescription" in searchDo(0)));
  });

  it("NFS-e: um cliente, corpo sem { search }, datas dd/mm/aaaa e paginação", async () => {
    notasPorCliente = 150;
    const notas = await zen.buscarNfse({
      documento: "97.103.493/0001-27",
      emissaoInicio: "2026-11-01",
      emissaoFim: "2026-11-30",
    });
    assert.equal(notas.length, 150);
    assert.equal(notas[0]?.papel, "prestador");
    assert.deepEqual(
      pedidos.map((p) => p.endpoint),
      ["nfse/filter", "nfse/filter"],
    );
    const corpo = pedidos[0]?.corpo ?? {};
    assert.ok(!("search" in corpo));
    assert.deepEqual(corpo.Client, ["97103493000127"]);
    assert.equal(corpo.DateEmissionStart, "01/11/2026");
    assert.equal(corpo.DateEmissionEnd, "30/11/2026");
    assert.equal(corpo.Json, true);
    assert.deepEqual([pedidos[1]?.corpo.Skip, pedidos[1]?.corpo.Take], [100, 100]);
  });

  it("NFS-e recusa documento inválido ou período invertido sem chamar o Zen", async () => {
    await assert.rejects(
      zen.buscarNfse({ documento: "123", emissaoInicio: "2026-11-01", emissaoFim: "2026-11-30" }),
    );
    await assert.rejects(
      zen.buscarNfse({
        documento: "97103493000127",
        emissaoInicio: "2026-12-01",
        emissaoFim: "2026-11-30",
      }),
    );
    assert.equal(pedidos.length, 0);
  });

  const invalidos: [string, Parameters<typeof zen.buscarNfe>[0]][] = [
    ["lista vazia", { ...periodo, documentos: [] }],
    ["documento inválido", { ...periodo, documentos: ["123"] }],
    [
      "data impossível",
      { documentos: [CNPJS[0] as string], emissaoInicio: "2026-02-30", emissaoFim: "2026-03-01" },
    ],
    [
      "início depois do fim",
      { documentos: [CNPJS[0] as string], emissaoInicio: "2026-02-01", emissaoFim: "2026-01-31" },
    ],
  ];
  for (const [motivo, filtro] of invalidos) {
    it(`recusa ${motivo} sem chamar o Zen`, async () => {
      await assert.rejects(zen.buscarNfe(filtro));
      assert.equal(pedidos.length, 0);
    });
  }
});
