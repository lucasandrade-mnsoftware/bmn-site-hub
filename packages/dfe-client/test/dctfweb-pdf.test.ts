import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as dctfwebPdf from "../src/dctfweb-pdf.ts";
import { lerGuiaDctfweb, lerReciboDctfweb } from "../src/dctfweb-pdf.ts";

// Texto fictício no formato da extração do DARF do SENDA (ordem dos blocos fora da visual,
// linha "Totais" grudada como acontece no PDF real).
const TEXTO = `Documento de Arrecadação
de Receitas Federais
11.222.333/0001-81 EMPRESA DEMONSTRACAO LTDA
Período de Apuração Data de Vencimento Número do Documento
07.16.00000.1234567-8 Pagar este documento até
11/12/2026Observações
Nº Recibo Declaração: 12345678901234 Valor Total do Documento
1.650,00
outubro/2026 19/11/2026
Composição do Documento de Arrecadação
1138 CONTRIB PREVIDENCIÁRIA EMPRESA/EMPREGADOR 1.000,00 50,00 10,00 1.060,00
01 CP PATRONAL - EMPREGADOS/AVULSOS
PA:10/2026 Vencimento:19/11/2026
5856 COFINS NAO-CUMULATIVA 550,00 30,00 10,00 590,00
01 COFINS - NÃO CUMULATIVA
PA:10/2026 Vencimento:25/11/2026
Totais 1.550,00 20,0080,00 1.650,00`;

describe("lerGuiaDctfweb", () => {
  it("lê os campos do cabeçalho e soma a composição", () => {
    const r = lerGuiaDctfweb(TEXTO);
    assert.equal(r.numeroDocumento, "07.16.00000.1234567-8");
    assert.equal(r.vencimento, "2026-11-19");
    assert.equal(r.pagarAte, "2026-12-11");
    assert.equal(r.reciboDeclaracao, "12345678901234");
    assert.equal(r.total, 1650);
    assert.equal(r.principal, 1550);
    assert.equal(r.multa, 80);
    assert.equal(r.juros, 20);
    assert.equal(r.itens.length, 2);
    assert.equal(r.itens[1]?.vencimento, "2026-11-25");
  });

  it("composição que não fecha com o total: só o total", () => {
    const r = lerGuiaDctfweb(TEXTO.replace("1.650,00\n", "9.999,99\n"));
    assert.equal(r.total, 9999.99);
    assert.equal(r.principal, null);
    assert.deepEqual(r.itens, []);
  });

  it("layout desconhecido: tudo nulo, sem erro", () => {
    const r = lerGuiaDctfweb("outro documento qualquer");
    assert.equal(r.total, null);
    assert.equal(r.vencimento, null);
    assert.equal(r.numeroDocumento, null);
  });
});

// Texto fictício no formato da extração do recibo de entrega.
const RECIBO = `Recibo de Entrega da Declaração de Débitos e Créditos Tributários Federais - DCTFWeb
CNPJ/CPF 11.222.333/0001-81
Período de apuração 10/2026
Declaração Retificadora Não
Identificação da apuração de débitos 111111111 / Reinf CP
22222222222 / eSocial
Tributos Débitos Apurados Saldo a Pagar
Contribuição Previdenciária Segurados R$ 800,00 R$ 0,00
Contribuição Previdenciária Patronal R$ 2.500,00 R$ 500,00
COFINS R$ 0,00 R$ 0,00
TOTAL R$ 3.300,00 R$ 500,00
DCTFWeb recebida via Internet pelo Agente Receptor SERPRO em 18/11/2026 09:05:33
Nº do recibo de entrega 0000012345678901`;

describe("lerReciboDctfweb", () => {
  it("lê totais, tributos não zerados, origens e a transmissão", () => {
    const r = lerReciboDctfweb(RECIBO);
    assert.equal(r.debitosApurados, 3300);
    assert.equal(r.saldoPagar, 500);
    assert.equal(r.retificadora, false);
    assert.equal(r.numeroRecibo, "12345678901");
    assert.equal(r.transmitidaEm, "2026-11-18T09:05:33-03:00");
    assert.deepEqual(r.origens, ["Reinf CP", "eSocial"]);
    assert.deepEqual(
      r.tributos.map((t) => t.tributo),
      ["Contribuição Previdenciária Segurados", "Contribuição Previdenciária Patronal"],
    );
  });

  it("layout desconhecido: nulos e listas vazias", () => {
    const r = lerReciboDctfweb("nada aqui");
    assert.equal(r.saldoPagar, null);
    assert.deepEqual(r.tributos, []);
  });
});

// Texto fictício no formato do relatório da declaração completa (CONSDECCOMPLETA33).
const DECLARACAO = `RELATÓRIO DA DECLARAÇÃO COMPLETA - DCTFWeb
Período apuração 10/2026 Número do Recibo 12345678901234
Débito Apurado e Crédito Vinculado
Código da Receita 1138-01 Descrição CP PATRONAL - EMPREGADOS/AVULSOS
Período Apuração
Débito 10/2026
Débito Apurado 1.000,00
Deduções Retenção Lei 9711/98: 400,00
Saldo a Pagar 600,00
Débito Apurado e Crédito Vinculado
Código da Receita 1708-06 Descrição IRRF - REMUNER SERV PRESTADOS POR PJ
Período Apuração
Débito 10/2026
Débito Apurado 15,00
Saldo a Pagar 15,00`;

describe("lerDeclaracaoCompletaDctfweb", () => {
  it("lê um débito por código de receita, com o saldo depois das deduções", () => {
    const { lerDeclaracaoCompletaDctfweb } = dctfwebPdf;
    assert.deepEqual(lerDeclaracaoCompletaDctfweb(DECLARACAO), [
      {
        codigo: "1138-01",
        descricao: "CP PATRONAL - EMPREGADOS/AVULSOS",
        debito: 1000,
        saldo: 600,
      },
      {
        codigo: "1708-06",
        descricao: "IRRF - REMUNER SERV PRESTADOS POR PJ",
        debito: 15,
        saldo: 15,
      },
    ]);
  });

  it("texto sem blocos: lista vazia", () => {
    assert.deepEqual(dctfwebPdf.lerDeclaracaoCompletaDctfweb("nada"), []);
  });
});
