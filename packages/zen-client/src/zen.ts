import { limparCnpj, limparCpf, validarCnpj, validarCpf } from "@zen/shared";
import type { z } from "zod";
import { createZenClient, type ZenClientConfig } from "./client.ts";
import { ZenError } from "./errors.ts";
import { type Certidao, paginaCertidoesSchema } from "./schemas/cnd/certidao.ts";
import { dataParaZen } from "./schemas/conversores.ts";
import { type Cliente, clienteSchema } from "./schemas/crm/cliente.ts";
import { type Categoria, categoriasSchema } from "./schemas/edoc/categoria.ts";
import { type Cte, cteSchema } from "./schemas/qdrive/cte.ts";
import { type Nfce, nfceSchema } from "./schemas/qdrive/nfce.ts";
import { type Nfe, nfeSchema } from "./schemas/qdrive/nfe.ts";
import { type NfseZen, nfseSchema } from "./schemas/qdrive/nfse.ts";
import { paginaQDrive } from "./schemas/qdrive/pagina.ts";

const LIMITE_PAGINAS = 500;
const MAX_CNPJS_POR_REQUISICAO = 10;
const ITENS_POR_PAGINA = 100;

type Paginacao = { Take: number; Skip: number };

function validar<T extends z.ZodType>(schema: T, dados: unknown, endpoint: string): z.output<T> {
  const resultado = schema.safeParse(dados);
  if (resultado.success) return resultado.data;

  const detalhes = resultado.error.issues
    .map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`)
    .join("; ");

  throw new ZenError(`Resposta inesperada em ${endpoint}: ${detalhes}`, {
    endpoint,
    cause: resultado.error,
  });
}

/** `mes` e `ano` são da EMISSÃO da certidão. Sem CNPJs, o Zen devolve as de todos os clientes. */
export type FiltroCertidoes = { cnpjs?: string[]; mes: number; ano: number };

/** Filtro comum às consultas de documentos fiscais do Q-Drive. */
export type FiltroDocumentos = {
  /** CPF ou CNPJ dos clientes, com ou sem máscara. */
  documentos: string[];
  /** ISO: "2026-01-01" */
  emissaoInicio: string;
  /** ISO: "2026-01-31" */
  emissaoFim: string;
  /** Visto pelo cliente: notas que ele recebeu, emitiu, ou ambas. */
  movimento?: "entrada" | "saida" | "ambos";
};

/** NF-e e NFC-e também filtram por tipo de operação (ids de "Consulta de Operações"). */
export type FiltroNfe = FiltroDocumentos & { operacoes?: string[] };
export type FiltroNfce = FiltroNfe;
export type FiltroCte = FiltroDocumentos;

/**
 * NFS-e é consultada um cliente por vez: o `Type` da resposta é do ponto de vista do
 * cliente consultado (1 prestou, 0 tomou), e com vários clientes ficaria ambíguo.
 */
export type FiltroNfse = { documento: string; emissaoInicio: string; emissaoFim: string };

const TIPO_MOVIMENTO = { entrada: 0, saida: 1, ambos: 2 } as const;

/**
 * O endpoint de CND recebe o CNPJ como texto, sem máscara. O exemplo da collection manda
 * número, mas o Zen real recusa com 400 ("could not be converted to System.String").
 */
function cnpjParaZen(cnpj: string): string {
  if (!validarCnpj(cnpj)) throw new Error(`CNPJ inválido: ${cnpj}`);
  return limparCnpj(cnpj);
}

function dividirEmLotes<T>(itens: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) {
    lotes.push(itens.slice(i, i + tamanho));
  }
  return lotes;
}

function documentoParaZen(documento: string): string {
  if (validarCpf(documento)) return limparCpf(documento);
  if (validarCnpj(documento)) return limparCnpj(documento);
  throw new Error(`CPF ou CNPJ inválido: ${documento}`);
}

function operacoesParaZen(filtro: FiltroNfe) {
  return { QDriveOperationDescription: (filtro.operacoes ?? []).join(",") };
}

export function createZen(config: ZenClientConfig) {
  const http = createZenClient(config);

  async function buscarTodasAsPaginas(
    cnpjs: string[],
    mes: number,
    ano: number,
  ): Promise<Certidao[]> {
    const endpoint = "pegarcertidoesmesanocnpj";
    const corpoBase = {
      Cnpj: cnpjs,
      Month: String(mes).padStart(2, "0"),
      Year: String(ano),
    };

    const certidoes: Certidao[] = [];
    let totalPaginas = 1;

    for (let pagina = 1; pagina <= totalPaginas; pagina++) {
      if (pagina > LIMITE_PAGINAS) {
        throw new ZenError(
          `Mais de ${LIMITE_PAGINAS} páginas em ${endpoint}; abortado por segurança.`,
          { endpoint },
        );
      }
      const dados = await http.request("POST", endpoint, { ...corpoBase, PageNumber: pagina });
      const resposta = validar(paginaCertidoesSchema, dados, endpoint);
      certidoes.push(...resposta.certidoes);
      totalPaginas = resposta.totalPaginas;
    }

    return certidoes;
  }

  async function buscarTodasAsPaginasQDrive<T extends z.ZodType>(
    endpoint: string,
    item: T,
    montarCorpo: (paginacao: Paginacao) => unknown,
  ): Promise<z.output<T>[]> {
    const schema = paginaQDrive(item);
    const todos: z.output<T>[] = [];

    for (let pagina = 1; ; pagina++) {
      if (pagina > LIMITE_PAGINAS) {
        throw new ZenError(
          `Mais de ${LIMITE_PAGINAS} páginas em ${endpoint}; abortado por segurança.`,
          { endpoint },
        );
      }
      const corpo = montarCorpo({ Take: ITENS_POR_PAGINA, Skip: todos.length });
      const resposta = validar(schema, await http.request("POST", endpoint, corpo), endpoint);
      todos.push(...resposta.items);

      const veioCheia = resposta.items.length >= ITENS_POR_PAGINA;
      if (resposta.items.length === 0 || !(resposta.metaData.HasNextPage || veioCheia)) {
        return todos;
      }
    }
  }

  async function buscarDocumentosQDrive<T extends z.ZodType>(
    endpoint: string,
    item: T,
    filtro: FiltroDocumentos,
    camposExtras: Record<string, unknown> = {},
  ): Promise<z.output<T>[]> {
    const { documentos, emissaoInicio, emissaoFim, movimento = "ambos" } = filtro;

    const clientes = [...new Set(documentos.map(documentoParaZen))];
    if (clientes.length === 0) throw new Error("Informe ao menos um CPF ou CNPJ.");

    const inicio = dataParaZen(emissaoInicio);
    const fim = dataParaZen(emissaoFim);
    if (emissaoInicio > emissaoFim) throw new Error("A data inicial é posterior à final.");

    const resultado: z.output<T>[] = [];
    for (const lote of dividirEmLotes(clientes, MAX_CNPJS_POR_REQUISICAO)) {
      const doLote = await buscarTodasAsPaginasQDrive(endpoint, item, (paginacao) => ({
        search: {
          Client: lote,
          DateEmissionStart: inicio,
          DateEmissionEnd: fim,
          Type: TIPO_MOVIMENTO[movimento],
          ...camposExtras,
          Json: true,
          ...paginacao,
        },
      }));
      resultado.push(...doLote);
    }
    return resultado;
  }

  return {
    async buscarCliente(cnpj: string): Promise<Cliente | null> {
      if (!validarCnpj(cnpj)) throw new Error("CNPJ inválido");
      const endpoint = `clientes/${limparCnpj(cnpj)}`;

      let dados: unknown;
      try {
        dados = await http.request("GET", endpoint);
      } catch (erro) {
        if (erro instanceof ZenError && erro.status === 404) return null;
        throw erro;
      }
      return validar(clienteSchema, dados, endpoint);
    },

    async listarCategorias(): Promise<Categoria[]> {
      const endpoint = "categorias";
      return validar(categoriasSchema, await http.request("GET", endpoint), endpoint);
    },

    async buscarCertidoes(filtro: FiltroCertidoes): Promise<Certidao[]> {
      const { cnpjs = [], mes, ano } = filtro;
      if (!Number.isInteger(mes) || mes < 1 || mes > 12) throw new Error("Mês inválido.");
      if (!Number.isInteger(ano) || ano < 2000 || ano > 9999) throw new Error("Ano inválido.");

      const limpos = [...new Set(cnpjs.map(cnpjParaZen))];
      const lotes = limpos.length === 0 ? [[]] : dividirEmLotes(limpos, MAX_CNPJS_POR_REQUISICAO);

      const certidoes: Certidao[] = [];
      for (const lote of lotes) {
        certidoes.push(...(await buscarTodasAsPaginas(lote, mes, ano)));
      }

      return certidoes;
    },

    async buscarNfe(filtro: FiltroNfe): Promise<Nfe[]> {
      return buscarDocumentosQDrive(
        "obternfeporfiltro",
        nfeSchema,
        filtro,
        operacoesParaZen(filtro),
      );
    },

    async buscarNfce(filtro: FiltroNfce): Promise<Nfce[]> {
      return buscarDocumentosQDrive(
        "obternfceporfiltro",
        nfceSchema,
        filtro,
        operacoesParaZen(filtro),
      );
    },

    async buscarCte(filtro: FiltroCte): Promise<Cte[]> {
      return buscarDocumentosQDrive("obtercteporfiltro", cteSchema, filtro);
    },

    async buscarNfse(filtro: FiltroNfse): Promise<NfseZen[]> {
      const cliente = documentoParaZen(filtro.documento);
      const inicio = dataParaZen(filtro.emissaoInicio);
      const fim = dataParaZen(filtro.emissaoFim);
      if (filtro.emissaoInicio > filtro.emissaoFim) {
        throw new Error("A data inicial é posterior à final.");
      }
      // Diferente das outras consultas do Q-Drive: o corpo NÃO vai dentro de { search }.
      return buscarTodasAsPaginasQDrive("nfse/filter", nfseSchema, (paginacao) => ({
        Client: [cliente],
        DateEmissionStart: inicio,
        DateEmissionEnd: fim,
        FileNfseXmlType: 0,
        Json: true,
        ...paginacao,
      }));
    },
  };
}
