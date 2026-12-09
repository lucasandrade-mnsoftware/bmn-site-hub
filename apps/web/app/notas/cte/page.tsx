import type { Metadata } from "next";

import { PaginaNotasModelo } from "@/components/pagina-notas-modelo";

export const metadata: Metadata = { title: "CT-e" };

export default function PaginaCte({ searchParams }: PageProps<"/notas/cte">) {
  return <PaginaNotasModelo modelo="cte" searchParams={searchParams} />;
}
