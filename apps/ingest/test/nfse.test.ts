// XMLs fictícios com a estrutura das NFS-e reais (nenhum dado real).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DocumentoNfse } from "@zen/dfe-client";
import { converterLoteNfse, papelDoCliente } from "../src/nfse.ts";

const CHAVE = "26116062412305670001310000000000001226110000000017";
const PRESTADOR = "41230567000131";
const FILIAL_PRESTADOR = "41230567000212";
const TOMADOR = "52871034000155";

function xmlNfse(prestador = PRESTADOR, tomador = TOMADOR, chave = CHAVE) {
  return (
    `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00"><infNFSe Id="NFS${chave}">` +
    `<xLocEmi>Recife</xLocEmi><nNFSe>12</nNFSe><cLocIncid>2611606</cLocIncid>` +
    `<xTribNac>Desenvolvimento de sistemas.</xTribNac><cStat>100</cStat>` +
    `<dhProc>2026-11-10T09:15:00-03:00</dhProc>` +
    `<emit><CNPJ>${prestador}</CNPJ><xNome>Padaria Pão Dourado Ltda</xNome><enderNac><cMun>2609600</cMun><UF>PE</UF></enderNac></emit>` +
    `<valores><vLiq>1500.00</vLiq></valores>` +
    `<DPS versao="1.00"><infDPS Id="DPS1"><tpAmb>1</tpAmb><dhEmi>2026-11-10T09:14:00-03:00</dhEmi>` +
    `<serie>1</serie><nDPS>12</nDPS><dCompet>2026-11-10</dCompet><tpEmit>1</tpEmit><cLocEmi>2609600</cLocEmi>` +
    `<prest><CNPJ>${prestador}</CNPJ><regTrib><opSimpNac>3</opSimpNac><regEspTrib>0</regEspTrib></regTrib></prest>` +
    `<toma><CNPJ>${tomador}</CNPJ><xNome>Clínica Bem Viver Ltda</xNome></toma>` +
    `<serv><locPrest><cLocPrestacao>2611606</cLocPrestacao></locPrest>` +
    `<cServ><cTribNac>010101</cTribNac><xDescServ>Sistema</xDescServ></cServ></serv>` +
    `<valores><vServPrest><vServ>1500.00</vServ></vServPrest>` +
    `<trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun></trib></valores>` +
    `</infDPS></DPS></infNFSe></NFSe>`
  );
}

const xmlCancelamento =
  `<evento versao="1.00"><infEvento Id="EVT1"><nSeqEvento>1</nSeqEvento>` +
  `<dhProc>2026-11-11T10:00:00-03:00</dhProc><pedRegEvento versao="1.00"><infPedReg Id="PRE1">` +
  `<dhEvento>2026-11-11T09:59:00-03:00</dhEvento><CNPJAutor>${PRESTADOR}</CNPJAutor><chNFSe>${CHAVE}</chNFSe>` +
  `<e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>1</cMotivo><xMotivo>Erro</xMotivo></e101101>` +
  `</infPedReg></pedRegEvento></infEvento></evento>`;

const doc = (nsu: number, xml: string): DocumentoNfse => ({
  nsu,
  chave: null,
  tipoDocumento: "NFSE",
  tipoEvento: null,
  xml,
});

describe("converterLoteNfse", () => {
  it("nota de serviço prestado (saída) do cliente consultado", () => {
    const { notas, eventos } = converterLoteNfse(PRESTADOR, [doc(7, xmlNfse())]);
    assert.equal(eventos.length, 0);
    const [n] = notas;
    assert.equal(n?.cliente, PRESTADOR);
    assert.equal(n?.papel, "prestador");
    assert.equal(n?.chave, CHAVE);
    assert.equal(n?.nsu, 7);
    assert.equal(n?.valorServico, 1500);
    assert.equal(n?.tomadorDocumento, TOMADOR);
    assert.equal(n?.dataEmissao?.toISOString(), "2026-11-10T12:14:00.000Z");
    assert.equal(n?.competencia, "2026-11-10");
    assert.ok(n?.xml.startsWith("<NFSe"));
  });

  it("mesma nota vista pelo tomador", () => {
    const [n] = converterLoteNfse(TOMADOR, [doc(1, xmlNfse())]).notas;
    assert.equal(n?.cliente, TOMADOR);
    assert.equal(n?.papel, "tomador");
  });

  it("evento de cancelamento vai para a lista de eventos", () => {
    const { notas, eventos } = converterLoteNfse(PRESTADOR, [doc(8, xmlCancelamento)]);
    assert.equal(notas.length, 0);
    assert.equal(eventos[0]?.tipo, "101101");
    assert.equal(eventos[0]?.cancela, true);
    assert.equal(eventos[0]?.nsu, 8);
  });

  it("nota repetida no lote: fica a de maior NSU", () => {
    const { notas } = converterLoteNfse(PRESTADOR, [doc(9, xmlNfse()), doc(3, xmlNfse())]);
    assert.equal(notas.length, 1);
    assert.equal(notas[0]?.nsu, 9);
  });

  it("documento ilegível derruba o lote com o NSU, sem a chave", () => {
    assert.throws(
      () => converterLoteNfse(PRESTADOR, [doc(5, xmlNfse()), doc(6, "<outro/>")]),
      (e: unknown) => e instanceof Error && /NSU 6/.test(e.message) && !e.message.includes(CHAVE),
    );
  });
});

describe("papelDoCliente", () => {
  const nota = (prestador: string | null, tomador: string | null) =>
    ({
      prestador: { documento: prestador },
      tomador: tomador ? { documento: tomador } : null,
      intermediario: null,
    }) as Parameters<typeof papelDoCliente>[1];

  it("nota de filial (mesma raiz) fica com a filial", () => {
    assert.deepEqual(papelDoCliente(PRESTADOR, nota(FILIAL_PRESTADOR, TOMADOR)), {
      cliente: FILIAL_PRESTADOR,
      papel: "prestador",
    });
  });

  it("cliente que não aparece na nota é erro", () => {
    assert.throws(() => papelDoCliente("11222333000181", nota(PRESTADOR, TOMADOR)), /não aparece/);
  });
});
