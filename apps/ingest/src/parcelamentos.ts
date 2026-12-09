/**
 * Parcelamentos do Integra Contador → linhas do banco. Só conversão: nada de rede nem de banco.
 */
import type { NovoParcelamento } from "@zen/db";
import type { DetalheParcelamento, PedidoParcelamento } from "@zen/dfe-client";
import type { SistemaParcelamento } from "@zen/shared";

/** Soma em centavos para não acumular erro de ponto flutuante. */
const somarReais = (valores: number[]) =>
  valores.reduce((total, v) => total + Math.round(v * 100), 0) / 100;

/**
 * Linha do pedido, com o resumo dos pagamentos quando houver detalhe. Sem detalhe, as
 * colunas do detalhe ficam de fora (e não apagam o que já estiver gravado).
 */
export function parcelamentoParaLinha(
  cliente: string,
  sistema: SistemaParcelamento,
  pedido: PedidoParcelamento,
  detalhe: DetalheParcelamento | null,
): NovoParcelamento {
  const linha: NovoParcelamento = {
    cliente,
    sistema,
    numero: pedido.numero,
    dataPedido: pedido.dataPedido,
    situacao: pedido.situacao,
    dataSituacao: pedido.dataSituacao,
  };
  if (!detalhe) return linha;

  const pagamentos = detalhe.pagamentos;
  // A parcela mais recente é a de maior mês; no empate, a arrecadada por último.
  const ultima = pagamentos.reduce<(typeof pagamentos)[number] | null>(
    (maior, p) =>
      !maior ||
      p.mes > maior.mes ||
      (p.mes === maior.mes && p.dataArrecadacao > maior.dataArrecadacao)
        ? p
        : maior,
    null,
  );
  return {
    ...linha,
    parcelasPagas: pagamentos.length,
    valorPago: somarReais(pagamentos.map((p) => p.valor)),
    ultimaParcelaPaga: ultima?.mes ?? null,
    ultimoPagamento: pagamentos.reduce<string | null>(
      (maior, p) => (!maior || p.dataArrecadacao > maior ? p.dataArrecadacao : maior),
      null,
    ),
    valorUltimaParcela: ultima?.valor ?? null,
    detalhe: detalhe.original,
    detalhadoEm: new Date(),
  };
}
