"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { dataLocal } from "@/lib/formatar";
import type { ResumoSincronizacao, SincronizacaoCliente } from "@/lib/tipos";
import { IconeAlerta, IconeOk, IconeRelogio, IconeSincronizar } from "./icones";

export const STATUS_SINCRONIZACAO: Record<
  SincronizacaoCliente["status"],
  { rotulo: string; fundo: string; icone: React.ReactNode }
> = {
  na_fila: {
    rotulo: "Na fila",
    fundo: "bg-papel",
    icone: <IconeRelogio className="size-4 text-suave" />,
  },
  rodando: {
    rotulo: "Sincronizando…",
    fundo: "bg-turquesa-suave",
    icone: <IconeSincronizar className="size-4 animate-spin text-turquesa" />,
  },
  ok: {
    rotulo: "Sincronizado",
    fundo: "bg-ok-suave",
    icone: <IconeOk className="size-4 text-ok" />,
  },
  falhou: {
    rotulo: "Falhou",
    fundo: "bg-critico-suave",
    icone: <IconeAlerta className="size-4 text-critico" />,
  },
};

/**
 * Situação da sincronização do cliente com o Zen (cadastro + notas), feita pelo worker do
 * ingest. Enquanto estiver na fila ou rodando, recarrega os dados a cada 4 segundos.
 */
