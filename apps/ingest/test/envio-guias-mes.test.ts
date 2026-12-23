import assert from "node:assert/strict";
import { test } from "node:test";
import { competenciaAnterior, mensagemGuiaMes } from "../src/envio-guias-mes.ts";

test("competência anterior vira o ano em janeiro", () => {
  assert.equal(competenciaAnterior("2027-01-12"), "2026-12");
  assert.equal(competenciaAnterior("2026-12-12"), "2026-11");
});

test("mensagem da guia mostra valor e vencimento", () => {
  const m = mensagemGuiaMes({
    clienteNome: "Empresa Demo",
    tipo: "das_simples",
    periodo: "2026-11",
    total: 1234.5,
    vencimento: "2026-12-21",
  });
  assert.match(m, /DAS do Simples Nacional da competência \*nov\/2026\*/);
  assert.match(m, /R\$ 1\.234,50/);
  assert.match(m, /21\/12\/2026/);
});
