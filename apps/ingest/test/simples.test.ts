// Dados no formato do trial do PGDAS-D, com CNPJ fictício.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { operacoesParaLinhas } from "../src/simples.ts";

const CLIENTE = "41230567000131";

describe("operacoesParaLinhas", () => {
  it("uma linha por declaração e por DAS, com o período e a data em Date", () => {
    const linhas = operacoesParaLinhas(CLIENTE, [
      {
        periodo: "2026-09",
        operacoes: [
          {
            tipo: "Original",
            declaracao: true,
            numero: "41230567202609001",
            data: "2026-10-15T09:00:00-03:00",
            malha: null,
            dasPago: null,
          },
          {
            tipo: "Geração de DAS",
            declaracao: false,
            numero: "07202628900000001",
            data: "2026-10-15T09:05:00-03:00",
            malha: null,
            dasPago: true,
          },
        ],
      },
    ]);
    assert.equal(linhas.length, 2);
    assert.deepEqual(linhas[0], {
      cliente: CLIENTE,
      declaracao: true,
      numero: "41230567202609001",
      periodo: "2026-09",
      tipo: "Original",
      data: new Date("2026-10-15T12:00:00Z"),
      malha: null,
      dasPago: null,
    });
    assert.equal(linhas[1]?.dasPago, true);
  });

  it("operação repetida vira uma linha só (a última)", () => {
    const op = (dasPago: boolean) => ({
      tipo: "Geração de DAS",
      declaracao: false,
      numero: "07202628900000001",
      data: "2026-10-15T09:05:00-03:00",
      malha: null,
      dasPago,
    });
    const linhas = operacoesParaLinhas(CLIENTE, [
      { periodo: "2026-09", operacoes: [op(false), op(true)] },
    ]);
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0]?.dasPago, true);
  });

  it("declaração e DAS com o mesmo número são linhas diferentes", () => {
    const linhas = operacoesParaLinhas(CLIENTE, [
      {
        periodo: "2026-09",
        operacoes: [
          {
            tipo: "Original",
            declaracao: true,
            numero: "00000000000000001",
            data: "2026-10-15T09:00:00-03:00",
            malha: null,
            dasPago: null,
          },
          {
            tipo: "Geração de DAS",
            declaracao: false,
            numero: "00000000000000001",
            data: "2026-10-15T09:00:00-03:00",
            malha: null,
            dasPago: false,
          },
        ],
      },
    ]);
    assert.equal(linhas.length, 2);
  });
});
