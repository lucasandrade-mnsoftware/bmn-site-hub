import Link from "next/link";

import { GraficoNotas } from "@/components/grafico-notas";
import {
  IconeAlerta,
  IconeClientes,
  IconeNota,
  IconeRelogio,
  IconeSeta,
} from "@/components/icones";
import { AvisoExemplo, CabecalhoPagina, Cartao, Indicador, SeloEstado } from "@/components/ui";
import { listarCertidoes, listarClientes, listarNotas, obterOrigem } from "@/lib/dados";
import { data, dataHora, documento, mesLongo, reaisCompacto } from "@/lib/formatar";
import {
  DIAS_ALERTA,
  diasEntre,
  estadoCertidao,
  GRAVIDADE,
  piorEstado,
  prazo,
  totaisPorMes,
} from "@/lib/regras";

export default async function VisaoGeral() {
  const [origem, clientes, certidoes, notas] = await Promise.all([
    obterOrigem(),
    listarClientes(),
    listarCertidoes(),
    listarNotas(),
  ]);
  const hoje = origem.dataReferencia;

  const comEstado = certidoes.map((c) => ({ ...c, estado: estadoCertidao(c, hoje) }));
  const vencendo = comEstado.filter((c) => c.estado === "vencendo");
  const clientesComPendencia = clientes.filter((cli) =>
    comEstado.some(
      (c) => c.cnpj === cli.cnpj && (c.estado === "vencida" || c.estado === "irregular"),
    ),
  );

  const meses = totaisPorMes(notas);
  const mesAtual = meses.at(-1);

  // Pendências primeiro (vencidas/irregulares), depois o que vence antes.
  const atencao = comEstado
    .filter((c) => c.estado !== "regular")
    .sort(
      (a, b) =>
        GRAVIDADE.indexOf(a.estado) - GRAVIDADE.indexOf(b.estado) ||
        diasEntre(b.dataValidade, a.dataValidade),
    )
    .slice(0, 7);

  // Matriz cliente × esfera: o pior estado de cada esfera.
  const ESFERAS = ["Federal", "Estadual", "Municipal"] as const;

  return (
    <>
      <CabecalhoPagina
        titulo="Visão geral"
        descricao={`Situação fiscal dos clientes em ${data(hoje)} · sincronizado em ${dataHora(origem.ultimaSincronizacao)}`}
      />
      {origem.exemplo && <AvisoExemplo />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador
          rotulo="Clientes monitorados"
          valor={clientes.length}
          detalhe={`${certidoes.length} certidões acompanhadas`}
          icone={<IconeClientes className="size-5" />}
        />
        <Indicador
          rotulo={`Vencem em até ${DIAS_ALERTA} dias`}
          valor={vencendo.length}
          detalhe="certidões para renovar"
          icone={<IconeRelogio className="size-5" />}
          tom={vencendo.length > 0 ? "alerta" : "neutro"}
        />
        <Indicador
          rotulo="Clientes com pendência"
          valor={clientesComPendencia.length}
          detalhe="certidão vencida ou irregular"
          icone={<IconeAlerta className="size-5" />}
          tom={clientesComPendencia.length > 0 ? "critico" : "neutro"}
        />
        <Indicador
          rotulo={mesAtual ? `Notas em ${mesLongo(mesAtual.mes).split(" ")[0]}` : "Notas no mês"}
          valor={mesAtual?.quantidade ?? 0}
          detalhe={
            mesAtual
              ? `${reaisCompacto(mesAtual.entradas)} entradas · ${reaisCompacto(mesAtual.saidas)} saídas`
              : undefined
          }
          icone={<IconeNota className="size-5" />}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Cartao
          titulo="Notas fiscais por mês"
          descricao={`Valor das NF-e, NFC-e e CT-e não canceladas. O mês atual vai até ${data(hoje)}.`}
          className="xl:col-span-2"
        >
          <GraficoNotas meses={meses} />
        </Cartao>

        <Cartao
          titulo="Precisa de atenção"
          descricao="Certidões vencidas, irregulares ou perto de vencer"
          acao={
            <Link
              href="/certidoes"
              className="flex items-center gap-1 text-sm font-medium text-turquesa hover:text-marinho"
            >
              Todas <IconeSeta className="size-4" />
            </Link>
          }
        >
          {atencao.length === 0 ? (
            <p className="text-sm text-suave">Nenhuma certidão pede atenção agora.</p>
          ) : (
            <ul className="divide-y divide-grade">
              {atencao.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 py-3 first:pt-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-tinta">{c.clienteNome}</p>
                    <p className="truncate text-xs text-suave">{c.categoria}</p>
                    <p className="text-xs text-apagado">{prazo(hoje, c.dataValidade)}</p>
                  </div>
                  <SeloEstado estado={c.estado} />
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>

      <Cartao
        titulo="Certidões por cliente"
        descricao="Pior situação de cada esfera. Positiva com efeitos de negativa conta como regular."
        className="mt-6"
      >
        <div className="-mx-5 overflow-x-auto sm:-mx-6">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-linha text-xs text-suave">
              <tr>
                <th scope="col" className="px-5 pb-3 font-medium sm:px-6">
                  Cliente
                </th>
                {ESFERAS.map((e) => (
                  <th key={e} scope="col" className="px-3 pb-3 font-medium">
                    {e}
                  </th>
                ))}
                <th scope="col" className="px-5 pb-3 font-medium sm:px-6">
                  Geral
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-grade">
              {clientes.map((cli) => {
                const doCliente = comEstado.filter((c) => c.cnpj === cli.cnpj);
                return (
                  <tr key={cli.cnpj} className="hover:bg-papel/60">
                    <th scope="row" className="px-5 py-3 font-normal sm:px-6">
                      <p className="font-medium text-tinta">{cli.nome}</p>
                      <p className="text-xs text-apagado tabular-nums">{documento(cli.cnpj)}</p>
                    </th>
                    {ESFERAS.map((e) => {
                      const daEsfera = doCliente.filter((c) => c.esfera === e);
                      return (
                        <td key={e} className="px-3 py-3">
                          {daEsfera.length === 0 ? (
                            <span className="text-xs text-apagado">—</span>
                          ) : (
                            <SeloEstado estado={piorEstado(daEsfera.map((c) => c.estado))} />
                          )}
                        </td>
                      );
                    })}
                    <td className="px-5 py-3 sm:px-6">
                      <SeloEstado estado={piorEstado(doCliente.map((c) => c.estado))} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Cartao>
    </>
  );
}
