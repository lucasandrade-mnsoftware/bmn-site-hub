// Dados fictícios: CNPJs só têm dígito verificador válido; XMLs são resumos inventados.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gzipSync } from "node:zlib";
import { ConsumoIndevidoError, DfeError } from "../src/erros.ts";
import {
  criarDistribuicao,
  DISTRIBUICAO_CTE,
  DISTRIBUICAO_NFE,
  lerResposta,
  montarDistDFeInt,
  montarEnvelope,
  type RetornoDistribuicao,
  sincronizarSefaz,
  tipoPeloSchema,
} from "../src/sefaz.ts";
import type { Requisicao } from "../src/transporte.ts";

const CNPJ = "41230567000131";
const CHAVE = "26261141230567000131550010000046701123456786";

const zip = (texto: string) => gzipSync(Buffer.from(texto, "utf8")).toString("base64");

const RES_NFE =
  `<resNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><chNFe>${CHAVE}</chNFe>` +
  `<CNPJ>${CNPJ}</CNPJ><xNome>Fornecedor Fictício Ltda</xNome><vNF>150.00</vNF></resNFe>`;

function respostaSoap(
  ret: string,
  prefixo = "soap",
  ns = "http://www.w3.org/2003/05/soap-envelope",
) {
  return (
    `<?xml version="1.0" encoding="utf-8"?><${prefixo}:Envelope xmlns:${prefixo}="${ns}"><${prefixo}:Body>` +
    `<nfeDistDFeInteresseResponse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe">` +
    `<nfeDistDFeInteresseResult>${ret}</nfeDistDFeInteresseResult></nfeDistDFeInteresseResponse>` +
    `</${prefixo}:Body></${prefixo}:Envelope>`
  );
}

function retDist(cStat: number, xMotivo: string, ult: string, max: string, docs = "") {
  return (
    `<retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><tpAmb>1</tpAmb>` +
    `<verAplic>1.4.0</verAplic><cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo>` +
    `<dhResp>2026-11-16T10:00:00-03:00</dhResp><ultNSU>${ult}</ultNSU><maxNSU>${max}</maxNSU>` +
    (docs ? `<loteDistDFeInt>${docs}</loteDistDFeInt>` : "") +
    `</retDistDFeInt>`
  );
}

describe("montarDistDFeInt", () => {
  it("distNSU: NSU com 15 dígitos, ambiente e UF em código IBGE", () => {
    const xml = montarDistDFeInt(DISTRIBUICAO_NFE, "producao", {
      interessado: { cnpj: "41.230.567/0001-31" },
      uf: "PE",
      consulta: { ultNSU: 1234 },
    });
    assert.equal(
      xml,
      `<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><tpAmb>1</tpAmb>` +
        `<cUFAutor>26</cUFAutor><CNPJ>${CNPJ}</CNPJ>` +
        `<distNSU><ultNSU>000000000001234</ultNSU></distNSU></distDFeInt>`,
    );
  });

  it("consNSU, consChNFe, CPF e homologação", () => {
    const porNsu = montarDistDFeInt(DISTRIBUICAO_NFE, "homologacao", {
      interessado: { cpf: "529.982.247-25" },
      uf: "SP",
      consulta: { nsu: 7 },
    });
    assert.match(porNsu, /<tpAmb>2<\/tpAmb><cUFAutor>35<\/cUFAutor><CPF>52998224725<\/CPF>/);
    assert.match(porNsu, /<consNSU><NSU>000000000000007<\/NSU><\/consNSU>/);

    const porChave = montarDistDFeInt(DISTRIBUICAO_NFE, "producao", {
      interessado: { cnpj: CNPJ },
      uf: "PE",
      consulta: { chave: CHAVE },
    });
    assert.match(porChave, new RegExp(`<consChNFe><chNFe>${CHAVE}</chNFe></consChNFe>`));
  });

  it("CT-e usa o próprio namespace e a versão 1.00", () => {
    const xml = montarDistDFeInt(DISTRIBUICAO_CTE, "producao", {
      interessado: { cnpj: CNPJ },
      uf: "PE",
      consulta: { ultNSU: 0 },
    });
    assert.match(xml, /^<distDFeInt xmlns="http:\/\/www.portalfiscal.inf.br\/cte" versao="1.00">/);
  });

  it("aceita CNPJ alfanumérico (NT 2014.002 v1.40)", () => {
    const xml = montarDistDFeInt(DISTRIBUICAO_NFE, "producao", {
      interessado: { cnpj: "12.ABC.345/01DE-35" },
      uf: "PE",
      consulta: { ultNSU: 0 },
    });
    assert.match(xml, /<CNPJ>12ABC34501DE35<\/CNPJ>/);
  });

  it("recusa documento inválido, NSU inválido e chave no CT-e", () => {
    const base = { uf: "PE" as const, consulta: { ultNSU: 0 } };
    assert.throws(() =>
      montarDistDFeInt(DISTRIBUICAO_NFE, "producao", {
        ...base,
        interessado: { cnpj: "41230567000132" },
      }),
    );
    assert.throws(() =>
      montarDistDFeInt(DISTRIBUICAO_NFE, "producao", {
        ...base,
        interessado: { cnpj: CNPJ },
        consulta: { ultNSU: -1 },
      }),
    );
    assert.throws(() =>
      montarDistDFeInt(DISTRIBUICAO_CTE, "producao", {
        ...base,
        interessado: { cnpj: CNPJ },
        consulta: { chave: CHAVE },
      }),
    );
  });
});

