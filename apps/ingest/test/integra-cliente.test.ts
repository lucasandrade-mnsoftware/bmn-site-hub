import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import { type ClienteIntegra, DfeError } from "@zen/dfe-client";
import {
  anosSimples,
  sincronizarParcelamentosCliente,
  sincronizarSimplesCliente,
} from "../src/integra-cliente.ts";

/** Qualquer acesso ao banco falha: prova que nada foi gravado. */
const semBanco = new Proxy({} as Db, {
  get() {
    throw new Error("o teste não deveria gravar no banco");
  },
});

/** Integra falso: conta as consultas e responde com `resposta`. */
function integraFalso(resposta: () => Promise<{ dados: unknown }>) {
  let consultas = 0;
  const integra = {
    ambiente: "producao",
    consultar: async () => {
      consultas++;
      return resposta();
    },
  } as unknown as ClienteIntegra;
  return { integra, consultas: () => consultas };
}

const CNPJ = "11222333000181";
const recusa = new DfeError("Integra Contador: contribuinte não optante.", {
  servico: "Integra Contador",
});
const temporario = new DfeError("Integra Contador: HTTP 503", {
  servico: "Integra Contador",
  temporario: true,
});

describe("sincronizarSimplesCliente", () => {
  it("nenhum período: fora-do-simples, nada gravado (não entra na página)", async () => {
    const f = integraFalso(async () => ({ dados: null }));
    const r = await sincronizarSimplesCliente(semBanco, f.integra, CNPJ, "simples", [2026]);
    assert.equal(r.situacao, "fora-do-simples");
    assert.equal(f.consultas(), 1);
  });

  it("Receita recusa: fora-do-simples com o motivo, nada gravado", async () => {
    const f = integraFalso(async () => {
      throw recusa;
    });
    const r = await sincronizarSimplesCliente(semBanco, f.integra, CNPJ, null, [2026, 2025]);
    assert.equal(r.situacao, "fora-do-simples");
    assert.match(r.erro ?? "", /não optante/);
  });

  it("erro temporário: falhou (não confunde com fora do Simples)", async () => {
    const f = integraFalso(async () => {
      throw temporario;
    });
    const r = await sincronizarSimplesCliente(semBanco, f.integra, CNPJ, "simples", [2026]);
    assert.equal(r.situacao, "falhou");
  });

  it("presumido, real, outro e MEI: nenhuma consulta (cobrada)", async () => {
    for (const regime of ["presumido", "real", "outro", "mei"] as const) {
      const f = integraFalso(async () => ({ dados: null }));
      const r = await sincronizarSimplesCliente(semBanco, f.integra, CNPJ, regime, [2026]);
      assert.equal(r.situacao, "nao-simples", regime);
      assert.equal(f.consultas(), 0, regime);
    }
  });
});

describe("sincronizarParcelamentosCliente", () => {
  it("presumido/real/outro: nenhuma consulta", async () => {
    for (const regime of ["presumido", "real", "outro"] as const) {
      const f = integraFalso(async () => ({ dados: null }));
      const r = await sincronizarParcelamentosCliente(semBanco, f.integra, CNPJ, regime);
      assert.equal(r.situacao, "nao-simples", regime);
      assert.equal(f.consultas(), 0, regime);
    }
  });

  it("modalidades recusadas: segue para a próxima e termina como consultado", async () => {
    const f = integraFalso(async () => {
      throw recusa;
    });
    const r = await sincronizarParcelamentosCliente(semBanco, f.integra, CNPJ, "mei");
    assert.equal(r.situacao, "consultado");
    assert.equal(r.total, 0);
    assert.equal(f.consultas(), 8);
  });
});

describe("anosSimples", () => {
  it("o ano atual; em janeiro, também o anterior", () => {
    assert.deepEqual(anosSimples("2026-12-09"), [2026]);
    assert.deepEqual(anosSimples("2027-01-15"), [2027, 2026]);
  });
});
