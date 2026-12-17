"use client";

import {
  DEPARTAMENTOS,
  type Departamento,
  NOME_BAIXA,
  NOME_DEPARTAMENTO,
  type SituacaoPrazo,
  STATUS_TAREFA,
  type StatusTarefa,
  situacaoPrazo,
  somarMeses,
} from "@zen/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useSyncExternalStore } from "react";

import { dataLocal, documento, mesLongo } from "@/lib/formatar";
import type {
  AlteracaoTarefa,
  Colaborador,
  ItemChecklistT,
  PainelTarefas,
  ResultadoGeracaoTarefas,
  Tarefa,
} from "@/lib/tipos";
import { Abas, CampoBusca, Selecao } from "./filtros";
import { IconeAlerta, IconeChevron, IconeOk, IconeRelogio } from "./icones";
import { SeloTarefa } from "./selo-tarefa";
import { Indicador } from "./ui";

type FiltroSituacao = "abertas" | "atrasadas" | "concluidas" | "todas";

const NOME_STATUS: Record<StatusTarefa, string> = {
  pendente: "Pendente",
  em_andamento: "Em andamento",
  concluida: "Concluída",
  dispensada: "Dispensada",
};

const CHAVE_EU = "painel.estou-como";

/** "2026-11-20" → "qui., 20/11". */
const DIA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
});
const diaDaSemana = (iso: string) => DIA.format(new Date(`${iso}T00:00:00Z`));

