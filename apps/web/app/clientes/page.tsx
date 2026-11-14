import type { Metadata } from "next";

import { AvisoExemplo, CabecalhoPagina, Etiqueta, SeloEstado } from "@/components/ui";
import { listarCertidoes, listarClientes, listarNotas, obterOrigem } from "@/lib/dados";
import { documento, mesLongo, reais } from "@/lib/formatar";
import { estadoCertidao, piorEstado } from "@/lib/regras";

export const metadata: Metadata = { title: "Clientes" };

export default async function PaginaClientes() {
  const [origem, clientes, certidoes, notas] = await Promise.all([
    obterOrigem(),
    listarClientes(),
    listarCertidoes(),
    listarNotas(),
  ]);
  const hoje = origem.dataReferencia;
  const mesAtual = hoje.slice(0, 7);

  return (
    <>
      <CabecalhoPagina
        titulo="Clientes"
        descricao={`${clientes.length} empresas acompanhadas. Movimento de ${mesLongo(mesAtual)}.`}
      />
      {origem.exemplo && <AvisoExemplo />}

      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {clientes.map((cli) => {
          const estados = certidoes
            .filter((c) => c.cnpj === cli.cnpj)
            .map((c) => estadoCertidao(c, hoje));
          const emDia = estados.filter((e) => e === "regular").length;
          const doMes = notas.filter(
            (n) => n.cliente === cli.cnpj && n.dataEmissao.startsWith(mesAtual) && !n.cancelada,
          );
          const total = (mov: "entrada" | "saida") =>
            doMes.filter((n) => n.movimento === mov).reduce((s, n) => s + n.valor, 0);

          return (
            <li
              key={cli.cnpj}
              className="flex flex-col rounded-2xl border border-linha bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold text-tinta">{cli.nome}</h2>
                  <p className="text-xs text-apagado tabular-nums">{documento(cli.cnpj)}</p>
                </div>
                <SeloEstado estado={piorEstado(estados)} />
              </div>

              <p className="mt-2 text-sm text-suave">
                {[cli.cidade, cli.estado].filter(Boolean).join(" / ") || "—"}
              </p>
              <p className="mt-3 flex flex-wrap gap-1.5">
                {cli.grupos.map((g) => (
                  <Etiqueta key={g}>{g}</Etiqueta>
                ))}
              </p>

              <dl className="mt-5 grid grid-cols-3 gap-2 border-t border-grade pt-4 text-sm">
                <div>
                  <dt className="text-xs text-suave">Certidões em dia</dt>
                  <dd className="mt-0.5 font-semibold text-tinta tabular-nums">
                    {emDia} de {estados.length}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-suave">Entradas</dt>
                  <dd className="mt-0.5 font-semibold text-tinta tabular-nums">
                    {reais(total("entrada"))}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-suave">Saídas</dt>
                  <dd className="mt-0.5 font-semibold text-tinta tabular-nums">
                    {reais(total("saida"))}
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
    </>
  );
}
