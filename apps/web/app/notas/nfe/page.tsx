import type { Metadata } from "next";

import { PaginaNotasModelo } from "@/components/pagina-notas-modelo";

export const metadata: Metadata = { title: "NF-e" };

export default function PaginaNfe({ searchParams }: PageProps<"/notas/nfe">) {
  return <PaginaNotasModelo modelo="nfe" searchParams={searchParams} />;
}
