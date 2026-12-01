import type { Metadata } from "next";

import { PaginaNotasModelo } from "@/components/pagina-notas-modelo";

export const metadata: Metadata = { title: "NFC-e" };

export default function PaginaNfce({ searchParams }: PageProps<"/notas/nfce">) {
  return <PaginaNotasModelo modelo="nfce" searchParams={searchParams} />;
}