export function CartaoSincronizacao({
  cnpj,
  sincronizacao,
}: {
  cnpj: string;
  sincronizacao: SincronizacaoCliente | null;
}) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const emAndamento = sincronizacao?.status === "na_fila" || sincronizacao?.status === "rodando";

  useEffect(() => {
    if (!emAndamento) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [emAndamento, router]);

  async function sincronizar() {
    setErro(null);
    setEnviando(true);
    try {
      const r = await fetch(`/painel-api/clientes/${cnpj}/sincronizar`, { method: "POST" });
      if (!r.ok) {
        const e = (await r.json().catch(() => null)) as { erro?: string } | null;
        setErro(e?.erro ?? `Falha na API (HTTP ${r.status}).`);
        return;
      }
      router.refresh();
    } catch {
      setErro("Sem conexão com o painel.");
    } finally {
      setEnviando(false);
    }
  }

  const s = sincronizacao ? STATUS_SINCRONIZACAO[sincronizacao.status] : null;
  const notas = sincronizacao?.resumo?.notas;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-2 text-sm">
        {!sincronizacao || !s ? (
          <p className="text-suave">Este cliente ainda não foi sincronizado.</p>
        ) : (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-tinta ${s.fundo}`}
              >
                {s.icone}
                {s.rotulo}
              </span>
              <span className="text-xs text-apagado">
                {sincronizacao.origem === "cadastro"
                  ? "automática no cadastro"
                  : sincronizacao.origem === "abertura"
                    ? "automática ao abrir"
                    : sincronizacao.origem === "agenda"
                      ? "automática do mês"
                      : "pedida no botão"}{" "}
                · notas desde {sincronizacao.desde.split("-").reverse().join("/")}
                {sincronizacao.terminadoEm
                  ? ` · terminou ${dataLocal(sincronizacao.terminadoEm)}`
                  : ` · pedida ${dataLocal(sincronizacao.pedidoEm)}`}
              </span>
            </p>
            {sincronizacao.status === "na_fila" && (
              <p className="text-xs text-suave">
                Esperando o worker. Se não andar, confira se o `pnpm dev` está rodando (ele sobe o
                worker do ingest).
              </p>
            )}
            {notas && (
              <p className="text-suave tabular-nums">
                NF-e <strong className="text-tinta">{notas.nfe}</strong> · NFC-e{" "}
                <strong className="text-tinta">{notas.nfce}</strong> · CT-e{" "}
                <strong className="text-tinta">{notas.cte}</strong> · NFS-e{" "}
                <strong className="text-tinta">{notas.nfse}</strong>
                {sincronizacao.resumo?.cadastro === "fora-do-zen" && " · cliente não está no Zen"}
              </p>
            )}
            <LinhaIntegra resumo={sincronizacao.resumo} />
            {sincronizacao.erro && (
              <p className="break-words text-xs text-critico">{sincronizacao.erro}</p>
            )}
          </>
        )}
        {erro && (
          <p role="alert" className="text-xs text-critico">
            {erro}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={sincronizar}
        disabled={enviando || emAndamento}
        className="shrink-0 rounded-full border border-linha px-4 py-2 text-sm font-medium text-tinta hover:border-turquesa hover:text-turquesa disabled:opacity-60"
      >
        {enviando ? "Pedindo…" : emAndamento ? "Sincronizando…" : "Sincronizar"}
      </button>
    </div>
  );
}

const TEXTO_SIMPLES: Record<NonNullable<ResumoSincronizacao["simples"]>["situacao"], string> = {
  consultado: "consultado",
  "fora-do-simples": "não aparece no Simples (ignorado)",
  "nao-simples": "não consultado (regime não é Simples)",
  "sem-integra": "não consultado (Integra não configurado)",
  falhou: "falhou (tente de novo mais tarde)",
};

const TEXTO_PARCELAMENTOS: Record<
  NonNullable<ResumoSincronizacao["parcelamentos"]>["situacao"],
  string
> = {
  consultado: "consultados",
  fora: "não é Simples nem MEI (ignorado)",
  "nao-simples": "não consultados (regime não é Simples/MEI)",
  "sem-integra": "não consultados (Integra não configurado)",
  falhou: "falhou em alguma modalidade",
};

const TEXTO_MEI: Record<NonNullable<ResumoSincronizacao["mei"]>["situacao"], string> = {
  consultado: "consultado",
  pulado: "não consultado (é do Simples)",
  "nao-simples": "não consultado (regime não é Simples/MEI)",
  "sem-integra": "não consultado (Integra não configurado)",
  falhou: "falhou (tente de novo mais tarde)",
};

/** Simples e parcelamentos (Integra Contador), só na sincronização do cadastro. */
function LinhaIntegra({ resumo }: { resumo: ResumoSincronizacao | null }) {
  const { simples, mei, parcelamentos, dctfweb, cnd } = resumo ?? {};
  if (!simples && !mei && !parcelamentos && !dctfweb) return null;
  const partes: { rotulo: string; texto: string }[] = [];
  if (simples) {
    partes.push({
      rotulo: "Simples",
      texto:
        TEXTO_SIMPLES[simples.situacao] +
        (simples.situacao === "consultado" ? ` (${simples.anos.join(", ")})` : ""),
    });
  }
  if (cnd) {
    partes.push({
      rotulo: "CND federal",
      texto:
        cnd.situacao === "emitida"
          ? `emitida${cnd.validaAte ? ` (válida até ${cnd.validaAte.split("-").reverse().join("/")})` : ""}`
          : cnd.situacao === "nao_emitida"
            ? "não emitida (há pendência na Receita ou PGFN)"
            : cnd.situacao === "impeditiva"
              ? "não emitida (situação cadastral impeditiva)"
              : cnd.situacao === "nao_cadastrado"
                ? "CNPJ não cadastrado na Receita"
                : cnd.situacao === "sem-cnd"
                  ? "não consultada (Consulta CND não configurada)"
                  : "falhou (tente de novo mais tarde)",
    });
  }
  if (mei) {
    partes.push({
      rotulo: "MEI",
      texto:
        mei.situacao === "consultado"
          ? `${mei.dividas} débito(s) em dívida ativa`
          : TEXTO_MEI[mei.situacao],
    });
  }
  if (dctfweb) {
    const mes = dctfweb.periodo ? dctfweb.periodo.split("-").reverse().join("/") : "";
    partes.push({
      rotulo: "DCTFWeb",
      texto:
        dctfweb.situacao === "consultado"
          ? `${mes} ${dctfweb.declarada ? "declarada" : dctfweb.emAndamento ? "em andamento (não transmitida)" : "sem recibo"}` +
            (dctfweb.meses && dctfweb.meses > 1
              ? ` · ${dctfweb.declarados ?? 0} de ${dctfweb.meses} meses declarados`
              : "")
          : dctfweb.situacao === "sem-funcionarios"
            ? "não consultada (sem funcionários no cadastro)"
            : dctfweb.situacao === "sem-integra"
              ? "não consultada (Integra não configurado)"
              : "falhou (tente de novo mais tarde)",
    });
  }
  if (parcelamentos) {
    const grupo =
      parcelamentos.grupo === "mei" ? " do MEI" : parcelamentos.grupo ? " do Simples" : "";
    partes.push({
      rotulo: `Parcelamentos${grupo}`,
      texto:
        parcelamentos.situacao === "consultado"
          ? `${parcelamentos.total} encontrado(s), ${parcelamentos.ativos} ativo(s)`
          : TEXTO_PARCELAMENTOS[parcelamentos.situacao],
    });
  }
  return (
    <p className="text-suave">
      {partes.map((p, i) => (
        <span key={p.rotulo}>
          {i > 0 && " · "}
          {p.rotulo}: <span className="text-tinta">{p.texto}</span>
        </span>
      ))}
    </p>
  );
}
