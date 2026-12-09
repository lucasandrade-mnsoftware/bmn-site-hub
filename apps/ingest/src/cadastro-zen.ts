/**
 * Traz do Zen o cadastro (nome, endereço...) de CNPJs e grava em `clientes`.
 * Usado pelo sync:clientes e pelo sync:parcelamentos (que só busca os que faltam).
 */
import type { Db } from "@zen/db";
import { mascararDocumentos } from "@zen/dfe-client";
import { createZen } from "@zen/zen-client";
import { clienteParaLinha } from "./clientes.ts";
import { cnpjsSemCadastro, gravarCliente } from "./gravar.ts";

/** Só o final do CNPJ no console: o resto é dado de cliente. */
export const rotuloCnpj = (cnpj: string) => `CNPJ …${cnpj.slice(-6)}`;

export type ResultadoCadastro = { gravados: number; ausentes: number; falhas: number };

/**
 * Busca e grava o cadastro. Com `soOsQueFaltam`, pula quem já está em `clientes`.
 * Não lança: cada falha vira aviso, e o resultado diz quantas houve.
 */
export async function trazerCadastroDoZen(
  db: Db,
  cnpjs: string[],
  opcoes: { url: string; token: string; soOsQueFaltam?: boolean },
): Promise<ResultadoCadastro> {
  const alvo = opcoes.soOsQueFaltam ? await cnpjsSemCadastro(db, cnpjs) : cnpjs;
  const resultado: ResultadoCadastro = { gravados: 0, ausentes: 0, falhas: 0 };
  if (alvo.length === 0) return resultado;

  const zen = createZen({ url: opcoes.url, token: opcoes.token });
  for (const cnpj of alvo) {
    try {
      const cliente = await zen.buscarCliente(cnpj);
      if (!cliente) {
        resultado.ausentes++;
        console.warn(`${rotuloCnpj(cnpj)}: não está no cadastro do Zen; fica sem nome.`);
        continue;
      }
      // A chave é o CNPJ consultado (o Zen devolve o mesmo, sem máscara).
      await gravarCliente(db, { ...clienteParaLinha(cliente), cnpj });
      resultado.gravados++;
      console.log(`${rotuloCnpj(cnpj)}: cadastro trazido do Zen.`);
    } catch (erro) {
      resultado.falhas++;
      // ZenError não leva o token, mas o endpoint tem o CNPJ: mascarado.
      console.warn(
        `${rotuloCnpj(cnpj)}: não foi possível buscar o cadastro no Zen ` +
          `(${mascararDocumentos((erro as Error).message)}).`,
      );
    }
  }
  return resultado;
}
