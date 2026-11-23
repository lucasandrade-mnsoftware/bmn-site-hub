import type { Metadata } from "next";

import { PaginaNotasModelo } from "@/components/pagina-notas-modelo";

export const metadata: Metadata = { title: "NF-e" };

export default function PaginaNfe() {
  return <PaginaNotasModelo modelo="nfe" />;
}
