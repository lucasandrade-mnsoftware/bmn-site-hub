/**
 * Regras do Dashboard (fluxo do MonitorHub): situação de cada cliente ativo em cada processo
 * fiscal, a pior situação do cliente, as barras por processo, os mais críticos e as próximas
 * entregas. Funções puras sobre os dados que a API já entrega.
 */
import {
  estadoMesSimples,
  mesAnteriorSimples,
  NOME_SISTEMA_PARCELAMENTO,
  prazoDeclaracaoSimples,
  proximoVencimentoSimples,
  situacaoPagamentoSimples,
} from "@zen/shared";
import type { EstadoProcesso } from "./painel-cliente";
import { diasEntre, estadoCnd, ritmoParcelamento } from "./regras";
import type {
  CertidaoCliente,
  CertificadoResumo,
  ClienteDctfweb,
  ClienteLista,
  ClienteMei,
  ParcelamentoResumo,
  QuadroSimples,
} from "./tipos";

export type ChaveProcesso = "simples" | "mei" | "dctfweb" | "parcelamentos" | "cnd" | "certificado";

export const PROCESSOS: { chave: ChaveProcesso; nome: string; href: string }[] = [
  { chave: "simples", nome: "PGDAS-D", href: "/simples" },
  { chave: "mei", nome: "PGMEI", href: "/mei" },
  { chave: "dctfweb", nome: "DCTFWeb", href: "/dctfweb" },
  { chave: "parcelamentos", nome: "Parcelamentos", href: "/parcelamentos/simples" },
  { chave: "cnd", nome: "Certidões", href: "/certidoes" },
  { chave: "certificado", nome: "Certificados", href: "/certificados" },
];

export type DadosMonitor = {
  hoje: string;
  clientes: ClienteLista[];
  simples: QuadroSimples | null;
  dctfweb: ClienteDctfweb[];
  parcelamentos: ParcelamentoResumo[];
  certidoes: CertidaoCliente[];
  certificados: CertificadoResumo[];
  mei: ClienteMei[];
};

/** Situação de um cliente num processo, com o motivo curto quando não está em dia. */
export type Situacao = { estado: EstadoProcesso; motivo: string | null };

export type ClienteMonitor = {
  cnpj: string;
  nome: string;
  geral: EstadoProcesso;
  processos: Partial<Record<ChaveProcesso, Situacao>>;
  /** Motivos em atenção ou pendentes (etiquetas da lista de críticos). */
  motivos: { estado: EstadoProcesso; texto: string }[];
};

const PESO: Record<EstadoProcesso, number> = { atencao: 3, pendente: 2, em_dia: 1, sem_dados: 0 };
const pior = (estados: EstadoProcesso[]): EstadoProcesso =>
  estados.reduce<EstadoProcesso>((a, b) => (PESO[b] > PESO[a] ? b : a), "sem_dados");

export function situacaoSimples(d: DadosMonitor, cnpj: string): Situacao | null {
  const linha = d.simples?.clientes.find((c) => c.cliente === cnpj);
  if (!linha) return null;
  const ate = mesAnteriorSimples(d.hoje.slice(0, 7));
  let vencidos = 0;
  let semDeclaracao = 0;
  let malha = 0;
  let pendente = 0;
  for (let m = 1; m <= 12; m++) {
    const periodo = `${linha.ano}-${String(m).padStart(2, "0")}`;
    if (periodo > ate) break;
    const s = situacaoPagamentoSimples(
      estadoMesSimples(
        linha.meses.find((x) => x.periodo === periodo),
        periodo,
        d.hoje,
      ),
      periodo,
      d.hoje,
    );
    if (s === "das-vencido") vencidos++;
    else if (s === "sem-declaracao") semDeclaracao++;
    else if (s === "malha") malha++;
    else if (s === "pendente") pendente++;
  }
  if (malha) return { estado: "atencao", motivo: "PGDAS-D em malha" };
  if (semDeclaracao)
    return { estado: "atencao", motivo: `${semDeclaracao} PGDAS-D sem declaração` };
  if (vencidos) return { estado: "atencao", motivo: `${vencidos} DAS vencido(s)` };
  if (pendente) return { estado: "pendente", motivo: "DAS do mês no prazo" };
  return { estado: "em_dia", motivo: null };
}

export function situacaoDctfweb(d: DadosMonitor, cnpj: string): Situacao | null {
  const c = d.dctfweb.find((x) => x.cnpj === cnpj);
  if (!c || (!c.temFuncionarios && !c.ultimoMes)) return null;
  const m = c.ultimoMes;
  if (!m) return { estado: "sem_dados", motivo: null };
  if (m.situacao === "declarada") return { estado: "em_dia", motivo: null };
  if (m.situacao === "em_andamento") return { estado: "pendente", motivo: "DCTFWeb em andamento" };
  if (m.situacao === "sem_procuracao")
    return { estado: "atencao", motivo: "Sem procuração (DCTFWeb)" };
  return { estado: "atencao", motivo: "DCTFWeb sem recibo" };
}

