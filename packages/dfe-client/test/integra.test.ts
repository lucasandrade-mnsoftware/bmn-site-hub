// Respostas no formato do trial do Integra Contador (dados de demonstração do SERPRO,
// encurtados). CNPJs fictícios, só com dígito verificador válido.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DfeError } from "../src/erros.ts";
import { CNPJ_TRIAL_INTEGRA, criarIntegra, TOKEN_TRIAL_INTEGRA } from "../src/integra.ts";
import {
  emitirDasParcela,
  listarParcelasParaEmitir,
  listarPedidosParcelamento,
  obterParcelamento,
} from "../src/parcelamentos.ts";
import type { Requisicao, Resposta } from "../src/transporte.ts";

const ESCRITORIO = "11222333000181";
const CLIENTE = "41230567000131";

type Roteiro = (req: Requisicao, n: number) => Resposta;

/** O trial manda status como texto ("200"), embora a documentação diga Número. */
function envelope(status: number, dados: unknown, mensagens = [sucesso("PARCSN")]) {
  return {
    contratante: { numero: ESCRITORIO, tipo: 2 },
    status: String(status),
    mensagens,
    dados: dados === "" ? "" : JSON.stringify(dados),
  };
}

function sucesso(sistema: string) {
  return { codigo: `[Sucesso-${sistema}]`, texto: "Requisição efetuada com sucesso." };
}

const resp = (status: number, corpo: unknown): Resposta => ({
  status,
  corpo: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  retryAfter: undefined,
});

const tokenOk = resp(200, {
  access_token: "acesso-1",
  jwt_token: "jwt-1",
  expires_in: 2008,
  scope: "default",
  token_type: "Bearer",
});

function integra(roteiro: Roteiro, ambiente: "producao" | "trial" = "producao") {
  const pedidos: Requisicao[] = [];
  const cliente = criarIntegra({
    ambiente,
    contratante: ESCRITORIO,
    consumerKey: "chave",
    consumerSecret: "segredo",
    intervaloMinimoMs: 0,
    tentativas: 2,
    transporte: async (req) => {
      pedidos.push(req);
      return roteiro(req, pedidos.length);
    },
  });
  return { cliente, pedidos };
}

const corpoDe = (req: Requisicao | undefined) => JSON.parse(req?.corpo ?? "{}");

const PEDIDOS = {
  parcelamentos: [
    {
      numero: 1,
      dataDoPedido: 20200325,
      situacao: "Encerrado por Rescisão",
      dataDaSituacao: 20211114,
    },
    { numero: 2, dataDoPedido: 20220330, situacao: "Em parcelamento", dataDaSituacao: 20231005 },
  ],
};

const DETALHE_PERTMEI = {
  numero: 9101,
  dataDoPedido: 20180623,
  situacao: "Em parcelamento",
  dataDaSituacao: 20181106,
  consolidacaoOriginal: {
    valorTotalConsolidadoDaEntrada: 211.48,
    quantidadeParcelasDaEntrada: 4,
    detalhesConsolidacao: [],
  },
  consolidacoesRestanteDivida: [
    { valorTotalConsolidadoDivida: 3145.57, parcelasRemanescentes: 62 },
  ],
  demonstrativoPagamentos: [
    {
      mesDaParcela: 201806,
      vencimentoDoDas: 20180629,
      dataDeArrecadacao: 20180625,
      valorPago: 52.87,
    },
    {
      mesDaParcela: 201807,
      vencimentoDoDas: 20180731,
      dataDeArrecadacao: 20180731,
      valorPago: 53.39,
    },
  ],
};

