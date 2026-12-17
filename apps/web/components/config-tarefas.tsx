"use client";

import {
  BAIXAS_AUTOMATICAS,
  type BaixaAutomatica,
  DEPARTAMENTOS,
  type Departamento,
  NOME_BAIXA,
  NOME_DEPARTAMENTO,
  prazoDaTarefa,
  RECORRENCIAS,
  type Recorrencia,
} from "@zen/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { documento } from "@/lib/formatar";
import type { Atribuicao, ClienteResumo, Colaborador, ServicoCatalogo } from "@/lib/tipos";
import { Abas, CampoBusca } from "./filtros";
import { Etiqueta } from "./ui";

type Aba = "servicos" | "equipe" | "atribuicoes";

const NOME_RECORRENCIA: Record<Recorrencia, string> = {
  mensal: "Mensal",
  trimestral: "Trimestral",
  anual: "Anual",
};

const campo =
  "rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";
const botaoPrimario =
  "rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60";
const botaoSecundario =
  "rounded-full border border-linha px-3.5 py-1.5 text-xs font-medium text-tinta hover:border-turquesa hover:text-turquesa disabled:opacity-60";

/** Chamada ao apps/api pelo repasse do painel; devolve a mensagem de erro, se houver. */
async function chamar(metodo: string, caminho: string, corpo?: unknown): Promise<string | null> {
  try {
    const r = await fetch(`/painel-api/${caminho}`, {
      method: metodo,
      headers: corpo === undefined ? undefined : { "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    if (r.ok) return null;
    const erro = (await r.json().catch(() => null)) as { erro?: string; message?: string } | null;
    return erro?.erro ?? erro?.message ?? `Falha na API (HTTP ${r.status}).`;
  } catch {
    return "Sem conexão com o painel.";
  }
}

/** Ex.: "Mensal · competência 10/2026 vence 20/11/2026". */
function exemploPrazo(
  s: Pick<
    ServicoCatalogo,
    "recorrencia" | "mesesAposCompetencia" | "diaPrazo" | "mesCompetenciaAnual"
  >,
) {
  const competencia =
    s.recorrencia === "anual"
      ? `2026-${String(s.mesCompetenciaAnual ?? 12).padStart(2, "0")}`
      : s.recorrencia === "trimestral"
        ? "2026-09"
        : "2026-10";
  const prazo = prazoDaTarefa(
    { ...s, mesCompetenciaAnual: s.mesCompetenciaAnual ?? undefined },
    competencia,
  );
  return `${NOME_RECORRENCIA[s.recorrencia]} · competência ${competencia.slice(5)}/${competencia.slice(0, 4)} vence ${prazo.split("-").reverse().join("/")}`;
}

export function ConfigTarefas({
  servicos,
  equipe,
  clientes,
  atribuicoes,
}: {
  servicos: ServicoCatalogo[];
  equipe: Colaborador[];
  clientes: ClienteResumo[];
  atribuicoes: Atribuicao[];
}) {
  const [aba, setAba] = useState<Aba>(servicos.length === 0 ? "servicos" : "atribuicoes");
  return (
    <>
      <div className="mb-6">
        <Abas
          rotulo="Configuração"
          valor={aba}
          aoMudar={setAba}
          opcoes={[
            { valor: "servicos", rotulo: "Serviços", contagem: servicos.length },
            { valor: "equipe", rotulo: "Equipe", contagem: equipe.length },
            {
              valor: "atribuicoes",
              rotulo: "Clientes × serviços",
              contagem: atribuicoes.filter((a) => a.ativo).length,
            },
          ]}
        />
      </div>
      {aba === "servicos" && <SecaoServicos servicos={servicos} />}
      {aba === "equipe" && <SecaoEquipe equipe={equipe} />}
      {aba === "atribuicoes" && (
        <SecaoAtribuicoes
          servicos={servicos}
          equipe={equipe}
          clientes={clientes}
          atribuicoes={atribuicoes}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Serviços
// ---------------------------------------------------------------------------

type FormServico = {
  codigo: string;
  nome: string;
  departamento: Departamento;
  recorrencia: Recorrencia;
  mesesAposCompetencia: number;
  diaPrazo: number;
  mesCompetenciaAnual: number;
  checklist: string;
  baixaAutomatica: BaixaAutomatica | "";
};

const SERVICO_VAZIO: FormServico = {
  codigo: "",
  nome: "",
  departamento: "fiscal",
  recorrencia: "mensal",
  mesesAposCompetencia: 1,
  diaPrazo: 20,
  mesCompetenciaAnual: 12,
  checklist: "",
  baixaAutomatica: "",
};

function SecaoServicos({ servicos }: { servicos: ServicoCatalogo[] }) {
  const router = useRouter();
  const [editando, setEditando] = useState<number | "novo" | null>(null);
  const [form, setForm] = useState<FormServico>(SERVICO_VAZIO);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function abrir(s: ServicoCatalogo | null) {
    setErro(null);
    setEditando(s ? s.id : "novo");
    setForm(
      s
        ? {
            codigo: s.codigo,
            nome: s.nome,
            departamento: s.departamento,
            recorrencia: s.recorrencia,
            mesesAposCompetencia: s.mesesAposCompetencia,
            diaPrazo: s.diaPrazo,
            mesCompetenciaAnual: s.mesCompetenciaAnual ?? 12,
            checklist: s.checklist.join("\n"),
            baixaAutomatica: s.baixaAutomatica ?? "",
          }
        : SERVICO_VAZIO,
    );
  }

  async function executar(acao: () => Promise<string | null>) {
    setOcupado(true);
    setErro(null);
    const e = await acao();
    setOcupado(false);
    if (e) {
      setErro(e);
      return false;
    }
    router.refresh();
    return true;
  }

  async function salvar() {
    const corpo = {
      codigo: form.codigo,
      nome: form.nome,
      departamento: form.departamento,
      recorrencia: form.recorrencia,
      mesesAposCompetencia: form.mesesAposCompetencia,
      diaPrazo: form.diaPrazo,
      mesCompetenciaAnual: form.recorrencia === "anual" ? form.mesCompetenciaAnual : null,
      checklist: form.checklist.split("\n"),
      baixaAutomatica: form.baixaAutomatica || null,
    };
    const ok = await executar(() =>
      editando === "novo"
        ? chamar("POST", "servicos", corpo)
        : chamar("PATCH", `servicos/${editando}`, corpo),
    );
    if (ok) setEditando(null);
  }

  const muda = <K extends keyof FormServico>(k: K, v: FormServico[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={botaoPrimario}
          disabled={ocupado}
          onClick={() => abrir(null)}
        >
          Novo serviço
        </button>
        <button
          type="button"
          className={botaoSecundario}
          disabled={ocupado}
          onClick={() => executar(() => chamar("POST", "servicos/padrao"))}
        >
          Carregar catálogo padrão
        </button>
        <span className="text-xs text-suave">
          O catálogo padrão traz PGDAS-D, DAS, DCTFWeb, eSocial, FGTS, EFD-Reinf, DeSTDA, DEFIS e
          DASN-SIMEI com os prazos gerais. Confira e ajuste ao escritório.
        </span>
      </div>
      {erro && (
        <p role="alert" className="rounded-xl bg-critico-suave px-4 py-2.5 text-sm text-critico">
          {erro}
        </p>
      )}

      {editando !== null && (
        <fieldset className="rounded-xl border border-linha bg-papel/50 p-4">
          <legend className="px-1 text-sm font-semibold text-tinta">
            {editando === "novo" ? "Novo serviço" : "Editar serviço"}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs font-medium text-suave lg:col-span-2">
              Nome
              <input
                className={campo}
                value={form.nome}
                onChange={(e) => muda("nome", e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-suave">
              Código (único)
              <input
                className={campo}
                value={form.codigo}
                onChange={(e) => muda("codigo", e.target.value)}
                placeholder="EX: PGDASD"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-suave">
              Departamento
              <select
                className={campo}
                value={form.departamento}
                onChange={(e) => muda("departamento", e.target.value as Departamento)}
              >
                {DEPARTAMENTOS.map((d) => (
                  <option key={d} value={d}>
                    {NOME_DEPARTAMENTO[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-suave">
              Recorrência
              <select
                className={campo}
                value={form.recorrencia}
                onChange={(e) => muda("recorrencia", e.target.value as Recorrencia)}
              >
                {RECORRENCIAS.map((r) => (
                  <option key={r} value={r}>
                    {NOME_RECORRENCIA[r]}
                  </option>
                ))}
              </select>
            </label>
            {form.recorrencia === "anual" && (
              <label className="flex flex-col gap-1 text-xs font-medium text-suave">
                Mês da competência
                <input
                  type="number"
                  min={1}
                  max={12}
                  className={campo}
                  value={form.mesCompetenciaAnual}
                  onChange={(e) => muda("mesCompetenciaAnual", Number(e.target.value))}
                />
              </label>
            )}
            <label className="flex flex-col gap-1 text-xs font-medium text-suave">
              Vence quantos meses depois
              <input
                type="number"
                min={0}
                max={24}
                className={campo}
                value={form.mesesAposCompetencia}
                onChange={(e) => muda("mesesAposCompetencia", Number(e.target.value))}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-suave">
              Dia do prazo
              <input
                type="number"
                min={1}
                max={31}
                className={campo}
                value={form.diaPrazo}
                onChange={(e) => muda("diaPrazo", Number(e.target.value))}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-suave lg:col-span-2">
              Baixa automática
              <select
                className={campo}
                value={form.baixaAutomatica}
                onChange={(e) => muda("baixaAutomatica", e.target.value as BaixaAutomatica | "")}
              >
                <option value="">Nenhuma (baixa manual)</option>
                {BAIXAS_AUTOMATICAS.map((b) => (
                  <option key={b} value={b}>
                    {NOME_BAIXA[b]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-suave sm:col-span-2 lg:col-span-4">
              Checklist (um passo por linha)
              <textarea
                rows={4}
                className={campo}
                value={form.checklist}
                onChange={(e) => muda("checklist", e.target.value)}
              />
            </label>
          </div>
          <p className="mt-3 text-xs text-suave">
            {exemploPrazo({
              recorrencia: form.recorrencia,
              mesesAposCompetencia: form.mesesAposCompetencia || 0,
              diaPrazo: form.diaPrazo || 1,
              mesCompetenciaAnual: form.mesCompetenciaAnual || 12,
            })}
            . Sem ajuste de fim de semana ou feriado.
          </p>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              className={botaoPrimario}
              disabled={ocupado || !form.nome.trim() || !form.codigo.trim()}
              onClick={salvar}
            >
              Salvar
            </button>
            <button type="button" className={botaoSecundario} onClick={() => setEditando(null)}>
              Cancelar
            </button>
          </div>
        </fieldset>
      )}

      {servicos.length === 0 ? (
        <p className="px-6 py-8 text-center text-sm text-suave">
          Nenhum serviço cadastrado. Comece pelo catálogo padrão.
        </p>
      ) : (
        <ul className="divide-y divide-grade rounded-xl border border-linha">
          {servicos.map((s) => (
            <li
              key={s.id}
              className={`flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center ${s.ativo ? "" : "opacity-60"}`}
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium text-tinta">
                  {s.nome}
                  <Etiqueta>{s.codigo}</Etiqueta>
                  <Etiqueta>{NOME_DEPARTAMENTO[s.departamento]}</Etiqueta>
                  {!s.ativo && <Etiqueta>Inativo</Etiqueta>}
                </p>
                <p className="text-xs text-suave">
                  {exemploPrazo(s)}
                  {s.baixaAutomatica ? ` · baixa automática: ${NOME_BAIXA[s.baixaAutomatica]}` : ""}
                  {s.checklist.length > 0 ? ` · ${s.checklist.length} passo(s)` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={botaoSecundario}
                  disabled={ocupado}
                  onClick={() => abrir(s)}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className={botaoSecundario}
                  disabled={ocupado}
                  onClick={() =>
                    executar(() => chamar("PATCH", `servicos/${s.id}`, { ativo: !s.ativo }))
                  }
                >
                  {s.ativo ? "Inativar" : "Reativar"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Equipe
// ---------------------------------------------------------------------------

function SecaoEquipe({ equipe }: { equipe: Colaborador[] }) {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [departamento, setDepartamento] = useState<Departamento>("fiscal");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function executar(acao: () => Promise<string | null>) {
    setOcupado(true);
    setErro(null);
    const e = await acao();
    setOcupado(false);
    if (e) setErro(e);
    else router.refresh();
    return !e;
  }

  async function adicionar() {
    const ok = await executar(() =>
      chamar("POST", "equipe", { nome, email: email || null, departamento }),
    );
    if (ok) {
      setNome("");
      setEmail("");
    }
  }

  return (
    <div className="space-y-5">
      <fieldset className="rounded-xl border border-linha bg-papel/50 p-4">
        <legend className="px-1 text-sm font-semibold text-tinta">Novo colaborador</legend>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1 text-xs font-medium text-suave">
            Nome
            <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-xs font-medium text-suave">
            E-mail (opcional; liga ao login depois)
            <input
              type="email"
              className={campo}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-suave">
            Departamento
            <select
              className={campo}
              value={departamento}
              onChange={(e) => setDepartamento(e.target.value as Departamento)}
            >
              {DEPARTAMENTOS.map((d) => (
                <option key={d} value={d}>
                  {NOME_DEPARTAMENTO[d]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={botaoPrimario}
            disabled={ocupado || !nome.trim()}
            onClick={adicionar}
          >
            Adicionar
          </button>
        </div>
      </fieldset>
      {erro && (
        <p role="alert" className="rounded-xl bg-critico-suave px-4 py-2.5 text-sm text-critico">
          {erro}
        </p>
      )}
      {equipe.length === 0 ? (
        <p className="px-6 py-8 text-center text-sm text-suave">Ninguém cadastrado ainda.</p>
      ) : (
        <ul className="divide-y divide-grade rounded-xl border border-linha">
          {equipe.map((c) => (
            <li
              key={c.id}
              className={`flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center ${c.ativo ? "" : "opacity-60"}`}
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium text-tinta">
                  {c.nome}
                  <Etiqueta>{NOME_DEPARTAMENTO[c.departamento]}</Etiqueta>
                  {!c.ativo && <Etiqueta>Inativo</Etiqueta>}
                </p>
                {c.email && <p className="text-xs text-suave">{c.email}</p>}
              </div>
              <div className="flex gap-2">
                <select
                  aria-label={`Departamento de ${c.nome}`}
                  className="rounded-full border border-linha bg-(--color-superficie) px-3 py-1.5 text-xs text-tinta"
                  value={c.departamento}
                  disabled={ocupado}
                  onChange={(e) =>
                    executar(() =>
                      chamar("PATCH", `equipe/${c.id}`, { departamento: e.target.value }),
                    )
                  }
                >
                  {DEPARTAMENTOS.map((d) => (
                    <option key={d} value={d}>
                      {NOME_DEPARTAMENTO[d]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={botaoSecundario}
                  disabled={ocupado}
                  onClick={() =>
                    executar(() => chamar("PATCH", `equipe/${c.id}`, { ativo: !c.ativo }))
                  }
                >
                  {c.ativo ? "Inativar" : "Reativar"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Clientes × serviços
// ---------------------------------------------------------------------------

function SecaoAtribuicoes({
  servicos,
  equipe,
  clientes,
  atribuicoes,
}: {
  servicos: ServicoCatalogo[];
  equipe: Colaborador[];
  clientes: ClienteResumo[];
  atribuicoes: Atribuicao[];
}) {
  const router = useRouter();
  const ativos = servicos.filter((s) => s.ativo);
  const [servicoId, setServicoId] = useState<number | null>(ativos[0]?.id ?? null);
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const pessoas = equipe.filter((c) => c.ativo);

  if (ativos.length === 0) {
    return (
      <p className="px-6 py-8 text-center text-sm text-suave">
        Cadastre os serviços primeiro (aba Serviços).
      </p>
    );
  }
  if (clientes.length === 0) {
    return (
      <p className="px-6 py-8 text-center text-sm text-suave">
        Nenhum cliente no cadastro.{" "}
        <Link href="/clientes/novo" className="font-medium text-turquesa hover:underline">
          Cadastre o primeiro
        </Link>{" "}
        (ou traga do Zen com sync:clientes).
      </p>
    );
  }

  const doServico = new Map(
    atribuicoes.filter((a) => a.servicoId === servicoId).map((a) => [a.cliente, a]),
  );
  const termo = busca.trim().toLowerCase();
  const lista = clientes.filter(
    (c) =>
      termo === "" ||
      c.nome.toLowerCase().includes(termo) ||
      c.cnpj.includes(termo.replace(/\D/g, "") || "§"),
  );

  async function salvar(cliente: string, ativo: boolean, responsavelId: number | null) {
    if (servicoId === null) return;
    setOcupado(cliente);
    setErro(null);
    const e = await chamar("PUT", "atribuicoes", { cliente, servicoId, responsavelId, ativo });
    setOcupado(null);
    if (e) setErro(e);
    else router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="flex items-center gap-2 text-sm text-suave">
          Serviço
          <select
            className={campo}
            value={servicoId ?? ""}
            onChange={(e) => setServicoId(Number(e.target.value))}
          >
            {ativos.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
        </label>
        <CampoBusca rotulo="Buscar cliente" valor={busca} aoMudar={setBusca} />
        <span className="text-xs text-suave">
          {[...doServico.values()].filter((a) => a.ativo).length} cliente(s) com este serviço
        </span>
      </div>
      {erro && (
        <p role="alert" className="rounded-xl bg-critico-suave px-4 py-2.5 text-sm text-critico">
          {erro}
        </p>
      )}
      <ul className="divide-y divide-grade rounded-xl border border-linha">
        {lista.map((c) => {
          const a = doServico.get(c.cnpj);
          const tem = a?.ativo ?? false;
          return (
            <li
              key={c.cnpj}
              className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center"
            >
              <label className="flex min-w-0 flex-1 items-center gap-3">
                <input
                  type="checkbox"
                  checked={tem}
                  disabled={ocupado === c.cnpj}
                  onChange={() => salvar(c.cnpj, !tem, a?.responsavelId ?? null)}
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-tinta">{c.nome}</span>
                  <span className="block text-xs text-apagado tabular-nums">
                    {documento(c.cnpj)}
                  </span>
                </span>
              </label>
              <select
                aria-label={`Responsável por ${c.nome}`}
                className="rounded-full border border-linha bg-(--color-superficie) px-3 py-1.5 text-xs text-tinta disabled:opacity-50"
                value={a?.responsavelId ?? ""}
                disabled={!tem || ocupado === c.cnpj}
                onChange={(e) =>
                  salvar(c.cnpj, true, e.target.value ? Number(e.target.value) : null)
                }
              >
                <option value="">Sem responsável</option>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-suave">
        As mudanças valem para as tarefas geradas a partir de agora; tarefas já criadas mantêm o
        responsável (dá para trocar na própria tarefa).
      </p>
    </div>
  );
}