describe("montarEnvelope", () => {
  it("SOAP 1.2 com o método e o elemento de dados do serviço", () => {
    const env = montarEnvelope(DISTRIBUICAO_NFE, "<distDFeInt/>");
    assert.match(
      env,
      /<soap12:Envelope xmlns:soap12="http:\/\/www.w3.org\/2003\/05\/soap-envelope">/,
    );
    assert.match(
      env,
      /<nfeDistDFeInteresse xmlns="http:\/\/www.portalfiscal.inf.br\/nfe\/wsdl\/NFeDistribuicaoDFe"><nfeDadosMsg><distDFeInt\/><\/nfeDadosMsg><\/nfeDistDFeInteresse>/,
    );
  });
});

describe("lerResposta", () => {
  it("descompacta os docZip e mantém NSU como número", () => {
    const docs =
      `<docZip NSU="000000000000201" schema="resNFe_v1.01.xsd">${zip(RES_NFE)}</docZip>` +
      `<docZip NSU="000000000000202" schema="procEventoNFe_v1.00.xsd">${zip("<procEventoNFe/>")}</docZip>`;
    const r = lerResposta(
      DISTRIBUICAO_NFE,
      respostaSoap(
        retDist(138, "Documento(s) localizado(s)", "000000000000202", "000000000000300", docs),
      ),
    );
    assert.equal(r.cStat, 138);
    assert.equal(r.ultNSU, 202);
    assert.equal(r.maxNSU, 300);
    assert.equal(r.documentos.length, 2);
    assert.deepEqual(
      r.documentos.map((d) => [d.nsu, d.tipo]),
      [
        [201, "resumo-nfe"],
        [202, "evento-nfe"],
      ],
    );
    assert.equal(r.documentos[0]?.xml, RES_NFE);
  });

  it("um único docZip também vira lista; aceita SOAP 1.1", () => {
    const docs = `<docZip NSU="5" schema="procNFe_v4.00.xsd">${zip("<nfeProc/>")}</docZip>`;
    const r = lerResposta(
      DISTRIBUICAO_NFE,
      respostaSoap(
        retDist(138, "ok", "5", "5", docs),
        "soap",
        "http://schemas.xmlsoap.org/soap/envelope/",
      ),
    );
    assert.equal(r.documentos.length, 1);
    assert.equal(r.documentos[0]?.tipo, "nfe");
  });

  it("137 sem lote", () => {
    const r = lerResposta(
      DISTRIBUICAO_NFE,
      respostaSoap(retDist(137, "Nenhum documento localizado", "0", "0")),
    );
    assert.equal(r.cStat, 137);
    assert.deepEqual(r.documentos, []);
  });

  it("SOAP Fault vira DfeError com o motivo, sem os números de documento", () => {
    const fault =
      `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><soap:Fault>` +
      `<soap:Reason><soap:Text>Erro para ${CNPJ}</soap:Text></soap:Reason></soap:Fault></soap:Body></soap:Envelope>`;
    assert.throws(
      () => lerResposta(DISTRIBUICAO_NFE, fault),
      (e: unknown) => e instanceof DfeError && /Fault/.test(e.message) && !e.message.includes(CNPJ),
    );
  });

  it("resposta fora do leiaute falha (não passa em silêncio)", () => {
    assert.throws(() => lerResposta(DISTRIBUICAO_NFE, respostaSoap("<outra/>")), DfeError);
  });
});

