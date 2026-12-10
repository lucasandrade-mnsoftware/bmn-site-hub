import { redirect } from "next/navigation";

/** Parcelamentos foi separado em Simples Nacional e MEI. */
export default function PaginaParcelamentos() {
  redirect("/parcelamentos/simples");
}
