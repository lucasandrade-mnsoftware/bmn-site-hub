// Respostas no formato do trial do Integra Contador (PGDAS-D, conferido em 19/11/2026),
// encurtadas e com PDFs falsos. CNPJs fictícios, só com dígito verificador válido.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DfeError } from "../src/erros.ts";
import { CNPJ_TRIAL_SIMPLES, criarIntegra } from "../src/integra.ts";
import {
  calcularPgdas,
  consultarDeclaracoesPgdas,
  consultarExtratoDas,
  consultarUltimaDeclaracaoPgdas,
  gerarDasPgdas,
  montarSimulacaoPgdas,
} from "../src/pgdasd.ts";
import type { Requisicao, Resposta } from "../src/transporte.ts";

const ESCRITORIO = "11222333000181";
const CLIENTE = "41230567000131";
const PDF = Buffer.from("%PDF-1.4 fictício").toString("base64");

const sucesso = { codigo: "[Sucesso-PGDASD]", texto: "Requisição efetuada com sucesso." };

const resp = (status: number, corpo: unknown): Resposta => ({
  status,
  corpo: JSON.stringify(corpo),
  retryAfter: undefined,
});

const envelope = (dados: unknown, mensagens: unknown[] = [sucesso], status = 200) =>
  resp(status, {
    status: String(status),
    mensagens,
    dados: dados === null ? "" : JSON.stringify(dados),
  });

const tokenOk = resp(200, { access_token: "a", jwt_token: "j", expires_in: 2008 });

/** Integra com transporte falso: o 1º pedido é a autenticação (produção). */
function integra(resposta: Resposta, ambiente: "producao" | "trial" = "producao") {
  const pedidos: Requisicao[] = [];
  const cliente = criarIntegra({
    ambiente,
    contratante: ESCRITORIO,
    consumerKey: "chave",
    consumerSecret: "segredo",
    intervaloMinimoMs: 0,
    tentativas: 1,
    transporte: async (req) => {
      pedidos.push(req);
      return req.url.endsWith("/authenticate") ? tokenOk : resposta;
    },
  });
  const corpos = () =>
    pedidos
      .filter((p) => !p.url.endsWith("/authenticate"))
      .map((p) => ({ url: p.url, corpo: JSON.parse(p.corpo ?? "{}") }));
  return { cliente, pedidos, corpos };
}

const dadosDoPedido = (corpo: { pedidoDados: { dados: string } }) =>
  JSON.parse(corpo.pedidoDados.dados);

describe("consultarDeclaracoesPgdas", () => {
  const ANO = {
    anocalendario: 2018,
    periodos: [
      {
        periodoApuracao: 201802,
        operacoes: [
          {
            tipoOperacao: "Original",
            indiceDeclaracao: {
              numeroDeclaracao: "00000000201802001",
              dataHoraTransmissao: "20220331152533",
              malha: "",
            },
            indiceDas: null,
          },
          {
            tipoOperacao: "Retificadora",
            indiceDeclaracao: {
              numeroDeclaracao: "00000000201802002",
              dataHoraTransmissao: "20220606153046",
              malha: "Retida em Malha",
            },
            indiceDas: null,
          },
          {
            tipoOperacao: "Geração de DAS",
            indiceDeclaracao: null,
            indiceDas: {
              numeroDas: "07202215964030940",
              datahoraEmissaoDas: "20220608111510",
              dasPago: true,
            },
          },
        ],
      },
    ],
  };

  it("lê declarações e DAS (formato do trial) e pede pelo ano em texto", async () => {
    const { cliente, corpos } = integra(envelope(ANO));
    const r = await consultarDeclaracoesPgdas(cliente, CLIENTE, 2018);
    assert.deepEqual(r, [
      {
        periodo: "2018-02",
        operacoes: [
          {
            tipo: "Original",
            declaracao: true,
            numero: "00000000201802001",
            data: "2022-03-31T15:25:33-03:00",
            malha: null,
            dasPago: null,
          },
          {
            tipo: "Retificadora",
            declaracao: true,
            numero: "00000000201802002",
            data: "2022-06-06T15:30:46-03:00",
            malha: "Retida em Malha",
            dasPago: null,
          },
          {
            tipo: "Geração de DAS",
            declaracao: false,
            numero: "07202215964030940",
            data: "2022-06-08T11:15:10-03:00",
            malha: null,
            dasPago: true,
          },
        ],
      },
    ]);
    const [p] = corpos();
    assert.match(p?.url ?? "", /\/Consultar$/);
    assert.equal(p?.corpo.pedidoDados.idServico, "CONSDECLARACAO13");
    assert.deepEqual(dadosDoPedido(p?.corpo), { anoCalendario: "2018" });
  });

  it("aceita os nomes da documentação (anoCalendario, dataHoraEmissaoDas)", async () => {
    const doc = {
      anoCalendario: 2018,
      periodos: [
        {
          periodoApuracao: 201801,
          operacoes: [
            {
              tipoOperacao: "Geração de DAS",
              indiceDas: {
                numeroDas: "07202215764027873",
                dataHoraEmissaoDas: 20220606153456,
                dasPago: false,
              },
            },
          ],
        },
      ],
    };
    const { cliente } = integra(envelope(doc));
    const [p] = await consultarDeclaracoesPgdas(cliente, CLIENTE, 2018);
    assert.equal(p?.operacoes[0]?.data, "2022-06-06T15:34:56-03:00");
  });

  it("só avisos = ano sem declarações", async () => {
    const aviso = { codigo: "[Aviso-PGDASD-MSG_X]", texto: "Não há declarações." };
    const { cliente } = integra(envelope(null, [aviso]));
    assert.deepEqual(await consultarDeclaracoesPgdas(cliente, CLIENTE, 2026), []);
  });

  it("formato inesperado falha sem expor valores", async () => {
    const { cliente } = integra(
      envelope({ anocalendario: 2018, periodos: [{ periodoApuracao: 201813, operacoes: [] }] }),
    );
    await assert.rejects(
      consultarDeclaracoesPgdas(cliente, CLIENTE, 2018),
      (e: unknown) =>
        e instanceof DfeError &&
        /periodoApuracao: custom/.test(e.message) &&
        !/201813/.test(e.message),
    );
  });

  it("recusa ano absurdo sem chamar a Receita", async () => {
    const { cliente, corpos } = integra(envelope(ANO));
    await assert.rejects(consultarDeclaracoesPgdas(cliente, CLIENTE, 1999), /Ano inválido/);
    assert.equal(corpos().length, 0);
  });
});

