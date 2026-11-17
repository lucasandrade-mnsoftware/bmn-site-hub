// Dados fictícios: CNPJ só tem dígito verificador válido; XMLs inventados.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gzipSync } from "node:zlib";
import { DfeError } from "../src/erros.ts";
import { criarDistribuicaoNfse, type DocumentoNfse, sincronizarNfse } from "../src/nfse.ts";
import type { Requisicao, Resposta } from "../src/transporte.ts";

const CNPJ = "41230567000131";
const zip = (texto: string) => gzipSync(Buffer.from(texto, "utf8")).toString("base64");

function adn(status: number, corpo: unknown) {
  const pedidos: Requisicao[] = [];
  const consultar = criarDistribuicaoNfse({
    ambiente: "producao",
    transporte: async (req): Promise<Resposta> => {
      pedidos.push(req);
      return { status, corpo: JSON.stringify(corpo), retryAfter: undefined };
    },
  });
  return { consultar, pedidos };
}

describe("criarDistribuicaoNfse", () => {
  it("GET com lote=true e cnpjConsulta; descompacta ArquivoXml", async () => {
    const { consultar, pedidos } = adn(200, {
      StatusProcessamento: "DOCUMENTOS_LOCALIZADOS",
      TipoConsulta: "CnpjBase",
      LoteDFe: [
        {
          NSU: 11,
          ChaveAcesso: "2611606241230567000131000000000000126110000000001",
          TipoDocumento: "NFSE",
          TipoEvento: null,
          ArquivoXml: zip("<NFSe/>"),
          DataHoraGeracao: "2026-11-16T10:00:00",
        },
        {
          NSU: "12",
          TipoDocumento: "EVENTO",
          TipoEvento: "CANCELAMENTO",
          ArquivoXml: zip("<evento/>"),
        },
      ],
      Erros: [],
    });
    const docs = await consultar({ cnpj: "41.230.567/0001-31" }, 10);
    assert.equal(
      pedidos[0]?.url,
      `https://adn.nfse.gov.br/contribuintes/DFe/10?lote=true&cnpjConsulta=${CNPJ}`,
    );
    assert.equal(pedidos[0]?.metodo, "GET");
    assert.deepEqual(
      docs.map((d) => [d.nsu, d.tipoDocumento, d.tipoEvento, d.xml]),
      [
        [11, "NFSE", null, "<NFSe/>"],
        [12, "EVENTO", "CANCELAMENTO", "<evento/>"],
      ],
    );
  });

  it("CPF vai em cpfConsulta", async () => {
    const { consultar, pedidos } = adn(404, { StatusProcessamento: "NENHUM_DOCUMENTO_LOCALIZADO" });
    await consultar({ cpf: "52998224725" }, 0);
    assert.match(pedidos[0]?.url ?? "", /\?lote=true&cpfConsulta=52998224725$/);
  });

  it("404 NENHUM_DOCUMENTO_LOCALIZADO é lista vazia, não erro", async () => {
    const { consultar } = adn(404, {
      StatusProcessamento: "NENHUM_DOCUMENTO_LOCALIZADO",
      LoteDFe: [],
      Erros: [{ Codigo: "E2230", Descricao: "Nenhum documento localizado" }],
    });
    assert.deepEqual(await consultar({ cnpj: CNPJ }, 99), []);
  });

  it("REJEICAO vira DfeError com o código, sem os números de documento", async () => {
    const { consultar } = adn(400, {
      StatusProcessamento: "REJEICAO",
      LoteDFe: [],
      Erros: [
        {
          Codigo: "E2245",
          Descricao: `Não há procuração da inscrição 11222333000181 para ${CNPJ}`,
        },
      ],
    });
    await assert.rejects(
      consultar({ cnpj: CNPJ }, 0),
      (e: unknown) =>
        e instanceof DfeError &&
        e.codigo === "E2245" &&
        !e.temporario &&
        !e.message.includes(CNPJ) &&
        !e.message.includes("11222333000181"),
    );
  });

  it("REJEICAO sem motivo ainda informa o status", async () => {
    const { consultar } = adn(400, { StatusProcessamento: "REJEICAO", LoteDFe: [], Erros: [] });
    await assert.rejects(consultar({ cnpj: CNPJ }, 0), /sem motivo informado/);
  });

  it("429 e 5xx são temporários", async () => {
    for (const status of [429, 502]) {
      const { consultar } = adn(status, {});
      await assert.rejects(
        consultar({ cnpj: CNPJ }, 0),
        (e: unknown) => e instanceof DfeError && e.temporario && e.status === status,
      );
    }
  });

  it("formato inesperado falha", async () => {
    const { consultar } = adn(200, { outra: "coisa" });
    await assert.rejects(consultar({ cnpj: CNPJ }, 0), DfeError);
  });
});

describe("sincronizarNfse", () => {
  const doc = (nsu: number): DocumentoNfse => ({
    nsu,
    chave: null,
    tipoDocumento: "NFSE",
    tipoEvento: null,
    xml: "",
  });

  it("avança pelo maior NSU de cada lote até a fila esvaziar", async () => {
    const lotes = [[doc(1), doc(3), doc(2)], [doc(4)], []];
    const pedidos: number[] = [];
    const gravados: number[] = [];
    const r = await sincronizarNfse(
      async (_i, nsu) => {
        pedidos.push(nsu);
        return lotes.shift() ?? [];
      },
      {
        interessado: { cnpj: CNPJ },
        ultNSU: 0,
        aoReceberLote: async (_d, ult) => {
          gravados.push(ult);
        },
      },
    );
    assert.deepEqual(pedidos, [0, 3, 4]);
    assert.deepEqual(gravados, [3, 4]);
    assert.deepEqual(r, { ultNSU: 4, lotes: 3, documentos: 4, fimDaFila: true });
  });

  it("lote que não avança o cursor encerra (evita laço infinito)", async () => {
    const r = await sincronizarNfse(async () => [doc(5)], {
      interessado: { cnpj: CNPJ },
      ultNSU: 5,
      aoReceberLote: async () => {
        throw new Error("não deveria gravar");
      },
    });
    assert.equal(r.fimDaFila, true);
    assert.equal(r.ultNSU, 5);
  });
});
