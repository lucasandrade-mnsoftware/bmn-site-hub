import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { AbasPagina } from "@/components/abas-pagina";
import { Bloco } from "@/components/monitor-ui";
import { QuadroSimplesAno } from "@/components/quadro-simples";
import { type LinhaProcesso, TabelaProcesso } from "@/components/tabela-processo";
import { listarClientesCadastrados, quadroSimples } from "@/lib/dados";
import { dataLocal, documento, hojeRecife } from "@/lib/formatar";
import { type DadosMonitor, situacaoSimples } from "@/lib/monitor";

export const metadata: Metadata = { title: "Simples Nacional" };

type Props = PageProps<"/simples">;

/** "2026" → 2026; qualquer outra coisa → undefined (a API escolhe o ano mais recente). */
function anoDe(valor: string | string[] | undefined): number | undefined {
  const n = Number(Array.isArray(valor) ? valor[0] : valor);
  return Number.isInteger(n) && n >= 2018 && n <= 2100 ? n : undefined;
}

/**
 * Simples Nacional no fluxo do MonitorHub: aba "Clientes" (indicadores, filtros e a tabela
 * com a situação de cada cliente) e aba "Quadro do ano" (clientes × meses do PGDAS-D).
 */
export default function PaginaSimples({ searchParams }: Props) {
  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-(--color-titulo) sm:text-3xl">
            Simples Nacional
          </h1>
          <p className="mt-1 text-sm text-suave">
            PGDAS-D e DAS de cada cliente, consultados na Receita pelo Integra Contador.
          </p>
        </div>
        <Link
          href="/clientes/novo"
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro"
        >
          Adicionar cliente
        </Link>
      </div>
      <Suspense
        fallback={<div className="h-96 animate-pulse rounded-2xl bg-(--color-superficie)" />}
      >
        <Conteudo searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Conteudo({ searchParams }: { searchParams: Props["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  const aba = sp.aba === "quadro" ? "quadro" : "clientes";
  const ano = anoDe(sp.ano);
  const hoje = hojeRecife();
  const [quadro, clientes] = await Promise.all([
    quadroSimples(ano).catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
    listarClientesCadastrados().catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
  ]);
  const abas = [
    { chave: "clientes", rotulo: "Clientes", href: `/simples${ano ? `?ano=${ano}` : ""}` },
    {
      chave: "quadro",
      rotulo: "Quadro do ano",
      href: `/simples?aba=quadro${ano ? `&ano=${ano}` : ""}`,
    },
  ];
  if (!quadro || !clientes) {
    return (
      <>
        <AbasPagina abas={abas} ativa={aba} />
        <Bloco>
          <p className="py-8 text-center text-sm text-suave">
            Não foi possível carregar o Simples Nacional agora. Tente de novo em instantes.
          </p>
        </Bloco>
      </>
    );
  }

  const anos =
    quadro.anos.length > 1 ? (
      <nav aria-label="Ano" className="mb-4 flex flex-wrap gap-2">
        {quadro.anos.map((a) => (
          <Link
            key={a}
            href={`/simples?${aba === "quadro" ? "aba=quadro&" : ""}ano=${a}`}
            aria-current={a === quadro.ano ? "page" : undefined}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              a === quadro.ano
                ? "bg-turquesa text-white"
                : "ring-1 ring-linha text-suave hover:text-turquesa"
            }`}
          >
            {a}
          </Link>
        ))}
      </nav>
    ) : null;

  if (aba === "quadro") {
    return (
      <>
        <AbasPagina abas={abas} ativa={aba} />
        <Bloco>
          {anos}
          <QuadroSimplesAno quadro={quadro} hoje={hoje} />
        </Bloco>
      </>
    );
  }

  // Clientes do Simples: regime Simples no cadastro ou com PGDAS-D consultado no ano.
  const consultados = new Set(quadro.clientes.map((c) => c.cliente));
  const doSimples = clientes.filter(
    (c) => c.ativo && (c.regimeTributario === "simples" || consultados.has(c.cnpj)),
  );
  const d: DadosMonitor = {
    hoje,
    clientes,
    simples: quadro,
    dctfweb: [],
    parcelamentos: [],
    certidoes: [],
    certificados: [],
    mei: [],
  };
  const linhas: LinhaProcesso[] = doSimples.map((c) => {
    const s = situacaoSimples(d, c.cnpj) ?? { estado: "sem_dados" as const, motivo: null };
    const linha = quadro.clientes.find((x) => x.cliente === c.cnpj);
    const declarado = linha?.meses
      .filter((m) => m.declarada)
      .map((m) => m.periodo)
      .sort()
      .at(-1);
    return {
      cnpj: c.cnpj,
      nome: c.nome,
      documento: documento(c.cnpj),
      estado: s.estado,
      situacao:
        s.estado === "em_dia"
          ? "Em dia"
          : s.estado === "sem_dados"
            ? "Sem consulta"
            : (s.motivo ?? "Pendente"),
      celulas: [
        declarado ? declarado.split("-").reverse().join("/") : "—",
        linha ? dataLocal(linha.sincronizadoEm) : "não consultado",
      ],
      href: `/simples/${c.cnpj}${quadro.ano ? `?ano=${quadro.ano}` : ""}`,
    };
  });

  return (
    <>
      <AbasPagina abas={abas} ativa={aba} />
      <Bloco
        titulo="Clientes monitorados"
        descricao={`Situação do PGDAS-D e do DAS em ${quadro.ano ?? "—"}. Clique num indicador para filtrar.`}
      >
        {anos}
        <TabelaProcesso
          linhas={linhas}
          colunas={["Último declarado", "Última consulta"]}
          vazio={
            <>
              Nenhum cliente do Simples. Defina o regime no{" "}
              <Link href="/clientes" className="font-medium text-turquesa hover:underline">
                cadastro do cliente
              </Link>
              .
            </>
          }
        />
      </Bloco>
    </>
  );
}
