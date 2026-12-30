"use client";

import {
  CODIGOS_ORIGEM_DCTFWEB,
  formatarReais,
  intervaloMeses,
  type MesDctfweb,
  ORIGENS_DCTFWEB,
  type OrigemDctfweb,
  origemDaReceitaDctfweb,
  saldoPorOrigemDctfweb,
} from "@zen/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";

import type { GuiaComReciboDctfweb, ReciboDctfweb, RespostaErroIntegra } from "@/lib/tipos";

const campo =
  "rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";

/** Mês anterior em Recife (AAAA-MM): a DCTFWeb de um mês é declarada no seguinte. */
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

type Acao = "recibo" | "guia";

function base64ParaBlob(b64: string): Blob {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "application/pdf" });
}

function salvar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  // Dá tempo ao navegador de começar o download antes de liberar a URL.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/**
 * Recibo (consulta) e guia (emissão) da DCTFWeb de um mês, na hora, pelo Integra (ambos
 * cobrados). O recibo também atualiza a situação do mês (declarada ou não).
 */
export function AcoesDctfweb({
  cnpj,
  debitosPorMes,
  declarados,
  situacoes,
}: {
  cnpj: string;
  /** Débitos da declaração completa de cada mês (AAAA-MM); null = não consultada. */
  debitosPorMes: Record<string, MesDctfweb["debitos"]>;
  /** Meses com recibo gravado (só eles podem consultar a declaração completa). */
  declarados: string[];
  /** Situação e aviso da Receita de cada mês consultado (AAAA-MM). */
  situacoes: Record<string, { situacao: MesDctfweb["situacao"]; aviso: string | null }>;
}) {
  const router = useRouter();
  const [periodo, setPeriodo] = useState(mesAnterior);
  const [ate, setAte] = useState(mesAnterior);
  const [mesRodando, setMesRodando] = useState<string | null>(null);
  const meses = periodo && ate ? intervaloMeses(periodo, ate) : [];
  const [rodando, setRodando] = useState<Acao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  /** Origens marcadas para a guia; nenhuma = guia com todas. */
  const [origens, setOrigens] = useState<OrigemDctfweb[]>([]);
  const [buscandoValores, setBuscandoValores] = useState(false);
  /** "Mandar pro cliente": a guia gerada vai pelo WhatsApp (worker). */
  const [enviar, setEnviar] = useState(false);
  const [avisoEnvio, setAvisoEnvio] = useState<string | null>(null);
  /** Baixar também o PDF do detalhamento (lembrado neste navegador). */
  const [baixarDetalhe, setBaixarDetalhe] = useState(() => {
    try {
      return localStorage.getItem("dctfweb-baixar-detalhamento") === "1";
    } catch {
      return false;
    }
  });
  const trocarBaixarDetalhe = (v: boolean) => {
    setBaixarDetalhe(v);
    try {
      localStorage.setItem("dctfweb-baixar-detalhamento", v ? "1" : "0");
    } catch {}
  };
  // Painel: o mês mais recente do intervalo com valores; senão, com recibo; senão, o "Até".
  const recentes = [...meses].reverse();
  const mesAuto =
    recentes.find((m) => debitosPorMes[m]) ?? recentes.find((m) => declarados.includes(m)) ?? ate;
  // Mês escolhido na fileira do painel; fora do intervalo, volta ao automático.
  const [mesVisto, setMesVisto] = useState<string | null>(null);
  const mesPainel = mesVisto && meses.includes(mesVisto) ? mesVisto : mesAuto;
  const debitos = debitosPorMes[mesPainel] ?? null;
  const saldos = debitos ? saldoPorOrigemDctfweb(debitos) : null;
  const somaMarcadas = saldos
    ? (origens.length > 0 ? origens : CODIGOS_ORIGEM_DCTFWEB).reduce(
        (t, o) => t + (saldos[`${o}`] ?? 0),
        origens.length === 0 ? (saldos.outros ?? 0) : 0,
      )
    : null;

  async function buscarValores() {
    if (!confirm("Consultar a declaração completa deste mês? É uma consulta cobrada no Integra."))
      return;
    setBuscandoValores(true);
    setErro(null);
    try {
      const r = await fetch(`/dctfweb/${encodeURIComponent(cnpj)}/declaracao`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodo: mesPainel }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => null)) as RespostaErroIntegra | null;
        setErro(d?.erro ?? `Não foi possível consultar (HTTP ${r.status}).`);
      }
      router.refresh();
    } catch {
      setErro("Sem conexão com o painel.");
    } finally {
      setBuscandoValores(false);
    }
  }

  const trocarOrigem = (o: OrigemDctfweb) =>
    setOrigens((atual) => (atual.includes(o) ? atual.filter((x) => x !== o) : [...atual, o]));
  const sufixo =
    origens.length > 0
      ? `-${[...origens]
          .sort((a, b) => a - b)
          .map((o) => ORIGENS_DCTFWEB[o].nome.toLowerCase().replace(/\s+/g, ""))
          .join("-")}`
      : "";

  // Um mês por vez; o que falhar fica listado e os outros seguem.
  async function baixar(acao: Acao) {
    setRodando(acao);
    setErro(null);
    setAvisoEnvio(null);
    const falhas: string[] = [];
    const envios: string[] = [];
    for (const mes of meses) {
      setMesRodando(mes);
      const rotulo = mes.split("-").reverse().join("/");
      try {
        const r = await fetch(`/dctfweb/${encodeURIComponent(cnpj)}/${acao}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            periodo: mes,
            ...(acao === "guia" && origens.length > 0 ? { origens } : {}),
            detalhamento: baixarDetalhe,
            ...(acao === "guia" && enviar ? { enviar: true } : {}),
          }),
        });
        if (!r.ok) {
          const d = (await r.json().catch(() => null)) as RespostaErroIntegra | null;
          falhas.push(
            `${rotulo}: ${
              d?.erro ??
              (r.status >= 500
                ? "a Receita ou o servidor não respondeu"
                : `não foi possível concluir (HTTP ${r.status})`)
            }`,
          );
          continue;
        }
        if (acao === "guia") {
          // A guia vem com o recibo quando ele foi consultado agora (mês ainda sem recibo).
          const d = (await r.json()) as GuiaComReciboDctfweb;
          if (d.envio) envios.push(`${rotulo}: ${d.envio}`);
          if (d.recibo) salvar(base64ParaBlob(d.recibo), `recibo-dctfweb-${cnpj}-${mes}.pdf`);
          salvar(base64ParaBlob(d.guia), `guia-dctfweb-${cnpj}-${mes}${sufixo}.pdf`);
          if (d.detalhamento) {
            salvar(base64ParaBlob(d.detalhamento), `detalhamento-dctfweb-${cnpj}-${mes}.pdf`);
          }
        } else {
          const d = (await r.json()) as ReciboDctfweb;
          salvar(base64ParaBlob(d.recibo), `recibo-dctfweb-${cnpj}-${mes}.pdf`);
          if (d.detalhamento) {
            salvar(base64ParaBlob(d.detalhamento), `detalhamento-dctfweb-${cnpj}-${mes}.pdf`);
          }
        }
      } catch {
        falhas.push(`${rotulo}: sem conexão com o painel`);
      }
    }
    if (falhas.length) setErro(falhas.join("\n"));
    if (envios.length) setAvisoEnvio(`Envio ao cliente: ${envios.join("; ")}.`);
    setMesRodando(null);
    setRodando(null);
    router.refresh();
  }

  const botao = "rounded-full px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60";
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Esquerda: mês, ações e as origens que entram na guia. */}
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-suave">De</span>
            <input
              type="month"
              className={campo}
              value={periodo}
              onChange={(e) => {
                const v = e.target.value;
                setPeriodo(v);
                if (v && ate && v > ate) setAte(v);
              }}
              required
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-suave">Até</span>
            <input
              type="month"
              className={campo}
              value={ate}
              onChange={(e) => {
                const v = e.target.value;
                setAte(v);
                if (v && periodo && v < periodo) setPeriodo(v);
              }}
              required
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => baixar("recibo")}
            disabled={rodando !== null || meses.length === 0}
            className={`${botao} border border-linha text-tinta hover:border-turquesa hover:text-turquesa`}
          >
            {rodando === "recibo"
              ? `Consultando ${mesRodando?.split("-").reverse().join("/") ?? ""}…`
              : meses.length > 1
                ? `Recibos (${meses.length})`
                : "Recibo"}
          </button>
          <button
            type="button"
            onClick={() => baixar("guia")}
            disabled={rodando !== null || meses.length === 0}
            className={`${botao} bg-turquesa text-white hover:bg-oceano-claro`}
          >
            {rodando === "guia"
              ? `Gerando ${mesRodando?.split("-").reverse().join("/") ?? ""}…`
              : meses.length > 1
                ? `Gerar ${meses.length} guias`
                : "Gerar guia"}
          </button>
        </div>
        <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-tinta">
          <input
            type="checkbox"
            className="size-3.5 accent-turquesa"
            checked={baixarDetalhe}
            onChange={(e) => trocarBaixarDetalhe(e.target.checked)}
          />
          Baixar detalhamento nesta máquina
        </label>
        <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-tinta">
          <input
            type="checkbox"
            className="size-3.5 accent-turquesa"
            checked={enviar}
            onChange={(e) => setEnviar(e.target.checked)}
          />
          Mandar pro cliente (WhatsApp)
        </label>
        {avisoEnvio && (
          <p role="status" className="text-xs text-ok">
            {avisoEnvio}
          </p>
        )}

        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-suave">
            Guia com as receitas de (nenhuma marcada = todas juntas):
          </legend>
          {CODIGOS_ORIGEM_DCTFWEB.map((o) => {
            const marcada = origens.includes(o);
            const v = saldos?.[`${o}`] ?? 0;
            return (
              <label
                key={o}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ring-1 transition-colors ${
                  marcada ? "bg-turquesa-suave ring-turquesa" : "ring-linha hover:bg-papel"
                }`}
              >
                <input
                  type="checkbox"
                  className="size-4 accent-turquesa"
                  checked={marcada}
                  onChange={() => trocarOrigem(o)}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-sm font-medium ${marcada ? "text-turquesa" : "text-tinta"}`}
                  >
                    {ORIGENS_DCTFWEB[o].nome}
                  </span>
                  <span className="block truncate text-xs text-suave">
                    {ORIGENS_DCTFWEB[o].dica}
                  </span>
                </span>
                {saldos && (
                  <span
                    className={`text-sm font-semibold tabular-nums ${v > 0 ? "text-tinta" : "text-apagado"}`}
                  >
                    {formatarReais(v)}
                  </span>
                )}
              </label>
            );
          })}
        </fieldset>

        <p className="text-xs text-suave">
          Gerar a guia consulta o recibo antes: sem recibo (mês não declarado), a guia não é pedida
          e o mês fica como não declarado. Junto do recibo vem o detalhamento (declaração completa),
          que o sistema lê para mostrar o valor de cada origem. Recibo, detalhamento e guia são
          cobrados no Integra Contador.
        </p>
      </div>

      {/* Direita: o valor do que está marcado, grande, e o detalhe de cada origem. */}
      <div className="min-w-0 space-y-3">
        {meses.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Mês visualizado">
            {meses.map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={m === mesPainel}
                onClick={() => setMesVisto(m)}
                className={`rounded-full px-3 py-1 text-xs font-medium tabular-nums ring-1 transition-colors ${
                  m === mesPainel
                    ? "bg-turquesa-suave text-turquesa ring-turquesa"
                    : debitosPorMes[m]
                      ? "text-tinta ring-linha hover:bg-papel"
                      : "text-apagado ring-linha hover:bg-papel"
                }`}
              >
                {m.split("-").reverse().join("/")}
              </button>
            ))}
          </div>
        )}
        <PainelValores
          periodo={mesPainel}
          debitos={debitos}
          origens={origens}
          declarado={declarados.includes(mesPainel)}
          situacao={situacoes[mesPainel] ?? null}
          erro={erro}
          buscando={buscandoValores}
          ocupado={rodando !== null}
          aoBuscar={buscarValores}
          soma={somaMarcadas}
        />
      </div>
    </div>
  );
}

type Debito = NonNullable<MesDctfweb["debitos"]>[number];

function PainelValores({
  periodo,
  debitos,
  origens,
  declarado,
  buscando,
  ocupado,
  aoBuscar,
  soma,
  situacao,
  erro,
}: {
  /** Situação do mês na Receita (null = nunca consultado). */
  situacao: { situacao: MesDctfweb["situacao"]; aviso: string | null } | null;
  /** Erro do último Recibo/Gerar guia: aparece aqui, no lugar dos valores. */
  erro: string | null;
  periodo: string;
  debitos: MesDctfweb["debitos"];
  origens: OrigemDctfweb[];
  declarado: boolean;
  buscando: boolean;
  ocupado: boolean;
  aoBuscar: () => void;
  soma: number | null;
}) {
  const mes = periodo.split("-").reverse().join("/");
  // Erros conhecidos viram a tela do caso (em aberto, sem procuração), não o texto cru.
  if (erro && /em andamento|n[ãa]o foi transmitida/i.test(erro)) {
    situacao = { situacao: "em_andamento", aviso: erro };
    erro = null;
  } else if (erro && /procura[çc][ãa]o|AcessoNegado/i.test(erro)) {
    situacao = { situacao: "sem_procuracao", aviso: erro };
    erro = null;
  }
  if (erro) {
    return (
      <div
        role="alert"
        className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-2xl bg-critico-suave p-6 text-center ring-1 ring-critico/30"
      >
        <p className="text-sm font-semibold text-critico">A Receita não concluiu</p>
        <p className="whitespace-pre-line text-sm leading-relaxed text-tinta">{erro}</p>
      </div>
    );
  }
  if (!debitos && situacao?.situacao === "em_andamento") {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-2xl bg-alerta-suave p-6 text-center ring-1 ring-alerta-texto/30">
        <p className="text-base font-semibold text-tinta">{mes} está em aberto</p>
        <p className="max-w-md text-sm text-suave">
          A declaração foi fechada (eSocial/Reinf/MIT), mas ainda não foi transmitida: sem
          transmissão não há recibo nem guia. Dá para transmitir aqui mesmo.
        </p>
        <a
          href="#transmissao"
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white hover:bg-oceano-claro"
        >
          Ir para a transmissão
        </a>
      </div>
    );
  }
  if (!debitos && situacao && situacao.situacao !== "declarada") {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-2xl bg-critico-suave p-6 text-center ring-1 ring-critico/30">
        <p className="text-base font-semibold text-tinta">
          {situacao.situacao === "sem_procuracao" ? "Sem procuração" : `Sem recibo de ${mes}`}
        </p>
        <p className="max-w-md text-sm text-suave">
          {situacao.aviso ?? "A Receita não devolveu o recibo deste mês."}
        </p>
      </div>
    );
  }
  if (!debitos) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-2xl bg-papel p-6 text-center ring-1 ring-linha">
        <p className="text-sm text-suave">
          {declarado
            ? `Os valores de ${mes} por origem ainda não foram consultados.`
            : `${mes} ainda não foi consultado: clique em Recibo para ver a situação e os valores.`}
        </p>
        {declarado && (
          <button
            type="button"
            onClick={aoBuscar}
            disabled={buscando || ocupado}
            className="rounded-full px-4 py-2 text-sm font-medium text-turquesa ring-1 ring-turquesa transition-colors hover:bg-turquesa-suave disabled:opacity-60"
          >
            {buscando ? "Consultando a declaração…" : "Ver valores por origem (consulta cobrada)"}
          </button>
        )}
      </div>
    );
  }

  // Agrupa os débitos por origem; "outros" = código sem origem conhecida.
  const grupos = new Map<OrigemDctfweb | "outros", Debito[]>();
  for (const d of debitos) {
    const o = origemDaReceitaDctfweb(d.codigo, d.descricao) ?? "outros";
    grupos.set(o, [...(grupos.get(o) ?? []), d]);
  }
  const mostrar: (OrigemDctfweb | "outros")[] =
    origens.length > 0
      ? [...origens].sort((a, b) => a - b)
      : [
          ...CODIGOS_ORIGEM_DCTFWEB.filter((o) => grupos.has(o)),
          ...(grupos.has("outros") ? (["outros"] as const) : []),
        ];
  const nomes =
    origens.length > 0
      ? origens.map((o) => ORIGENS_DCTFWEB[o].nome).join(" + ")
      : "todas as origens";

  return (
    <div className="space-y-4 rounded-2xl bg-papel p-5 ring-1 ring-linha sm:p-6">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-suave">
          A pagar em {mes} · {nomes}
        </p>
        <p className="mt-1 text-4xl font-bold tracking-tight text-tinta tabular-nums sm:text-5xl">
          {formatarReais(soma ?? 0)}
        </p>
        {origens.length > 1 && (
          <p className="mt-1 text-xs text-suave">Soma das {origens.length} origens marcadas.</p>
        )}
      </div>

      <div className="space-y-3">
        {mostrar.map((o) => {
          const itens = grupos.get(o) ?? [];
          const total = itens.reduce((t, x) => t + x.saldo, 0);
          const nome = o === "outros" ? "Sem origem conhecida" : ORIGENS_DCTFWEB[o].nome;
          return (
            <div key={o} className="rounded-xl bg-(--color-superficie) p-4 ring-1 ring-linha">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold text-tinta">{nome}</span>
                <span className="text-xl font-bold text-tinta tabular-nums">
                  {formatarReais(total)}
                </span>
              </div>
              {itens.length === 0 ? (
                <p className="mt-2 text-xs text-apagado">Nenhum débito desta origem no mês.</p>
              ) : (
                <ul className="mt-2 divide-y divide-linha text-xs">
                  {itens.map((x) => (
                    <li key={x.codigo} className="flex items-baseline justify-between gap-3 py-1.5">
                      <span className="min-w-0 text-suave">
                        <span className="font-medium text-tinta tabular-nums">{x.codigo}</span>{" "}
                        {x.descricao}
                        {x.debito !== x.saldo && (
                          <span className="block text-apagado">
                            Apurado {formatarReais(x.debito)}, com deduções
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-semibold text-tinta tabular-nums">
                        {formatarReais(x.saldo)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
