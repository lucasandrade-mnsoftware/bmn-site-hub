import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { ConsultarCnd } from "@/components/consultar-cnd";
import { CabecalhoPagina, Cartao, SeloEstado } from "@/components/ui";
import { listarCertidoesClientes } from "@/lib/dados";
import { data, documento, hojeRecife } from "@/lib/formatar";
import { DIAS_ALERTA, estadoCnd, GRAVIDADE, prazo } from "@/lib/regras";

export const metadata: Metadata = { title: "Certidões" };

const TEXTO_NAO_EMITIDA: Record<string, string> = {
  nao_emitida: "Não emitida: pendência na Receita ou PGFN",
  impeditiva: "Não emitida: situação cadastral impeditiva",
  nao_cadastrado: "CNPJ não cadastrado na Receita",
};

/** Certidão federal (RFB/PGFN) de cada cliente ativo, pela Consulta CND do SERPRO. */
export default function PaginaCertidoes() {
  return (
    <>
      <CabecalhoPagina
        titulo="Certidões"
        descricao={`Certidão federal (Receita e PGFN) dos clientes ativos. Alerta a partir de ${DIAS_ALERTA} dias do vencimento; o worker renova sozinho.`}
      />
      <Suspense
        fallback={<div className="h-64 animate-pulse rounded-2xl bg-(--color-superficie)" />}
      >
        <Tabela />
      </Suspense>
    </>
  );
}

async function Tabela() {
  const lista = await listarCertidoesClientes().catch((e: unknown) => {
    unstable_rethrow(e);
    return null;
  });
  const hoje = hojeRecife();
  const linhas = (lista ?? [])
    .map((c) => ({ ...c, estado: estadoCnd(c.cnd, hoje) }))
    // Pendências primeiro, depois quem nunca foi consultado, depois as regulares.
    .sort(
      (a, b) =>
        (a.estado ? GRAVIDADE.indexOf(a.estado) : 2.5) -
          (b.estado ? GRAVIDADE.indexOf(b.estado) : 2.5) || a.nome.localeCompare(b.nome),
    );

  return (
    <Cartao>
      {lista === null ? (
        <p className="py-6 text-center text-sm text-suave">
          Não foi possível carregar as certidões agora. Tente de novo em instantes.
        </p>
      ) : linhas.length === 0 ? (
        <p className="py-6 text-center text-sm text-suave">Nenhum cliente ativo.</p>
      ) : (
        <div className="-mx-5 overflow-x-auto sm:-mx-6">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-linha text-xs text-suave">
              <tr>
                <th scope="col" className="px-5 pb-3 font-medium sm:px-6">
                  Cliente
                </th>
                <th scope="col" className="pb-3 font-medium">
                  Situação
                </th>
                <th scope="col" className="pb-3 font-medium">
                  Validade
                </th>
                <th scope="col" className="pb-3 font-medium">
                  Consultada
                </th>
                <th scope="col" className="px-5 pb-3 text-right font-medium sm:px-6">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-grade">
              {linhas.map((c) => (
                <tr key={c.cnpj} className="align-middle">
                  <td className="px-5 py-3 sm:px-6">
                    <Link
                      href={`/clientes/${c.cnpj}`}
                      className="font-medium text-tinta hover:text-turquesa"
                    >
                      {c.nome}
                    </Link>
                    <p className="text-xs text-apagado">{documento(c.cnpj)}</p>
                  </td>
                  <td className="py-3">
                    {c.estado === null ? (
                      <span className="text-xs text-suave">Não consultada</span>
                    ) : c.cnd?.situacao !== "emitida" ? (
                      <SeloEstado
                        estado="irregular"
                        texto={TEXTO_NAO_EMITIDA[c.cnd?.situacao ?? ""] ?? "Não emitida"}
                      />
                    ) : (
                      <SeloEstado
                        estado={c.estado}
                        texto={
                          c.estado === "regular"
                            ? c.cnd.tipo === "positiva_efeito_negativa"
                              ? "Positiva c/ efeito de negativa"
                              : "Negativa"
                            : undefined
                        }
                      />
                    )}
                  </td>
                  <td className="py-3 tabular-nums">
                    {c.cnd?.validaAte ? (
                      <>
                        {data(c.cnd.validaAte)}
                        <p className="text-xs text-apagado">{prazo(hoje, c.cnd.validaAte)}</p>
                      </>
                    ) : (
                      <span className="text-apagado">—</span>
                    )}
                  </td>
                  <td className="py-3 text-xs text-suave">
                    {c.cnd ? new Date(c.cnd.consultadaEm).toLocaleDateString("pt-BR") : "—"}
                  </td>
                  <td className="px-5 py-3 sm:px-6">
                    <div className="flex items-center justify-end gap-2">
                      {c.cnd?.temPdf && (
                        <a
                          href={`/clientes/${c.cnpj}/cnd/${c.cnd.id}/pdf`}
                          className="rounded-full border border-linha px-3 py-1 text-xs font-medium text-tinta hover:border-turquesa hover:text-turquesa"
                        >
                          PDF
                        </a>
                      )}
                      <ConsultarCnd cnpj={c.cnpj} jaConsultada={c.cnd !== null} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Cartao>
  );
}