describe("criarIntegra", () => {
  it("autentica com Basic, Role-Type e mTLS, e manda os dois tokens na chamada", async () => {
    const { cliente, pedidos } = integra((_r, n) =>
      n === 1 ? tokenOk : resp(200, envelope(200, PEDIDOS)),
    );
    await listarPedidosParcelamento(cliente, "PARCMEI", CLIENTE);

    const [auth, chamada] = pedidos;
    assert.equal(auth?.url, "https://autenticacao.sapi.serpro.gov.br/authenticate");
    assert.equal(auth?.cabecalhos?.Authorization, `Basic ${btoa("chave:segredo")}`);
    assert.equal(auth?.cabecalhos?.["Role-Type"], "TERCEIROS");
    assert.equal(auth?.corpo, "grant_type=client_credentials");

    assert.equal(
      chamada?.url,
      "https://gateway.apiserpro.serpro.gov.br/integra-contador/v1/Consultar",
    );
    assert.equal(chamada?.cabecalhos?.Authorization, "Bearer acesso-1");
    assert.equal(chamada?.cabecalhos?.jwt_token, "jwt-1");
    assert.deepEqual(corpoDe(chamada), {
      contratante: { numero: ESCRITORIO, tipo: 2 },
      autorPedidoDados: { numero: ESCRITORIO, tipo: 2 },
      contribuinte: { numero: CLIENTE, tipo: 2 },
      pedidoDados: {
        idSistema: "PARCMEI",
        idServico: "PEDIDOSPARC203",
        versaoSistema: "1.0",
        dados: "",
      },
    });
  });

  it("reaproveita o token entre chamadas", async () => {
    const { cliente, pedidos } = integra((_r, n) =>
      n === 1 ? tokenOk : resp(200, envelope(200, PEDIDOS)),
    );
    await listarPedidosParcelamento(cliente, "PARCSN", CLIENTE);
    await listarPedidosParcelamento(cliente, "PERTSN", CLIENTE);
    assert.equal(pedidos.filter((p) => p.url.endsWith("/authenticate")).length, 1);
  });

  it("401 renova o token uma vez e repete", async () => {
    const { cliente, pedidos } = integra((req, n) => {
      if (req.url.endsWith("/authenticate")) return tokenOk;
      return n === 2 ? resp(401, "") : resp(200, envelope(200, PEDIDOS));
    });
    const lista = await listarPedidosParcelamento(cliente, "PARCSN", CLIENTE);
    assert.equal(lista.length, 2);
    assert.equal(pedidos.filter((p) => p.url.endsWith("/authenticate")).length, 2);
  });

  it("trial: token público, sem jwt nem autenticação, número 000…", async () => {
    const { cliente, pedidos } = integra(() => resp(200, envelope(200, PEDIDOS)), "trial");
    await listarPedidosParcelamento(cliente, "PARCSN", "qualquer");
    assert.equal(pedidos.length, 1);
    assert.match(pedidos[0]?.url ?? "", /integra-contador-trial\/v1\/Consultar$/);
    assert.equal(pedidos[0]?.cabecalhos?.Authorization, `Bearer ${TOKEN_TRIAL_INTEGRA}`);
    assert.equal(pedidos[0]?.cabecalhos?.jwt_token, undefined);
    assert.equal(corpoDe(pedidos[0]).contribuinte.numero, CNPJ_TRIAL_INTEGRA);
  });

  it("autenticação recusada não expõe chave nem segredo", async () => {
    const { cliente } = integra(() => resp(401, "chave segredo inválidos"));
    await assert.rejects(
      listarPedidosParcelamento(cliente, "PARCSN", CLIENTE),
      (e: unknown) =>
        e instanceof DfeError &&
        e.status === 401 &&
        !e.message.includes("chave") &&
        !e.message.includes("segredo") &&
        !e.message.includes(btoa("chave:segredo")),
    );
  });

  it("403 sem procuração vira erro com o código, sem o CNPJ", async () => {
    const { cliente } = integra((req) =>
      req.url.endsWith("/authenticate")
        ? tokenOk
        : resp(403, {
            status: 403,
            mensagens: [
              {
                codigo: "[AcessoNegado-ICGERENCIADOR-022]",
                texto: `Não existe procuração do contribuinte ${CLIENTE}.`,
              },
            ],
            dados: "",
          }),
    );
    await assert.rejects(
      listarPedidosParcelamento(cliente, "PARCSN", CLIENTE),
      (e: unknown) =>
        e instanceof DfeError &&
        e.codigo === "AcessoNegado-ICGERENCIADOR-022" &&
        !e.temporario &&
        !e.message.includes(CLIENTE),
    );
  });

  it("429 é repetido; esgotadas as tentativas, erro temporário", async () => {
    const { cliente, pedidos } = integra((req) =>
      req.url.endsWith("/authenticate") ? tokenOk : resp(429, ""),
    );
    await assert.rejects(
      listarPedidosParcelamento(cliente, "PARCSN", CLIENTE),
      (e: unknown) => e instanceof DfeError && e.temporario && e.status === 429,
    );
    assert.equal(pedidos.filter((p) => p.url.endsWith("/Consultar")).length, 2);
  });

  it("CNPJ do contribuinte inválido falha antes de chamar", async () => {
    const { cliente, pedidos } = integra(() => tokenOk);
    await assert.rejects(
      listarPedidosParcelamento(cliente, "PARCSN", "12345678000100"),
      /inválido/,
    );
    assert.equal(pedidos.length, 0);
  });

  it("produção exige consumer key e secret", () => {
    assert.throws(
      () =>
        criarIntegra({
          ambiente: "producao",
          contratante: ESCRITORIO,
          transporte: async () => tokenOk,
        }),
      /consumerKey/,
    );
  });
});

