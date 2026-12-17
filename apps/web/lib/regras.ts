/**
 * Regras de exibição: estado de cada certidão e agregações das notas.
 * Quando o apps/api existir, estas regras devem ir para apps/api/src/services, e o
 * dashboard passa a receber o estado já calculado.
 */
import type { Certidao, CertidaoCliente, DocumentoFiscal, ParcelamentoResumo } from "./tipos";

/** A partir de quantos dias para o vencimento a certidão entra em alerta. */
export const DIAS_ALERTA = 15;

export type EstadoCertidao = "irregular" | "vencida" | "vencendo" | "regular";

/** Ordem de gravidade: o primeiro é o pior. */
export const GRAVIDADE: EstadoCertidao[] = ["irregular", "vencida", "vencendo", "regular"];

/** Dias entre duas datas ISO (fim − início). Datas em UTC, sem horário: não há fuso envolvido. */
export function diasEntre(inicio: string, fim: string): number {
  return Math.round((Date.parse(fim) - Date.parse(inicio)) / 86_400_000);
}

/**
 * - irregular: o órgão diz que o cliente não está em dia (status ≠ "Regular");
 * - vencida: passou da validade;
 * - vencendo: vence em até DIAS_ALERTA dias;
 * - regular: em dia. Uma certidão "positiva com efeitos de negativa" também é regular.
 */
export function estadoCertidao(c: Certidao, hoje: string): EstadoCertidao {
  if (c.status !== "Regular") return "irregular";
  const dias = diasEntre(hoje, c.dataValidade);
  if (dias < 0) return "vencida";
  if (dias <= DIAS_ALERTA) return "vencendo";
  return "regular";
}

/**
 * Estado da certidão federal (Consulta CND): irregular = não emitida (pendência, situação
 * cadastral ou CNPJ não cadastrado); depois validade como nas outras. null = nunca consultada.
 */
export function estadoCnd(cnd: CertidaoCliente["cnd"], hoje: string): EstadoCertidao | null {
  if (!cnd) return null;
  if (cnd.situacao !== "emitida" || !cnd.validaAte) return "irregular";
  const dias = diasEntre(hoje, cnd.validaAte);
  if (dias < 0) return "vencida";
  if (dias <= DIAS_ALERTA) return "vencendo";
  return "regular";
}

/** O pior estado de uma lista; "regular" se a lista estiver vazia. */
export function piorEstado(estados: EstadoCertidao[]): EstadoCertidao {
  return GRAVIDADE.find((e) => estados.includes(e)) ?? "regular";
}

/** "em 5 dias", "hoje", "há 3 dias". */
export function prazo(hoje: string, dataValidade: string): string {
  const dias = diasEntre(hoje, dataValidade);
  if (dias === 0) return "vence hoje";
  if (dias === 1) return "vence amanhã";
  if (dias > 0) return `vence em ${dias} dias`;
  if (dias === -1) return "venceu ontem";
  return `venceu há ${-dias} dias`;
}

export type TotalMes = { mes: string; entradas: number; saidas: number; quantidade: number };

/** Soma o valor das notas não canceladas por mês (AAAA-MM), em ordem cronológica. */
export function totaisPorMes(notas: DocumentoFiscal[]): TotalMes[] {
  const meses = new Map<string, TotalMes>();
  for (const n of notas) {
    const mes = n.dataEmissao.slice(0, 7);
    const total = meses.get(mes) ?? { mes, entradas: 0, saidas: 0, quantidade: 0 };
    total.quantidade += 1;
    if (!n.cancelada) {
      if (n.movimento === "entrada") total.entradas += n.valor;
      else total.saidas += n.valor;
    }
    meses.set(mes, total);
  }
  return [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

/** Meses de "2026-09" até "2026-11" (= 2). */
export function mesesEntre(inicio: string, fim: string): number {
  const n = (anoMes: string) => Number(anoMes.slice(0, 4)) * 12 + Number(anoMes.slice(5, 7));
  return n(fim) - n(inicio);
}

export type RitmoParcelamento = "em-dia" | "atrasado" | "sem-pagamento" | "sem-detalhe";

/**
 * Leitura rápida dos pagamentos de um parcelamento ativo. A parcela do mês vence no fim
 * do mês, então pago até o mês anterior está em dia; dois meses ou mais sem pagar é
 * atraso. É só um indicador visual: a regra de rescisão não é calculada aqui.
 */
export function ritmoParcelamento(p: ParcelamentoResumo, mesAtual: string): RitmoParcelamento {
  if (p.detalhadoEm === null) return "sem-detalhe";
  if (p.ultimaParcelaPaga === null) return "sem-pagamento";
  return mesesEntre(p.ultimaParcelaPaga, mesAtual) >= 2 ? "atrasado" : "em-dia";
}
