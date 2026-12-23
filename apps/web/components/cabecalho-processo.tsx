import Link from "next/link";

/** Cabeçalho padrão das páginas de processo (Simples, MEI, DCTFWeb): título, descrição e ação. */
export function CabecalhoProcesso({
  titulo,
  descricao,
  acao,
}: {
  titulo: string;
  descricao: string;
  acao?: { href: string; rotulo: string };
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-(--color-titulo) sm:text-3xl">
          {titulo}
        </h1>
        <p className="mt-1 text-sm text-suave">{descricao}</p>
      </div>
      {acao && (
        <Link
          href={acao.href}
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro"
        >
          {acao.rotulo}
        </Link>
      )}
    </div>
  );
}