describe("parcelamentos", () => {
  const trial = (dados: unknown, mensagens?: { codigo: string; texto: string }[]) =>
    integra(() => resp(200, envelope(200, dados, mensagens)), "trial");

  it("lista pedidos com datas ISO", async () => {
    const { cliente } = trial(PEDIDOS);
    assert.deepEqual(await listarPedidosParcelamento(cliente, "PARCMEI", ""), [
      {
        numero: 1,
        dataPedido: "2020-03-25",
        situacao: "Encerrado por Rescisão",
        dataSituacao: "2021-11-14",
      },
      {
        numero: 2,
        dataPedido: "2022-03-30",
        situacao: "Em parcelamento",
        dataSituacao: "2023-10-05",
      },
    ]);
  });

  it("dados vazio com aviso: nenhum pedido", async () => {
    const { cliente } = trial("", [
      { codigo: "[Aviso-PARCSN-ER_E001]", texto: "Não há parcelamento ativo para o contribuinte." },
    ]);
    assert.deepEqual(await listarPedidosParcelamento(cliente, "PARCSN", ""), []);
  });

  it("aviso em status 4xx também não é erro", async () => {
    const { cliente } = integra(
      () =>
        resp(400, {
          status: 400,
          mensagens: [{ codigo: "[Aviso-PARCSN-ER_N011]", texto: "Não existe parcelamento." }],
          dados: "",
        }),
      "trial",
    );
    assert.equal(await obterParcelamento(cliente, "PARCSN", "", 7), null);
  });

  it("detalhe: pagamentos normalizados e o original guardado (PERTMEI)", async () => {
    const { cliente, pedidos } = trial(DETALHE_PERTMEI);
    const d = await obterParcelamento(cliente, "PERTMEI", "", 9101);
    assert.equal(corpoDe(pedidos[0]).pedidoDados.idServico, "OBTERPARC224");
    assert.equal(corpoDe(pedidos[0]).pedidoDados.dados, '{"numeroParcelamento":9101}');
    assert.equal(d?.situacao, "Em parcelamento");
    assert.deepEqual(d?.pagamentos[1], {
      mes: "2018-07",
      vencimento: "2018-07-31",
      dataArrecadacao: "2018-07-31",
      valor: 53.39,
    });
    assert.deepEqual(d?.original, DETALHE_PERTMEI);
  });

  it("campo novo no pedido falha (schema estrito), sem valores na mensagem", async () => {
    const { cliente } = trial({
      parcelamentos: [{ ...PEDIDOS.parcelamentos[0], valorSecreto: 123.45 }],
    });
    await assert.rejects(
      listarPedidosParcelamento(cliente, "PARCSN", ""),
      (e: unknown) =>
        e instanceof DfeError && /formato inesperado/.test(e.message) && !e.message.includes("123"),
    );
  });

  it("data impossível falha", async () => {
    const { cliente } = trial({
      parcelamentos: [{ ...PEDIDOS.parcelamentos[0], dataDoPedido: 20230231 }],
    });
    await assert.rejects(listarPedidosParcelamento(cliente, "PARCSN", ""), /dataDoPedido/);
  });

  it("dados que não é JSON falha", async () => {
    const { cliente } = integra(
      () => resp(200, { status: 200, mensagens: [], dados: "{quebrado" }),
      "trial",
    );
    await assert.rejects(listarPedidosParcelamento(cliente, "PARCSN", ""), /não é JSON/);
  });
});