describe("PDFs", () => {
  it("última declaração: declaração, recibo e MAED", async () => {
    const { cliente, corpos } = integra(
      envelope({
        numeroDeclaracao: "00000000201801001",
        recibo: { nomeArquivo: "r.pdf", pdf: PDF },
        declaracao: { nomeArquivo: "d.pdf", pdf: PDF },
        maed: { nomeArquivoNotificacao: "n.pdf", pdfNotificacao: PDF, pdfDarf: null },
      }),
    );
    const { resultado } = await consultarUltimaDeclaracaoPgdas(cliente, CLIENTE, "2018-01");
    assert.equal(resultado?.numeroDeclaracao, "00000000201801001");
    assert.equal(resultado?.recibo.subarray(0, 5).toString(), "%PDF-");
    assert.ok(resultado?.maed?.notificacao);
    assert.equal(resultado?.maed?.darf, null);
    assert.deepEqual(dadosDoPedido(corpos()[0]?.corpo), { periodoApuracao: "201801" });
  });

  it("extrato do DAS; recusa conteúdo que não é PDF", async () => {
    const ok = integra(
      envelope({ numeroDas: "07202136999997159", extrato: { nomeArquivo: "e.pdf", pdf: PDF } }),
    );
    const { pdf } = await consultarExtratoDas(ok.cliente, CLIENTE, "07202136999997159");
    assert.ok(pdf);

    const ruim = integra(
      envelope({
        numeroDas: "07202136999997159",
        extrato: { pdf: Buffer.from("<html>").toString("base64") },
      }),
    );
    await assert.rejects(
      consultarExtratoDas(ruim.cliente, CLIENTE, "07202136999997159"),
      /não é um PDF/,
    );
    await assert.rejects(consultarExtratoDas(ok.cliente, CLIENTE, "123"), /17 dígitos/);
  });
});

