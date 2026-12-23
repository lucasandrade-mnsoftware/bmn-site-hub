/**
 * Regras do painel do cliente (/clientes/[cnpj]): a situação de cada processo fiscal em que
 * ele se enquadra, os segmentos das barras e os próximos vencimentos. Funções puras.
 */
import {
  estadoMesSimples,
  type MesSimples,
  mesAnteriorSimples,
  prazoDeclaracaoSimples,
  proximoVencimentoSimples,
  situacaoPagamentoSimples,
} from "@zen/shared";
import { diasEntre, estadoCnd, ritmoParcelamento } from "./regras";
import type {
  CertificadoResumo,
  ClienteCadastro,
  CndFederal,
  DctfwebDoCliente,
  MeiDoCliente,
  ParcelamentosDoCliente,
  SimplesDoCliente,
} from "./tipos";

/** Situação de um processo: o que a tela pinta de verde, amarelo, vermelho ou cinza. */
export type EstadoProcesso = "em_dia" | "pendente" | "atencao" | "sem_dados";

export type Segmentos = { ok: number; pendente: number; atencao: number };

export type Processo = {
  chave: string;
  nome: string;
  /** Para onde o botão leva. */
  href: string;
  estado: EstadoProcesso;
  /** Uma linha: o que está acontecendo. */
  resumo: string;
  /** Barra empilhada (meses, parcelamentos...). Vazia = sem barra. */
  segmentos: Segmentos;
  /** O que cada unidade da barra representa ("meses", "parcelamentos"...). */
  unidade: string;
};

export type Vencimento = {
  /** AAAA-MM-DD */
  data: string;
  titulo: string;
  detalhe: string;
  estado: EstadoProcesso;
  href: string;
};

export type DadosPainel = {
  cliente: ClienteCadastro;
  simples: SimplesDoCliente[];
  mei: MeiDoCliente | null;
  dctfweb: DctfwebDoCliente | null;
  parcelamentos: ParcelamentosDoCliente | null;
  cnd: CndFederal | null;
  certificados: CertificadoResumo[];
};

const vazio = (): Segmentos => ({ ok: 0, pendente: 0, atencao: 0 });
const total = (s: Segmentos) => s.ok + s.pendente + s.atencao;

/** Pior estado pela barra: algo em atenção pesa mais que pendência. */
function estadoPelaBarra(s: Segmentos): EstadoProcesso {
  if (total(s) === 0) return "sem_dados";
  if (s.atencao > 0) return "atencao";
  if (s.pendente > 0) return "pendente";
  return "em_dia";
}

/** Os 12 meses fechados até o mês anterior a hoje (AAAA-MM), do mais antigo ao mais recente. */
export function ultimos12Meses(hoje: string): string[] {
  const meses: string[] = [];
  let m = mesAnteriorSimples(hoje.slice(0, 7));
  for (let i = 0; i < 12; i++) {
    meses.unshift(m);
    m = mesAnteriorSimples(m);
  }
  return meses;
}

function processoSimples(d: DadosPainel, hoje: string): Processo | null {
  const meses = new Map<string, MesSimples>();
  for (const ano of d.simples) for (const p of ano.periodos) meses.set(p.mes.periodo, p.mes);
  if (d.cliente.regimeTributario !== "simples" && meses.size === 0) return null;
  const href = `/simples/${d.cliente.cnpj}`;
  if (meses.size === 0) {
    return {
      chave: "simples",
      nome: "Simples Nacional",
      href,
      estado: "sem_dados",
      resumo: "PGDAS-D ainda não consultado.",
      segmentos: vazio(),
      unidade: "meses",
    };
  }
  const s = vazio();
  let vencidos = 0;
  let semDeclaracao = 0;
  for (const periodo of ultimos12Meses(hoje)) {
    // Antes da abertura não conta.
    if (d.cliente.dataAbertura && `${periodo}-31` < d.cliente.dataAbertura) continue;
    const situacao = situacaoPagamentoSimples(
      estadoMesSimples(meses.get(periodo), periodo, hoje),
      periodo,
      hoje,
    );
    if (situacao === "pago") s.ok++;
    else if (situacao === "pendente") s.pendente++;
    else if (situacao) {
      s.atencao++;
      if (situacao === "das-vencido") vencidos++;
      if (situacao === "sem-declaracao") semDeclaracao++;
    }
  }
  const partes = [`${s.ok} de ${total(s)} meses pagos`];
  if (vencidos) partes.push(`${vencidos} DAS vencido(s)`);
  if (semDeclaracao) partes.push(`${semDeclaracao} sem declaração`);
  return {
    chave: "simples",
    nome: "Simples Nacional",
    href,
    estado: estadoPelaBarra(s),
    resumo: partes.join(" · "),
    segmentos: s,
    unidade: "meses",
  };
}

