import { mesAnteriorSimples } from "@zen/shared";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { GraficoNotas } from "@/components/grafico-notas";
import { BarraEstados, Bloco, Etiqueta, LegendaEstados, Rosca } from "@/components/monitor-ui";
import { ProximasEntregas } from "@/components/proximas-entregas";
import {
  listarCertidoesClientes,
  listarCertificados,
  listarClientesCadastrados,
  listarDctfweb,
  listarMei,
  listarParcelamentos,
  obterVisaoGeral,
  quadroSimples,
} from "@/lib/dados";
import { data, documento, hojeRecife } from "@/lib/formatar";
import {
  contarGeral,
  contarPorProcesso,
  type DadosMonitor,
  maisCriticos,
  montarMonitor,
  PROCESSOS,
  parcelamentosEmRisco,
  proximasEntregas,
} from "@/lib/monitor";
import type { VisaoGeral } from "@/lib/tipos";

/** Dashboard no fluxo do MonitorHub: situação dos clientes por processo, prazos e riscos. */
export default function PaginaDashboard() {
  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-(--color-titulo) sm:text-3xl">
          Dashboard
        </h1>
        <p className="mt-1 text-sm text-suave">
          Situação fiscal dos clientes ativos em cada processo, prazos do mês e o que pede atenção.
        </p>
      </div>
      <Suspense fallback={<Esqueleto />}>
        <Conteudo />
      </Suspense>
    </>
  );
}

function Esqueleto() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="h-96 animate-pulse rounded-2xl bg-(--color-superficie)" />
      <div className="h-96 animate-pulse rounded-2xl bg-(--color-superficie)" />
    </div>
  );
}