describe("guias", () => {
  const PDF = Buffer.from("%PDF-1.5\nguia fictícia\n%%EOF");

  it("parcelas para emitir: listaParcelas com mês ISO", async () => {
    const { cliente, pedidos } = integra(
      () =>
        resp(
          200,
          envelope(200, {
            listaParcelas: [
              { parcela: 202304, valor: 53.81 },
              { parcela: 202305, valor: 53.81 },
            ],
          }),
        ),
      "trial",
    );
    const r = await listarParcelasParaEmitir(cliente, "PARCMEI", "");
    assert.equal(corpoDe(pedidos[0]).pedidoDados.idServico, "PARCELASPARAGERAR202");
    assert.match(pedidos[0]?.url ?? "", /\/Consultar$/);
    assert.deepEqual(r.parcelas, [
      { mes: "2023-04", valor: 53.81 },
      { mes: "2023-05", valor: 53.81 },
    ]);
  });

  it("sem parcelas (aviso ER_N008): lista vazia com o aviso", async () => {
    const aviso = { codigo: "[Aviso-PARCSN-ER_N008]", texto: "Não foram encontradas parcelas." };
    const { cliente } = integra(() => resp(200, envelope(200, "", [aviso])), "trial");
    const r = await listarParcelasParaEmitir(cliente, "PARCSN", "");
    assert.deepEqual(r, { parcelas: [], avisos: [aviso] });
  });

  it("emite o DAS em /Emitir e devolve o PDF", async () => {
    const { cliente, pedidos } = integra(
      () => resp(200, envelope(200, { docArrecadacaoPdfB64: PDF.toString("base64") })),
      "trial",
    );
    const r = await emitirDasParcela(cliente, "PARCSN", "", "2023-06");
    assert.match(pedidos[0]?.url ?? "", /integra-contador-trial\/v1\/Emitir$/);
    assert.deepEqual(corpoDe(pedidos[0]).pedidoDados, {
      idSistema: "PARCSN",
      idServico: "GERARDAS161",
      versaoSistema: "1.0",
      dados: '{"parcelaParaEmitir":202306}',
    });
    assert.deepEqual(r.pdf, PDF);
  });

  it("aviso do mês corrente (ER_N005): sem PDF, com o aviso", async () => {
    const aviso = {
      codigo: "[Aviso-PARCSN-ER_N005]",
      texto: "O DAS da parcela do mês corrente só pode ser emitido a partir do dia 20.",
    };
    const { cliente } = integra(() => resp(200, envelope(200, "", [aviso])), "trial");
    const r = await emitirDasParcela(cliente, "PARCSN", "", "2026-11");
    assert.equal(r.pdf, null);
    assert.equal(r.avisos[0]?.texto, aviso.texto);
  });

  it("7+ parcelas em aberto (ER_N015) vira erro com o código", async () => {
    const { cliente } = integra(
      () =>
        resp(400, {
          status: "400",
          mensagens: [
            {
              codigo: "[EntradaIncorreta-PARCSN-ER_N015]",
              texto: "O Integra Contador Parcelamento possui o limite de 6 parcelas.",
            },
          ],
          dados: "",
        }),
      "trial",
    );
    await assert.rejects(
      emitirDasParcela(cliente, "PARCSN", "", "2026-08"),
      (e: unknown) => e instanceof DfeError && e.codigo === "EntradaIncorreta-PARCSN-ER_N015",
    );
  });

  it("documento que não é PDF falha", async () => {
    const { cliente } = integra(
      () => resp(200, envelope(200, { docArrecadacaoPdfB64: btoa("<html>") })),
      "trial",
    );
    await assert.rejects(emitirDasParcela(cliente, "PARCSN", "", "2023-06"), /não é um PDF/);
  });

  it("mês fora do formato falha antes de chamar", async () => {
    const { cliente, pedidos } = integra(() => resp(200, {}), "trial");
    await assert.rejects(emitirDasParcela(cliente, "PARCSN", "", "202306"), /AAAA-MM/);
    assert.equal(pedidos.length, 0);
  });
});
