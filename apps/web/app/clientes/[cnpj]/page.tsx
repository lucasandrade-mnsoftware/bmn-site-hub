import { LIMITE_SIMPLES, NOME_REGIME, SUBLIMITE_SIMPLES } from "@zen/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AlternarGrafico } from "@/components/alternar-grafico";
import { SincronizacaoAuto } from "@/components/sincronizacao-auto";
import {
  cndFederalCliente,
  faturamentoSimples,
  listarCertificados,
  obterCliente,
  obterDctfweb,
  obterMei,
  parcelamentosDoCliente,
  simplesDoCliente,
  sincronizacaoCliente,
} from "@/lib/dados";
import { data, documento, hojeRecife, reaisCompacto } from "@/lib/formatar";
import {
  contarEstados,
  type DadosPainel,
  type EstadoProcesso,
  type Processo,
  processosDoCliente,
  proximosVencimentos,
  type Vencimento,
} from "@/lib/painel-cliente";
import type { FaturamentoNotas, SincronizacaoCliente } from "@/lib/tipos";

export const metadata: Metadata = { title: "Painel do cliente" };

type Props = PageProps<"/clientes/[cnpj]">;

// Paleta do painel escuro (BMN): fundo marinho, acento turquesa, estados semânticos.
const COR: Record<EstadoProcesso, string> = {
  em_dia: "#2fbf8f",
  pendente: "#e3b341",
  atencao: "#e5534b",
  sem_dados: "#4f6b7d",
};
const ROTULO: Record<EstadoProcesso, string> = {
  em_dia: "Em dia",
  pendente: "Pendente",
  atencao: "Atenção",
  sem_dados: "Sem dados",
};
const DICA: Record<EstadoProcesso, string> = {
  em_dia: "Tudo certo no período.",
  pendente: "Dentro do prazo ou aguardando.",
  atencao: "Vencido, sem declaração ou com débito.",
  sem_dados: "Ainda não consultado.",
};

const cartao = "min-w-0 rounded-2xl bg-(--p-cartao) ring-1 ring-(--p-borda)";

export default function PaginaPainelCliente({ params, searchParams }: Props) {
  return (
    <>
      <Suspense
        fallback={
          <div className="painel-cliente h-[36rem] animate-pulse rounded-3xl bg-(--p-fundo)" />
        }
      >
        <Carregar params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Carregar({ params, searchParams }: Props) {
  const { cnpj } = await params;
  // Vindo do cadastro com falha no certificado: a mensagem fica nas opções.
  const falha = (await searchParams).certificado;
  if (typeof falha === "string") {
    redirect(`/clientes/${cnpj}/opcoes?certificado=${encodeURIComponent(falha)}`);
  }
  // A data de hoje muda a cada dia: a página é sempre dinâmica.
  await connection();
  const hoje = hojeRecife();
  const ano = Number(hoje.slice(0, 4));
  // Uma falha num bloco não derruba o painel: cada um cai para "sem dados".
  const opcional = <T,>(p: Promise<T>) =>
    p.catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    });
  const cliente = await obterCliente(cnpj).catch((e: unknown) => {
    unstable_rethrow(e);
    return undefined;
  });
  if (cliente === null) notFound();
  if (cliente === undefined) {
    return (
      <div className="painel-cliente rounded-3xl bg-(--p-fundo) px-6 py-16 text-center text-sm text-(--p-suave)">
        Não foi possível carregar o cliente agora. Tente de novo em instantes.
      </div>
    );
  }
  const [simplesAtual, simplesAnterior, mei, dctfweb, parcelamentos, cnd, certificados, fat, sinc] =
    await Promise.all([
      opcional(simplesDoCliente(cnpj, ano)),
      opcional(simplesDoCliente(cnpj, ano - 1)),
      cliente.regimeTributario === "mei" ? opcional(obterMei(cnpj)) : null,
      opcional(obterDctfweb(cnpj)),
      opcional(parcelamentosDoCliente(cnpj)),
      opcional(cndFederalCliente(cnpj)),
      opcional(listarCertificados(cnpj)),
      opcional(faturamentoSimples(cnpj, hoje.slice(0, 7))),
      opcional(sincronizacaoCliente(cnpj)),
    ]);
  const dados: DadosPainel = {
    cliente,
    simples: [simplesAtual, simplesAnterior].filter((s): s is NonNullable<typeof s> => s !== null),
    mei,
    dctfweb,
    parcelamentos,
    cnd,
    certificados: certificados ?? [],
  };
  // simplesDoCliente devolve o ano pedido; descarta repetido se a API cair no mesmo ano.
  dados.simples = dados.simples.filter((s, i, l) => l.findIndex((x) => x.ano === s.ano) === i);
  return <Painel dados={dados} faturamento={fat} hoje={hoje} sincronizacao={sinc} />;
}

