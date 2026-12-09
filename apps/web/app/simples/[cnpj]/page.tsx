import {
  estadoMesSimples,
  mesAnteriorSimples,
  proximoVencimentoSimples,
  type SituacaoPagamentoSimples,
  situacaoPagamentoSimples,
} from "@zen/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { AcoesMesSimples } from "@/components/acoes-simples";
import { CalculadoraSimples } from "@/components/calculadora-simples";
import { GraficoFaturamento } from "@/components/grafico-faturamento";
import { IconeAlerta, IconeOk, IconeRelogio, IconeSimples } from "@/components/icones";
import { MedidorSublimite } from "@/components/medidor-sublimite";
import { RoscaSituacao } from "@/components/rosca-situacao";
import { SeloMesSimples } from "@/components/selo-mes-simples";
import { CabecalhoPagina, Cartao, Etiqueta, Indicador } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { faturamentoSimples, simplesDoCliente } from "@/lib/dados";
import { data, dataLocal, documento, hojeRecife, mesLongo, reais } from "@/lib/formatar";
import type { FaturamentoNotas, MesSimples, SimplesDoCliente } from "@/lib/tipos";

export const metadata: Metadata = { title: "Simples Nacional do cliente" };

type Props = PageProps<"/simples/[cnpj]">;

function anoDe(valor: string | string[] | undefined): number | undefined {
  const n = Number(Array.isArray(valor) ? valor[0] : valor);
  return Number.isInteger(n) && n >= 2018 && n <= 2100 ? n : undefined;
}

/** "dezembro de 2018" → "Dezembro de 2018" (o CSS capitalize mudaria o "de"). */
const primeiraMaiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

