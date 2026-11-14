/** Peças visuais comuns às páginas. Estilo do site da BMN: cartões brancos, cantos 2xl. */
import type { ReactNode } from "react";

import type { EstadoCertidao } from "@/lib/regras";
import { IconeAlerta, IconeOk, IconeProibido, IconeRelogio } from "./icones";

export function CabecalhoPagina({
  titulo,
  descricao,
  acoes,
}: {
  titulo: string;
  descricao?: ReactNode;
  acoes?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-marinho sm:text-3xl">{titulo}</h1>
        {descricao && <p className="mt-1.5 text-sm text-suave">{descricao}</p>}
      </div>
      {acoes}
    </header>
  );
}

export function Cartao({
  titulo,
  descricao,
  acao,
  children,
  className = "",
}: {
  titulo?: string;
  descricao?: string;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-linha bg-white p-5 shadow-sm sm:p-6 ${className}`}
    >
      {titulo && (
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold text-tinta">{titulo}</h2>
            {descricao && <p className="mt-0.5 text-sm text-suave">{descricao}</p>}
          </div>
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}

const TOM_INDICADOR = {
  neutro: "bg-turquesa-suave text-turquesa",
  alerta: "bg-alerta-suave text-alerta-texto",
  critico: "bg-critico-suave text-critico",
} as const;

/** Número de destaque (KPI). O ícone e o texto carregam o sentido, não só a cor. */
export function Indicador({
  rotulo,
  valor,
  detalhe,
  icone,
  tom = "neutro",
}: {
  rotulo: string;
  valor: ReactNode;
  detalhe?: ReactNode;
  icone: ReactNode;
  tom?: keyof typeof TOM_INDICADOR;
}) {
  return (
    <div className="rounded-2xl border border-linha bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-suave">{rotulo}</p>
        <span className={`grid size-9 place-items-center rounded-full ${TOM_INDICADOR[tom]}`}>
          {icone}
        </span>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-tinta tabular-nums">{valor}</p>
      {detalhe && <p className="mt-1 text-sm text-suave">{detalhe}</p>}
    </div>
  );
}

const SELO: Record<EstadoCertidao, { rotulo: string; classe: string; icone: ReactNode }> = {
  regular: {
    rotulo: "Regular",
    classe: "bg-ok-suave",
    icone: <IconeOk className="size-3.5 text-ok" />,
  },
  vencendo: {
    rotulo: "Vencendo",
    classe: "bg-alerta-suave",
    icone: <IconeRelogio className="size-3.5 text-alerta" />,
  },
  vencida: {
    rotulo: "Vencida",
    classe: "bg-critico-suave",
    icone: <IconeAlerta className="size-3.5 text-critico" />,
  },
  irregular: {
    rotulo: "Irregular",
    classe: "bg-critico-suave",
    icone: <IconeProibido className="size-3.5 text-critico" />,
  },
};

/** Selo de estado: ícone colorido + rótulo em cor de texto (nunca só a cor). */
export function SeloEstado({ estado, texto }: { estado: EstadoCertidao; texto?: string }) {
  const s = SELO[estado];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium text-tinta ${s.classe}`}
    >
      {s.icone}
      {texto ?? s.rotulo}
    </span>
  );
}

/** Etiqueta neutra (modelo da nota, esfera, grupo...). */
export function Etiqueta({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-linha bg-papel px-2 py-0.5 text-xs font-medium text-suave">
      {children}
    </span>
  );
}

/** Aviso fixo enquanto o dashboard mostra dados de exemplo. */
export function AvisoExemplo() {
  return (
    <p className="mb-6 rounded-xl border border-dashed border-turquesa/50 bg-turquesa-suave/60 px-4 py-2.5 text-sm text-oceano">
      <strong className="font-semibold">Dados de exemplo.</strong> Empresas e valores fictícios, até
      a API do painel ser conectada.
    </p>
  );
}
