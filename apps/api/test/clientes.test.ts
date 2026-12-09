import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Db } from "@zen/db";
import type { ConsultaCnpj } from "@zen/shared";
import {
  deBrasilApi,
  type FonteCnpj,
  FonteCnpjIndisponivel,
} from "../src/services/receita-cnpj.ts";
import { criarServidor } from "../src/servidor.ts";

const semBanco = new Proxy({} as Db, {
  get() {
    throw new Error("o teste não deveria acessar o banco");
  },
});

/** CNPJ fictício com dígitos válidos (clássico de exemplos). */
const CNPJ = "11222333000181";

/** Resposta no formato da BrasilAPI, com dados inventados. */
const brasilApi = {
  cnpj: CNPJ,
  razao_social: "  PADARIA EXEMPLO LTDA ",
  nome_fantasia: "",
  descricao_situacao_cadastral: "ATIVA",
  data_inicio_atividade: "2015-03-10",
  cnae_fiscal: 1091102,
  cnae_fiscal_descricao: "Fabricação de produtos de padaria",
  descricao_tipo_de_logradouro: "RUA",
  logradouro: "DAS FLORES",
  numero: "SN",
  complemento: null,
  bairro: "CENTRO",
  municipio: "RECIFE",
  uf: "PE",
  cep: "50000000",
  codigo_municipio_ibge: 2611606,
  email: "CONTATO@EXEMPLO.COM.BR",
  ddd_telefone_1: "8133334444",
  opcao_pelo_mei: false,
  opcao_pelo_simples: false,
  regime_tributario: [
    { ano: 2023, forma_de_tributacao: "LUCRO REAL" },
    { ano: 2024, forma_de_tributacao: "LUCRO PRESUMIDO" },
  ],
  // Campos que não usamos passam sem erro.
  qsa: [],
};

describe("deBrasilApi", () => {
  it("converte para o formato do cadastro", () => {
    const c = deBrasilApi(brasilApi);
    assert.equal(c.nome, "PADARIA EXEMPLO LTDA");
    assert.equal(c.nomeFantasia, null);
    assert.equal(c.logradouro, "RUA DAS FLORES");
    assert.equal(c.numero, "SN");
    assert.equal(c.cidade, "RECIFE");
    assert.equal(c.municipioIbge, "2611606");
    assert.equal(c.cnae, "1091102");
    assert.equal(c.email, "contato@exemplo.com.br");
    assert.equal(c.regimeSugerido, "presumido");
  });

  it("não repete o tipo do logradouro e completa o CNAE com zeros", () => {
    const c = deBrasilApi({
      ...brasilApi,
      descricao_tipo_de_logradouro: "QUADRA",
      logradouro: "QUADRA 5",
      cnae_fiscal: 111301,
    });
    assert.equal(c.logradouro, "QUADRA 5");
    assert.equal(c.cnae, "0111301");
  });

  it("formato inesperado falha", () => {
    assert.throws(() => deBrasilApi({ ...brasilApi, razao_social: "" }));
    assert.throws(() => deBrasilApi({ ...brasilApi, cnae_fiscal: "1091102" }));
  });
});

describe("rotas de clientes", () => {
  const casos = [
    { method: "GET", url: "/clientes/123" },
    { method: "POST", url: "/clientes", payload: { cnpj: "12345678000100", nome: "X" } },
    { method: "POST", url: "/clientes", payload: { cnpj: CNPJ } },
    { method: "POST", url: "/clientes", payload: { cnpj: CNPJ, nome: "" } },
    { method: "PATCH", url: `/clientes/${CNPJ}`, payload: {} },
    { method: "PATCH", url: `/clientes/${CNPJ}`, payload: { estado: "Pernambuco" } },
    { method: "PATCH", url: `/clientes/${CNPJ}`, payload: { cep: "5000" } },
    { method: "PATCH", url: `/clientes/${CNPJ}`, payload: { dataEntrada: "10/03/2015" } },
    { method: "PATCH", url: `/clientes/${CNPJ}`, payload: { regimeTributario: "lucro" } },
    { method: "PATCH", url: `/clientes/${CNPJ}`, payload: { responsavelFiscalId: 0 } },
    { method: "PATCH", url: "/clientes/12345678000100", payload: { nome: "X" } },
    { method: "GET", url: "/receita/cnpj/12345678000100" },
  ] as const;

  it("corpo, parâmetro ou valor inválido: 400 sem consultar o banco", async () => {
    for (const c of casos) {
      const r = await criarServidor(semBanco).inject(c);
      assert.equal(r.statusCode, 400, `${c.method} ${c.url} ${JSON.stringify(c)}`);
    }
  });
});

describe("GET /receita/cnpj/:cnpj", () => {
  const consultar = (fonteCnpj?: FonteCnpj) =>
    criarServidor(semBanco, { fonteCnpj }).inject({
      method: "GET",
      url: "/receita/cnpj/11.222.333%2F0001-81",
    });

  it("sem fonte configurada: 503", async () => {
    assert.equal((await consultar()).statusCode, 503);
  });

  it("devolve o que a fonte achou, com o CNPJ sem máscara", async () => {
    let pedido = "";
    const r = await consultar(async (cnpj) => {
      pedido = cnpj;
      return deBrasilApi(brasilApi) satisfies ConsultaCnpj;
    });
    assert.equal(pedido, CNPJ);
    assert.equal(r.statusCode, 200);
    assert.equal(r.json().nome, "PADARIA EXEMPLO LTDA");
  });

  it("CNPJ inexistente: 404; fonte fora do ar: 503", async () => {
    assert.equal((await consultar(async () => null)).statusCode, 404);
    const fora = await consultar(async () => {
      throw new FonteCnpjIndisponivel("fora");
    });
    assert.equal(fora.statusCode, 503);
  });
});

describe("sincronização com o Zen (validações, sem banco)", () => {
  it("CNPJ inválido: 400", async () => {
    for (const r of [
      await criarServidor(semBanco).inject({ method: "GET", url: "/clientes/123/sincronizacao" }),
      await criarServidor(semBanco).inject({ method: "POST", url: "/clientes/123/sincronizar" }),
    ]) {
      assert.equal(r.statusCode, 400);
    }
  });

  it("sem fila configurada, o botão responde 503 sem tocar no banco", async () => {
    const r = await criarServidor(semBanco).inject({
      method: "POST",
      url: `/clientes/${CNPJ}/sincronizar`,
    });
    assert.equal(r.statusCode, 503);
  });
});

describe("fonteComReserva", () => {
  it("indisponível na primeira: usa a reserva; 'não encontrado' não passa para a próxima", async () => {
    const { FonteCnpjIndisponivel, fonteComReserva } = await import(
      "../src/services/receita-cnpj.ts"
    );
    const recusa = async () => {
      throw new FonteCnpjIndisponivel("BrasilAPI respondeu 403.");
    };
    const reserva = async () => deBrasilApi(brasilApi, "Minha Receita");
    const c = await fonteComReserva(recusa, reserva)("11222333000181");
    assert.match(c?.fonte ?? "", /Minha Receita/);

    let chamou = false;
    const naoAcha = async () => null;
    const outra = async () => {
      chamou = true;
      return null;
    };
    assert.equal(await fonteComReserva(naoAcha, outra)("11222333000181"), null);
    assert.equal(chamou, false);

    await assert.rejects(fonteComReserva(recusa, recusa)("11222333000181"), /403/);
  });
});
