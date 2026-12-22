/**
 * Integra Contador cujo certificado pode mudar com o sistema no ar: o e-CNPJ do escritório
 * fica no banco (cifrado no Infisical) e é trocado em Configurações. A cada chamada a fonte
 * diz a "versão" do certificado (uma consulta barata); só quando ela muda o certificado é
 * aberto de novo e o agente HTTPS refeito.
 *
 * `fonteCertificadoIntegra` junta o banco (preferido) com as variáveis de ambiente (reserva).
 */
import type { Agent } from "node:https";
import { lerCertificadoIntegra, temCertificadoIntegra } from "./certificado.ts";
import { DfeError } from "./erros.ts";
import { type ClienteIntegra, type ConfigIntegra, criarIntegra } from "./integra.ts";
import { type Certificado, criarAgente, transporteHttps } from "./transporte.ts";

export type FonteCertificado = {
  /** Identifica o certificado atual (muda quando ele é trocado); null = nenhum. */
  versao(): Promise<string | null>;
  abrir(): Promise<Certificado>;
};

/** Banco primeiro; sem certificado lá, INTEGRA_CERTIFICADO_PFX(_BASE64) + _SENHA do ambiente. */
export function fonteCertificadoIntegra(opcoes: {
  banco?: FonteCertificado;
  env: NodeJS.ProcessEnv;
}): FonteCertificado {
  const { banco, env } = opcoes;
  const temEnv = temCertificadoIntegra(env) && env.INTEGRA_CERTIFICADO_SENHA !== undefined;
  return {
    async versao() {
      const v = banco ? await banco.versao() : null;
      if (v) return `banco:${v}`;
      return temEnv ? "env" : null;
    },
    async abrir() {
      if (banco && (await banco.versao())) return banco.abrir();
      return {
        pfx: await lerCertificadoIntegra(env),
        senha: env.INTEGRA_CERTIFICADO_SENHA as string,
      };
    },
  };
}

type Montado = { integra: ClienteIntegra; fechar(): void };

/** Padrão: agente HTTPS com o certificado + criarIntegra. Os testes trocam por um falso. */
function montarPadrao(config: Omit<ConfigIntegra, "transporte">, cert: Certificado): Montado {
  const agente: Agent = criarAgente(cert);
  return {
    integra: criarIntegra({ ...config, transporte: transporteHttps(agente) }),
    fechar: () => agente.destroy(),
  };
}

export function criarIntegraComFonte(
  config: Omit<ConfigIntegra, "transporte">,
  fonte: FonteCertificado,
  montar: (cert: Certificado) => Montado = (cert) => montarPadrao(config, cert),
): ClienteIntegra & { fechar(): void } {
  let atual: (Montado & { versao: string }) | null = null;
  let montando: Promise<ClienteIntegra> | null = null;

  async function integra(): Promise<ClienteIntegra> {
    const versao = await fonte.versao();
    if (!versao) {
      throw new DfeError(
        "Certificado do escritório não cadastrado: envie o e-CNPJ em Configurações.",
        { servico: "Integra Contador" },
      );
    }
    if (atual?.versao === versao) return atual.integra;
    // Duas chamadas juntas na troca: só uma abre o certificado.
    montando ??= (async () => {
      try {
        const novo = montar(await fonte.abrir());
        atual?.fechar();
        atual = { versao, ...novo };
        return novo.integra;
      } finally {
        montando = null;
      }
    })();
    return montando;
  }

  return {
    ambiente: config.ambiente,
    consultar: async (c, p) => (await integra()).consultar(c, p),
    emitir: async (c, p) => (await integra()).emitir(c, p),
    simular: async (c, p) => (await integra()).simular(c, p),
    transmitirDctfweb: async (c, p) => (await integra()).transmitirDctfweb(c, p),
    certificado: () => fonte.abrir(),
    fechar: () => atual?.fechar(),
  };
}