/** Quem está usando o painel (até haver login), guardado no navegador. */
function lerEstouComo(): number | null {
  try {
    const v = Number(localStorage.getItem(CHAVE_EU));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch {
    // Sem armazenamento (janela anônima etc.): segue sem lembrar.
    return null;
  }
}

const ouvintesEstouComo = new Set<() => void>();

function assinarEstouComo(avisar: () => void) {
  ouvintesEstouComo.add(avisar);
  window.addEventListener("storage", avisar);
  return () => {
    ouvintesEstouComo.delete(avisar);
    window.removeEventListener("storage", avisar);
  };
}

function useEstouComo(): [number | null, (id: number | null) => void] {
  // No servidor (e na primeira pintura) ninguém: o navegador completa depois.
  const eu = useSyncExternalStore(assinarEstouComo, lerEstouComo, () => null);
  const mudar = (id: number | null) => {
    try {
      if (id) localStorage.setItem(CHAVE_EU, String(id));
      else localStorage.removeItem(CHAVE_EU);
    } catch {
      // Idem.
    }
    for (const avisar of ouvintesEstouComo) avisar();
  };
  return [eu, mudar];
}

export function AgendaTarefas({
  painel,
  equipe,
  hoje,
}: {
  painel: PainelTarefas;
  equipe: Colaborador[];
  /** AAAA-MM-DD em Recife, calculado no servidor. */
  hoje: string;
}) {
  const router = useRouter();
  const [eu, setEu] = useEstouComo();
  const [responsavel, setResponsavel] = useState("todos");
  const [departamento, setDepartamento] = useState<"todos" | Departamento>("todos");
  const [situacao, setSituacao] = useState<FiltroSituacao>("abertas");
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<number | null>(null);
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  const ativos = equipe.filter((c) => c.ativo);
  const nomeEu = equipe.find((c) => c.id === eu)?.nome;

  const comSituacao = painel.tarefas.map((t) => ({ t, s: situacaoPrazo(t, hoje) }));
  const termo = busca.trim().toLowerCase();
  const doEscopo = comSituacao.filter(
    ({ t }) =>
      (responsavel === "todos" ||
        (responsavel === "meus" && eu !== null && t.responsavelId === eu) ||
        (responsavel === "sem" && t.responsavelId === null) ||
        String(t.responsavelId) === responsavel) &&
      (departamento === "todos" || t.departamento === departamento) &&
      (termo === "" ||
        (t.clienteNome ?? "").toLowerCase().includes(termo) ||
        t.cliente.includes(termo.replace(/\D/g, "") || "§") ||
        t.servicoNome.toLowerCase().includes(termo)),
  );
  const conta = (f: (s: SituacaoPrazo) => boolean) => doEscopo.filter(({ s }) => f(s)).length;
  const abertas = (s: SituacaoPrazo) => s !== "concluida" && s !== "dispensada";
  const visiveis = doEscopo.filter(({ s }) =>
    situacao === "todas"
      ? true
      : situacao === "concluidas"
        ? s === "concluida"
        : situacao === "atrasadas"
          ? s === "atrasada"
          : abertas(s),
  );

  // Agrupadas por dia de vencimento, na ordem que vieram (prazo, cliente, serviço).
  const porDia = new Map<string, typeof visiveis>();
  for (const item of visiveis)
    porDia.set(item.t.prazo, [...(porDia.get(item.t.prazo) ?? []), item]);

  const total = doEscopo.length;
  const concluidas = conta((s) => s === "concluida");
  const consideradas = total - conta((s) => s === "dispensada");

  async function gerar() {
    setGerando(true);
    setAviso(null);
    try {
      const r = await fetch("/painel-api/tarefas/gerar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competencia: painel.competencia }),
      });
      if (!r.ok) {
        setAviso({ tipo: "erro", texto: `Não foi possível gerar (HTTP ${r.status}).` });
        return;
      }
      const g = (await r.json()) as ResultadoGeracaoTarefas;
      setAviso({
        tipo: "ok",
        texto: `${g.criadas} tarefa(s) nova(s); ${g.baixadas} concluída(s) automaticamente pela Receita.`,
      });
      router.refresh();
    } catch {
      setAviso({ tipo: "erro", texto: "Sem conexão com o painel." });
    } finally {
      setGerando(false);
    }
  }

  async function alterar(id: number, corpo: AlteracaoTarefa): Promise<boolean> {
    try {
      const r = await fetch(`/painel-api/tarefas/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...corpo, ...(nomeEu ? { autor: nomeEu } : {}) }),
      });
      if (!r.ok) {
        setAviso({ tipo: "erro", texto: `Não foi possível salvar (HTTP ${r.status}).` });
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setAviso({ tipo: "erro", texto: "Sem conexão com o painel." });
      return false;
    }
  }

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Competência" className="flex items-center gap-2">
          <Link
            href={`/tarefas?competencia=${somarMeses(painel.competencia, -1)}`}
            className="rounded-full border border-linha px-3 py-1.5 text-sm text-suave hover:border-turquesa hover:text-turquesa"
            aria-label="Competência anterior"
          >
            ‹
          </Link>
          <span className="min-w-44 text-center font-semibold text-tinta">
            Competência {mesLongo(painel.competencia)}
          </span>
          <Link
            href={`/tarefas?competencia=${somarMeses(painel.competencia, 1)}`}
            className="rounded-full border border-linha px-3 py-1.5 text-sm text-suave hover:border-turquesa hover:text-turquesa"
            aria-label="Próxima competência"
          >
            ›
          </Link>
        </nav>
        <div className="flex flex-wrap items-center gap-3">
          <Selecao
            rotulo="Estou como"
            valor={eu ? String(eu) : ""}
            aoMudar={(v) => setEu(v ? Number(v) : null)}
            opcoes={[
              { valor: "", rotulo: "Estou como…" },
              ...ativos.map((c) => ({ valor: String(c.id), rotulo: c.nome })),
            ]}
          />
          <button
            type="button"
            onClick={gerar}
            disabled={gerando}
            className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
          >
            {gerando ? "Gerando…" : "Gerar / atualizar o mês"}
          </button>
        </div>
      </div>

      {aviso && (
        <p
          role={aviso.tipo === "erro" ? "alert" : "status"}
          className={`mb-5 rounded-xl px-4 py-2.5 text-sm ${
            aviso.tipo === "erro" ? "bg-critico-suave text-critico" : "bg-ok-suave text-tinta"
          }`}
        >
          {aviso.texto}
        </p>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador
          rotulo="Tarefas do mês"
          valor={total}
          detalhe={`${concluidas} concluída(s)${consideradas > 0 ? ` · ${Math.round((concluidas / consideradas) * 100)}%` : ""}`}
          icone={<IconeOk className="size-5" />}
        />
        <Indicador
          rotulo="Atrasadas"
          valor={conta((s) => s === "atrasada")}
          detalhe="prazo vencido e não concluídas"
          icone={<IconeAlerta className="size-5" />}
          tom={conta((s) => s === "atrasada") > 0 ? "critico" : "neutro"}
        />
        <Indicador
          rotulo="Vencem em até 3 dias"
          valor={conta((s) => s === "vence-hoje" || s === "proxima")}
          detalhe="incluindo as de hoje"
          icone={<IconeRelogio className="size-5" />}
          tom={conta((s) => s === "vence-hoje" || s === "proxima") > 0 ? "alerta" : "neutro"}
        />
        <Indicador
          rotulo="Sem responsável"
          valor={
            doEscopo.filter(({ t }) => t.responsavelId === null && abertas(situacaoPrazo(t, hoje)))
              .length
          }
          detalhe="abertas sem ninguém atribuído"
          icone={<IconeAlerta className="size-5" />}
        />
      </div>

      <div className="mb-5 flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <Abas
          rotulo="Situação"
          valor={situacao}
          aoMudar={setSituacao}
          opcoes={[
            { valor: "abertas", rotulo: "Abertas", contagem: conta(abertas) },
            { valor: "atrasadas", rotulo: "Atrasadas", contagem: conta((s) => s === "atrasada") },
            { valor: "concluidas", rotulo: "Concluídas", contagem: concluidas },
            { valor: "todas", rotulo: "Todas", contagem: total },
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Selecao
            rotulo="Responsável"
            valor={responsavel}
            aoMudar={setResponsavel}
            opcoes={[
              { valor: "todos", rotulo: "Todos os responsáveis" },
              ...(eu ? [{ valor: "meus", rotulo: "Minhas tarefas" }] : []),
              { valor: "sem", rotulo: "Sem responsável" },
              ...ativos.map((c) => ({ valor: String(c.id), rotulo: c.nome })),
            ]}
          />
          <Selecao
            rotulo="Departamento"
            valor={departamento}
            aoMudar={setDepartamento}
            opcoes={[
              { valor: "todos", rotulo: "Todos os departamentos" },
              ...DEPARTAMENTOS.map((d) => ({ valor: d, rotulo: NOME_DEPARTAMENTO[d] })),
            ]}
          />
          <CampoBusca rotulo="Buscar cliente ou serviço" valor={busca} aoMudar={setBusca} />
        </div>
      </div>

      {painel.tarefas.length === 0 ? (
        <div className="px-6 py-10 text-center text-sm text-suave">
          <p className="font-medium text-tinta">
            Nenhuma tarefa em {mesLongo(painel.competencia)}.
          </p>
          <p className="mt-1">
            Cadastre os serviços e quem cuida de cada cliente em{" "}
            <Link href="/tarefas/configurar" className="font-medium text-turquesa hover:underline">
              Configurar
            </Link>{" "}
            e depois clique em “Gerar / atualizar o mês”.
          </p>
        </div>
      ) : visiveis.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-suave">
          Nenhuma tarefa com esses filtros.
        </p>
      ) : (
        <div className="space-y-6">
          {[...porDia.entries()].map(([prazo, itens]) => (
            <section key={prazo} aria-labelledby={`dia-${prazo}`}>
              <h3
                id={`dia-${prazo}`}
                className="mb-2 flex items-center gap-2 text-sm font-semibold text-tinta"
              >
                <span className="capitalize">{diaDaSemana(prazo)}</span>
                <span className="font-normal text-suave">
                  · {itens.length} tarefa{itens.length === 1 ? "" : "s"}
                </span>
              </h3>
              <ul className="divide-y divide-grade rounded-xl border border-linha">
                {itens.map(({ t, s }) => (
                  <LinhaTarefa
                    key={t.id}
                    t={t}
                    situacao={s}
                    aberta={aberta === t.id}
                    aoAbrir={() => setAberta(aberta === t.id ? null : t.id)}
                    equipe={ativos}
                    alterar={(corpo) => alterar(t.id, corpo)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function LinhaTarefa({
  t,
  situacao,
  aberta,
  aoAbrir,
  equipe,
  alterar,
}: {
  t: Tarefa;
  situacao: SituacaoPrazo;
  aberta: boolean;
  aoAbrir: () => void;
  equipe: Colaborador[];
  alterar: (corpo: AlteracaoTarefa) => Promise<boolean>;
}) {
  const id = useId();
  const [salvando, setSalvando] = useState(false);
  const [observacao, setObservacao] = useState(t.observacao ?? "");
  const feitos = t.checklist.filter((c) => c.feito).length;
  const concluida = t.status === "concluida";

  async function salvar(corpo: AlteracaoTarefa) {
    setSalvando(true);
    await alterar(corpo);
    setSalvando(false);
  }

  const marcarItem = (i: number) =>
    salvar({
      checklist: t.checklist.map(
        (c, j): ItemChecklistT => (j === i ? { ...c, feito: !c.feito } : c),
      ),
    });

  return (
    <li className={concluida ? "bg-papel/40" : ""}>
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          type="button"
          disabled={salvando || t.status === "dispensada"}
          onClick={() => salvar({ status: concluida ? "pendente" : "concluida" })}
          aria-label={concluida ? "Reabrir tarefa" : "Concluir tarefa"}
          className={`grid size-6 shrink-0 place-items-center rounded-full border transition-colors disabled:opacity-50 ${
            concluida ? "border-ok bg-ok text-white" : "border-linha hover:border-turquesa"
          }`}
        >
          {concluida && <IconeOk className="size-4" />}
        </button>
        <button
          type="button"
          onClick={aoAbrir}
          aria-expanded={aberta}
          aria-controls={id}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate font-medium ${concluida ? "text-suave line-through" : "text-tinta"}`}
            >
              {t.servicoNome}
            </span>
            <span className="block truncate text-xs text-suave">
              {t.clienteNome ?? documento(t.cliente)} · {NOME_DEPARTAMENTO[t.departamento]}
            </span>
          </span>
          <span className="hidden w-36 truncate text-sm text-suave md:block">
            {t.responsavelNome ?? "Sem responsável"}
          </span>
          {t.checklist.length > 0 && (
            <span className="hidden text-xs text-suave tabular-nums sm:block">
              {feitos}/{t.checklist.length}
            </span>
          )}
          <SeloTarefa situacao={situacao} />
          <IconeChevron
            className={`size-4 text-apagado transition-transform ${aberta ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      <div
        id={id}
        hidden={!aberta}
        className="border-t border-grade bg-papel/50 px-4 py-4 sm:pl-13"
      >
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <h4 className="mb-2 text-xs font-semibold tracking-wide text-suave uppercase">
              Checklist
            </h4>
            {t.checklist.length === 0 ? (
              <p className="text-sm text-suave">Sem passo a passo cadastrado para este serviço.</p>
            ) : (
              <ul className="space-y-1.5">
                {t.checklist.map((c, i) => (
                  <li key={`${i}-${c.texto}`}>
                    <label className="flex items-start gap-2 text-sm text-tinta">
                      <input
                        type="checkbox"
                        checked={c.feito}
                        disabled={salvando}
                        onChange={() => marcarItem(i)}
                        className="mt-0.5"
                      />
                      <span className={c.feito ? "text-suave line-through" : ""}>{c.texto}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {t.baixaAutomatica && (
              <p className="mt-3 text-xs text-suave">
                Baixa automática: {NOME_BAIXA[t.baixaAutomatica]}. Clique em “Gerar / atualizar o
                mês” depois do sync para conferir.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 text-xs font-medium text-suave">
                Status
                <select
                  value={t.status}
                  disabled={salvando}
                  onChange={(e) => salvar({ status: e.target.value as StatusTarefa })}
                  className="rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta"
                >
                  {STATUS_TAREFA.map((s) => (
                    <option key={s} value={s}>
                      {NOME_STATUS[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-suave">
                Responsável
                <select
                  value={t.responsavelId ?? ""}
                  disabled={salvando}
                  onChange={(e) =>
                    salvar({ responsavelId: e.target.value ? Number(e.target.value) : null })
                  }
                  className="rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta"
                >
                  <option value="">Sem responsável</option>
                  {equipe.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1 text-xs font-medium text-suave">
              Observação
              <textarea
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                rows={2}
                className="rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta"
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={salvando || observacao === (t.observacao ?? "")}
                onClick={() => salvar({ observacao })}
                className="rounded-full border border-turquesa px-3.5 py-1.5 text-xs font-medium text-turquesa hover:bg-turquesa hover:text-white disabled:opacity-50"
              >
                Salvar observação
              </button>
              <span className="text-xs text-suave">
                Prazo {t.prazo.split("-").reverse().join("/")}
                {t.concluidaEm && (
                  <>
                    {" "}
                    · concluída em {dataLocal(t.concluidaEm)}
                    {t.concluidaPor ? ` por ${t.concluidaPor}` : ""}
                  </>
                )}
              </span>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}
