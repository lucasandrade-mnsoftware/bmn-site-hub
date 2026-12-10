/**
 * Página de um modelo de nota (NFS-e, NF-e, NFC-e, CT-e): mesmo cabeçalho e formato.
 * Dados reais do banco (sync:notas, Q-Drive do Zen), um mês por vez (?mes=AAAA-MM).
 */
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { TabelaNfse } from "@/components/tabela-nfse";
import { TabelaNotas } from "@/components/tabela-notas";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { painelNfse, painelNotas } from "@/lib/dados";
import type { NotaResumo } from "@/lib/tipos";

type Modelo = NotaResumo["modelo"] | "nfse";
type Busca = Promise<Record<string, string | string[] | undefined>>;

const TEXTOS: Record<Modelo, { titulo: string; descricao: string }> = {
  nfse: {
    titulo: "NFS-e",
    descricao: "Notas fiscais de serviço, prestadas e tomadas pelo cliente (Q-Drive do Zen).",
  },
  nfe: {
    titulo: "NF-e",
    descricao: "Notas fiscais de produtos, entrada e saída do ponto de vista do cliente.",
  },
  nfce: {
    titulo: "NFC-e",
    descricao:
      "Notas de consumidor emitidas pelo cliente. O Zen só captura em alguns estados (não em PE).",
  },
  cte: {
    titulo: "CT-e",
    descricao: "Conhecimentos de transporte, entrada e saída do ponto de vista do cliente.",
  },
};

function mesDe(valor: string | string[] | undefined): string | undefined {
  const v = Array.isArray(valor) ? valor[0] : valor;
  return v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : undefined;
}

export function PaginaNotasModelo({
  modelo,
  searchParams,
}: {
  modelo: Modelo;
  searchParams: Busca;
}) {
  const { titulo, descricao } = TEXTOS[modelo];
  return (
    <>
      <CabecalhoPagina titulo={titulo} descricao={descricao} />
      <Cartao>
        {/* O mês só existe na requisição: fica dentro do Suspense (cacheComponents). */}
        <Suspense fallback={<Carregando />}>
          <Conteudo modelo={modelo} searchParams={searchParams} />
        </Suspense>
      </Cartao>
    </>
  );
}

async function Conteudo({ modelo, searchParams }: { modelo: Modelo; searchParams: Busca }) {
  const mes = mesDe((await searchParams).mes);
  const resultado = await (modelo === "nfse"
    ? painelNfse(mes).then((painel) => ({ tipo: "nfse" as const, painel }))
    : painelNotas(modelo, mes).then((painel) => ({ tipo: "notas" as const, painel }))
  ).catch((erro: unknown) => {
    // Deixa passar o redirecionamento para /login (sessão vencida).
    unstable_rethrow(erro);
    return { erro };
  });

  if ("erro" in resultado) {
    const { erro } = resultado;
    return (
      <div className="px-6 py-10 text-center text-sm text-suave">
        <p className="font-medium text-critico">Não foi possível carregar as notas.</p>
        <p className="mt-1">
          {erro instanceof ApiIndisponivel
            ? "O servidor do painel não respondeu. Tente de novo em instantes."
            : "Tente de novo em instantes. Se continuar, avise o suporte."}
        </p>
      </div>
    );
  }

  const { painel } = resultado;
  if (painel.meses.length === 0) {
    return (
      <div className="px-6 py-10 text-center text-sm text-suave">
        <p className="font-medium text-tinta">
          {/* CT-e é masculino (conhecimento de transporte). */}
          {modelo === "cte" ? "Nenhum" : "Nenhuma"} {TEXTOS[modelo].titulo} por aqui ainda.
        </p>
        <p className="mt-1">
          As notas aparecem automaticamente quando os clientes são sincronizados com o Zen.
        </p>
      </div>
    );
  }
  // key: ao trocar de mês, filtros e paginação recomeçam.
  return resultado.tipo === "nfse" ? (
    <TabelaNfse key={resultado.painel.mes} painel={resultado.painel} />
  ) : (
    <TabelaNotas key={resultado.painel.mes} painel={resultado.painel} />
  );
}

function Carregando() {
  return (
    <div className="animate-pulse space-y-3" aria-label="Carregando notas">
      <div className="h-10 rounded-xl bg-papel" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-16 rounded-xl bg-papel" />
        ))}
      </div>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="h-12 rounded-lg bg-papel/70" />
      ))}
    </div>
  );
}
