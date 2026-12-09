import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DfeError } from "../src/erros.ts";
import type { ClienteIntegra } from "../src/integra.ts";
import {
  criarIntegraComFonte,
  type FonteCertificado,
  fonteCertificadoIntegra,
} from "../src/integra-dinamico.ts";

const config = { ambiente: "producao" as const, contratante: "11222333000181" };

/** Fonte controlável: `versao` muda quando o certificado é "trocado no painel". */
function fonteFalsa() {
  const estado = { versao: "1" as string | null, aberturas: 0 };
  const fonte: FonteCertificado = {
    versao: async () => estado.versao,
    abrir: async () => {
      estado.aberturas++;
      return { pfx: Buffer.from(`pfx-${estado.versao}`), senha: "x" };
    },
  };
  return { estado, fonte };
}

/** Montagem falsa: o Integra responde com o certificado com que foi montado. */
function montarFalso() {
  const fechados: string[] = [];
  const montar = (cert: { pfx: Buffer }) => {
    const nome = cert.pfx.toString();
    const integra = {
      ambiente: "producao",
      consultar: async () => ({ dados: nome }),
    } as unknown as ClienteIntegra;
    return { integra, fechar: () => fechados.push(nome) };
  };
  return { montar, fechados };
}

describe("criarIntegraComFonte", () => {
  it("abre o certificado uma vez e reaproveita enquanto a versão não muda", async () => {
    const { estado, fonte } = fonteFalsa();
    const m = montarFalso();
    const integra = criarIntegraComFonte(config, fonte, m.montar);
    const pedido = { idSistema: "X", idServico: "Y", dados: {} };
    assert.equal((await integra.consultar("1", pedido)).dados, "pfx-1");
    assert.equal((await integra.consultar("1", pedido)).dados, "pfx-1");
    assert.equal(estado.aberturas, 1);

    // Trocou o certificado no painel: a próxima chamada usa o novo e fecha o antigo.
    estado.versao = "2";
    assert.equal((await integra.consultar("1", pedido)).dados, "pfx-2");
    assert.equal(estado.aberturas, 2);
    assert.deepEqual(m.fechados, ["pfx-1"]);
  });

  it("sem certificado: DfeError claro, sem tentar abrir", async () => {
    const { estado, fonte } = fonteFalsa();
    estado.versao = null;
    const integra = criarIntegraComFonte(config, fonte, montarFalso().montar);
    await assert.rejects(
      integra.consultar("1", { idSistema: "X", idServico: "Y", dados: {} }),
      (e: Error) => e instanceof DfeError && /Configurações/.test(e.message),
    );
    assert.equal(estado.aberturas, 0);
  });
});

describe("fonteCertificadoIntegra", () => {
  const env = {
    INTEGRA_CERTIFICADO_PFX_BASE64: Buffer.from("do-env").toString("base64"),
    INTEGRA_CERTIFICADO_SENHA: "s",
  };

  it("prefere o banco", async () => {
    const banco: FonteCertificado = {
      versao: async () => "7",
      abrir: async () => ({ pfx: Buffer.from("do-banco"), senha: "b" }),
    };
    const f = fonteCertificadoIntegra({ banco, env });
    assert.equal(await f.versao(), "banco:7");
    assert.equal((await f.abrir()).pfx.toString(), "do-banco");
  });

  it("sem certificado no banco, usa o do ambiente", async () => {
    const banco: FonteCertificado = {
      versao: async () => null,
      abrir: async () => {
        throw new Error("não deveria abrir");
      },
    };
    const f = fonteCertificadoIntegra({ banco, env });
    assert.equal(await f.versao(), "env");
    assert.equal((await f.abrir()).pfx.toString(), "do-env");
  });

  it("sem banco e sem ambiente: nenhum", async () => {
    assert.equal(await fonteCertificadoIntegra({ env: {} }).versao(), null);
  });
});
