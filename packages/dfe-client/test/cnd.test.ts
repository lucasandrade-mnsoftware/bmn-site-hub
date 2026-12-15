import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { configCnd, criarCnd } from "../src/cnd.ts";

/** fetch falso: devolve as respostas em ordem e guarda os corpos enviados. */
function fetchFalso(respostas: { status: number; corpo: unknown }[]) {
  const enviados: Record<string, unknown>[] = [];
  const fn = (async (_url: string, init?: RequestInit) => {
    enviados.push(JSON.parse(String(init?.body)));
    const r = respostas.shift();
    if (!r) throw new Error("sem resposta");
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }) as unknown as typeof fetch;
  return { fn, enviados };
}

describe("Consulta CND", () => {
  it("configuração: trial pela variável, produção só com as duas chaves", () => {
    assert.deepEqual(configCnd({ CND_AMBIENTE: "trial" }), { ambiente: "trial" });
    assert.equal(configCnd({ CND_CONSUMER_KEY: "k" }), null);
    assert.equal(
      configCnd({ CND_CONSUMER_KEY: "k", CND_CONSUMER_SECRET: "s" })?.ambiente,
      "producao",
    );
  });

  it("status 7: repete com a chave até a certidão sair", async () => {
    const pdf = Buffer.from("%PDF-1.4 teste").toString("base64");
    const f = fetchFalso([
      { status: 201, corpo: { Status: 7, Mensagem: "Em processamento", Chave: "abc" } },
      {
        status: 200,
        corpo: {
          Status: 2,
          Mensagem: "Processamento OK - Certidão Emitida.",
          Certidao: {
            TipoCertidao: 1,
            CodigoControle: "C1",
            DataEmissao: "2026-12-15T10:00:00",
            DataValidade: "2027-06-13",
            DocumentoPdf: pdf,
          },
        },
      },
    ]);
    const r = await criarCnd({ ambiente: "trial" }, f.fn).consultarFederal("11222333000181");
    assert.equal(r.situacao, "emitida");
    assert.equal(r.tipo, "negativa");
    assert.equal(r.validaAte, "2027-06-13");
    assert.equal(r.pdf?.subarray(0, 4).toString(), "%PDF");
    assert.equal(f.enviados[1]?.Chave, "abc");
    assert.equal(f.enviados[0]?.CodigoIdentificacao, "9001");
  });

  it("status 3: não emitida, sem PDF", async () => {
    const f = fetchFalso([{ status: 200, corpo: { Status: 3, Mensagem: "Não Emitida." } }]);
    const r = await criarCnd({ ambiente: "trial" }, f.fn).consultarFederal("11222333000181");
    assert.equal(r.situacao, "nao_emitida");
    assert.equal(r.pdf, null);
  });
});