function situacaoParcelamentos(d: DadosMonitor, cnpj: string): Situacao | null {
  const ativos = d.parcelamentos.filter((p) => p.cliente === cnpj && p.ativo);
  if (ativos.length === 0) return null;
  const ritmos = ativos.map((p) => ritmoParcelamento(p, d.hoje.slice(0, 7)));
  const atrasados = ritmos.filter((r) => r === "atrasado" || r === "sem-pagamento").length;
  if (atrasados) return { estado: "atencao", motivo: `${atrasados} parcelamento(s) atrasado(s)` };
  if (ritmos.includes("sem-detalhe"))
    return { estado: "pendente", motivo: "Parcelas não consultadas" };
  return { estado: "em_dia", motivo: null };
}

function situacaoCnd(d: DadosMonitor, cnpj: string): Situacao {
  const c = d.certidoes.find((x) => x.cnpj === cnpj);
  const e = estadoCnd(c?.cnd ?? null, d.hoje);
  if (e === null) return { estado: "sem_dados", motivo: null };
  if (e === "regular") return { estado: "em_dia", motivo: null };
  if (e === "vencendo") return { estado: "pendente", motivo: "CND vencendo" };
  return { estado: "atencao", motivo: e === "vencida" ? "CND vencida" : "CND não emitida" };
}

function situacaoCertificado(d: DadosMonitor, cnpj: string): Situacao {
  const c = d.certificados.find(
    (x) => x.cliente === cnpj && (x.status === "ativo" || x.status === "vencido"),
  );
  if (!c) return { estado: "sem_dados", motivo: null };
  const dias = diasEntre(d.hoje, c.validoAte);
  if (dias < 0) return { estado: "atencao", motivo: "Certificado vencido" };
  if (dias <= 30) return { estado: "pendente", motivo: "Certificado vencendo" };
  return { estado: "em_dia", motivo: null };
}

export function situacaoMei(d: DadosMonitor, cliente: ClienteLista): Situacao | null {
  if (cliente.regimeTributario !== "mei") return null;
  const m = d.mei.find((x) => x.cnpj === cliente.cnpj);
  // Pelos meses consultados: nenhum vencido = em dia; um = pendente; mais de um ou dívida = atenção.
  if (!m || m.vencidos === null) return { estado: "sem_dados", motivo: null };
  if (m.dividas > 0) return { estado: "atencao", motivo: `${m.dividas} débito(s) em dívida ativa` };
  if (m.vencidos >= 2) return { estado: "atencao", motivo: `${m.vencidos} DAS vencidos` };
  if (m.vencidos === 1) return { estado: "pendente", motivo: "1 DAS vencido" };
  return { estado: "em_dia", motivo: null };
}

/** Cada cliente ativo com a situação em cada processo em que se enquadra. */
export function montarMonitor(d: DadosMonitor): ClienteMonitor[] {
  return d.clientes
    .filter((c) => c.ativo)
    .map((c) => {
      const processos: Partial<Record<ChaveProcesso, Situacao>> = {};
      const por: [ChaveProcesso, Situacao | null][] = [
        ["simples", situacaoSimples(d, c.cnpj)],
        ["mei", situacaoMei(d, c)],
        ["dctfweb", situacaoDctfweb(d, c.cnpj)],
        ["parcelamentos", situacaoParcelamentos(d, c.cnpj)],
        ["cnd", situacaoCnd(d, c.cnpj)],
        ["certificado", situacaoCertificado(d, c.cnpj)],
      ];
      for (const [k, s] of por) if (s) processos[k] = s;
      const lista = Object.values(processos) as Situacao[];
      return {
        cnpj: c.cnpj,
        nome: c.nome,
        geral: pior(lista.map((s) => s.estado)),
        processos,
        motivos: lista
          .filter((s) => s.motivo && (s.estado === "atencao" || s.estado === "pendente"))
          .sort((a, b) => PESO[b.estado] - PESO[a.estado])
          .map((s) => ({ estado: s.estado, texto: s.motivo as string })),
      };
    });
}

export type Contagem = Record<EstadoProcesso, number>;
const zerada = (): Contagem => ({ em_dia: 0, pendente: 0, atencao: 0, sem_dados: 0 });

export function contarGeral(lista: ClienteMonitor[]): Contagem {
  const c = zerada();
  for (const x of lista) c[x.geral]++;
  return c;
}

