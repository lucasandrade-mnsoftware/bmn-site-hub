// Cadastro fictício no formato normalizado do zen-client.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Cliente } from "@zen/zen-client";
import { clienteParaLinha } from "../src/clientes.ts";

const cliente: Cliente = {
  codigo: "123",
  nome: "  Padaria Pão Dourado Ltda ",
  cnpj: "41230567000131",
  inscricaoEstadual: null,
  inscricaoMunicipal: "998877",
  email: "contato@exemplo.com.br",
  telefone: null,
  endereco: {
    logradouro: "Rua das Flores",
    numero: 10,
    complemento: null,
    bairro: "Boa Vista",
    cidade: "Recife",
    estado: "PE",
    cep: "50000000",
  },
  regime: 0,
  grupos: ["Simples Nacional"],
};

describe("clienteParaLinha", () => {
  it("achata o endereço e limpa espaços do nome", () => {
    const l = clienteParaLinha(cliente);
    assert.equal(l.nome, "Padaria Pão Dourado Ltda");
    assert.equal(l.cnpj, "41230567000131");
    assert.equal(l.logradouro, "Rua das Flores");
    assert.equal(l.cidade, "Recife");
    assert.deepEqual(l.grupos, ["Simples Nacional"]);
  });
});
