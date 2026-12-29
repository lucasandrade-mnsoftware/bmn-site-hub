import { clientes, type Db, parcelamentos } from "@zen/db";
import { type ClienteIntegra, emitirDasParcela, listarParcelasParaEmitir } from "@zen/dfe-client";
import {
  type DebitoParcelado,
  type PagamentoParcelaResumo,
  type ParcelamentoDetalhado,
  type ParcelamentoResumo,
  type ParcelamentosDoCliente,
  type ParcelasParaEmitir,
  parcelamentoAtivo,
  type SistemaParcelamento,
} from "@zen/shared";
import { and, asc, eq } from "drizzle-orm";

export type FiltroParcelamentos = { cliente?: string; somenteAtivos?: boolean };

const colunasResumo = {
  cliente: parcelamentos.cliente,
  clienteNome: clientes.nome,
  sistema: parcelamentos.sistema,
  numero: parcelamentos.numero,
  dataPedido: parcelamentos.dataPedido,
  situacao: parcelamentos.situacao,
  dataSituacao: parcelamentos.dataSituacao,
  parcelasPagas: parcelamentos.parcelasPagas,
  valorPago: parcelamentos.valorPago,
  ultimaParcelaPaga: parcelamentos.ultimaParcelaPaga,
  ultimoPagamento: parcelamentos.ultimoPagamento,
  valorUltimaParcela: parcelamentos.valorUltimaParcela,
  detalhe: parcelamentos.detalhe,
  detalhadoEm: parcelamentos.detalhadoEm,
  sincronizadoEm: parcelamentos.sincronizadoEm,
};

/** Linha do select acima: igual ao contrato, mas com Date e sem `ativo`. */
type LinhaResumo = Omit<
  ParcelamentoResumo,
  "ativo" | "restantes" | "detalhadoEm" | "sincronizadoEm"
> & {
  detalhe: unknown;
  detalhadoEm: Date | null;
  sincronizadoEm: Date;
};

function paraResumo({
  detalhe,
  detalhadoEm,
  sincronizadoEm,
  ...l
}: LinhaResumo): ParcelamentoResumo {
  const ativo = parcelamentoAtivo(l.situacao);
  const parcelas = ativo ? parcelasRestantes(detalhe) : null;
  return {
    ...l,
    ativo,
    restantes:
      parcelas === null
        ? null
        : { parcelas, valorPrestacao: l.valorUltimaParcela ?? parcelaBasica(detalhe) },
    detalhadoEm: detalhadoEm?.toISOString() ?? null,
    sincronizadoEm: sincronizadoEm.toISOString(),
  };
}

/** Ativos primeiro; depois por cliente, modalidade e número. */
const ordenar = <T extends { ativo: boolean }>(lista: T[]) =>
  lista.sort((a, b) => Number(b.ativo) - Number(a.ativo));

/** Lista para a tabela geral, sem o detalhe bruto (jsonb). */
export async function listarParcelamentos(
  db: Db,
  filtro: FiltroParcelamentos = {},
): Promise<ParcelamentoResumo[]> {
  const linhas = await db
    .select(colunasResumo)
    .from(parcelamentos)
    // O cadastro de clientes pode ainda não ter o CNPJ: aí o nome vem nulo.
    .leftJoin(clientes, eq(clientes.cnpj, parcelamentos.cliente))
    .where(filtro.cliente ? eq(parcelamentos.cliente, filtro.cliente) : undefined)
    .orderBy(asc(parcelamentos.cliente), asc(parcelamentos.sistema), asc(parcelamentos.numero));

  return ordenar(linhas.map(paraResumo).filter((p) => !filtro.somenteAtivos || p.ativo));
}

// ---------------------------------------------------------------------------
// Detalhe guardado (jsonb, como veio do OBTERPARC). O ingest já validou o formato;
// aqui a leitura é tolerante e ignora o que não reconhecer.
// ---------------------------------------------------------------------------

type Objeto = Record<string, unknown>;
const ehObjeto = (v: unknown): v is Objeto =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const lista = (v: unknown): Objeto[] => (Array.isArray(v) ? v.filter(ehObjeto) : []);
const numero = (v: unknown): number | null => (typeof v === "number" ? v : null);

/** 20160211 → "2016-02-11"; 201602 → "2016-02". */
function dataDe(v: unknown, digitos: 6 | 8): string | null {
  const n = numero(v);
  if (n === null) return null;
  const t = String(n);
  if (t.length !== digitos) return null;
  return digitos === 6
    ? `${t.slice(0, 4)}-${t.slice(4)}`
    : `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6)}`;
}

export function lerPagamentos(detalhe: unknown): PagamentoParcelaResumo[] {
  if (!ehObjeto(detalhe)) return [];
  const saida: PagamentoParcelaResumo[] = [];
  for (const p of lista(detalhe.demonstrativoPagamentos)) {
    const mes = dataDe(p.mesDaParcela, 6);
    const vencimento = dataDe(p.vencimentoDoDas, 8);
    const dataArrecadacao = dataDe(p.dataDeArrecadacao, 8);
    const valor = numero(p.valorPago);
    if (mes && vencimento && dataArrecadacao && valor !== null) {
      saida.push({ mes, vencimento, dataArrecadacao, valor });
    }
  }
  return saida.sort(
    (a, b) => b.mes.localeCompare(a.mes) || b.dataArrecadacao.localeCompare(a.dataArrecadacao),
  );
}

