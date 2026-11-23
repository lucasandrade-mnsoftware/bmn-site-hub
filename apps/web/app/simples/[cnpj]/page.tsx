import { estadoMesSimples } from "@zen/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AcoesMesSimples } from "@/components/acoes-simples";
import { CalculadoraSimples } from "@/components/calculadora-simples";
import { SeloMesSimples } from "@/components/selo-mes-simples";
import { CabecalhoPagina, Cartao, Etiqueta } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { simplesDoCliente } from "@/lib/dados";
import { dataLocal, documento, hojeRecife, mesLongo } from "@/lib/formatar";
import type { MesSimples, SimplesDoCliente } from "@/lib/tipos";

export const metadata: Metadata = { title: "Simples Nacional do cliente" };

type Props = PageProps<"/simples/[cnpj]">;

function anoDe(valor: string | string[] | undefined): number | undefined {
  const n = Number(Array.isArray(valor) ? valor[0] : valor);
  return Number.isInteger(n) && n >= 2018 && n <= 2100 ? n : undefined;
}

/** "dezembro de 2018" → "Dezembro de 2018" (o CSS capitalize mudaria o "de"). */
const primeiraMaiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** Mês anterior a AAAA-MM. */
function mesAnterior(mes: string): string {
  const n = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 2;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
}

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
    (erro: unknown) => ({ erro }),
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
        <Cartao
          titulo="Meses"
          descricao="Declarações e DAS do PGDAS-D. Os botões consultam a Receita na hora (cobrado)."
        >
          <Meses dados={dados} hoje={hoje} />
        </Cartao>

        <Cartao
          titulo="Calcular o Simples do mês"
          descricao="Informe a receita por atividade para saber quanto o mês deve pagar."
        >
          <CalculadoraSimples cnpj={dados.cliente} mesSugerido={mesAnterior(mesAtual)} />
        </Cartao>
      </div>

      <p className="mt-6 text-xs text-apagado">
        Dados do último sync em {dataLocal(dados.sincronizadoEm)}. Para atualizar: pnpm --filter
        @zen/ingest sync:simples --cnpj {dados.cliente} --ano {dados.ano}
      </p>
    </>
  );
}

function Meses({ dados, hoje }: { dados: SimplesDoCliente; hoje: string }) {
  const porPeriodo = new Map(dados.periodos.map((p) => [p.mes.periodo, p]));
  const mesAtual = hoje.slice(0, 7);
  // Do mês mais recente ao mais antigo; no ano corrente, só até o mês atual.
  const periodos = Array.from(
    { length: 12 },
    (_, i) => `${dados.ano}-${String(12 - i).padStart(2, "0")}`,
  ).filter((p) => p <= mesAtual);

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
