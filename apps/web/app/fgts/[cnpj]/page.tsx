import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { AcoesFgts } from "@/components/acoes-fgts";
import { SeloEmissaoFgts, SeloLinhaFgts } from "@/components/selos-fgts";
import { TelaSispar } from "@/components/tela-sispar";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { obterFgts } from "@/lib/dados";
import { dataLocal, documento, reais } from "@/lib/formatar";

export const metadata: Metadata = { title: "FGTS" };

type Props = PageProps<"/fgts/[cnpj]">;

const mesBr = (m: string) => m.split("-").reverse().join("/");
const dataBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const NOME_VIA = { PROCURACAO: "procuração", ECNPJ: "e-CNPJ da empresa" } as const;

export default function PaginaFgtsCliente({ params }: Props) {
  return (
    <>
      <Link
        href="/fgts"
        className="mb-4 inline-block text-sm font-medium text-turquesa hover:underline"
      >
        ← FGTS
      </Link>
      <Suspense
        fallback={<div className="h-96 animate-pulse rounded-2xl bg-(--color-superficie)" />}
      >
        <Conteudo params={params} />
      </Suspense>
    </>
  );
}

async function Conteudo({ params }: Pick<Props, "params">) {
  const { cnpj } = await params;
  const resultado = await obterFgts(cnpj).then(
    (d) => ({ d }),
    (erro: unknown) => {
      unstable_rethrow(erro);
      return { erro };
    },
  );
  if ("erro" in resultado) {
    if (resultado.erro instanceof Error && /404/.test(resultado.erro.message)) notFound();
    return (
      <Cartao>
        <p className="py-10 text-center text-sm text-critico">
          {resultado.erro instanceof ApiIndisponivel
            ? "O servidor do painel não respondeu. Tente de novo em instantes."
            : "Não foi possível carregar o FGTS deste cliente. Tente de novo em instantes."}
        </p>
      </Cartao>
    );
  }
  const { d } = resultado;
  const rodando = d.emissoes.find((e) => e.status === "rodando");
  const emAndamento = d.emissoes.some((e) => e.status === "na_fila" || e.status === "rodando");
  return (
    <>
      <CabecalhoPagina
        titulo={d.nome}
        descricao={
          <span className="tabular-nums">
            {documento(d.cnpj)} · FGTS Digital
            {d.temFuncionarios !== true && " · sem funcionários no cadastro"}
          </span>
        }
      />
      <Cartao className="mb-6" titulo="Emitir guias">
        <AcoesFgts
          cnpj={d.cnpj}
          emAndamento={emAndamento}
          emissaoAberta={
            d.emissoes.find((e) => e.status === "na_fila" || e.status === "rodando")?.id ?? null
          }
        />
        {/* Robô na tela do servidor: a pessoa passa pelo gov.br (CAPTCHA) e ele continua. */}
        {process.env.PGFN_TELA_URL && rodando && (
          <TelaSispar
            cancelarEm={`/painel-api/fgts/emissoes/${rodando.id}/cancelar`}
            url={process.env.PGFN_TELA_URL}
            titulo="FGTS Digital · guias"
            dica="Se o gov.br pedir o captcha, resolva; o robô entra, emite e salva sozinho. Fecha quando terminar."
          />
        )}
      </Cartao>

      {/* Lado a lado em telas largas: emissões à esquerda, guias para baixar à direita. */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="Emissões" descricao="Cada pedido e o que o robô encontrou.">
          {d.emissoes.length === 0 ? (
            <p className="py-6 text-center text-sm text-suave">Nenhuma emissão pedida ainda.</p>
          ) : (
            <ul className="divide-y divide-grade text-sm">
              {d.emissoes.map((e) => (
                <li key={e.id} className="py-3">
                  <div className="flex items-center gap-3">
                    <span className="w-16 font-medium">{mesBr(e.competencia)}</span>
                    <SeloEmissaoFgts status={e.status} />
                    <span className="ml-auto text-right text-xs text-apagado">
                      {dataLocal(e.pedidoEm)}
                      {e.pedidoPor ? ` · ${e.pedidoPor}` : ""}
                    </span>
                  </div>
                  {e.erro && <p className="mt-1 text-xs text-critico">{e.erro}</p>}
                  {e.linhas.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {e.linhas.map((l, i) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: linhas fixas do resultado
                        <li key={i} className="flex flex-wrap items-center gap-2 text-xs">
                          <SeloLinhaFgts status={l.status} />
                          {l.tipo && <span className="font-medium text-tinta">{l.tipo}</span>}
                          {l.vencimento && <span className="text-suave">vence {l.vencimento}</span>}
                          {l.valor !== null && (
                            <span className="tabular-nums">{reais(l.valor)}</span>
                          )}
                          {l.via && <span className="text-apagado">via {NOME_VIA[l.via]}</span>}
                          {l.detalhe && <span className="w-full text-suave">{l.detalhe}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
        <Cartao
          titulo="Guias para baixar"
          descricao="PDF guardado: baixar não roda o robô de novo."
        >
          {d.guias.length === 0 ? (
            <p className="py-6 text-center text-sm text-suave">Nenhuma guia emitida ainda.</p>
          ) : (
            <ul className="divide-y divide-grade text-sm">
              {d.guias.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <span className="w-16 font-medium">{mesBr(g.periodo)}</span>
                  <span className="text-xs text-suave">
                    vence {dataBr(g.vencimento)}
                    {g.total !== null ? ` · ${reais(g.total)}` : ""}
                  </span>
                  {g.temPdf ? (
                    <a
                      href={`/fgts/guias/${g.id}/pdf`}
                      className="ml-auto rounded-full bg-turquesa px-3 py-1 text-xs font-medium text-white hover:bg-oceano-claro"
                    >
                      Baixar PDF
                    </a>
                  ) : (
                    <span className="ml-auto text-xs text-apagado">sem PDF guardado</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>
    </>
  );
}