/** Reconsolidações (o nome do campo muda por modalidade), da mais recente para a mais antiga. */
function reconsolidacoes(
  detalhe: Objeto,
): { data: string; parcelas: number; basica: number | null }[] {
  return [
    ...lista(detalhe.consolidacoesRestanteDivida),
    ...lista(detalhe.alteracoesDivida),
    ...lista(detalhe.alteracoesDividas),
  ]
    .map((a) => ({
      data: dataDe(a.dataAlteracaoDivida, 8) ?? "",
      parcelas: numero(a.parcelasRemanescentes) ?? -1,
      basica: numero(a.parcelaBasica),
    }))
    .filter((a) => a.data && a.parcelas >= 0)
    .sort((a, b) => b.data.localeCompare(a.data));
}

/**
 * Parcelas que faltam: as remanescentes da reconsolidação mais recente menos as pagas depois
 * dela; sem reconsolidação, a quantidade da consolidação original menos as pagas.
 */
export function parcelasRestantes(detalhe: unknown): number | null {
  if (!ehObjeto(detalhe)) return null;
  const pagamentos = lerPagamentos(detalhe);
  const ultima = reconsolidacoes(detalhe)[0];
  if (ultima) {
    const depois = new Set(
      pagamentos.filter((p) => p.dataArrecadacao > ultima.data).map((p) => p.mes),
    );
    return Math.max(0, ultima.parcelas - depois.size);
  }
  const total = ehObjeto(detalhe.consolidacaoOriginal)
    ? numero(detalhe.consolidacaoOriginal.quantidadeParcelas)
    : null;
  if (total === null) return null;
  return Math.max(0, total - new Set(pagamentos.map((p) => p.mes)).size);
}

function parcelaBasica(detalhe: unknown): number | null {
  if (!ehObjeto(detalhe)) return null;
  return (
    reconsolidacoes(detalhe)[0]?.basica ??
    (ehObjeto(detalhe.consolidacaoOriginal)
      ? numero(detalhe.consolidacaoOriginal.parcelaBasica)
      : null)
  );
}

/** Débitos da consolidação original (o campo é igual nas 8 modalidades). */
export function lerDebitos(detalhe: unknown): DebitoParcelado[] {
  if (!ehObjeto(detalhe) || !ehObjeto(detalhe.consolidacaoOriginal)) return [];
  const saida: DebitoParcelado[] = [];
  for (const d of lista(detalhe.consolidacaoOriginal.detalhesConsolidacao)) {
    const periodoApuracao = dataDe(d.periodoApuracao, 6);
    const vencimento = dataDe(d.vencimento, 8);
    const saldoDevedorOriginal = numero(d.saldoDevedorOriginal);
    const valorAtualizado = numero(d.valorAtualizado);
    if (
      periodoApuracao &&
      vencimento &&
      saldoDevedorOriginal !== null &&
      valorAtualizado !== null
    ) {
      const processo = typeof d.numeroProcesso === "string" ? d.numeroProcesso.trim() : "";
      saida.push({
        periodoApuracao,
        vencimento,
        numeroProcesso: processo || null,
        saldoDevedorOriginal,
        valorAtualizado,
      });
    }
  }
  return saida.sort((a, b) => a.periodoApuracao.localeCompare(b.periodoApuracao));
}

/** Todos os parcelamentos de um cliente, com pagamentos e débitos. Null se não houver. */
export async function parcelamentosDoCliente(
  db: Db,
  cliente: string,
): Promise<ParcelamentosDoCliente | null> {
  const linhas = await db
    .select(colunasResumo)
    .from(parcelamentos)
    .leftJoin(clientes, eq(clientes.cnpj, parcelamentos.cliente))
    .where(eq(parcelamentos.cliente, cliente))
    .orderBy(asc(parcelamentos.sistema), asc(parcelamentos.numero));
  if (linhas.length === 0) return null;

  const detalhados: ParcelamentoDetalhado[] = linhas.map((l) => ({
    ...paraResumo(l),
    pagamentos: lerPagamentos(l.detalhe),
    debitos: lerDebitos(l.detalhe),
  }));
  return {
    cliente,
    clienteNome: linhas[0]?.clienteNome ?? null,
    parcelamentos: ordenar(detalhados),
  };
}

/**
 * Só consulta o Integra (cobrado) se o banco tiver um parcelamento ativo do cliente na
 * modalidade: evita gastar consulta com CNPJ ou modalidade digitados à toa.
 */
/** Número do parcelamento ativo do cliente na modalidade, ou null se não houver. */
export async function parcelamentoAtivoNumero(
  db: Db,
  cliente: string,
  sistema: SistemaParcelamento,
): Promise<number | null> {
  const linhas = await db
    .select({ numero: parcelamentos.numero, situacao: parcelamentos.situacao })
    .from(parcelamentos)
    .where(and(eq(parcelamentos.cliente, cliente), eq(parcelamentos.sistema, sistema)));
  return linhas.find((l) => parcelamentoAtivo(l.situacao))?.numero ?? null;
}

export async function parcelasParaEmitir(
  integra: ClienteIntegra,
  cliente: string,
  sistema: SistemaParcelamento,
): Promise<ParcelasParaEmitir> {
  const r = await listarParcelasParaEmitir(integra, sistema, cliente);
  return { parcelas: r.parcelas, avisos: r.avisos.map((a) => a.texto) };
}

export async function guiaDaParcela(
  integra: ClienteIntegra,
  cliente: string,
  sistema: SistemaParcelamento,
  mes: string,
): Promise<{ pdf: Buffer } | { avisos: string[] }> {
  const r = await emitirDasParcela(integra, sistema, cliente, mes);
  return r.pdf ? { pdf: r.pdf } : { avisos: r.avisos.map((a) => a.texto) };
}
