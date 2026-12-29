"use client";

import {
  type EmissaoPgfn,
  formatarReais,
  type NaturezaPgfn,
  NOME_NATUREZA_PGFN,
  type ParcelamentoPgfn,
} from "@zen/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { documento } from "@/lib/formatar";
import { ExportarCsv } from "./exportar-csv";
import { COR_ESTADO } from "./monitor-ui";
import { TelaSispar } from "./tela-sispar";

export const campo =
  "rounded-lg border border-linha bg-(--color-superficie) px-3 py-1.5 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";
export const botao =
  "rounded-lg bg-turquesa px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-oceano-claro disabled:opacity-60";
export const botaoContorno =
  "rounded-lg px-3.5 py-2 text-sm font-medium text-tinta ring-1 ring-linha transition-colors hover:bg-papel";
const icone =
  "inline-grid size-8 place-items-center rounded-md text-suave ring-1 ring-linha transition-colors hover:text-turquesa disabled:opacity-40";

export const mesAtual = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
export const mesBr = (m: string) => m.split("-").reverse().join("/");

export async function postar(
  caminho: string,
  corpo?: unknown,
  aoResponder?: (dados: unknown) => void,
): Promise<string | null> {
  try {
    const r = await fetch(`/painel-api/${caminho}`, {
      method: "POST",
      headers: corpo ? { "Content-Type": "application/json" } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    if (r.ok) {
      aoResponder?.(await r.json().catch(() => null));
      return null;
    }
    const d = (await r.json().catch(() => null)) as { erro?: string } | null;
    return d?.erro ?? `Não foi possível (HTTP ${r.status}).`;
  } catch {
    return "Sem conexão com o painel.";
  }
}

/** Situação mostrada na tabela: a do SISPAR, ou o andamento do pedido. */
type Situacao = "em_dia" | "pendencias" | "processando" | "erro" | "sem_consulta";

const SITUACAO: Record<Situacao, { texto: string; cor: string }> = {
  em_dia: { texto: "Em dia", cor: COR_ESTADO.em_dia },
  pendencias: { texto: "Em atraso", cor: COR_ESTADO.atencao },
  processando: { texto: "Processando", cor: "#139a9e" },
  erro: { texto: "Erro", cor: COR_ESTADO.atencao },
  sem_consulta: { texto: "Sem consulta", cor: COR_ESTADO.sem_dados },
};

function situacaoDe(e: EmissaoPgfn | null): Situacao {
  if (!e) return "sem_consulta";
  if (e.status === "na_fila" || e.status === "rodando") return "processando";
  if (e.situacao === "com_pendencias") return "pendencias";
  // Sem pendência é "Em dia", com a guia do mês paga ou a pagar.
  if (e.situacao === "mes_pago" || e.situacao === "mes_a_pagar") return "em_dia";
  if (e.status === "falhou") return "erro";
  return "sem_consulta";
}

export function ParcelamentosPgfn({
  parcelamentos,
  clientes,
  telaUrl,
}: {
  parcelamentos: ParcelamentoPgfn[];
  clientes: { cnpj: string; nome: string }[];
  /** noVNC da tela do robô no servidor; null = robô local (janela no computador do worker). */
  telaUrl: string | null;
}) {
  const router = useRouter();
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);
  const [competencia, setCompetencia] = useState(mesAtual);
  /** Também as parcelas em atraso (cada uma vira outra guia). */
  const [pendentes, setPendentes] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Situacao | null>(null);
  const [novo, setNovo] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const emAndamento = parcelamentos.some((p) => situacaoDe(p.ultimaEmissao) === "processando");
  useEffect(() => {
    if (!emAndamento) return;
    const t = setInterval(() => router.refresh(), 5_000);
    return () => clearInterval(t);
  }, [emAndamento, router]);

  const avisar = (erro: string | null, ok: string) => {
    setMensagem(erro ? { ok: false, texto: erro } : { ok: true, texto: ok });
    if (!erro) router.refresh();
  };

  const contagem = useMemo(() => {
    const c: Record<Situacao, number> = {
      em_dia: 0,
      pendencias: 0,
      processando: 0,
      erro: 0,
      sem_consulta: 0,
    };
    for (const p of parcelamentos) c[situacaoDe(p.ultimaEmissao)]++;
    return c;
  }, [parcelamentos]);
  const comGuia = parcelamentos.filter((p) => p.ultimaEmissao?.arquivo);
  const enviados = comGuia.filter((p) => p.ultimaEmissao?.enviadaCliente).length;

  const termo = busca.trim().toLowerCase();
  const digitos = termo.replace(/\D/g, "");
  const visiveis = parcelamentos.filter(
    (p) =>
      (filtro === null || situacaoDe(p.ultimaEmissao) === filtro) &&
      (termo === "" ||
        p.clienteNome.toLowerCase().includes(termo) ||
        p.numero.toLowerCase().includes(termo) ||
        (digitos.length > 0 && p.cliente.includes(digitos))),
  );

  async function gerarTodas() {
    if (
      !confirm(
        `Gerar e enviar as guias de ${mesBr(competencia)} de todos os parcelamentos? As que faltam abrem uma janela do SISPAR por vez (captcha em cada uma); as já geradas e não enviadas só são enviadas; as já pagas são puladas.`,
      )
    )
      return;
    setOcupado(true);
    let r = { gerar: 0, enviar: 0, pulados: 0 };
    const erro = await postar("pgfn/emitir-mes", { competencia, pendentes }, (d) => {
      r = d as typeof r;
    });
    setOcupado(false);
    avisar(
      erro,
      r.gerar + r.enviar === 0
        ? `Nada a fazer em ${mesBr(competencia)}: tudo enviado, pago ou na fila.`
        : `${r.gerar} a gerar e ${r.enviar} só a enviar${r.pulados ? ` (${r.pulados} pulados)` : ""}. Marque o captcha em cada janela.`,
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-suave">Parcelamentos - PGFN</p>
          <h2 className="text-lg font-semibold text-tinta">Clientes monitorados</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            className={campo}
            value={competencia}
            onChange={(ev) => setCompetencia(ev.target.value)}
            aria-label="Mês das guias"
          />
          <select
            className={campo}
            value={pendentes ? "todas" : "mes"}
            onChange={(ev) => setPendentes(ev.target.value === "todas")}
            aria-label="Quais guias"
          >
            <option value="mes">Só a guia do mês</option>
            <option value="todas">Mês + pendentes</option>
          </select>
          <button type="button" className={botaoContorno} onClick={() => setNovo(!novo)}>
            {novo ? "Fechar" : "+ Adicionar parcelamento"}
          </button>
          <button
            type="button"
            className={botao}
            onClick={gerarTodas}
            disabled={ocupado || !competencia || parcelamentos.length === 0}
          >
            {ocupado ? "Enviando…" : "Gerar e enviar guias"}
          </button>
        </div>
      </div>

      {novo && (
        <div className="rounded-xl p-3 ring-1 ring-linha">
          <NovoParcelamento
            clientes={clientes}
            aoCriar={(erro) => {
              avisar(erro, "Parcelamento cadastrado.");
              if (!erro) setNovo(false);
            }}
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Indicador
          rotulo="Total"
          valor={parcelamentos.length}
          ativo={filtro === null}
          onClick={() => setFiltro(null)}
        />
        {(["em_dia", "pendencias", "processando"] as const).map((k) => (
          <Indicador
            key={k}
            rotulo={SITUACAO[k].texto}
            valor={contagem[k]}
            cor={SITUACAO[k].cor}
            ativo={filtro === k}
            onClick={() => setFiltro(filtro === k ? null : k)}
          />
        ))}
        <div className="flex flex-col justify-center rounded-xl px-3 py-2 text-xs text-suave ring-1 ring-linha">
          <span>
            Enviados:{" "}
            <b className="text-tinta tabular-nums">
              {enviados}/{comGuia.length}
            </b>
          </span>
          <span>
            Mês: <b className="text-tinta">{mesBr(competencia)}</b>
          </span>
        </div>
      </div>

      {mensagem && (
        <p role="status" className={`text-xs ${mensagem.ok ? "text-ok" : "text-critico"}`}>
          {mensagem.texto}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Filtre por nome, CNPJ ou nº do parcelamento"
          className="w-full max-w-md rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta placeholder:text-apagado focus:border-turquesa focus:outline-none"
        />
        <ExportarCsv
          arquivo="parcelamentos-pgfn"
          cabecalho={[
            "Cliente",
            "CNPJ",
            "Número",
            "Natureza",
            "Situação",
            "Em atraso",
            "Parcelas restantes",
            "Valor da prestação",
            "Falta pagar",
          ]}
          linhas={visiveis.map((p) => [
            p.clienteNome,
            documento(p.cliente),
            p.numero,
            NOME_NATUREZA_PGFN[p.natureza],
            SITUACAO[situacaoDe(p.ultimaEmissao)].texto,
            p.ultimaEmissao?.pendencias.length,
            p.restantes?.parcelas,
            p.restantes?.valorPrestacao,
            p.restantes?.valorPrestacao != null
              ? p.restantes.valorPrestacao * p.restantes.parcelas
              : null,
          ])}
        />
      </div>

      {parcelamentos.length === 0 ? (
        <p className="py-8 text-center text-xs text-suave">
          Nenhum parcelamento cadastrado. Use “Adicionar parcelamento”.
        </p>
      ) : (
        <div className="-mx-5 overflow-x-auto sm:-mx-6">
          <table className="w-full min-w-[46rem] text-left text-[0.8125rem]">
            <thead className="border-b border-linha text-xs text-suave">
              <tr>
                <th className="px-5 py-2 font-medium sm:px-6">Situação</th>
                <th className="px-3 py-2 font-medium">Cliente</th>
                <th className="px-3 py-2 font-medium">Parcelamento</th>
                <th className="px-3 py-2 text-right font-medium">Falta</th>
                <th className="px-3 py-2 font-medium">Última guia</th>
                <th className="px-3 py-2 text-center font-medium">Paga</th>
                <th className="px-3 py-2 text-center font-medium">Enviada</th>
                <th className="px-5 py-2 text-right font-medium sm:px-6">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linha">
              {visiveis.map((p) => (
                <Linha
                  key={p.id}
                  p={p}
                  competencia={competencia}
                  pendentes={pendentes}
                  avisar={avisar}
                  telaUrl={telaUrl}
                />
              ))}
            </tbody>
          </table>
          {visiveis.length === 0 && (
            <p className="py-6 text-center text-xs text-suave">Nenhum parcelamento neste filtro.</p>
          )}
        </div>
      )}
      <p className="text-xs text-apagado">
        A janela do SISPAR abre no computador do worker com <code>PGFN_ROBO_LOCAL=1</code>; você
        marca o captcha e o robô faz o resto.
      </p>
    </div>
  );
}

function Indicador({
  rotulo,
  valor,
  cor,
  ativo,
  onClick,
}: {
  rotulo: string;
  valor: number;
  cor?: string;
  ativo: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left ring-1 transition-colors ${
        ativo ? "bg-papel ring-turquesa" : "ring-linha hover:bg-papel"
      }`}
    >
      <span className="h-7 w-1 rounded-full" style={{ background: cor ?? "var(--color-suave)" }} />
      <span>
        <span className="block text-xs text-suave">{rotulo}</span>
        <span className="block text-lg font-bold text-tinta tabular-nums">{valor}</span>
      </span>
    </button>
  );
}

export function Selo({ e }: { e: EmissaoPgfn | null }) {
  const s = SITUACAO[situacaoDe(e)];
  const dica =
    e && e.pendencias.length > 0
      ? `Em atraso: ${e.pendencias
          .map((x) => `${x.prestacao} (venc. ${x.vencimento}, ${formatarReais(x.valor)})`)
          .join("; ")}`
      : (e?.erro ?? undefined);
  return (
    <span
      title={dica}
      className="inline-block min-w-28 rounded-md px-2.5 py-1 text-center text-xs font-semibold"
      style={{
        background: `${s.cor}22`,
        color: `color-mix(in srgb, ${s.cor} 72%, var(--color-tinta))`,
      }}
    >
      {s.texto}
      {e && e.pendencias.length > 0 && ` · ${e.pendencias.length}`}
    </span>
  );
}

/** Parcelas que faltam e quanto falta (valor da prestação × parcelas restantes). */
export function Restantes({ r }: { r: ParcelamentoPgfn["restantes"] }) {
  if (!r) return <span className="text-apagado">—</span>;
  return (
    <span
      title={
        r.valorPrestacao !== null
          ? `${r.parcelas} × ${formatarReais(r.valorPrestacao)} (prestação com juros, lida em ${mesBr(r.competencia)})`
          : undefined
      }
    >
      <span className="block font-medium text-tinta">
        {r.valorPrestacao !== null ? formatarReais(r.valorPrestacao * r.parcelas) : "—"}
      </span>
      <span className="block text-xs text-apagado">
        {r.parcelas} parcela{r.parcelas === 1 ? "" : "s"}
      </span>
    </span>
  );
}

function Linha({
  p,
  competencia,
  pendentes,
  avisar,
  telaUrl,
}: {
  p: ParcelamentoPgfn;
  competencia: string;
  pendentes: boolean;
  telaUrl: string | null;
  avisar: (erro: string | null, ok: string) => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const e = p.ultimaEmissao;
  const andamento = e?.status === "na_fila" || e?.status === "rodando";

  async function gerar() {
    setOcupado(true);
    avisar(
      await postar(`pgfn/parcelamentos/${p.id}/emitir`, { competencia, pendentes }),
      `Guia de ${mesBr(competencia)} na fila: a janela do SISPAR abre no computador do worker.`,
    );
    setOcupado(false);
  }
  async function cancelar() {
    if (!e || !confirm("Cancelar este pedido de guia?")) return;
    setOcupado(true);
    avisar(await postar(`pgfn/emissoes/${e.id}/cancelar`), "Pedido cancelado.");
    setOcupado(false);
  }
  async function marcarEnvio(enviada: boolean) {
    if (!e) return;
    setOcupado(true);
    avisar(
      await postar(`pgfn/emissoes/${e.id}/enviada`, { enviada }),
      enviada ? "Marcada como enviada ao cliente." : "Marcada como não enviada.",
    );
    setOcupado(false);
  }

  return (
    <tr className="transition-colors hover:bg-papel">
      <td className="px-5 py-2.5 sm:px-6">
        <Selo e={e} />
      </td>
      <td className="px-3 py-2.5">
        <Link
          href={`/parcelamentos/pgfn/${p.id}`}
          className="font-medium text-tinta hover:text-turquesa"
        >
          {p.clienteNome}
        </Link>
        <div className="text-xs text-apagado tabular-nums">{documento(p.cliente)}</div>
      </td>
      <td className="px-3 py-2.5">
        <div className="text-tinta tabular-nums">{p.numero}</div>
        <div className="text-xs text-suave">{NOME_NATUREZA_PGFN[p.natureza]}</div>
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums">
        <Restantes r={p.restantes} />
      </td>
      <td className="px-3 py-2.5 text-suave tabular-nums">
        {e ? mesBr(e.competencia) : "—"}
        {e?.status === "rodando" &&
          (telaUrl ? (
            <div className="mt-1">
              <TelaSispar url={telaUrl} />
            </div>
          ) : (
            <div className="text-xs text-turquesa">Janela aberta: marque o captcha</div>
          ))}
        {andamento && (
          <button
            type="button"
            onClick={cancelar}
            disabled={ocupado}
            className="block text-xs font-medium text-critico hover:underline"
          >
            Cancelar pedido
          </button>
        )}
      </td>
      <td className="px-3 py-2.5 text-center">
        {/* Pela última leitura do SISPAR (a prestação do mês da guia). */}
        {e?.situacao === "mes_pago" ? (
          <span className="rounded-full bg-ok-suave px-2 py-0.5 text-xs font-semibold text-ok">
            Sim
          </span>
        ) : e?.situacao ? (
          <span className="rounded-full bg-critico-suave px-2 py-0.5 text-xs font-semibold text-critico">
            Não
          </span>
        ) : (
          <span className="text-apagado">—</span>
        )}
      </td>
      <td className="px-3 py-2.5 text-center">
        {e?.status === "ok" && e.arquivo ? (
          <input
            type="checkbox"
            className="size-4 accent-turquesa"
            checked={e.enviadaCliente}
            disabled={ocupado}
            onChange={(ev) => marcarEnvio(ev.target.checked)}
            title={
              e.enviadaCliente
                ? `Enviada${e.enviadaModo === "teste" ? " (número de teste)" : e.enviadaModo === "manual" ? " (marcada à mão)" : ""}`
                : "Não enviada ao cliente"
            }
            aria-label="Enviada ao cliente"
          />
        ) : (
          <span className="text-apagado">—</span>
        )}
      </td>
      <td className="px-5 py-2.5 sm:px-6">
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            className={icone}
            onClick={gerar}
            disabled={ocupado || andamento}
            title={`Gerar a guia de ${mesBr(competencia)}`}
            aria-label="Gerar guia"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
          {e?.status === "ok" && e.arquivo ? (
            <a
              href={`/parcelamentos/pgfn/emissoes/${e.id}/pdf`}
              className={icone}
              title="Baixar o PDF"
              aria-label="Baixar o PDF"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
              </svg>
            </a>
          ) : (
            <span className={`${icone} opacity-40`} aria-hidden>
              <svg
                viewBox="0 0 24 24"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
              </svg>
            </span>
          )}
          <Link
            href={`/clientes/${p.cliente}`}
            className={icone}
            title="Página do cliente"
            aria-label={`Página do cliente ${p.clienteNome}`}
          >
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
            </svg>
          </Link>
        </div>
      </td>
    </tr>
  );
}

function NovoParcelamento({
  clientes,
  aoCriar,
}: {
  clientes: { cnpj: string; nome: string }[];
  aoCriar: (erro: string | null) => void;
}) {
  const [cliente, setCliente] = useState("");
  const [numero, setNumero] = useState("");
  const [natureza, setNatureza] = useState<NaturezaPgfn>("demais");
  const [observacao, setObservacao] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function criar(ev: React.FormEvent) {
    ev.preventDefault();
    setEnviando(true);
    const erro = await postar("pgfn/parcelamentos", {
      cliente,
      numero,
      natureza,
      observacao: observacao || null,
    });
    setEnviando(false);
    if (!erro) {
      setNumero("");
      setObservacao("");
    }
    aoCriar(erro);
  }

  return (
    <form onSubmit={criar} className="flex flex-wrap items-end gap-3">
      <label className="block min-w-64 flex-1">
        <span className="mb-1 block text-xs font-medium text-suave">Cliente</span>
        <select
          className={`${campo} w-full`}
          value={cliente}
          onChange={(e) => setCliente(e.target.value)}
          required
        >
          <option value="">Escolha…</option>
          {clientes.map((c) => (
            <option key={c.cnpj} value={c.cnpj}>
              {c.nome} ({documento(c.cnpj)})
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-suave">Nº do parcelamento</span>
        <input
          className={campo}
          value={numero}
          onChange={(e) => setNumero(e.target.value)}
          maxLength={40}
          required
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-suave">Natureza</span>
        <select
          className={campo}
          value={natureza}
          onChange={(e) => setNatureza(e.target.value as NaturezaPgfn)}
        >
          {Object.entries(NOME_NATUREZA_PGFN).map(([v, r]) => (
            <option key={v} value={v}>
              {r}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-suave">Observação</span>
        <input
          className={campo}
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          maxLength={300}
        />
      </label>
      <button type="submit" className={botao} disabled={enviando}>
        {enviando ? "Salvando…" : "Cadastrar parcelamento"}
      </button>
    </form>
  );
}
