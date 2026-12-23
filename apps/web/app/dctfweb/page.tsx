import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { CabecalhoProcesso } from "@/components/cabecalho-processo";
import { Bloco } from "@/components/monitor-ui";
import { type LinhaProcesso, TabelaProcesso } from "@/components/tabela-processo";
import { listarClientesCadastrados, listarDctfweb } from "@/lib/dados";
import { dataLocal, documento, hojeRecife, reais } from "@/lib/formatar";
import { type DadosMonitor, situacaoDctfweb } from "@/lib/monitor";

export const metadata: Metadata = { title: "DCTFWeb" };

/** Texto curto do selo, pela situação do mês mais recente. */
function textoSituacao(estado: LinhaProcesso["estado"], motivo: string | null): string {
  if (estado === "em_dia") return "Declarada";
  if (estado === "sem_dados") return "Não consultada";
  if (estado === "pendente") return "Em andamento";
  if (motivo?.startsWith("Sem procuração")) return "Sem procuração";
  return "Sem recibo";
}

/**
 * DCTFWeb previdenciária no fluxo do MonitorHub: indicadores, filtros e a tabela dos clientes
 * com funcionários, pelo recibo do mês mais recente consultado. A lupa abre os recibos e as
 * guias do cliente.
 */
export default function PaginaDctfweb() {
  return (
    <>
      <CabecalhoProcesso
        titulo="DCTFWeb"
        descricao="Declaração previdenciária dos clientes com funcionários: recibo, guia e transmissão pelo Integra Contador."
        acao={{ href: "/clientes", rotulo: "Marcar funcionários no cadastro" }}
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
  const [dctfweb, clientes] = await Promise.all([
    listarDctfweb().catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
    listarClientesCadastrados().catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
  ]);
  if (!dctfweb || !clientes) {
    return (
      <Bloco>
        <p className="py-8 text-center text-sm text-suave">
          Não foi possível carregar a DCTFWeb agora. Tente de novo em instantes.
        </p>
      </Bloco>
    );
  }
  const d: DadosMonitor = {
    hoje,
    clientes,
    simples: null,
    dctfweb,
    parcelamentos: [],
    certidoes: [],
    certificados: [],
    mei: [],
  };
  const linhas: LinhaProcesso[] = dctfweb
    .filter((c) => c.ativo)
    .map((c) => {
      const s = situacaoDctfweb(d, c.cnpj) ?? { estado: "sem_dados" as const, motivo: null };
      const m = c.ultimoMes;
      return {
        cnpj: c.cnpj,
        nome: c.nome,
        documento: `${documento(c.cnpj)}${c.temFuncionarios !== true ? " · sem funcionários no cadastro" : ""}`,
        estado: s.estado,
        situacao: textoSituacao(s.estado, s.motivo),
        celulas: [
          m ? m.periodo.split("-").reverse().join("/") : "—",
          m?.saldoPagar == null ? "—" : reais(m.saldoPagar),
          m ? dataLocal(m.consultadoEm) : "—",
        ],
        href: `/dctfweb/${c.cnpj}`,
      };
    });

  return (
    <Bloco
      titulo="Clientes monitorados"
      descricao="Situação pelo recibo do mês mais recente consultado; valor = saldo a pagar. Clique num indicador para filtrar; o nome abre o processo e o ícone de pessoa, o cliente."
    >
      <TabelaProcesso
        linhas={linhas}
        vazio={
          <>
            Nenhum cliente com funcionários. Marque “Tem funcionários” no{" "}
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
