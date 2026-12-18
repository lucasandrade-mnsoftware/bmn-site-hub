import Link from "next/link";

/** Abas no topo de uma página (sub-visões do processo), com a ativa sublinhada. */
export function AbasPagina({
  abas,
  ativa,
}: {
  abas: { chave: string; rotulo: string; href: string }[];
  ativa: string;
}) {
  return (
    <nav aria-label="Visões da página" className="mb-5 border-b border-linha">
      <ul className="-mb-px flex gap-1 overflow-x-auto">
        {abas.map((a) => (
          <li key={a.chave}>
            <Link
              href={a.href}
              aria-current={a.chave === ativa ? "page" : undefined}
              className={`block border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                a.chave === ativa
                  ? "border-turquesa text-tinta"
                  : "border-transparent text-suave hover:text-tinta"
              }`}
            >
              {a.rotulo}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