function processoMei(d: DadosPainel, hoje: string): Processo | null {
  if (d.cliente.regimeTributario !== "mei") return null;
  const href = `/mei/${d.cliente.cnpj}`;
  const meses = d.mei?.meses ?? [];
  const consultouDivida = d.mei !== null && d.mei.dividasConsultadasEm !== null;
  if (meses.length === 0 && !consultouDivida) {
    return {
      chave: "mei",
      nome: "MEI (PGMEI)",
      href,
      estado: "sem_dados",
      resumo: "Meses e dívida ativa ainda não consultados.",
      segmentos: vazio(),
      unidade: "meses",
    };
  }
  // Barras: um segmento por mês (pago = ok; em aberto vencido = atenção; no prazo = pendente).
  const s = vazio();
  let vencidos = 0;
  for (const m of meses) {
    if (m.situacao === "pago") s.ok++;
    else if (m.vencimento && m.vencimento < hoje) {
      s.atencao++;
      vencidos++;
    } else s.pendente++;
  }
  const dividas = d.mei?.dividas ?? [];
  const valorDivida = dividas.reduce((t, x) => t + x.valor, 0);
  const partes: string[] = [];
  if (meses.length > 0) partes.push(`${s.ok} de ${meses.length} meses pagos`);
  if (vencidos) partes.push(`${vencidos} DAS vencido(s)`);
  if (dividas.length) {
    partes.push(
      `${dividas.length} débito(s) em dívida ativa · ${valorDivida.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
    );
  }
  return {
    chave: "mei",
    nome: "MEI (PGMEI)",
    href,
    estado:
      dividas.length > 0 || vencidos >= 2
        ? "atencao"
        : vencidos === 1
          ? "pendente"
          : meses.length > 0
            ? "em_dia"
            : estadoPelaBarra(s),
    resumo: partes.join(" · ") || "Sem débitos em dívida ativa.",
    segmentos: meses.length > 0 ? s : { ok: 1, pendente: 0, atencao: 0 },
    unidade: "meses",
  };
}

function processoDctfweb(d: DadosPainel): Processo | null {
  const meses = d.dctfweb?.meses ?? [];
  if (d.cliente.temFuncionarios !== true && meses.length === 0) return null;
  const href = `/dctfweb/${d.cliente.cnpj}`;
  const s = vazio();
  for (const m of meses.slice(0, 12)) {
    if (m.situacao === "declarada") s.ok++;
    else if (m.situacao === "em_andamento") s.pendente++;
    else s.atencao++;
  }
  const semProcuracao = meses.some((m) => m.situacao === "sem_procuracao");
  const recente = meses[0];
  return {
    chave: "dctfweb",
    nome: "DCTFWeb",
    href,
    estado: estadoPelaBarra(s),
    resumo:
      meses.length === 0
        ? "Recibos ainda não consultados."
        : semProcuracao
          ? "Sem procuração no e-CAC para a BMN."
          : `${s.ok} de ${total(s)} meses declarados${recente?.saldoPagar != null ? ` · último saldo ${recente.saldoPagar.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : ""}`,
    segmentos: s,
    unidade: "meses",
  };
}

function processoParcelamentos(d: DadosPainel, hoje: string): Processo | null {
  const ativos = (d.parcelamentos?.parcelamentos ?? []).filter((p) => p.ativo);
  if (ativos.length === 0) return null;
  const s = vazio();
  for (const p of ativos) {
    const r = ritmoParcelamento(p, hoje.slice(0, 7));
    if (r === "em-dia") s.ok++;
    else if (r === "sem-detalhe") s.pendente++;
    else s.atencao++;
  }
  return {
    chave: "parcelamentos",
    nome: "Parcelamentos",
    href: `/parcelamentos/${d.cliente.regimeTributario === "mei" ? "mei" : "simples"}`,
    estado: estadoPelaBarra(s),
    resumo: `${ativos.length} ativo(s)${s.atencao ? ` · ${s.atencao} com parcela atrasada` : " · em dia"}`,
    segmentos: s,
    unidade: "parcelamentos",
  };
}

function processoCnd(d: DadosPainel, hoje: string): Processo {
  const href = "/certidoes";
  const e = estadoCnd(d.cnd, hoje);
  if (e === null) {
    return {
      chave: "cnd",
      nome: "Certidão federal",
      href,
      estado: "sem_dados",
      resumo: "Ainda não consultada.",
      segmentos: vazio(),
      unidade: "certidão",
    };
  }
  const estado: EstadoProcesso =
    e === "regular" ? "em_dia" : e === "vencendo" ? "pendente" : "atencao";
  const validade = d.cnd?.validaAte;
  return {
    chave: "cnd",
    nome: "Certidão federal",
    href,
    estado,
    resumo:
      d.cnd?.situacao !== "emitida"
        ? "Não emitida: há pendência na Receita ou PGFN."
        : validade
          ? `${e === "vencida" ? "Venceu" : "Válida até"} ${validade.split("-").reverse().join("/")}`
          : "Emitida.",
    segmentos: {
      ok: estado === "em_dia" ? 1 : 0,
      pendente: estado === "pendente" ? 1 : 0,
      atencao: estado === "atencao" ? 1 : 0,
    },
    unidade: "certidão",
  };
}

/** Certificado A1 do cliente: em dia, vence em até 30 dias, ou vencido. */
function processoCertificado(d: DadosPainel, hoje: string): Processo {
  const atual = d.certificados.find((c) => c.status === "ativo" || c.status === "vencido");
  const href = `/clientes/${d.cliente.cnpj}/opcoes`;
  if (!atual) {
    return {
      chave: "certificado",
      nome: "Certificado digital",
      href,
      estado: "sem_dados",
      resumo: "Nenhum certificado guardado.",
      segmentos: vazio(),
      unidade: "certificado",
    };
  }
  const dias = diasEntre(hoje, atual.validoAte);
  const estado: EstadoProcesso = dias < 0 ? "atencao" : dias <= 30 ? "pendente" : "em_dia";
  return {
    chave: "certificado",
    nome: "Certificado digital",
    href,
    estado,
    resumo:
      dias < 0
        ? `Venceu há ${-dias} dia(s).`
        : `Válido até ${atual.validoAte.split("-").reverse().join("/")} (${dias} dias)`,
    segmentos: {
      ok: estado === "em_dia" ? 1 : 0,
      pendente: estado === "pendente" ? 1 : 0,
      atencao: estado === "atencao" ? 1 : 0,
    },
    unidade: "certificado",
  };
}

/** Os processos em que o cliente se enquadra, na ordem da tela. */
export function processosDoCliente(d: DadosPainel, hoje: string): Processo[] {
  return [
    processoSimples(d, hoje),
    processoMei(d, hoje),
    processoDctfweb(d),
    processoParcelamentos(d, hoje),
    processoCnd(d, hoje),
    processoCertificado(d, hoje),
  ].filter((p): p is Processo => p !== null);
}

/** Contagem de processos por estado (a rosca). */
export function contarEstados(processos: Processo[]): Record<EstadoProcesso, number> {
  const c: Record<EstadoProcesso, number> = { em_dia: 0, pendente: 0, atencao: 0, sem_dados: 0 };
  for (const p of processos) c[p.estado]++;
  return c;
}

/** Próximos prazos do cliente, do mais próximo ao mais distante (até ~60 dias). */
export function proximosVencimentos(d: DadosPainel, hoje: string): Vencimento[] {
  const lista: Vencimento[] = [];
  const regime = d.cliente.regimeTributario;
  const proximo = proximoVencimentoSimples(hoje);
  const mesBr = (p: string) => p.split("-").reverse().join("/");

  if (regime === "simples" || d.simples.length > 0) {
    const mes = d.simples
      .flatMap((a) => a.periodos)
      .find((p) => p.mes.periodo === proximo.periodo)?.mes;
    const pago = mes?.pago === true;
    lista.push({
      data: proximo.vencimento,
      titulo: "PGDAS-D e DAS",
      detalhe: `${mesBr(proximo.periodo)} · ${pago ? "declarado e pago" : mes?.declarada ? "declarado, DAS a pagar" : "a declarar"}`,
      estado: pago ? "em_dia" : "pendente",
      href: `/simples/${d.cliente.cnpj}`,
    });
  }
  if (regime === "mei") {
    lista.push({
      data: proximo.vencimento,
      titulo: "DAS-MEI",
      detalhe: `${mesBr(proximo.periodo)} · o PGMEI não informa pagamento`,
      estado: "pendente",
      href: `/mei/${d.cliente.cnpj}`,
    });
  }
  if (d.cliente.temFuncionarios === true) {
    const periodo = mesAnteriorSimples(hoje.slice(0, 7));
    const m = d.dctfweb?.meses.find((x) => x.periodo === periodo);
    lista.push({
      data: prazoDeclaracaoSimples(periodo),
      titulo: "DCTFWeb",
      detalhe: `${mesBr(periodo)} · ${m?.situacao === "declarada" ? "declarada" : "sem recibo ainda"}`,
      estado: m?.situacao === "declarada" ? "em_dia" : "pendente",
      href: `/dctfweb/${d.cliente.cnpj}`,
    });
  }
  if (d.cnd?.situacao === "emitida" && d.cnd.validaAte) {
    const dias = diasEntre(hoje, d.cnd.validaAte);
    lista.push({
      data: d.cnd.validaAte,
      titulo: "Certidão federal",
      detalhe: dias < 0 ? "vencida" : "validade da CND (renovada sozinha 15 dias antes)",
      estado: dias < 0 ? "atencao" : dias <= 15 ? "pendente" : "em_dia",
      href: "/certidoes",
    });
  }
  const cert = d.certificados.find((c) => c.status === "ativo" || c.status === "vencido");
  if (cert) {
    const dias = diasEntre(hoje, cert.validoAte);
    lista.push({
      data: cert.validoAte,
      titulo: "Certificado digital",
      detalhe: dias < 0 ? "vencido: renove o A1" : "validade do A1",
      estado: dias < 0 ? "atencao" : dias <= 30 ? "pendente" : "em_dia",
      href: `/clientes/${d.cliente.cnpj}/opcoes`,
    });
  }
  return lista.sort((a, b) => a.data.localeCompare(b.data));
}
