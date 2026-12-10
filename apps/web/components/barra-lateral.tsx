"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type ComponentType,
  type ReactNode,
  Suspense,
  type SVGProps,
  useId,
  useState,
} from "react";

import {
  IconeCertidao,
  IconeChave,
  IconeChevron,
  IconeClientes,
  IconeNota,
  IconePainel,
  IconeParcelamento,
  IconeSimples,
  IconeTarefas,
} from "./icones";

type Icone = ComponentType<SVGProps<SVGSVGElement>>;
type ItemLink = { href: string; rotulo: string; Icone: Icone };
type Grupo = {
  rotulo: string;
  Icone: Icone;
  filhos: { href: string; rotulo: string }[];
};

const ITENS: (ItemLink | Grupo)[] = [
  { href: "/", rotulo: "Visão geral", Icone: IconePainel },
  { href: "/tarefas", rotulo: "Tarefas", Icone: IconeTarefas },
  { href: "/certidoes", rotulo: "Certidões", Icone: IconeCertidao },
  {
    rotulo: "Notas",
    Icone: IconeNota,
    filhos: [
      { href: "/notas/nfse", rotulo: "NFS-e" },
      { href: "/notas/nfe", rotulo: "NF-e" },
      { href: "/notas/nfce", rotulo: "NFC-e" },
      { href: "/notas/cte", rotulo: "CT-e" },
    ],
  },
  {
    rotulo: "Guias",
    Icone: IconeSimples,
    filhos: [
      { href: "/simples", rotulo: "Simples Nacional" },
      { href: "/mei", rotulo: "MEI" },
      { href: "/dctfweb", rotulo: "DCTFWeb" },
    ],
  },
  {
    rotulo: "Parcelamentos",
    Icone: IconeParcelamento,
    filhos: [
      { href: "/parcelamentos/simples", rotulo: "Simples Nacional" },
      { href: "/parcelamentos/mei", rotulo: "MEI" },
    ],
  },
  { href: "/clientes", rotulo: "Clientes", Icone: IconeClientes },
  { href: "/certificados", rotulo: "Certificados", Icone: IconeChave },
];

const ehGrupo = (i: ItemLink | Grupo): i is Grupo => "filhos" in i;

const classeItem = (ativo: boolean) =>
  `flex w-full items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
    ativo ? "bg-white/12 text-white shadow-sm" : "text-white/70 hover:bg-white/8 hover:text-white"
  }`;

/**
 * Navegação: lateral fixa em telas largas, faixa no topo no celular.
 * `configuracoes`: Minha conta e a engrenagem (vem do servidor, que sabe quem está logado).
 */
export function BarraLateral({ configuracoes }: { configuracoes?: ReactNode }) {
  return (
    <aside className="bg-linear-to-b from-marinho to-oceano text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col">
      <div className="flex items-center justify-between px-5 py-4 lg:block lg:px-6 lg:py-8">
        <Link href="/" aria-label="Painel BMN — visão geral">
          {/* Proporção do SVG oficial: 395 × 203 */}
          <Image
            src="/logo-bmn-white.svg"
            alt="BMN Contabilidade Estratégica"
            width={395}
            height={203}
            priority
            className="h-10 w-auto lg:h-16"
          />
        </Link>
        <p className="text-xs font-medium tracking-wide text-ciano uppercase lg:mt-4">
          Painel fiscal
        </p>
      </div>

      <nav
        aria-label="Seções do painel"
        className="rolagem-lateral overflow-x-auto px-3 pb-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-0"
      >
        {/*
          Em rota com parâmetro dinâmico (ex.: /parcelamentos/[cnpj]) o caminho só existe na
          requisição: usePathname suspende. Só o destaque do item ativo espera; o resto da
          barra continua pré-renderizado.
        */}
        <Suspense fallback={<Itens caminho={null} />}>
          <ItensComDestaque />
        </Suspense>
      </nav>

      <div className="flex items-center gap-1 px-3 pb-3 lg:border-t lg:border-white/10 lg:pt-3 lg:pb-0">
        <form action="/sair" method="post" className="flex-1">
          <button
            type="submit"
            className="w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            Sair
          </button>
        </form>
        {configuracoes}
      </div>

      <p className="hidden px-6 py-6 text-xs leading-relaxed text-white/50 lg:block">
        Clareza fiscal para decidir.
        <br />
        Estratégia para crescer.
      </p>
    </aside>
  );
}

function ItensComDestaque() {
  return <Itens caminho={usePathname()} />;
}

/** `caminho` null = ainda sem a rota (pré-renderização): nada destacado. */
function Itens({ caminho }: { caminho: string | null }) {
  const ativo = (href: string) =>
    caminho !== null && (href === "/" ? caminho === "/" : caminho.startsWith(href));

  return (
    <ul className="flex gap-1 lg:flex-col">
      {ITENS.map((item) =>
        ehGrupo(item) ? (
          <ItemGrupo key={item.rotulo} grupo={item} ativo={ativo} />
        ) : (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={ativo(item.href) ? "page" : undefined}
              className={classeItem(ativo(item.href))}
            >
              <item.Icone className={`size-5 ${ativo(item.href) ? "text-ciano" : ""}`} />
              {item.rotulo}
            </Link>
          </li>
        ),
      )}
    </ul>
  );
}

/**
 * Grupo que abre e fecha (ex.: Notas → NFS-e, NF-e, CT-e). Fica aberto sozinho quando a
 * página atual é de um dos filhos; o clique manda mais que isso.
 */
function ItemGrupo({ grupo, ativo }: { grupo: Grupo; ativo: (href: string) => boolean }) {
  const id = useId();
  const dentro = grupo.filhos.some((f) => ativo(f.href));
  const [aberto, setAberto] = useState<boolean | null>(null);
  const expandido = aberto ?? dentro;

  return (
    <li className="flex items-center gap-1 lg:block">
      <button
        type="button"
        aria-expanded={expandido}
        aria-controls={id}
        onClick={() => setAberto(!expandido)}
        className={classeItem(dentro && !expandido)}
      >
        <grupo.Icone className={`size-5 ${dentro ? "text-ciano" : ""}`} />
        {grupo.rotulo}
        <IconeChevron
          className={`ml-auto size-4 transition-transform ${expandido ? "rotate-180" : ""}`}
        />
      </button>
      <ul
        id={id}
        hidden={!expandido}
        className="flex gap-1 lg:mt-1 lg:ml-5 lg:flex-col lg:border-l lg:border-white/15 lg:pl-3"
      >
        {grupo.filhos.map((f) => (
          <li key={f.href}>
            <Link
              href={f.href}
              aria-current={ativo(f.href) ? "page" : undefined}
              className={`block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                ativo(f.href)
                  ? "bg-white/12 text-white shadow-sm"
                  : "text-white/70 hover:bg-white/8 hover:text-white"
              }`}
            >
              {f.rotulo}
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}
