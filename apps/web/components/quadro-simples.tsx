/**
 * Quadro do ano: clientes × meses, com o estado de cada mês do PGDAS-D.
 * Sem interação: renderizado no servidor.
 */
import { type EstadoMesSimples, estadoMesSimples } from "@zen/shared";
import Link from "next/link";

import { dataLocal, documento, mesCurto } from "@/lib/formatar";
import type { QuadroSimples } from "@/lib/tipos";
import { IconeAlerta, IconeProibido, IconeRelogio } from "./icones";
import { ESTADO_MES } from "./selo-mes-simples";
import { Indicador } from "./ui";

const MESES = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

export function QuadroSimplesAno({ quadro, hoje }: { quadro: QuadroSimples; hoje: string }) {
  const ano = quadro.ano;
  if (ano === null || quadro.clientes.length === 0) {
    return (
      <p className="px-6 py-10 text-center text-sm text-suave">
        Nenhum cliente consultado{ano ? ` em ${ano}` : ""}. Rode:{" "}
        <code className="rounded bg-papel px-1.5 py-0.5 text-xs">
          pnpm --filter @zen/ingest sync:simples --cnpj &lt;CNPJ&gt;
        </code>
      </p>
    );
  }

  const linhas = quadro.clientes.map((c) => {
    const porPeriodo = new Map(c.meses.map((m) => [m.periodo, m]));
    const estados = MESES.map((mm) => {
      const periodo = `${ano}-${mm}`;
      return { periodo, estado: estadoMesSimples(porPeriodo.get(periodo), periodo, hoje) };
    });
    return { cliente: c, estados };
  });

  const contar = (e: EstadoMesSimples) =>
    linhas.reduce((t, l) => t + l.estados.filter((x) => x.estado === e).length, 0);
  const clientesCom = (e: EstadoMesSimples) =>
    linhas.filter((l) => l.estados.some((x) => x.estado === e)).length;

  const ultimaConsulta =
    quadro.clientes
      .map((c) => c.sincronizadoEm)
      .sort()
      .at(-1) ?? "";

  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Indicador
          rotulo="Meses atrasados"
          valor={contar("atrasada")}
          detalhe={`em ${clientesCom("atrasada")} cliente(s), prazo do dia 20 vencido`}
          icone={<IconeAlerta className="size-5" />}
          tom={contar("atrasada") > 0 ? "critico" : "neutro"}
        />
        <Indicador
          rotulo="Em malha"
          valor={contar("malha")}
          detalhe={`em ${clientesCom("malha")} cliente(s)`}
          icone={<IconeProibido className="size-5" />}
          tom={contar("malha") > 0 ? "critico" : "neutro"}
        />
        <Indicador
          rotulo="Declarados sem DAS pago"
          valor={contar("sem-pagamento")}
          detalhe={`em ${clientesCom("sem-pagamento")} cliente(s)`}
          icone={<IconeRelogio className="size-5" />}
          tom={contar("sem-pagamento") > 0 ? "alerta" : "neutro"}
        />
      </div>

      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full min-w-[960px] text-left text-sm">
          <caption className="sr-only">Situação do PGDAS-D por cliente e mês de {ano}</caption>
          <thead className="border-b border-linha text-xs text-suave">
            <tr>
              <th scope="col" className="px-5 pb-3 font-medium sm:px-6">
                Cliente
              </th>
              {MESES.map((mm) => (
                <th key={mm} scope="col" className="px-1 pb-3 text-center font-medium">
                  {mesCurto(`${ano}-${mm}`).slice(0, 3)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-grade">
            {linhas.map(({ cliente: c, estados }) => (
              <tr key={c.cliente} className="hover:bg-papel/60">
                <th scope="row" className="max-w-72 px-5 py-2.5 font-normal sm:px-6">
                  <Link
                    href={`/simples/${c.cliente}?ano=${ano}`}
                    className="block truncate font-medium text-tinta hover:text-turquesa hover:underline"
                  >
                    {c.clienteNome ?? documento(c.cliente)}
                  </Link>
                  {c.clienteNome && (
                    <span className="text-xs text-apagado tabular-nums">
                      {documento(c.cliente)}
                    </span>
                  )}
                </th>
                {estados.map(({ periodo, estado }) => {
                  const s = ESTADO_MES[estado];
                  return (
                    <td key={periodo} className="px-1 py-2.5 text-center">
                      <span
                        role="img"
                        aria-label={`${mesCurto(periodo)}: ${s.rotulo}`}
                        title={`${mesCurto(periodo)}: ${s.rotulo}`}
                        className={`inline-grid size-7 place-items-center rounded-full ${s.fundo}`}
                      >
                        {s.icone ?? <span className="text-apagado">·</span>}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-suave">
        {(Object.keys(ESTADO_MES) as EstadoMesSimples[]).map((e) => (
          <li key={e} className="flex items-center gap-1.5">
            <span
              className={`inline-grid size-5 place-items-center rounded-full ${ESTADO_MES[e].fundo}`}
            >
              {ESTADO_MES[e].icone ?? <span className="text-apagado">·</span>}
            </span>
            {ESTADO_MES[e].rotulo}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-apagado">
        “Sem DAS pago” inclui mês declarado sem imposto devido (não gera DAS). Prazo considerado:
        dia 20 do mês seguinte (ou o próximo dia útil, com feriados nacionais). Última consulta em{" "}
        {dataLocal(ultimaConsulta)}.
      </p>
    </>
  );
}
