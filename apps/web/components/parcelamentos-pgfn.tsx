"use client";

import { type NaturezaPgfn, NOME_NATUREZA_PGFN, type ParcelamentoPgfn } from "@zen/shared";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { documento } from "@/lib/formatar";
import { SeloEmissaoFgts } from "./selos-fgts";

const campo =
  "rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";
const botao =
  "rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60";

const mesAtual = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
const mesBr = (m: string) => m.split("-").reverse().join("/");

async function postar(caminho: string, corpo?: unknown): Promise<string | null> {
  try {
    const r = await fetch(`/painel-api/${caminho}`, {
      method: "POST",
      headers: corpo ? { "Content-Type": "application/json" } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    if (r.ok) return null;
    const d = (await r.json().catch(() => null)) as { erro?: string } | null;
    return d?.erro ?? `Não foi possível (HTTP ${r.status}).`;
  } catch {
    return "Sem conexão com o painel.";
  }
}

export function ParcelamentosPgfn({
  parcelamentos,
  clientes,
}: {
  parcelamentos: ParcelamentoPgfn[];
  clientes: { cnpj: string; nome: string }[];
}) {
  const router = useRouter();
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);
  const emAndamento = parcelamentos.some(
    (p) => p.ultimaEmissao?.status === "na_fila" || p.ultimaEmissao?.status === "rodando",
  );
  useEffect(() => {
    if (!emAndamento) return;
    const t = setInterval(() => router.refresh(), 5_000);
    return () => clearInterval(t);
  }, [emAndamento, router]);

  const avisar = (erro: string | null, ok: string) => {
    setMensagem(erro ? { ok: false, texto: erro } : { ok: true, texto: ok });
    if (!erro) router.refresh();
  };

  return (
    <div className="space-y-6">
      <NovoParcelamento
        clientes={clientes}
        aoCriar={(erro) => avisar(erro, "Parcelamento cadastrado.")}
      />
      {mensagem && (
        <p role="status" className={`text-sm ${mensagem.ok ? "text-ok" : "text-critico"}`}>
          {mensagem.texto}
        </p>
      )}
      {parcelamentos.length === 0 ? (
        <p className="py-6 text-center text-sm text-suave">Nenhum parcelamento cadastrado.</p>
      ) : (
        <div className="-mx-5 overflow-x-auto sm:-mx-6">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-linha text-left text-xs text-suave">
                <th className="px-5 py-2 font-medium sm:px-6">Cliente</th>
                <th className="px-5 py-2 font-medium sm:px-6">Parcelamento</th>
                <th className="px-5 py-2 font-medium sm:px-6">Última guia</th>
                <th className="px-5 py-2 font-medium sm:px-6">Gerar guia</th>
              </tr>
            </thead>
            <tbody>
              {parcelamentos.map((p) => (
                <Linha key={p.id} p={p} avisar={avisar} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-suave">
        A janela abre no computador onde roda o worker com <code>PGFN_ROBO_LOCAL=1</code>. Lá
        aparecem os dados do pedido numa faixa embaixo da página (clique para copiar); o PDF vai
        para a pasta <code>parcelamento/</code>. A janela espera até 15 minutos.
      </p>
    </div>
  );
}

function Linha({
  p,
  avisar,
}: {
  p: ParcelamentoPgfn;
  avisar: (erro: string | null, ok: string) => void;
}) {
  const [competencia, setCompetencia] = useState(mesAtual);
  const [ocupado, setOcupado] = useState(false);
  const e = p.ultimaEmissao;
  const andamento = e?.status === "na_fila" || e?.status === "rodando";

  async function gerar() {
    setOcupado(true);
    avisar(
      await postar(`pgfn/parcelamentos/${p.id}/emitir`, { competencia }),
      "Pedido na fila: a janela do SISPAR abre no computador com o worker PGFN_ROBO_LOCAL=1.",
    );
    setOcupado(false);
  }
  async function desativar() {
    if (!confirm(`Desativar o parcelamento ${p.numero} de ${p.clienteNome}?`)) return;
    avisar(await postar(`pgfn/parcelamentos/${p.id}/desativar`), "Parcelamento desativado.");
  }

  return (
    <tr className="border-b border-grade align-top last:border-0 hover:bg-papel">
      <td className="px-5 py-3 sm:px-6">
        <div className="font-medium text-tinta">{p.clienteNome}</div>
        <div className="text-xs text-apagado tabular-nums">{documento(p.cliente)}</div>
      </td>
      <td className="px-5 py-3 sm:px-6">
        <div className="tabular-nums">{p.numero}</div>
        <div className="text-xs text-suave">
          {NOME_NATUREZA_PGFN[p.natureza]}
          {p.observacao && ` · ${p.observacao}`}
        </div>
      </td>
      <td className="px-5 py-3 sm:px-6">
        {e ? (
          <div className="space-y-1">
            <span className="inline-flex items-center gap-2">
              {mesBr(e.competencia)} <SeloEmissaoFgts status={e.status} />
            </span>
            {e.status === "rodando" && (
              <div className="text-xs text-turquesa">Janela aberta: resolva o captcha.</div>
            )}
            {e.status === "ok" && e.arquivo && (
              <div className="text-xs">
                <a
                  href={`/parcelamentos/pgfn/emissoes/${e.id}/pdf`}
                  className="font-medium text-turquesa hover:underline"
                >
                  Baixar PDF
                </a>
                <div className="text-suave break-all" title={e.arquivo}>
                  {e.armazenamento === "r2" ? "Na nuvem (R2)" : e.arquivo}
                </div>
              </div>
            )}
            {e.erro && <div className="text-xs text-critico">{e.erro}</div>}
          </div>
        ) : (
          <span className="text-suave">Nenhuma ainda</span>
        )}
      </td>
      <td className="px-5 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            className={campo}
            value={competencia}
            onChange={(ev) => setCompetencia(ev.target.value)}
            aria-label="Competência"
          />
          <button
            type="button"
            className={botao}
            onClick={gerar}
            disabled={ocupado || andamento || !competencia}
          >
            {andamento ? "Em andamento…" : "Gerar guia"}
          </button>
          <button
            type="button"
            onClick={desativar}
            className="text-xs text-suave hover:text-critico"
          >
            Desativar
          </button>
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
