// Notas fictícias no formato normalizado do zen-client.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Cte, Nfce, Nfe, NfseZen } from "@zen/zen-client";
import {
  cteParaLinha,
  mesesDoPeriodo,
  nfceParaLinha,
  nfeParaLinha,
  nfseParaLinha,
  semRepetidos,
} from "../src/notas.ts";

const CHAVE = "26261011222333000181550010000012341000012345";

const comum = {
  id: "zen-1",
  chave: CHAVE,
  serie: 1,
  numero: 1234,
  cliente: "11222333000181",
  emitente: { nome: " Padaria Exemplo Ltda ", documento: "11222333000181" },
  destinatario: { nome: "", documento: null },
  valor: 1234.56,
  dataEmissao: "2026-10-05",
  dataEntrada: null,
  cancelada: false,
  movimento: "saida" as const,
  arquivoId: "arq-1",
};

describe("conversão das notas do Zen", () => {
  it("NF-e: campos comuns e da operação", () => {
    const nfe: Nfe = {
      ...comum,
      manifestacao: "1",
      operacao: { id: "op-1", nome: "Venda" },
      observacoes: null,
    };
    const l = nfeParaLinha(nfe);
    assert.equal(l.modelo, "nfe");
    assert.equal(l.zenId, "zen-1");
    assert.equal(l.emitenteNome, "Padaria Exemplo Ltda");
    assert.equal(l.destinatarioNome, null);
    assert.equal(l.operacaoId, "op-1");
    assert.equal(l.operacaoNome, "Venda");
    assert.equal(l.ufInicio, undefined);
  });

  it("NF-e sem operação", () => {
    const l = nfeParaLinha({ ...comum, manifestacao: "0", operacao: null, observacoes: null });
    assert.equal(l.operacaoId, null);
    assert.equal(l.operacaoNome, null);
  });

  it("NFC-e: só os campos comuns", () => {
    const nfce: Nfce = { ...comum, arquivoId: null, cancelada: true };
    const l = nfceParaLinha(nfce);
    assert.equal(l.modelo, "nfce");
    assert.equal(l.cancelada, true);
    assert.equal(l.arquivoId, null);
    assert.equal(l.manifestacao, undefined);
  });

  it("CT-e: UFs, placas e finalidade", () => {
    const cte: Cte = { ...comum, ufInicio: "PE", ufFim: "SP", placas: null, finalidade: "0" };
    const l = cteParaLinha(cte);
    assert.equal(l.modelo, "cte");
    assert.deepEqual([l.ufInicio, l.ufFim, l.placas, l.finalidade], ["PE", "SP", null, "0"]);
  });
});

describe("semRepetidos", () => {
  it("fica a última linha de cada cliente + chave", () => {
    const a = nfceParaLinha({ ...comum });
    const b = nfceParaLinha({ ...comum, cancelada: true });
    const outroCliente = nfceParaLinha({ ...comum, cliente: "11444777000161" });
    const r = semRepetidos([a, b, outroCliente]);
    assert.equal(r.length, 2);
    assert.equal(r[0]?.cancelada, true);
  });
});

describe("mesesDoPeriodo", () => {
  it("divide em meses de calendário, respeitando início e fim", () => {
    assert.deepEqual(mesesDoPeriodo("2026-10-15", "2026-12-03"), [
      { inicio: "2026-10-15", fim: "2026-10-31" },
      { inicio: "2026-11-01", fim: "2026-11-30" },
      { inicio: "2026-12-01", fim: "2026-12-03" },
    ]);
  });

  it("vira o ano e conhece fevereiro bissexto", () => {
    assert.deepEqual(mesesDoPeriodo("2027-12-20", "2028-02-29"), [
      { inicio: "2027-12-20", fim: "2027-12-31" },
      { inicio: "2028-01-01", fim: "2028-01-31" },
      { inicio: "2028-02-01", fim: "2028-02-29" },
    ]);
  });

  it("um dia só; início depois do fim falha", () => {
    assert.deepEqual(mesesDoPeriodo("2026-11-30", "2026-11-30"), [
      { inicio: "2026-11-30", fim: "2026-11-30" },
    ]);
    assert.throws(() => mesesDoPeriodo("2026-12-01", "2026-11-30"));
  });
});

describe("nfseParaLinha", () => {
  const nota: NfseZen = {
    id: "zen-9",
    numero: "17590",
    papel: "prestador",
    prestador: { nome: "Padaria Exemplo Ltda", documento: "11222333000181" },
    tomador: { nome: "Cliente Ficticio", documento: "11444777000161" },
    dataEmissao: "2026-11-05",
    competencia: "2026-10-31",
    valorLiquido: 1040.4,
    municipio: "Recife",
    xmlPadraoId: "x1",
    xmlOriginalId: "x2",
    pdfId: null,
    cancelada: false,
  };

  it("grava do ponto de vista do cliente consultado", () => {
    const l = nfseParaLinha("11222333000181", nota);
    assert.equal(l.cliente, "11222333000181");
    assert.equal(l.zenId, "zen-9");
    assert.equal(l.papel, "prestador");
    assert.equal(l.competencia, "2026-10-31");
    assert.equal(l.valorLiquido, 1040.4);
  });

  it("serviço tomado: o cliente é o tomador", () => {
    const l = nfseParaLinha("11444777000161", { ...nota, papel: "tomador" });
    assert.equal(l.papel, "tomador");
  });

  it("falha se o cliente não estiver no lado que o Zen indicou", () => {
    assert.throws(() => nfseParaLinha("11444777000161", nota), /não aparece como prestador/);
  });
});