export function contarPorProcesso(lista: ClienteMonitor[]): Record<ChaveProcesso, Contagem> {
  const r = Object.fromEntries(PROCESSOS.map((p) => [p.chave, zerada()])) as Record<
    ChaveProcesso,
    Contagem
  >;
  for (const x of lista) {
    for (const [k, s] of Object.entries(x.processos) as [ChaveProcesso, Situacao][]) {
      r[k][s.estado]++;
    }
  }
  return r;
}

/** Os mais críticos: mais itens em atenção primeiro, depois pendências. */
export function maisCriticos(lista: ClienteMonitor[], n = 6): ClienteMonitor[] {
  const pontos = (x: ClienteMonitor) =>
    x.motivos.reduce((t, m) => t + (m.estado === "atencao" ? 10 : 1), 0);
  return lista
    .filter((x) => x.motivos.length > 0)
    .sort((a, b) => pontos(b) - pontos(a) || a.nome.localeCompare(b.nome))
    .slice(0, n);
}

export type Entrega = {
  chave: string;
  titulo: string;
  competencia: string;
  /** AAAA-MM-DD */
  prazo: string;
  total: number;
  entregues: number;
  href: string;
};

/** Próximas entregas do mês: quantos clientes já cumpriram cada obrigação. */
export function proximasEntregas(d: DadosMonitor, lista: ClienteMonitor[]): Entrega[] {
  const ativos = new Set(lista.map((c) => c.cnpj));
  const { periodo, vencimento } = proximoVencimentoSimples(d.hoje);
  const comp = periodo.split("-").reverse().join("/");
  const r: Entrega[] = [];

  const simples = (d.simples?.clientes ?? []).filter((c) => ativos.has(c.cliente));
  if (simples.length > 0) {
    r.push({
      chave: "pgdas",
      titulo: "PGDAS-D e DAS",
      competencia: comp,
      prazo: vencimento,
      total: simples.length,
      entregues: simples.filter((c) => c.meses.find((m) => m.periodo === periodo)?.declarada)
        .length,
      href: "/simples",
    });
  }
  const meis = d.clientes.filter((c) => c.ativo && c.regimeTributario === "mei");
  if (meis.length > 0) {
    r.push({
      chave: "pgmei",
      titulo: "DAS-MEI",
      competencia: comp,
      prazo: vencimento,
      total: meis.length,
      entregues: meis.filter(
        (c) => (d.mei.find((m) => m.cnpj === c.cnpj)?.ultimoDas?.periodo ?? "") >= periodo,
      ).length,
      href: "/mei",
    });
  }
  const anterior = mesAnteriorSimples(d.hoje.slice(0, 7));
  const dctf = d.dctfweb.filter((c) => c.ativo && c.temFuncionarios);
  if (dctf.length > 0) {
    r.push({
      chave: "dctfweb",
      titulo: "DCTFWeb",
      competencia: anterior.split("-").reverse().join("/"),
      prazo: prazoDeclaracaoSimples(anterior),
      total: dctf.length,
      entregues: dctf.filter(
        (c) => c.ultimoMes?.periodo === anterior && c.ultimoMes.situacao === "declarada",
      ).length,
      href: "/dctfweb",
    });
  }
  const mes = d.hoje.slice(0, 7);
  const parc = d.parcelamentos.filter((p) => p.ativo && ativos.has(p.cliente));
  if (parc.length > 0) {
    const [a, m] = mes.split("-").map(Number) as [number, number];
    const ultimoDia = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
    r.push({
      chave: "parcelas",
      titulo: "Parcelas dos parcelamentos",
      competencia: mes.split("-").reverse().join("/"),
      prazo: ultimoDia,
      total: parc.length,
      entregues: parc.filter((p) => (p.ultimaParcelaPaga ?? "") >= mes).length,
      href: "/parcelamentos/simples",
    });
  }
  return r.sort((x, y) => x.prazo.localeCompare(y.prazo));
}

export type ParcelamentoEmRisco = {
  cnpj: string;
  nome: string;
  modalidade: string;
  numero: number;
  ultimaPaga: string | null;
};

/** Parcelamentos ativos com parcela atrasada ou nenhum pagamento. */
export function parcelamentosEmRisco(d: DadosMonitor): ParcelamentoEmRisco[] {
  const mes = d.hoje.slice(0, 7);
  return d.parcelamentos
    .filter((p) => p.ativo)
    .filter((p) => {
      const r = ritmoParcelamento(p, mes);
      return r === "atrasado" || r === "sem-pagamento";
    })
    .map((p) => ({
      cnpj: p.cliente,
      nome: p.clienteNome ?? p.cliente,
      modalidade: NOME_SISTEMA_PARCELAMENTO[p.sistema] ?? p.sistema,
      numero: p.numero,
      ultimaPaga: p.ultimaParcelaPaga,
    }));
}