async function Conteudo() {
  await connection();
  const hoje = hojeRecife();
  // Ano do PGDAS-D em foco: o do mês fechado mais recente (em janeiro, o anterior).
  const ano = Number(mesAnteriorSimples(hoje.slice(0, 7)).slice(0, 4));
  const opcional = <T,>(p: Promise<T>, vazio: T) =>
    p.catch((e: unknown) => {
      unstable_rethrow(e);
      return vazio;
    });
  const [clientes, simples, dctfweb, parcelamentos, certidoes, certificados, mei, visao] =
    await Promise.all([
      opcional(listarClientesCadastrados(), null),
      opcional(quadroSimples(ano), null),
      opcional(listarDctfweb(), []),
      opcional(listarParcelamentos(), []),
      opcional(listarCertidoesClientes(), []),
      opcional(listarCertificados(), []),
      opcional(listarMei(), []),
      opcional(obterVisaoGeral(), null as VisaoGeral | null),
    ]);
  if (!clientes) {
    return (
      <Bloco>
        <p className="py-8 text-center text-sm text-suave">
          Não foi possível carregar o dashboard agora. Tente de novo em instantes.
        </p>
      </Bloco>
    );
  }
  const d: DadosMonitor = {
    hoje,
    clientes,
    simples,
    dctfweb,
    parcelamentos,
    certidoes,
    certificados,
    mei,
  };
  const lista = montarMonitor(d);
  const geral = contarGeral(lista);
  const porProcesso = contarPorProcesso(lista);
  const maior = Math.max(
    1,
    ...PROCESSOS.map((p) => Object.values(porProcesso[p.chave]).reduce((a, b) => a + b, 0)),
  );
  const criticos = maisCriticos(lista);
  const risco = parcelamentosEmRisco(d);
  const entregas = proximasEntregas(d, lista);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Bloco className="grid gap-6 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
          <div>
            <h2 className="text-lg font-semibold text-tinta">Visão geral dos clientes</h2>
            <p className="mb-4 text-sm text-suave">Pior situação de cada cliente ativo</p>
            <Rosca contagem={geral} legenda="clientes" />
            <div className="mt-4">
              <LegendaEstados contagem={geral} />
            </div>
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-tinta">Por processo</h2>
            <p className="mb-4 text-sm text-suave">Clientes em cada processo, pela situação</p>
            <ul className="space-y-3">
              {PROCESSOS.map((p) => {
                const c = porProcesso[p.chave];
                const n = c.em_dia + c.pendente + c.atencao + c.sem_dados;
                return (
                  <li
                    key={p.chave}
                    className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[10rem_minmax(0,1fr)]"
                  >
                    <Link
                      href={p.href}
                      className="group flex items-center justify-between rounded-lg bg-papel px-3.5 py-2.5 text-sm font-semibold text-tinta ring-1 ring-linha transition-colors hover:text-turquesa"
                    >
                      {p.nome}
                      <span className="text-suave transition-transform group-hover:translate-x-0.5">
                        ›
                      </span>
                    </Link>
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <BarraEstados contagem={c} maximo={maior} />
                      </div>
                      <span className="w-8 text-right text-xs text-suave tabular-nums">{n}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </Bloco>

        <Bloco
          titulo="Próximas entregas"
          descricao="Prazos do mês e quantos clientes já cumpriram."
        >
          <ProximasEntregas entregas={entregas} hoje={hoje} />
        </Bloco>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-2">
        <Bloco titulo="Clientes mais críticos" descricao="Mais pendências em atenção primeiro.">
          {criticos.length === 0 ? (
            <p className="py-6 text-center text-sm text-suave">Nenhum cliente com pendência.</p>
          ) : (
            <ol className="space-y-2">
              {criticos.map((c, i) => (
                <li key={c.cnpj}>
                  <Link
                    href={`/clientes/${c.cnpj}`}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-linha transition-colors hover:bg-papel"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-papel text-xs font-bold text-suave">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-tinta">
                        {c.nome}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1">
                        {c.motivos.map((m) => (
                          <Etiqueta key={m.texto} estado={m.estado}>
                            {m.texto}
                          </Etiqueta>
                        ))}
                      </span>
                    </span>
                    <span className="text-lg font-bold text-tinta tabular-nums">
                      {c.motivos.length}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Bloco>

        <Bloco
          titulo="Parcelamentos em risco"
          descricao="Ativos com parcela atrasada ou sem pagamento. Com 3 parcelas em atraso, o parcelamento é rescindido."
        >
          {risco.length === 0 ? (
            <p className="py-6 text-center text-sm text-suave">Nenhum parcelamento em risco.</p>
          ) : (
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[30rem] text-left text-sm">
                <thead className="text-xs text-suave">
                  <tr>
                    <th className="px-2 pb-2 font-medium">Cliente</th>
                    <th className="px-2 pb-2 font-medium">Modalidade</th>
                    <th className="px-2 pb-2 font-medium">Última paga</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-linha">
                  {risco.map((p) => (
                    <tr key={`${p.cnpj}-${p.modalidade}-${p.numero}`}>
                      <td className="px-2 py-2.5">
                        <Link
                          href={`/clientes/${p.cnpj}`}
                          className="font-medium text-tinta hover:text-turquesa"
                        >
                          {p.nome}
                        </Link>
                        <p className="text-xs text-suave">{documento(p.cnpj)}</p>
                      </td>
                      <td className="px-2 py-2.5 text-suave">
                        {p.modalidade} nº {p.numero}
                      </td>
                      <td className="px-2 py-2.5">
                        <Etiqueta estado="atencao">
                          {p.ultimaPaga ? p.ultimaPaga.split("-").reverse().join("/") : "nenhuma"}
                        </Etiqueta>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Bloco>
      </div>

      <Bloco
        titulo="Notas fiscais por mês"
        descricao={`NF-e, NFC-e, CT-e e NFS-e (prestada = saída, tomada = entrada) não canceladas, últimos 12 meses (até ${data(hoje)}).`}
      >
        {!visao || visao.notasPorMes.length === 0 ? (
          <p className="py-6 text-center text-sm text-suave">Nenhuma nota nos últimos 12 meses.</p>
        ) : (
          // No celular o gráfico é mais largo que a tela: rola dentro do cartão.
          <div className="overflow-x-auto">
            <div className="min-w-[36rem]">
              <GraficoNotas meses={visao.notasPorMes} />
            </div>
          </div>
        )}
      </Bloco>
    </div>
  );
}
