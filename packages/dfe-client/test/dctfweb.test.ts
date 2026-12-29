import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { consultarReciboDctfweb, gerarGuiaDctfweb } from "../src/dctfweb.ts";
import { DfeError } from "../src/erros.ts";
import type { ClienteIntegra, PedidoIntegra } from "../src/integra.ts";

const PDF = Buffer.from("%PDF-1.7 ficticio").toString("base64");

function integraFalso(dados: unknown) {
  const pedidos: { metodo: string; p: PedidoIntegra }[] = [];
  const responder = (metodo: string) => async (_c: string, p: PedidoIntegra) => {
    pedidos.push({ metodo, p });
    return { dados, mensagens: [] };
  };
  const integra = {
    ambiente: "producao",
    consultar: responder("consultar"),
    emitir: responder("emitir"),
  } as unknown as ClienteIntegra;
  return { integra, pedidos };
}

describe("DCTFWeb", () => {
  it("recibo: Consultar CONSRECIBO32 com categoria geral mensal, ano e mês", async () => {
    const f = integraFalso({ PDFByteArrayBase64: PDF });
    const r = await consultarReciboDctfweb(f.integra, "00000000000000", "2027-11");
    assert.equal(r.pdf?.subarray(0, 4).toString(), "%PDF");
    assert.deepEqual(f.pedidos[0], {
      metodo: "consultar",
      p: {
        idSistema: "DCTFWEB",
        idServico: "CONSRECIBO32",
        dados: { categoria: "GERAL_MENSAL", anoPA: "2027", mesPA: "11" },
      },
    });
  });

  it("guia: Emitir GERARGUIA31", async () => {
    const f = integraFalso({ PDFByteArrayBase64: PDF });
    await gerarGuiaDctfweb(f.integra, "00000000000000", "2027-11");
    assert.equal(f.pedidos[0]?.metodo, "emitir");
    assert.equal(f.pedidos[0]?.p.idServico, "GERARGUIA31");
  });

  it("sem dados: sem PDF (mês não declarado); formato estranho: DfeError", async () => {
    const r = await consultarReciboDctfweb(integraFalso(null).integra, "00000000000000", "2027-11");
    assert.equal(r.pdf, null);
    await assert.rejects(
      consultarReciboDctfweb(integraFalso({ outro: 1 }).integra, "00000000000000", "2027-11"),
      DfeError,
    );
  });

  it("MG18 (gerador do recibo falhou na Receita): erro temporário, não 'não declarada'", async () => {
    const integra = {
      consultar: async () => ({
        dados: null,
        mensagens: [
          { codigo: "[Aviso-DCTFWEB-MSGIC01]", texto: "Houve erro de negócio." },
          {
            codigo: "[Aviso-DCTFWEB-MG18]",
            texto: "Gerador Relatório Recibo Entrega executado, mas retornou erro.",
          },
        ],
      }),
    } as unknown as ClienteIntegra;
    await assert.rejects(
      consultarReciboDctfweb(integra, "00000000000000", "2027-11"),
      (e: unknown) => e instanceof DfeError && e.temporario && e.codigo === "MG18",
    );
  });

  it("mês fora do formato não chama o Integra", async () => {
    const f = integraFalso(null);
    await assert.rejects(gerarGuiaDctfweb(f.integra, "00000000000000", "202711"));
    assert.equal(f.pedidos.length, 0);
  });
});

describe("ehDeclaracaoEmAndamento", () => {
  it("reconhece o MG10 (declaração em andamento) e só ele", async () => {
    const { ehDeclaracaoEmAndamento } = await import("../src/dctfweb.ts");
    const mg10 = new DfeError(
      'Integra Contador DCTFWEB/CONSRECIBO32: HTTP 400: EntradaIncorreta-DCTFWEB-MG10 A declaração mais recente está na situação "Em Andamento"',
      { servico: "Integra Contador", status: 400, codigo: "EntradaIncorreta-DCTFWEB-MG10" },
    );
    assert.equal(ehDeclaracaoEmAndamento(mg10), true);
    const outro = new DfeError("Integra Contador: HTTP 403", {
      servico: "Integra Contador",
      status: 403,
    });
    assert.equal(ehDeclaracaoEmAndamento(outro), false);
    assert.equal(ehDeclaracaoEmAndamento(new Error("em andamento")), false);
  });
});

describe("ehSemProcuracao", () => {
  it("reconhece o 403 ICGERENCIADOR-022 e só ele", async () => {
    const { ehSemProcuracao } = await import("../src/dctfweb.ts");
    const semProcuracao = new DfeError(
      "Integra Contador DCTFWEB/CONSRECIBO32: HTTP 403: AcessoNegado-ICGERENCIADOR-022 Acesso negado. O autor do pedido não tem procuração autorizada no Portal eCAC",
      { servico: "Integra Contador", status: 403, codigo: "AcessoNegado-ICGERENCIADOR-022" },
    );
    assert.equal(ehSemProcuracao(semProcuracao), true);
    const outro = new DfeError("Integra Contador: HTTP 400", {
      servico: "Integra Contador",
      status: 400,
    });
    assert.equal(ehSemProcuracao(outro), false);
  });
});
