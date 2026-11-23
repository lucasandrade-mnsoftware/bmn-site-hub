import type { Metadata } from "next";

import { PaginaNotasModelo } from "@/components/pagina-notas-modelo";

export const metadata: Metadata = { title: "CT-e" };

export default function PaginaCte() {
  return <PaginaNotasModelo modelo="cte" />;
}
