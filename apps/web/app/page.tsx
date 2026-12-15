import { redirect } from "next/navigation";

/** Sem visão geral por enquanto (era de dados de exemplo): o painel abre em Clientes. */
export default function Inicio() {
  redirect("/clientes");
}