function Painel({
  dados,
  faturamento,
  hoje,
  sincronizacao,
}: {
  dados: DadosPainel;
  faturamento: FaturamentoNotas | null;
  hoje: string;
  sincronizacao: SincronizacaoCliente | null;
}) {
  const { cliente } = dados;
  const processos = processosDoCliente(dados, hoje);
  const contagem = contarEstados(processos);
  const vencimentos = proximosVencimentos(dados, hoje);

  return (
    <div className="painel-cliente rounded-3xl bg-(--p-fundo) p-4 text-(--p-texto) sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/clientes" className="text-sm font-medium text-(--p-acento) hover:underline">
            ← Clientes
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            {cliente.nome}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-(--p-suave)">
            <span className="tabular-nums">{documento(cliente.cnpj)}</span>
            {cliente.regimeTributario && (
              <Chip destaque>{NOME_REGIME[cliente.regimeTributario]}</Chip>
            )}
            {!cliente.ativo && <Chip>Inativo</Chip>}
            {cliente.temFuncionarios === true && <Chip>Com funcionários</Chip>}
            {cliente.cidade && (
              <Chip>
                {cliente.cidade}
                {cliente.estado ? ` / ${cliente.estado}` : ""}
              </Chip>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          <SincronizacaoAuto cnpj={cliente.cnpj} sincronizacao={sincronizacao} />
          <Link
            href={`/clientes/${cliente.cnpj}/opcoes`}
            className="flex items-center gap-2 rounded-full bg-[#139a9e] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#17b3b7]"
          >
            <IconeEngrenagem />
            Opções do cliente
          </Link>
        </div>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[2fr_1fr]">
        <section className={`${cartao} grid gap-6 p-5 sm:p-6 lg:grid-cols-[13rem_minmax(0,1fr)]`}>
          <div>
            <h2 className="text-base font-semibold">Situação do cliente</h2>
            <p className="text-xs text-(--p-apagado)">Processos em que ele se enquadra</p>
            <Rosca contagem={contagem} total={processos.length} />
            <ul className="mt-4 divide-y divide-(--p-borda)">
              {(Object.keys(ROTULO) as EstadoProcesso[]).map((e) => (
                <li key={e} className="flex items-center gap-3 py-2.5" title={DICA[e]}>
                  <span className="h-6 w-1 rounded-full" style={{ background: COR[e] }} />
                  <span className="flex-1 text-sm font-medium">{ROTULO[e]}</span>
                  <span className="text-sm font-semibold tabular-nums">{contagem[e]}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Por processo</h2>
            <p className="text-xs text-(--p-apagado)">Barras: últimos 12 meses ou itens ativos</p>
            <ul className="mt-4 space-y-3">
              {processos.map((p) => (
                <LinhaProcesso key={p.chave} p={p} />
              ))}
            </ul>
          </div>
        </section>

        <section className={`${cartao} p-5 sm:p-6`}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold">Próximos vencimentos</h2>
            <span className="text-xs text-(--p-apagado)">hoje, {data(hoje)}</span>
          </div>
          {vencimentos.length === 0 ? (
            <p className="mt-6 text-sm text-(--p-suave)">
              Nenhum prazo acompanhado para este cliente.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {vencimentos.map((v) => (
                <CartaoVencimento key={`${v.titulo}-${v.data}`} v={v} hoje={hoje} />
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[2fr_1fr]">
        <section className={`${cartao} p-5 sm:p-6`}>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Faturamento pelas notas</h2>
              <p className="text-xs text-(--p-apagado)">
                Notas de saída não canceladas (NF-e, NFC-e e NFS-e prestadas), 12 meses
              </p>
            </div>
            {faturamento && (
              <span className="text-sm text-(--p-suave)">
                12 meses:{" "}
                <strong className="text-(--p-texto) tabular-nums">
                  {reaisCompacto(faturamento.meses.reduce((t, m) => t + m.total, 0))}
                </strong>
              </span>
            )}
          </div>
          <AlternarGrafico
            faturamento={<GraficoFaturamento faturamento={faturamento} />}
            recolhimento={<GraficoFaturamento faturamento={faturamento} recolhimento />}
          />
        </section>

        <Enquadramento dados={dados} faturamento={faturamento} hoje={hoje} />
      </div>
    </div>
  );
}

function Chip({ children, destaque }: { children: React.ReactNode; destaque?: boolean }) {
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${destaque ? "bg-(--p-acento-suave) text-(--p-acento)" : "bg-(--p-trilho) text-(--p-suave)"}`}
    >
      {children}
    </span>
  );
}

/** Rosca com a quantidade de processos por estado. */
function Rosca({ contagem, total }: { contagem: Record<EstadoProcesso, number>; total: number }) {
  const r = 52;
  const circ = 2 * Math.PI * r;
  let acumulado = 0;
  const fatias = (Object.keys(COR) as EstadoProcesso[])
    .filter((e) => contagem[e] > 0)
    .map((e) => {
      const fracao = contagem[e] / Math.max(total, 1);
      const fatia = { e, inicio: acumulado, tamanho: fracao * circ };
      acumulado += fatia.tamanho;
      return fatia;
    });
  return (
    <div className="relative mx-auto mt-4 size-44">
      <svg viewBox="0 0 140 140" className="size-full -rotate-90" role="img" aria-label="Situação">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--p-trilho)" strokeWidth="20" />
        {fatias.map((f) => (
          <circle
            key={f.e}
            cx="70"
            cy="70"
            r={r}
            fill="none"
            stroke={COR[f.e]}
            strokeWidth="20"
            strokeDasharray={`${Math.max(f.tamanho - 2, 0)} ${circ}`}
            strokeDashoffset={-f.inicio}
          />
        ))}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="text-3xl font-semibold tabular-nums">{total}</span>
        <span className="text-xs text-(--p-suave)">processos</span>
      </div>
    </div>
  );
}

function LinhaProcesso({ p }: { p: Processo }) {
  const n = p.segmentos.ok + p.segmentos.pendente + p.segmentos.atencao;
  return (
    <li className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[11.5rem_minmax(0,1fr)]">
      <Link
        href={p.href}
        className="group flex items-center justify-between rounded-lg bg-(--p-botao) px-3.5 py-2.5 ring-1 ring-(--p-borda) transition-colors hover:bg-(--p-botao-hover)"
      >
        <span className="flex min-w-0 items-center gap-2 truncate text-sm font-semibold">
          <span className="size-2 rounded-full" style={{ background: COR[p.estado] }} />
          {p.nome}
        </span>
        <span className="text-(--p-apagado) transition-transform group-hover:translate-x-0.5">
          ›
        </span>
      </Link>
      <div className="min-w-0">
        {n > 0 ? (
          <div
            className="flex h-7 overflow-hidden rounded-md"
            title={`${p.segmentos.ok} em dia · ${p.segmentos.pendente} pendente(s) · ${p.segmentos.atencao} em atenção (${p.unidade})`}
          >
            {(["ok", "pendente", "atencao"] as const).map((k) =>
              p.segmentos[k] > 0 ? (
                <span
                  key={k}
                  style={{
                    flexGrow: p.segmentos[k],
                    background: COR[k === "ok" ? "em_dia" : k],
                  }}
                />
              ) : null,
            )}
          </div>
        ) : (
          <div className="h-7 rounded-md border border-dashed border-(--p-borda-forte)" />
        )}
        <p className="mt-1 truncate text-xs text-(--p-suave)">{p.resumo}</p>
      </div>
    </li>
  );
}

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

function CartaoVencimento({ v, hoje }: { v: Vencimento; hoje: string }) {
  const dias = Math.round((Date.parse(v.data) - Date.parse(hoje)) / 86_400_000);
  const quando =
    dias === 0 ? "vence hoje" : dias > 0 ? `em ${dias} dia(s)` : `venceu há ${-dias} dia(s)`;
  const cor = COR[v.estado];
  // Texto na cor do estado, puxado para a cor do texto do tema (legível no claro e no escuro).
  const corTexto = `color-mix(in srgb, ${cor} 70%, var(--p-texto))`;
  return (
    <li>
      <Link
        href={v.href}
        className="flex items-center gap-4 rounded-xl bg-(--p-sutil) p-3 ring-1 transition-colors hover:bg-(--p-botao-hover)"
        style={{ ["--tw-ring-color" as string]: `${cor}55` }}
      >
        <span
          className="grid w-14 shrink-0 place-items-center rounded-lg py-1.5 ring-1"
          style={{ ["--tw-ring-color" as string]: `${cor}99`, color: corTexto }}
        >
          <span className="text-xl font-bold leading-none tabular-nums">{v.data.slice(8, 10)}</span>
          <span className="text-[0.65rem] font-semibold tracking-wider">
            {MESES[Number(v.data.slice(5, 7)) - 1]}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{v.titulo}</span>
          <span className="block text-xs text-(--p-suave)">{v.detalhe}</span>
        </span>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-[0.7rem] font-semibold"
          style={{ background: `${cor}26`, color: corTexto }}
        >
          {quando}
        </span>
      </Link>
    </li>
  );
}

/** Barras empilhadas por mês: NF-e, NFC-e e NFS-e prestadas. */
function GraficoFaturamento({
  faturamento,
  recolhimento = false,
}: {
  faturamento: FaturamentoNotas | null;
  /** Mostra o DAS pago (PAGTOWEB) no lugar das notas: uma série só, no campo `nfse`. */
  recolhimento?: boolean;
}) {
  const pago = new Map((faturamento?.recolhimento ?? []).map((r) => [r.mes, r.valor]));
  const meses = (faturamento?.meses ?? []).map((m) =>
    recolhimento
      ? { ...m, nfe: 0, nfce: 0, nfse: pago.get(m.mes) ?? 0, total: pago.get(m.mes) ?? 0 }
      : m,
  );
  const maior = Math.max(0, ...meses.map((m) => m.total));
  if (!faturamento || maior === 0) {
    return (
      <p className="mt-10 mb-6 text-center text-sm text-(--p-suave)">
        {recolhimento
          ? "Nenhum DAS pago nos últimos 12 meses (vem da consulta de pagamentos na sincronização)."
          : "Nenhuma nota de saída nos últimos 12 meses."}
      </p>
    );
  }
  const series = recolhimento
    ? [{ k: "nfse" as const, nome: "DAS pago", cor: "#2fbf8f" }]
    : [
        { k: "nfse" as const, nome: "NFS-e", cor: "#3fd0c9" },
        { k: "nfe" as const, nome: "NF-e", cor: "#4f8fe0" },
        { k: "nfce" as const, nome: "NFC-e", cor: "#a58bf0" },
      ];
  return (
    <div className="mt-5">
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-(--p-suave)">
        {series.map((s) => (
          <span key={s.k} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: s.cor }} />
            {s.nome}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto">
        <div className="mt-6 flex h-64 min-w-[36rem] items-end gap-2 border-b border-(--p-borda)">
          {meses.map((m) => (
            <div
              key={m.mes}
              className="group relative flex h-full flex-1 flex-col justify-end"
              title={`${m.mes.split("-").reverse().join("/")}: ${reaisCompacto(m.total)}${recolhimento ? " de DAS pago" : ` em ${m.quantidade} nota(s)`}`}
            >
              {series.map((s) =>
                m[s.k] > 0 ? (
                  <span
                    key={s.k}
                    className="w-full first:rounded-t-sm"
                    style={{ height: `${(m[s.k] / maior) * 100}%`, background: s.cor }}
                  />
                ) : null,
              )}
            </div>
          ))}
        </div>
        <div className="flex min-w-[36rem] gap-2 pt-2">
          {meses.map((m) => (
            <span key={m.mes} className="flex-1 text-center text-[0.7rem] text-(--p-apagado)">
              {MESES[Number(m.mes.slice(5, 7)) - 1]}/{m.mes.slice(2, 4)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Enquadramento: regime, limite de faturamento do ano e dados do cadastro. */
function Enquadramento({
  dados,
  faturamento,
  hoje,
}: {
  dados: DadosPainel;
  faturamento: FaturamentoNotas | null;
  hoje: string;
}) {
  const c = dados.cliente;
  const regime = c.regimeTributario;
  const limite = regime === "mei" ? 81_000 : regime === "simples" ? LIMITE_SIMPLES : null;
  const acumulado = faturamento?.acumuladoAno ?? 0;
  const uso = limite ? Math.min(acumulado / limite, 1) : 0;
  const corUso = uso >= 1 ? COR.atencao : uso >= 0.8 ? COR.pendente : COR.em_dia;
  const linhas: [string, string][] = [
    ["Regime", regime ? NOME_REGIME[regime] : "Não informado"],
    ["Situação na Receita", c.situacaoCadastral ?? "—"],
    ["Abertura", c.dataAbertura ? data(c.dataAbertura) : "—"],
    ["CNAE principal", c.cnae ? `${c.cnae}${c.cnaeDescricao ? ` · ${c.cnaeDescricao}` : ""}` : "—"],
    [
      "Funcionários",
      c.temFuncionarios === true ? "Sim" : c.temFuncionarios === false ? "Não" : "Não informado",
    ],
    [
      "ICMS / ISS",
      `${c.contribuinteIcms === true ? "ICMS" : "—"} · ${c.contribuinteIss === true ? "ISS" : "—"}`,
    ],
  ];
  return (
    <section className={`${cartao} p-5 sm:p-6`}>
      <h2 className="text-base font-semibold">Enquadramento</h2>
      {limite ? (
        <div className="mt-4">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-(--p-suave)">Faturamento {hoje.slice(0, 4)} pelas notas</span>
            <strong className="tabular-nums">{reaisCompacto(acumulado)}</strong>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-(--p-trilho)">
            <div
              className="h-full rounded-full"
              style={{ width: `${uso * 100}%`, background: corUso }}
            />
          </div>
          <p className="mt-1.5 text-xs text-(--p-apagado)">
            {Math.round(uso * 100)}% do limite {regime === "mei" ? "do MEI" : "do Simples"} (
            {reaisCompacto(limite)}
            {regime === "simples"
              ? `; sublimite de ICMS/ISS ${reaisCompacto(SUBLIMITE_SIMPLES)}`
              : ""}
            ). Estimativa pelas notas, não substitui a receita declarada.
          </p>
        </div>
      ) : null}
      <dl className="mt-4 divide-y divide-(--p-borda) text-sm">
        {linhas.map(([rotulo, valor]) => (
          <div key={rotulo} className="flex items-start justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-(--p-suave)">{rotulo}</dt>
            <dd className="min-w-0 text-right text-(--p-texto)">{valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function IconeEngrenagem() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
      <title>Opções</title>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}
