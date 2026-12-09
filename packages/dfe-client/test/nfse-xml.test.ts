// XMLs fictícios montados com a estrutura das NFS-e reais (sem nenhum dado real).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ZodError } from "zod";
import { lerEventoNfse, lerNfse, raizXml } from "../src/nfse-xml.ts";

const CHAVE = "26116062412305670001310000000000001226110000000017";
const PRESTADOR = "41230567000131";
const TOMADOR = "52871034000155";

function nfse(opcoes: { toma?: string; extrasValores?: string; retencao?: string } = {}) {
  const toma =
    opcoes.toma ??
    `<toma><CNPJ>${TOMADOR}</CNPJ><xNome>Clínica Bem Viver Ltda</xNome>` +
      `<end><endNac><cMun>2611606</cMun><CEP>50000000</CEP></endNac><xLgr>Rua Fictícia</xLgr><nro>100</nro><xBairro>Centro</xBairro></end></toma>`;
  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00"><infNFSe Id="NFS${CHAVE}">` +
    `<xLocEmi>Recife</xLocEmi><xLocPrestacao>Recife</xLocPrestacao><nNFSe>12</nNFSe>` +
    `<cLocIncid>2611606</cLocIncid><xLocIncid>Recife</xLocIncid>` +
    `<xTribNac>Análise e desenvolvimento de sistemas.</xTribNac><verAplic>1.00</verAplic>` +
    `<ambGer>2</ambGer><tpEmis>1</tpEmis><procEmi>2</procEmi><cStat>100</cStat>` +
    `<dhProc>2026-11-10T09:15:00-03:00</dhProc><nDFSe>123456</nDFSe>` +
    `<emit><CNPJ>${PRESTADOR}</CNPJ><xNome>Padaria Pão Dourado Ltda</xNome>` +
    `<enderNac><xLgr>Rua Exemplo</xLgr><nro>1</nro><xBairro>Centro</xBairro><cMun>2609600</cMun><UF>PE</UF><CEP>53000000</CEP></enderNac></emit>` +
    `<valores>${opcoes.extrasValores ?? ""}<vTotalRet>0.00</vTotalRet><vLiq>1500.00</vLiq></valores>` +
    `<DPS versao="1.00"><infDPS Id="DPS261160624123056700013100001000000000000012">` +
    `<tpAmb>1</tpAmb><dhEmi>2026-11-10T09:14:00-03:00</dhEmi><verAplic>1.00</verAplic>` +
    `<serie>00001</serie><nDPS>12</nDPS><dCompet>2026-11-10</dCompet><tpEmit>1</tpEmit><cLocEmi>2609600</cLocEmi>` +
    `<prest><CNPJ>${PRESTADOR}</CNPJ><fone>8130000000</fone><regTrib><opSimpNac>3</opSimpNac><regEspTrib>0</regEspTrib></regTrib></prest>` +
    toma +
    `<serv><locPrest><cLocPrestacao>2611606</cLocPrestacao></locPrest>` +
    `<cServ><cTribNac>010101</cTribNac><xDescServ>Desenvolvimento de sistema</xDescServ></cServ></serv>` +
    `<valores><vServPrest><vServ>1500.00</vServ></vServPrest>` +
    `<trib><tribMun><tribISSQN>1</tribISSQN>${opcoes.retencao ?? "<tpRetISSQN>1</tpRetISSQN>"}</tribMun>` +
    `<totTrib><indTotTrib>0</indTotTrib></totTrib></trib></valores>` +
    `</infDPS></DPS></infNFSe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"/></NFSe>`
  );
}

const EVENTO =
  `<evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00"><infEvento Id="EVT${CHAVE}101101001">` +
  `<verAplic>SefinNac</verAplic><ambGer>2</ambGer><nSeqEvento>1</nSeqEvento>` +
  `<dhProc>2026-11-11T10:00:00-03:00</dhProc><nDFe>1</nDFe>` +
  `<pedRegEvento versao="1.00"><infPedReg Id="PRE${CHAVE}101101001"><tpAmb>1</tpAmb>` +
  `<verAplic>EmissorWeb</verAplic><dhEvento>2026-11-11T09:59:00-03:00</dhEvento>` +
  `<CNPJAutor>${PRESTADOR}</CNPJAutor><chNFSe>${CHAVE}</chNFSe><nPedRegEvento>1</nPedRegEvento>` +
  `<e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>1</cMotivo><xMotivo>Erro na emissão</xMotivo></e101101>` +
  `</infPedReg></pedRegEvento></infEvento><Signature/></evento>`;

