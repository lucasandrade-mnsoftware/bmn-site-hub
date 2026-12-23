"use client";

import type { ClienteFgts, EmissaoFgts } from "@zen/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { documento, reais } from "@/lib/formatar";
import { COR_ESTADO } from "./monitor-ui";
import { botao, campo, mesBr, postar } from "./parcelamentos-pgfn";
import { TelaSispar } from "./tela-sispar";

/** Mês anterior em Recife (AAAA-MM): a guia do FGTS de um mês vence no seguinte. */
function mesAnterior(): string {
  const [a, m] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .split("-")
    .map(Number) as [number, number];
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

/** Situação na tabela, pela última emissão (mesmo molde da PGFN). */
type Situacao = "emitida" | "sem_debito" | "processando" | "erro" | "sem_consulta";

const SITUACAO: Record<Situacao, { texto: string; cor: string }> = {
  emitida: { texto: "Guia emitida", cor: COR_ESTADO.em_dia },
  sem_debito: { texto: "Sem débito", cor: COR_ESTADO.em_dia },
  processando: { texto: "Processando", cor: "#139a9e" },
  erro: { texto: "Erro", cor: COR_ESTADO.atencao },
  sem_consulta: { texto: "Sem consulta", cor: COR_ESTADO.sem_dados },
};

function situacaoDe(e: EmissaoFgts | null): Situacao {
  if (!e) return "sem_consulta";
  if (e.status === "na_fila" || e.status === "rodando") return "processando";
  if (e.linhas.some((l) => l.status === "EMITIDA")) return "emitida";
  if (e.linhas.length > 0 && e.linhas.every((l) => l.status === "SEM DEBITO")) return "sem_debito";
  return "erro";
}

/** Motivo do erro para a dica do selo. */
function motivo(e: EmissaoFgts | null): string | undefined {
  if (!e) return undefined;
  return e.erro ?? (e.linhas.find((l) => l.status !== "EMITIDA")?.detalhe || undefined);
}

export function ListaFgts({
  clientes,
  telaUrl,
}: {
  clientes: ClienteFgts[];
  /** noVNC da tela do robô no servidor; null = robô headless. */
  telaUrl: string | null;
}) {
  const router = useRouter();
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);
  const [competencia, setCompetencia] = useState(mesAnterior);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Situacao | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const emAndamento = clientes.some((c) => situacaoDe(c.ultimaEmissao) === "processando");
  useEffect(() => {
    if (!emAndamento) return;
    const t = setInterval(() => router.refresh(), 5_000);
    return () => clearInterval(t);
  }, [emAndamento, router]);
  const rodando = clientes.find((c) => c.ultimaEmissao?.status === "rodando")?.ultimaEmissao;

  const avisar = (erro: string | null, ok: string) => {
    setMensagem(erro ? { ok: false, texto: erro } : { ok: true, texto: ok });
    if (!erro) router.refresh();
  };

  const contagem = useMemo(() => {
    const c: Record<Situacao, number> = {
      emitida: 0,
      sem_debito: 0,
      processando: 0,
      erro: 0,
      sem_consulta: 0,
    };
    for (const x of clientes) c[situacaoDe(x.ultimaEmissao)]++;
    return c;
  }, [clientes]);

  const termo = busca.trim().toLowerCase();
  const digitos = termo.replace(/\D/g, "");
  const visiveis = clientes.filter(
    (c) =>
      (filtro === null || situacaoDe(c.ultimaEmissao) === filtro) &&
      (termo === "" ||
        c.nome.toLowerCase().includes(termo) ||
        (digitos.length > 0 && c.cnpj.includes(digitos))),
  );

  async function emitirTodas() {
    const alvos = clientes.filter(
      (c) => c.ativo && c.temFuncionarios === true && situacaoDe(c.ultimaEmissao) !== "processando",
    );
    if (
      !confirm(
        `Emitir as guias de ${mesBr(competencia)} de ${alvos.length} cliente(s) com funcionários? O robô faz um por vez.`,
      )
    )
      return;
    setOcupado(true);
    const falhas: string[] = [];
    for (const c of alvos) {
      const erro = await postar(`fgts/${c.cnpj}/emitir`, { competencia });
      if (erro) falhas.push(`${c.nome}: ${erro}`);
    }
    setOcupado(false);
    avisar(
      falhas.length
        ? `${alvos.length - falhas.length} na fila. Falharam:\n${falhas.join("\n")}`
        : null,
      `${alvos.length} pedido(s) de ${mesBr(competencia)} na fila.`,
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-suave">Guias - FGTS Digital</p>
          <h2 className="text-lg font-semibold text-tinta">Clientes com funcionários</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            className={campo}
            value={competencia}
            onChange={(ev) => setCompetencia(ev.target.value)}
            aria-label="Competência das guias"
          />
          <button
            type="button"
            className={botao}
            onClick={emitirTodas}
            disabled={ocupado || !competencia || clientes.length === 0}
          >
            {ocupado ? "Pedindo…" : "Emitir guias do mês"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Indicador
          rotulo="Total"
          valor={clientes.length}
          ativo={filtro === null}
          onClick={() => setFiltro(null)}
        />
        {(["emitida", "sem_debito", "processando", "erro"] as const).map((k) => (
          <Indicador
            key={k}
            rotulo={SITUACAO[k].texto}
            valor={contagem[k]}
            cor={SITUACAO[k].cor}
            ativo={filtro === k}
            onClick={() => setFiltro(filtro === k ? null : k)}
          />
        ))}
      </div>

      {mensagem && (
        <p
          role="status"
          className={`whitespace-pre-line text-xs ${mensagem.ok ? "text-ok" : "text-critico"}`}
        >
          {mensagem.texto}
        </p>
      )}

      <input
        type="search"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder="Filtre por nome ou CNPJ"
        className="w-full max-w-md rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta placeholder:text-apagado focus:border-turquesa focus:outline-none"
      />

      {clientes.length === 0 ? (
        <p className="py-8 text-center text-xs text-suave">
          Nenhum cliente com funcionários. Marque “Tem funcionários” no{" "}
          <Link href="/clientes" className="font-medium text-turquesa hover:underline">
            cadastro do cliente
          </Link>
          .
        </p>
      ) : (
        <div className="-mx-5 overflow-x-auto sm:-mx-6">
          <table className="w-full min-w-[46rem] text-left text-[0.8125rem]">
            <thead className="border-b border-linha text-xs text-suave">
              <tr>
                <th className="px-5 py-2 font-medium sm:px-6">Situação</th>
                <th className="px-3 py-2 font-medium">Cliente</th>
                <th className="px-3 py-2 font-medium">Última guia</th>
                <th className="px-3 py-2 text-right font-medium">Valor</th>
                <th className="px-5 py-2 text-right font-medium sm:px-6">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linha">
              {visiveis.map((c) => (
                <Linha key={c.cnpj} c={c} competencia={competencia} avisar={avisar} />
              ))}
            </tbody>
          </table>
          {visiveis.length === 0 && (
            <p className="py-6 text-center text-xs text-suave">Nenhum cliente neste filtro.</p>
          )}
        </div>
      )}

      {/* Robô na tela do servidor: a pessoa entra no gov.br e ele continua. */}
      {telaUrl && rodando && (
        <TelaSispar
          url={telaUrl}
          titulo="FGTS Digital · guias"
          dica="Entre no gov.br pela tela; o robô emite e salva sozinho. Fecha quando terminar."
          cancelarEm={`/painel-api/fgts/emissoes/${rodando.id}/cancelar`}
        />
      )}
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

function Selo({ e }: { e: EmissaoFgts | null }) {
  const s = SITUACAO[situacaoDe(e)];
  return (
    <span
      title={motivo(e)}
      className="inline-block min-w-28 rounded-md px-2.5 py-1 text-center text-xs font-semibold"
      style={{
        background: `${s.cor}22`,
        color: `color-mix(in srgb, ${s.cor} 72%, var(--color-tinta))`,
      }}
    >
      {s.texto}
    </span>
  );
}

function Linha({
  c,
  competencia,
  avisar,
}: {
  c: ClienteFgts;
  competencia: string;
  avisar: (erro: string | null, ok: string) => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const e = c.ultimaEmissao;
  const andamento = e?.status === "na_fila" || e?.status === "rodando";
  const emitidas = e?.linhas.filter((l) => l.status === "EMITIDA") ?? [];
  const valor = emitidas.reduce((s, l) => s + (l.valor ?? 0), 0);
  const pdf = emitidas.find((l) => l.guiaId)?.guiaId;

  async function emitir() {
    setOcupado(true);
    avisar(
      await postar(`fgts/${c.cnpj}/emitir`, { competencia }),
      `Guias de ${mesBr(competencia)} de ${c.nome} na fila.`,
    );
    setOcupado(false);
  }
  async function cancelar() {
    if (!e || !confirm("Cancelar este pedido de guia?")) return;
    setOcupado(true);
    avisar(await postar(`fgts/emissoes/${e.id}/cancelar`), "Pedido cancelado.");
    setOcupado(false);
  }

  return (
    <tr className="transition-colors hover:bg-papel">
      <td className="px-5 py-2.5 sm:px-6">
        <Selo e={e} />
      </td>
      <td className="max-w-72 px-3 py-2.5">
        <Link
          href={`/fgts/${c.cnpj}`}
          className="block truncate font-medium text-tinta hover:text-turquesa"
        >
          {c.nome}
        </Link>
        <div className="text-xs text-apagado tabular-nums">
          {documento(c.cnpj)}
          {!c.ativo && " · inativo"}
          {c.temFuncionarios !== true && " · sem funcionários no cadastro"}
        </div>
      </td>
      <td className="px-3 py-2.5 text-suave tabular-nums">
        {e ? mesBr(e.competencia) : "—"}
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
      <td className="px-3 py-2.5 text-right tabular-nums">
        {emitidas.length > 0 ? (
          <span className="font-medium text-tinta">{reais(valor)}</span>
        ) : (
          <span className="text-apagado">—</span>
        )}
      </td>
      <td className="px-5 py-2.5 sm:px-6">
        <div className="flex items-center justify-end gap-2">
          {pdf && (
            <a
              href={`/painel-api/fgts/guias/${pdf}/pdf`}
              className="text-xs font-medium text-turquesa hover:underline"
            >
              PDF
            </a>
          )}
          <button
            type="button"
            onClick={emitir}
            disabled={ocupado || andamento}
            className="rounded-full px-3 py-1 text-xs font-medium text-turquesa ring-1 ring-linha transition-colors hover:bg-papel disabled:opacity-50"
          >
            Emitir
          </button>
          <Link
            href={`/clientes/${c.cnpj}`}
            title="Página do cliente"
            aria-label={`Página do cliente ${c.nome}`}
            className="inline-grid size-8 place-items-center rounded-md text-suave ring-1 ring-linha transition-colors hover:text-turquesa"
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
