/**
 * Cadastro de clientes do Zen (CRM) → linhas de `clientes`. Só conversão.
 * É daí que vem o nome da empresa nas telas: o Integra e a SEFAZ não devolvem razão social.
 */
import type { NovoCliente } from "@zen/db";
import type { Cliente } from "@zen/zen-client";

export function clienteParaLinha(c: Cliente): NovoCliente {
  return {
    cnpj: c.cnpj,
    codigo: c.codigo,
    nome: c.nome.trim(),
    inscricaoEstadual: c.inscricaoEstadual,
    inscricaoMunicipal: c.inscricaoMunicipal,
    email: c.email,
    telefone: c.telefone,
    logradouro: c.endereco.logradouro,
    numero: c.endereco.numero,
    complemento: c.endereco.complemento,
    bairro: c.endereco.bairro,
    cidade: c.endereco.cidade,
    estado: c.endereco.estado,
    cep: c.endereco.cep,
    regime: c.regime,
    grupos: c.grupos,
  };
}
