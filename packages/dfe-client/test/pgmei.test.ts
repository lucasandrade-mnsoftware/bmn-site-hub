import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DfeError } from "../src/erros.ts";
import type { ClienteIntegra, PedidoIntegra } from "../src/integra.ts";
import { gerarDasMei } from "../src/pgmei.ts";

const PDF = Buffer.from("%PDF-1.4 fictício").toString("base64");

/** Resposta no formato do trial do SERPRO (dados fictícios). */
const respostaTrial = [
  {
    pdf: PDF,
    cnpjCompleto: "00000000000100",
    razaoSocial: "EXEMPLO",
    detalhamento: [
      {
        periodoApuracao: "201901",
        numeroDocumento: "00000000000000000",
        dataVencimento: "20190220",
        dataLimiteAcolhimento: "20220831",
        valores: { principal: 55.9, multa: 11.18, juros: 10.71, total: 77.79 },
        composicao: [
          {
            periodoApuracao: 201901,
            codigo: "0151",
            denominacao: "INSS - SIMPLES NACIONAL - MEI - 01/2019",
            valores: { principal: 49.9, multa: 9.98, juros: 9.56, total: 69.44 },
          },
        ],
      },
    ],
  },
];

function integraFalso(dados: unknown, mensagens: { codigo: string; texto: string }[] = []) {
  const pedidos: PedidoIntegra[] = [];
  const integra = {
    ambiente: "producao",
    emitir: async (_c: string, p: PedidoIntegra) => {
      pedidos.push(p);
      return { dados, mensagens };
    },
  } as unknown as ClienteIntegra;
  return { integra, pedidos };
}

describe("gerarDasMei", () => {
  it("emite com periodoApuracao AAAAMM e lê PDF, vencimento, valores e composição", async () => {
    const f = integraFalso(respostaTrial);
    const { das } = await gerarDasMei(f.integra, "00000000000100", "2019-01");
    assert.deepEqual(f.pedidos[0], {
      idSistema: "PGMEI",
      idServico: "GERARDASPDF21",
      dados: { periodoApuracao: "201901" },
    });
    assert.ok(das?.pdf.subarray(0, 4).toString() === "%PDF");
    assert.equal(das?.vencimento, "2019-02-20");
    assert.equal(das?.pagarAte, "2022-08-31");
    assert.equal(das?.valores.total, 77.79);
    assert.deepEqual(das?.composicao, [
      { codigo: "0151", denominacao: "INSS - SIMPLES NACIONAL - MEI - 01/2019", total: 69.44 },
    ]);
  });

  it("sem dados: devolve só os avisos da Receita", async () => {
    const f = integraFalso(null, [{ codigo: "[Aviso-PGMEI]", texto: "Período sem débito." }]);
    const r = await gerarDasMei(f.integra, "00000000000100", "2019-01");
    assert.equal(r.das, null);
  });

  it("formato inesperado ou arquivo que não é PDF: DfeError", async () => {
    await assert.rejects(
      gerarDasMei(integraFalso([{ pdf: PDF }]).integra, "00000000000100", "2019-01"),
      DfeError,
    );
    const semPdf = respostaTrial.map((d) => ({
      ...d,
      pdf: Buffer.from("nao e pdf").toString("base64"),
    }));
    await assert.rejects(
      gerarDasMei(integraFalso(semPdf).integra, "00000000000100", "2019-01"),
      DfeError,
    );
  });

  it("mês fora do formato não chama o Integra", async () => {
    const f = integraFalso(respostaTrial);
    await assert.rejects(gerarDasMei(f.integra, "00000000000100", "201901"));
    assert.equal(f.pedidos.length, 0);
  });
});

describe("consultarDividaAtivaMei", () => {
  it("consulta com anoCalendario em texto e normaliza período e situação", async () => {
    const pedidos: PedidoIntegra[] = [];
    const integra = {
      ambiente: "producao",
      consultar: async (_c: string, p: PedidoIntegra) => {
        pedidos.push(p);
        return {
          mensagens: [],
          dados: [
            {
              periodoApuracao: "201901",
              tributo: "INSS",
              valor: 49.9,
              enteFederado: "Uniao",
              situacaoDebito: "ENVIADO A  PFN",
            },
          ],
        };
      },
    } as unknown as ClienteIntegra;
    const { consultarDividaAtivaMei } = await import("../src/pgmei.ts");
    const r = await consultarDividaAtivaMei(integra, "00000000000100", 2019);
    assert.deepEqual(pedidos[0], {
      idSistema: "PGMEI",
      idServico: "DIVIDAATIVA24",
      dados: { anoCalendario: "2019" },
    });
    assert.deepEqual(r.dividas, [
      {
        periodo: "2019-01",
        tributo: "INSS",
        valor: 49.9,
        ente: "Uniao",
        situacao: "ENVIADO A PFN",
      },
    ]);
  });
});