describe("tipoPeloSchema", () => {
  it("reconhece os schemas da NF-e e do CT-e", () => {
    assert.equal(tipoPeloSchema("resEvento_v1.01.xsd"), "resumo-evento");
    assert.equal(tipoPeloSchema("procCTe_v4.00.xsd"), "cte");
    assert.equal(tipoPeloSchema("procEventoCTe_v4.00.xsd"), "evento-cte");
    assert.equal(tipoPeloSchema("procMDFe_v3.00.xsd"), "outro");
  });
});

describe("criarDistribuicao", () => {
  it("POST na URL do ambiente, com a action do SOAP 1.2", async () => {
    const pedidos: Requisicao[] = [];
    const consultar = criarDistribuicao(DISTRIBUICAO_NFE, {
      ambiente: "homologacao",
      transporte: async (req) => {
        pedidos.push(req);
        return {
          status: 200,
          corpo: respostaSoap(retDist(137, "Nenhum", "0", "0")),
          retryAfter: undefined,
        };
      },
    });
    const r = await consultar({ interessado: { cnpj: CNPJ }, uf: "PE", consulta: { ultNSU: 0 } });
    assert.equal(r.cStat, 137);
    const [p] = pedidos;
    assert.equal(p?.url, DISTRIBUICAO_NFE.urls.homologacao);
    assert.equal(p?.metodo, "POST");
    assert.equal(
      p?.cabecalhos?.["Content-Type"],
      'application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"',
    );
    assert.match(p?.corpo ?? "", /<tpAmb>2<\/tpAmb>/);
  });

  it("rede caída e 503 são temporários; 403 não", async () => {
    const com = (t: () => Promise<{ status: number; corpo: string; retryAfter: undefined }>) =>
      criarDistribuicao(DISTRIBUICAO_NFE, { ambiente: "producao", transporte: t })({
        interessado: { cnpj: CNPJ },
        uf: "PE",
        consulta: { ultNSU: 0 },
      });
    await assert.rejects(
      com(async () => {
        throw new Error("ECONNRESET");
      }),
      (e: unknown) => e instanceof DfeError && e.temporario,
    );
    await assert.rejects(
      com(async () => ({ status: 503, corpo: "", retryAfter: undefined })),
      (e: unknown) => e instanceof DfeError && e.temporario && e.status === 503,
    );
    await assert.rejects(
      com(async () => ({ status: 403, corpo: "", retryAfter: undefined })),
      (e: unknown) => e instanceof DfeError && !e.temporario,
    );
  });
});

