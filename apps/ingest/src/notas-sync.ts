/**
 * Lógica do sync de notas (Q-Drive do Zen), sem console nem process: usada pelo comando
 * `sync:notas` e pelo worker da fila. Consulta mês a mês; um mês que falha não impede os
 * outros (a falha vai em `falhas`, já mascarada).
 */
import type { Db } from "@zen/db";
import { mascararDocumentos } from "@zen/dfe-client";
import type { createZen } from "@zen/zen-client";
import { gravarDocumentosFiscais, gravarNfseZen } from "./gravar.ts";
import {
  cteParaLinha,
  MODELOS,
  type ModeloSync,
  mesesDoPeriodo,
  nfceParaLinha,
  nfeParaLinha,
  nfseParaLinha,
  semRepetidos,
} from "./notas.ts";

export const NOME_MODELO: Record<ModeloSync, string> = {
  nfe: "NF-e",
  nfce: "NFC-e",
  cte: "CT-e",
  nfse: "NFS-e",
};

export type ResultadoNotas = {
  /** Registros gravados por modelo. */
  porModelo: Record<ModeloSync, number>;
  total: number;
  /** Ex.: "NF-e 2026-10: <mensagem mascarada>". Só sem dado de cliente. */
  falhas: string[];
};

export async function sincronizarNotas(
  db: Db,
  zen: ReturnType<typeof createZen>,
  opcoes: {
    documentos: string[];
    inicio: string;
    fim: string;
    modelos?: readonly ModeloSync[];
    /** Chamado a cada mês/modelo (o comando imprime; o worker ignora). */
    aoTerminarMes?: (rotulo: string, quantidade: number) => void;
  },
): Promise<ResultadoNotas> {
  const modelos = opcoes.modelos ?? MODELOS;
  const porModelo: Record<ModeloSync, number> = { nfe: 0, nfce: 0, cte: 0, nfse: 0 };
  const falhas: string[] = [];

  for (const janela of mesesDoPeriodo(opcoes.inicio, opcoes.fim)) {
    for (const modelo of modelos) {
      const rotulo = `${NOME_MODELO[modelo]} ${janela.inicio.slice(0, 7)}`;
      try {
        const periodo = { emissaoInicio: janela.inicio, emissaoFim: janela.fim };
        let quantidade = 0;
        if (modelo === "nfse") {
          // Um cliente por vez: o Type da NFS-e é do ponto de vista do cliente consultado.
          for (const documento of opcoes.documentos) {
            const notas = await zen.buscarNfse({ documento, ...periodo });
            const porId = new Map(notas.map((n) => [n.id, nfseParaLinha(documento, n)]));
            await gravarNfseZen(db, [...porId.values()]);
            quantidade += porId.size;
          }
        } else {
          const filtro = { documentos: opcoes.documentos, ...periodo };
          const linhas =
            modelo === "nfe"
              ? (await zen.buscarNfe(filtro)).map(nfeParaLinha)
              : modelo === "nfce"
                ? (await zen.buscarNfce(filtro)).map(nfceParaLinha)
                : (await zen.buscarCte(filtro)).map(cteParaLinha);
          const unicas = semRepetidos(linhas);
          await gravarDocumentosFiscais(db, unicas);
          quantidade = unicas.length;
        }
        porModelo[modelo] += quantidade;
        opcoes.aoTerminarMes?.(rotulo, quantidade);
      } catch (erro) {
        // ZenError não leva o token; CPF/CNPJ que aparecer na mensagem é mascarado.
        falhas.push(`${rotulo}: ${mascararDocumentos((erro as Error).message)}`);
      }
    }
  }

  const total = Object.values(porModelo).reduce((t, n) => t + n, 0);
  return { porModelo, total, falhas };
}
