import type { Metadata } from "next";

import { PaginaNotasModelo } from "@/components/pagina-notas-modelo";

export const metadata: Metadata = { title: "NFS-e" };

export default function PaginaNfse({ searchParams }: PageProps<"/notas/nfse">) {
  return <PaginaNotasModelo modelo="nfse" searchParams={searchParams} />;
}
