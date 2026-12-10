import type { Metadata } from "next";

import { PaginaParcelamentos } from "@/components/pagina-parcelamentos";

export const metadata: Metadata = { title: "Parcelamentos do Simples" };

export default function Pagina() {
  return <PaginaParcelamentos grupo="simples" />;
}