describe("gerarDasPgdas", () => {
  const GERADO = [
    {
      pdf: PDF,
      cnpjCompleto: CLIENTE,
      detalhamentoDas: {
        periodoApuracao: "201801",
        numeroDocumento: "07202221401801678",
        dataVencimento: "20180220",
        dataLimiteAcolhimento: "20220831",
        valores: { principal: 40, multa: 8, juros: 10.15, total: 58.15 },
        observacao1: "",
        observacao2: "",
        observacao3: "",
        composicao: [],
      },
    },
  ];

  it("emite (endpoint Emitir) e lê o detalhamento", async () => {
    const { cliente, corpos } = integra(envelope(GERADO));
    const { das } = await gerarDasPgdas(cliente, CLIENTE, "2018-01", "2022-08-31");
    assert.equal(das?.numeroDocumento, "07202221401801678");
    assert.equal(das?.vencimento, "2018-02-20");
    assert.equal(das?.pagarAte, "2022-08-31");
    assert.deepEqual(das?.valores, { principal: 40, multa: 8, juros: 10.15, total: 58.15 });
    const [p] = corpos();
    assert.match(p?.url ?? "", /\/Emitir$/);
    assert.deepEqual(dadosDoPedido(p?.corpo), {
      periodoApuracao: "201801",
      dataConsolidacao: "20220831",
    });
  });

  it("sem declaração no mês: só avisos, sem PDF", async () => {
    const aviso = { codigo: "[Aviso-PGDASD-MSG_ISN_001]", texto: "Não há declaração." };
    const { cliente } = integra(envelope(null, [aviso]));
    const r = await gerarDasPgdas(cliente, CLIENTE, "2026-10");
    assert.equal(r.das, null);
    assert.equal(r.avisos[0]?.texto, "Não há declaração.");
  });
});

describe("calcular (simulação)", () => {
  const PEDIDO = {
    mes: "2026-10",
    tipoDeclaracao: "original" as const,
    receitaInterna: 10_000,
    receitaExterna: 0,
    estabelecimentos: [
      { cnpj: "41.230.567/0001-31", atividades: [{ idAtividade: 11, valor: 10_000 }] },
      { cnpj: "41230567000212", atividades: [] },
    ],
    folhasSalario: [{ mes: "2026-09", valor: 3_000 }],
  };

  it("monta o pedido sempre com indicadorTransmissao=false", () => {
    const dados = montarSimulacaoPgdas(CLIENTE, PEDIDO) as {
      indicadorTransmissao: boolean;
      pa: number;
      declaracao: {
        tipoDeclaracao: number;
        folhasSalario: unknown;
        estabelecimentos: Record<string, unknown>[];
      };
    };
    assert.equal(dados.indicadorTransmissao, false);
    assert.equal(dados.pa, 202610);
    assert.equal(dados.declaracao.tipoDeclaracao, 1);
    assert.deepEqual(dados.declaracao.folhasSalario, [{ pa: 202609, valor: 3000 }]);
    assert.equal(dados.declaracao.estabelecimentos[0]?.cnpjCompleto, CLIENTE);
    // Estabelecimento sem receita vai sem a lista de atividades, como pede a documentação.
    assert.equal("atividades" in (dados.declaracao.estabelecimentos[1] ?? {}), false);
  });

  it("chama Declarar e devolve os valores devidos", async () => {
    const { cliente, corpos } = integra(
      envelope({ valoresDevidos: [{ codigoTributo: 1010, valor: 200 }], idDeclaracao: null }),
    );
    const r = await calcularPgdas(cliente, CLIENTE, PEDIDO);
    assert.deepEqual(r.valores, [{ codigoTributo: 1010, valor: 200 }]);
    assert.equal(r.idDeclaracaoInesperado, null);
    const [p] = corpos();
    assert.match(p?.url ?? "", /\/Declarar$/);
    assert.equal(dadosDoPedido(p?.corpo).indicadorTransmissao, false);
  });

  it("acusa número de declaração na resposta (como no trial)", async () => {
    const { cliente } = integra(
      envelope({ idDeclaracao: "00000000202104001", valoresDevidos: [] }),
    );
    const r = await calcularPgdas(cliente, CLIENTE, PEDIDO);
    assert.equal(r.idDeclaracaoInesperado, "00000000202104001");
  });
});

describe("ClienteIntegra.simular", () => {
  it("recusa transmitir, sem chamar a Receita", async () => {
    const { cliente, pedidos } = integra(envelope({}));
    for (const indicadorTransmissao of [true, undefined, "false"]) {
      await assert.rejects(
        cliente.simular(CLIENTE, {
          idSistema: "PGDASD",
          idServico: "TRANSDECLARACAO11",
          dados: { indicadorTransmissao },
        }),
        /não transmite/,
      );
    }
    assert.equal(pedidos.length, 0);
  });

  it("no trial usa o número do cenário do PGDAS-D nos três papéis", async () => {
    const { cliente, corpos } = integra(envelope([]), "trial");
    await cliente.emitir(CNPJ_TRIAL_SIMPLES, { idSistema: "PGDASD", idServico: "GERARDAS12" });
    const corpo = corpos()[0]?.corpo;
    assert.equal(corpo.contratante.numero, CNPJ_TRIAL_SIMPLES);
    assert.equal(corpo.autorPedidoDados.numero, CNPJ_TRIAL_SIMPLES);
    assert.equal(corpo.contribuinte.numero, CNPJ_TRIAL_SIMPLES);
  });
});
