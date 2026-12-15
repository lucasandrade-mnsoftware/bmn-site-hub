import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import { type ClienteIntegra, DfeError, type PedidoIntegra } from "@zen/dfe-client";
import {
  anosDividaMei,
  anosSimples,
  sincronizarIntegraCliente,
  sincronizarSimplesCliente,
} from "../src/integra-cliente.ts";

/** Qualquer acesso ao banco falha: prova que nada foi gravado. */
const semBanco = new Proxy({} as Db, {
  get() {
    throw new Error("o teste não deveria gravar no banco");
  },
});

/** Integra falso: registra os serviços chamados e responde com `resposta(pedido)`. */
function integraFalso(resposta: (p: PedidoIntegra) => Promise<{ dados: unknown }>) {
  const chamados: string[] = [];
  const integra = {
    ambiente: "producao",
    consultar: async (_c: string, p: PedidoIntegra) => {
      chamados.push(`${p.idSistema}/${p.idServico}`);
      return { mensagens: [], ...(await resposta(p)) };
    },
  } as unknown as ClienteIntegra;
  return { integra, chamados };
}

const CNPJ = "11222333000181";
const HOJE = "2026-12-10";
const temporario = new DfeError("Integra Contador: HTTP 503", {
  servico: "Integra Contador",
  temporario: true,
});
const recusa = new DfeError("Integra Contador: contribuinte não optante.", {
  servico: "Integra Contador",
});

describe("cascata Simples → MEI → nenhum", () => {
  it("presumido, real e outro: nenhuma consulta", async () => {
    for (const regime of ["presumido", "real", "outro"] as const) {
      const f = integraFalso(async () => ({ dados: null }));
      const r = await sincronizarIntegraCliente(semBanco, f.integra, CNPJ, regime, HOJE);
      assert.equal(f.chamados.length, 0, regime);
      assert.equal(r.parcelamentos.situacao, "nao-simples");
    }
  });

  it("Simples falhou (temporário): para na hora, sem gastar consulta do MEI", async () => {
    const f = integraFalso(async () => {
      throw temporario;
    });
    const r = await sincronizarIntegraCliente(semBanco, f.integra, CNPJ, null, HOJE);
    assert.deepEqual(f.chamados, ["PGDASD/CONSDECLARACAO13"]);
    assert.equal(r.simples.situacao, "falhou");
    assert.equal(r.mei.situacao, "pulado");
    assert.equal(r.parcelamentos.situacao, "falhou");
  });
});

describe("sincronizarSimplesCliente", () => {
  it("nenhum período ou recusa: fora-do-simples, nada gravado", async () => {
    const vazio = integraFalso(async () => ({ dados: null }));
    const r1 = await sincronizarSimplesCliente(semBanco, vazio.integra, CNPJ, [2026]);
    assert.equal(r1.situacao, "fora-do-simples");
    const recusado = integraFalso(async () => {
      throw recusa;
    });
    const r2 = await sincronizarSimplesCliente(semBanco, recusado.integra, CNPJ, [2026]);
    assert.equal(r2.situacao, "fora-do-simples");
    assert.match(r2.erro ?? "", /não optante/);
  });
});

describe("anos consultados", () => {
  it("Simples: o ano atual; em janeiro, também o anterior", () => {
    // 12 meses para trás sempre alcançam o ano anterior.
    assert.deepEqual(anosSimples("2026-12-09"), [2026, 2025]);
    assert.deepEqual(anosSimples("2027-01-15"), [2027, 2026]);
  });
  it("dívida ativa do MEI: os últimos 5 anos", () => {
    assert.deepEqual(anosDividaMei("2026-12-10"), [2026, 2025, 2024, 2023, 2022]);
  });
});

describe("DCTFWeb na sincronização", () => {
  it("mês anterior: inclusive na virada do ano", async () => {
    const { mesAnteriorDctfweb } = await import("../src/integra-cliente.ts");
    assert.equal(mesAnteriorDctfweb("2026-12-10"), "2026-11");
    assert.equal(mesAnteriorDctfweb("2027-01-05"), "2026-12");
  });

  it("12 meses para trás, do mais recente, atravessando o ano", async () => {
    const { mesesDctfweb } = await import("../src/integra-cliente.ts");
    const m = mesesDctfweb("2026-03-10");
    assert.equal(m.length, 12);
    assert.equal(m[0], "2026-02");
    assert.equal(m[1], "2026-01");
    assert.equal(m[2], "2025-12");
    assert.equal(m[11], "2025-03");
  });

  it("sem funcionários (ou não informado): nenhuma consulta", async () => {
    const { sincronizarDctfwebCliente } = await import("../src/integra-cliente.ts");
    for (const tem of [false, null]) {
      const f = integraFalso(async () => ({ dados: null }));
      const r = await sincronizarDctfwebCliente(semBanco, f.integra, CNPJ, tem, HOJE);
      assert.equal(r.situacao, "sem-funcionarios");
      assert.equal(f.chamados.length, 0);
    }
  });

  it("erro temporário: falhou, sem gravar", async () => {
    const { sincronizarDctfwebCliente } = await import("../src/integra-cliente.ts");
    const f = integraFalso(async () => {
      throw temporario;
    });
    const r = await sincronizarDctfwebCliente(semBanco, f.integra, CNPJ, true, HOJE);
    assert.equal(r.situacao, "falhou");
    assert.deepEqual(f.chamados, ["DCTFWEB/CONSRECIBO32"]);
  });
});
