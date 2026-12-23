import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { CabecalhoProcesso } from "@/components/cabecalho-processo";
import { Bloco } from "@/components/monitor-ui";
import { type LinhaProcesso, TabelaProcesso } from "@/components/tabela-processo";
import { listarClientesCadastrados, listarMei } from "@/lib/dados";
import { dataLocal, documento, hojeRecife, reais } from "@/lib/formatar";
import { type DadosMonitor, situacaoMei } from "@/lib/monitor";

export const metadata: Metadata = { title: "MEI" };

const mesBr = (m: string) => m.split("-").reverse().join("/");

/**
 * MEI no fluxo do MonitorHub: indicadores, filtros e a tabela dos clientes MEI com o último
 * DAS-MEI gerado. O PGMEI não informa pagamento: "em dia" = DAS do mês já gerado.
 */
export default function PaginaMei() {
  return (
    <>
      <CabecalhoProcesso
        titulo="MEI"
        descricao="DAS-MEI dos clientes de regime MEI, pelo Integra Contador."
        acao={{ href: "/clientes/novo", rotulo: "Adicionar cliente" }}
      />
      <Suspense
        fallback={<div className="h-96 animate-pulse rounded-2xl bg-(--color-superficie)" />}
      >
        <Conteudo />
      </Suspense>
    </>
  );
}

async function Conteudo() {
  await connection();
  const hoje = hojeRecife();
  const [mei, clientes] = await Promise.all([
    listarMei().catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
    listarClientesCadastrados().catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
  ]);
  if (!mei || !clientes) {
    return (
      <Bloco>
        <p className="py-8 text-center text-sm text-suave">
          Não foi possível carregar o MEI agora. Tente de novo em instantes.
        </p>
      </Bloco>
    );
  }
  const d: DadosMonitor = {
    hoje,
    clientes,
    simples: null,
    dctfweb: [],
    parcelamentos: [],
    certidoes: [],
    certificados: [],
    mei,
  };
  const linhas: LinhaProcesso[] = clientes
    .filter((c) => c.ativo && c.regimeTributario === "mei")
    .map((c) => {
      const s = situacaoMei(d, c) ?? { estado: "sem_dados" as const, motivo: null };
      const das = mei.find((m) => m.cnpj === c.cnpj)?.ultimoDas ?? null;
      return {
        cnpj: c.cnpj,
        nome: c.nome,
        documento: documento(c.cnpj),
        estado: s.estado,
        situacao:
          s.estado === "em_dia"
            ? "Em dia"
            : s.estado === "sem_dados"
              ? "Não consultado"
              : (s.motivo ?? "Pendente"),
        celulas: [
          das ? mesBr(das.periodo) : "—",
          das?.total == null ? "—" : reais(das.total),
          das?.geradoEm ? dataLocal(das.geradoEm) : "—",
        ],
        href: `/mei/${c.cnpj}`,
      };
    });

  return (
    <Bloco
      titulo="Clientes monitorados"
      descricao="Situação pelos DAS-MEI vencidos e não pagos nos últimos 12 meses; último mês e valor = último DAS gerado. Clique num indicador para filtrar; o nome abre o processo e o ícone de pessoa, o cliente."
    >
      <TabelaProcesso
        linhas={linhas}
        vazio={
          <>
            Nenhum cliente com regime MEI. Defina o regime no{" "}
            <Link href="/clientes" className="font-medium text-turquesa hover:underline">
              cadastro do cliente
            </Link>
            .
          </>
        }
      />
    </Bloco>
  );
}