describe("sincronizarSefaz", () => {
  const AGORA = new Date("2026-11-16T13:00:00Z");
  const UMA_HORA = 3_600_000;

  function roteiro(respostas: Partial<RetornoDistribuicao>[]) {
    const pedidos: number[] = [];
    let i = 0;
    const consultar = async (p: { consulta: unknown }) => {
      pedidos.push((p.consulta as { ultNSU: number }).ultNSU);
      const r = respostas[i++];
      if (!r) throw new Error("pedido além do roteiro");
      return {
        cStat: 138,
        motivo: "",
        dataResposta: "",
        ultNSU: null,
        maxNSU: null,
        documentos: [],
        ...r,
      };
    };
    return { consultar, pedidos };
  }

  const doc = (nsu: number) => ({
    nsu,
    schema: "resNFe_v1.01.xsd",
    tipo: "resumo-nfe" as const,
    xml: "",
  });
  const base = { interessado: { cnpj: CNPJ }, uf: "PE" as const, agora: () => AGORA };

  it("segue o ultNSU de cada resposta até alcançar o maxNSU e então espera 1 hora", async () => {
    const { consultar, pedidos } = roteiro([
      { ultNSU: 50, maxNSU: 120, documentos: [doc(49), doc(50)] },
      { ultNSU: 100, maxNSU: 120, documentos: [doc(100)] },
      { ultNSU: 120, maxNSU: 120, documentos: [doc(120)] },
    ]);
    const gravados: [number[], number][] = [];
    const r = await sincronizarSefaz(consultar, {
      ...base,
      ultNSU: 10,
      aoReceberLote: async (docs, ult) => {
        gravados.push([docs.map((d) => d.nsu), ult]);
      },
    });
    assert.deepEqual(pedidos, [10, 50, 100]);
    assert.deepEqual(gravados, [
      [[49, 50], 50],
      [[100], 100],
      [[120], 120],
    ]);
    assert.equal(r.ultNSU, 120);
    assert.equal(r.documentos, 4);
    assert.equal(r.proximaConsultaApos.getTime(), AGORA.getTime() + UMA_HORA);
  });

  it("137: espera 1 hora e não volta o cursor", async () => {
    const { consultar } = roteiro([{ cStat: 137, ultNSU: 0, maxNSU: 0 }]);
    const r = await sincronizarSefaz(consultar, {
      ...base,
      ultNSU: 300,
      aoReceberLote: async () => {},
    });
    assert.equal(r.ultNSU, 300);
    assert.equal(r.proximaConsultaApos.getTime(), AGORA.getTime() + UMA_HORA);
  });

  it("maxLotes: para sem esperar, para continuar na próxima rodada", async () => {
    const { consultar } = roteiro([
      { ultNSU: 50, maxNSU: 500, documentos: [doc(50)] },
      { ultNSU: 100, maxNSU: 500, documentos: [doc(100)] },
    ]);
    const r = await sincronizarSefaz(consultar, {
      ...base,
      ultNSU: 0,
      maxLotes: 2,
      aoReceberLote: async () => {},
    });
    assert.equal(r.ultNSU, 100);
    assert.equal(r.proximaConsultaApos.getTime(), AGORA.getTime());
  });

  it("656 lança ConsumoIndevidoError com o ultNSU que a SEFAZ informou", async () => {
    const { consultar } = roteiro([
      { cStat: 656, motivo: "Rejeicao: Consumo Indevido", ultNSU: 77 },
    ]);
    await assert.rejects(
      sincronizarSefaz(consultar, { ...base, ultNSU: 0, aoReceberLote: async () => {} }),
      (e: unknown) => e instanceof ConsumoIndevidoError && e.ultNSU === 77,
    );
  });

  it("rejeição e serviço paralisado viram DfeError (paralisado é temporário)", async () => {
    await assert.rejects(
      sincronizarSefaz(roteiro([{ cStat: 215, motivo: "Falha no schema" }]).consultar, {
        ...base,
        ultNSU: 0,
        aoReceberLote: async () => {},
      }),
      (e: unknown) => e instanceof DfeError && e.codigo === "215" && !e.temporario,
    );
    await assert.rejects(
      sincronizarSefaz(roteiro([{ cStat: 108, motivo: "Paralisado" }]).consultar, {
        ...base,
        ultNSU: 0,
        aoReceberLote: async () => {},
      }),
      (e: unknown) => e instanceof DfeError && e.temporario,
    );
  });

  it("se gravar o lote falhar, o erro sobe e o próximo pedido não acontece", async () => {
    const { consultar, pedidos } = roteiro([{ ultNSU: 50, maxNSU: 120, documentos: [doc(50)] }]);
    await assert.rejects(
      sincronizarSefaz(consultar, {
        ...base,
        ultNSU: 0,
        aoReceberLote: async () => {
          throw new Error("banco fora");
        },
      }),
      /banco fora/,
    );
    assert.deepEqual(pedidos, [0]);
  });
});