export default function PaginaSimplesCliente({ params, searchParams }: Props) {
  return (
    <>
      <Link
        href="/simples"
        className="mb-4 inline-block text-sm font-medium text-turquesa hover:underline"
      >
        ← Quadro do Simples
      </Link>
      {/* CNPJ e ano só existem na requisição: ficam dentro do Suspense. */}
      <Suspense fallback={<Carregando />}>
        <Conteudo params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Conteudo({ params, searchParams }: Props) {
  const { cnpj } = await params;
  const ano = anoDe((await searchParams).ano);
  const resultado = await simplesDoCliente(cnpj, ano).then(
    (dados) => ({ dados }),
    (erro: unknown) => {
      // Deixa passar o redirecionamento para /login (sessão vencida).
      unstable_rethrow(erro);
      return { erro };
    },
  );

  if ("erro" in resultado) {
    const { erro } = resultado;
    return (
      <Cartao>
        <div className="px-6 py-10 text-center text-sm text-suave">
          <p className="font-medium text-critico">
            Não foi possível carregar o Simples do cliente.
          </p>
          <p className="mt-1">
            {erro instanceof ApiIndisponivel
              ? "A API não está rodando. Inicie com: pnpm --filter @zen/api dev"
              : erro instanceof Error
                ? erro.message
                : String(erro)}
          </p>
        </div>
      </Cartao>
    );
  }
  if (!resultado.dados) notFound();

  const dados = resultado.dados;
  // Calculado no servidor, depois da busca, para o navegador não divergir na virada do dia.
  const hoje = hojeRecife();
  const mesAtual = hoje.slice(0, 7);
  // Faturamento pelas notas: 12 meses até o mês atual (ano corrente) ou até dezembro.
  const ate = String(dados.ano) === mesAtual.slice(0, 4) ? mesAtual : `${dados.ano}-12`;
  const faturamento = await faturamentoSimples(dados.cliente, ate).catch((e: unknown) => {
    unstable_rethrow(e);
    return null;
  });

  return (
    <>
      <CabecalhoPagina
        titulo={dados.clienteNome ?? documento(dados.cliente)}
        descricao={
          <>
            {dados.clienteNome && (
              <span className="tabular-nums">{documento(dados.cliente)} · </span>
            )}
            Simples Nacional em {dados.ano}
          </>
        }
      />

      {/* Número fixo do trial do Integra Contador (sync:simples --trial). */}
      {dados.cliente === "00000000000000" && (
        <p className="mb-6 rounded-xl border border-dashed border-turquesa/50 bg-turquesa-suave/60 px-4 py-2.5 text-sm text-oceano">
          <strong className="font-semibold">Demonstração do SERPRO.</strong> Dados fictícios do
          trial do Integra Contador; os botões só funcionam com clientes reais.
        </p>
      )}
      {dados.anosSincronizados.length > 1 && (
        <nav aria-label="Ano" className="mb-5 flex flex-wrap gap-2">
          {dados.anosSincronizados.map((a) => (
            <Link
              key={a}
              href={`/simples/${dados.cliente}?ano=${a}`}
              aria-current={a === dados.ano ? "page" : undefined}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                a === dados.ano
                  ? "bg-marinho text-white"
                  : "border border-linha text-suave hover:border-turquesa hover:text-turquesa"
              }`}
            >
              {a}
            </Link>
          ))}
        </nav>
      )}

      <div className="space-y-6">
        <Resumo dados={dados} hoje={hoje} faturamento={faturamento} />

        <div className="grid gap-6 xl:grid-cols-5">
          <Cartao
            className="xl:col-span-3"
            titulo="Recolhimentos mensais"
            descricao="Declarações e DAS do PGDAS-D. Os botões consultam a Receita na hora (cobrado)."
          >
            <div className="max-h-[38rem] overflow-y-auto pr-1">
              <Meses dados={dados} hoje={hoje} />
            </div>
          </Cartao>
          <Cartao
            className="xl:col-span-2"
            titulo="Sublimite"
            descricao="O cliente continua dentro do Simples? Receita do ano contra R$ 3,6 mi e R$ 4,8 mi."
          >
            {faturamento ? (
              <MedidorSublimite valor={faturamento.acumuladoAno} ano={dados.ano} />
            ) : (
              <SemFaturamento />
            )}
          </Cartao>
        </div>

        <Cartao
          titulo="Calcular o Simples do mês"
          descricao="Informe a receita por atividade para saber quanto o mês deve pagar."
        >
          <CalculadoraSimples cnpj={dados.cliente} mesSugerido={mesAnteriorSimples(mesAtual)} />
        </Cartao>
      </div>

      <p className="mt-6 text-xs text-apagado">
        Dados do último sync em {dataLocal(dados.sincronizadoEm)}. Para atualizar: pnpm --filter
        @zen/ingest sync:simples --cnpj {dados.cliente} --ano {dados.ano}
      </p>
    </>
  );
}

/** Meses do ano até o mês atual (no ano corrente), do mais recente ao mais antigo. */
function periodosDoAno(ano: number, mesAtual: string): string[] {
  return Array.from({ length: 12 }, (_, i) => `${ano}-${String(12 - i).padStart(2, "0")}`).filter(
    (p) => p <= mesAtual,
  );
}

/** Cards do topo + situação dos pagamentos + faturamento. */
function Resumo({
  dados,
  hoje,
  faturamento,
}: {
  dados: SimplesDoCliente;
  hoje: string;
  faturamento: FaturamentoNotas | null;
}) {
  const porPeriodo = new Map(dados.periodos.map((p) => [p.mes.periodo, p.mes]));
  const contagem: Record<SituacaoPagamentoSimples, number> = {
    pago: 0,
    pendente: 0,
    "das-vencido": 0,
    "sem-declaracao": 0,
    malha: 0,
  };
  for (const periodo of periodosDoAno(dados.ano, hoje.slice(0, 7))) {
    const estado = estadoMesSimples(porPeriodo.get(periodo), periodo, hoje);
    const situacao = situacaoPagamentoSimples(estado, periodo, hoje);
    if (situacao) contagem[situacao]++;
  }
  const meses = Object.values(contagem).reduce((t, n) => t + n, 0);
  const vencidos = contagem["das-vencido"] + contagem["sem-declaracao"];
  const abertos = contagem.pendente + vencidos;

  const proximo = proximoVencimentoSimples(hoje);
  const mesProximo = porPeriodo.get(proximo.periodo);
  const estadoProximo = estadoMesSimples(mesProximo, proximo.periodo, hoje);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador
          rotulo="PGDAS pagos"
          valor={`${contagem.pago} de ${meses}`}
          detalhe={`meses de ${dados.ano} declarados e pagos`}
          icone={<IconeOk className="size-5" />}
        />
        <Indicador
          rotulo="Pendentes"
          valor={abertos}
          detalhe={
            vencidos > 0
              ? [
                  contagem["das-vencido"] > 0 && `${contagem["das-vencido"]} DAS vencido(s)`,
                  contagem["sem-declaracao"] > 0 && `${contagem["sem-declaracao"]} sem declaração`,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : abertos > 0
                ? "todos dentro do prazo"
                : "nada em aberto"
          }
          icone={<IconeAlerta className="size-5" />}
          tom={vencidos > 0 ? "critico" : abertos > 0 ? "alerta" : "neutro"}
        />
        <Indicador
          rotulo="Próximo vencimento"
          valor={data(proximo.vencimento)}
          detalhe={
            <span className="flex flex-wrap items-center gap-2">
              PGDAS-D e DAS de {mesLongo(proximo.periodo)}
              {estadoProximo !== "futuro" && <SeloMesSimples estado={estadoProximo} />}
            </span>
          }
          icone={<IconeRelogio className="size-5" />}
        />
        <Indicador
          rotulo={`Faturamento ${dados.ano}`}
          valor={faturamento ? reais(faturamento.acumuladoAno) : "—"}
          detalhe="soma das notas de saída (estimativa da RBA)"
          icone={<IconeSimples className="size-5" />}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Cartao
          className="xl:col-span-2"
          titulo="Situação dos pagamentos"
          descricao={`Meses de ${dados.ano} até agora.`}
        >
          <RoscaSituacao contagem={contagem} ano={dados.ano} />
        </Cartao>
        <Cartao
          className="xl:col-span-3"
          titulo="Faturamento"
          descricao="Últimos 12 meses. Compare com o declarado para ver se bate."
        >
          {faturamento ? <GraficoFaturamento meses={faturamento.meses} /> : <SemFaturamento />}
        </Cartao>
      </div>
    </>
  );
}

function SemFaturamento() {
  return (
    <p className="py-10 text-center text-sm text-suave">
      Não foi possível carregar o faturamento pelas notas agora.
    </p>
  );
}

function Meses({ dados, hoje }: { dados: SimplesDoCliente; hoje: string }) {
  const porPeriodo = new Map(dados.periodos.map((p) => [p.mes.periodo, p]));
  const mesAtual = hoje.slice(0, 7);
  // Do mês mais recente ao mais antigo; no ano corrente, só até o mês atual.
  const periodos = periodosDoAno(dados.ano, mesAtual);

  return (
    <ul className="divide-y divide-grade">
      {periodos.map((periodo) => {
        const grupo = porPeriodo.get(periodo);
        const mes: MesSimples | undefined = grupo?.mes;
        const operacoes = grupo?.operacoes ?? [];
        return (
          <li key={periodo} className="py-4">
            <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="flex items-center gap-3 font-semibold text-tinta">
                <span>{primeiraMaiuscula(mesLongo(periodo))}</span>
                <SeloMesSimples estado={estadoMesSimples(mes, periodo, hoje)} />
              </h3>
              <AcoesMesSimples
                cnpj={dados.cliente}
                periodo={periodo}
                declarada={mes?.declarada ?? false}
                das={operacoes.filter((o) => !o.declaracao).map((o) => o.numero)}
              />
            </div>
            {operacoes.length > 0 && (
              <table className="w-full table-fixed text-sm tabular-nums">
                <colgroup>
                  <col className="w-40" />
                  <col className="w-48" />
                  <col className="w-32" />
                  <col />
                </colgroup>
                <tbody className="divide-y divide-grade/60">
                  {operacoes.map((o) => (
                    <tr key={`${o.declaracao}-${o.numero}`}>
                      <td className="py-1.5 text-suave">{o.tipo}</td>
                      <td className="py-1.5 text-tinta">nº {o.numero}</td>
                      <td className="py-1.5 text-suave">{o.data ? dataLocal(o.data) : "—"}</td>
                      <td className="py-1.5 text-right">
                        {o.declaracao ? (
                          o.malha ? (
                            <Etiqueta>Malha: {o.malha}</Etiqueta>
                          ) : null
                        ) : o.dasPago ? (
                          <span className="text-xs font-medium text-ok">Pago</span>
                        ) : (
                          <span className="text-xs text-suave">Sem pagamento</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Carregando() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Carregando Simples do cliente">
      <div className="h-9 w-80 max-w-full rounded-xl bg-papel" />
      <div className="h-96 rounded-2xl bg-papel" />
    </div>
  );
}