describe("lerNfse", () => {
  it("normaliza a nota emitida pelo prestador", () => {
    const n = lerNfse(nfse());
    assert.equal(n.chave, CHAVE);
    assert.equal(n.numero, 12);
    assert.equal(n.situacao, 100);
    assert.equal(n.ambiente, "producao");
    assert.equal(n.emitidaPor, "prestador");
    assert.equal(n.competencia, "2026-11-10");
    assert.deepEqual(n.dps, { serie: "00001", numero: "12" });
    assert.deepEqual(n.prestador, {
      documento: PRESTADOR,
      nome: "Padaria Pão Dourado Ltda",
      inscricaoMunicipal: null,
      municipio: "2609600",
      uf: "PE",
    });
    assert.deepEqual(n.tomador, { documento: TOMADOR, nome: "Clínica Bem Viver Ltda" });
    assert.equal(n.intermediario, null);
    assert.equal(n.servico.codigoNacional, "010101");
    assert.equal(n.servico.municipioIncidencia, "2611606");
    assert.deepEqual(n.valores, {
      servico: 1500,
      liquido: 1500,
      baseCalculo: null,
      aliquota: null,
      iss: null,
      retencoes: 0,
    });
    assert.equal(n.tributacaoIss, "tributavel");
    assert.equal(n.issRetido, false);
    assert.equal(n.simplesNacional, "me-epp");
  });

  it("valores de ISS e retenção quando vêm", () => {
    const n = lerNfse(
      nfse({
        extrasValores: "<vBC>1500.00</vBC><pAliqAplic>5.00</pAliqAplic><vISSQN>75.00</vISSQN>",
        retencao: "<tpRetISSQN>2</tpRetISSQN>",
      }),
    );
    assert.equal(n.valores.baseCalculo, 1500);
    assert.equal(n.valores.aliquota, 5);
    assert.equal(n.valores.iss, 75);
    assert.equal(n.issRetido, true);
  });

  it("tomador com CPF e tomador ausente", () => {
    const comCpf = lerNfse(
      nfse({ toma: "<toma><CPF>52998224725</CPF><xNome>Fulano</xNome></toma>" }),
    );
    assert.deepEqual(comCpf.tomador, { documento: "52998224725", nome: "Fulano" });
    assert.equal(lerNfse(nfse({ toma: "" })).tomador, null);
  });

  it('xsi:nil="true" conta como ausente (não incidência vem sem município de incidência)', () => {
    const xml = nfse().replace(
      "<cLocIncid>2611606</cLocIncid><xLocIncid>Recife</xLocIncid>",
      '<cLocIncid xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="true"/>',
    );
    const n = lerNfse(xml);
    assert.equal(n.servico.municipioIncidencia, null);
    assert.equal(n.servico.nomeMunicipioIncidencia, null);
  });

  it("formato inesperado falha", () => {
    assert.throws(
      () => lerNfse(nfse().replace("<cStat>100</cStat>", "<cStat>OK</cStat>")),
      ZodError,
    );
    assert.throws(() => lerNfse(nfse().replace(`Id="NFS${CHAVE}"`, `Id="${CHAVE}"`)), ZodError);
  });
});

describe("lerEventoNfse", () => {
  it("lê o cancelamento (101101)", () => {
    assert.deepEqual(lerEventoNfse(EVENTO), {
      chave: CHAVE,
      tipo: "101101",
      sequencia: 1,
      dataEvento: "2026-11-11T09:59:00-03:00",
      dataProcessamento: "2026-11-11T10:00:00-03:00",
      autor: PRESTADOR,
      descricao: "Cancelamento de NFS-e",
      motivo: "Erro na emissão",
      cancela: true,
    });
  });

  it("evento que não cancela", () => {
    const e = lerEventoNfse(EVENTO.replaceAll("e101101", "e203202"));
    assert.equal(e.tipo, "203202");
    assert.equal(e.cancela, false);
  });

  it("sem o grupo do tipo, falha", () => {
    assert.throws(
      () => lerEventoNfse(EVENTO.replace(/<e101101>.*<\/e101101>/, "")),
      /grupo de tipo/,
    );
  });
});

describe("raizXml", () => {
  it("identifica NFSe e evento", () => {
    assert.equal(raizXml(nfse()), "NFSe");
    assert.equal(raizXml(EVENTO), "evento");
  });
});
