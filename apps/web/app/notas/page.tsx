import type { Metadata } from "next";

import { TabelaNotas } from "@/components/tabela-notas";
import { AvisoExemplo, CabecalhoPagina, Cartao } from "@/components/ui";
import { listarClientes, listarNotas, obterOrigem } from "@/lib/dados";

export const metadata: Metadata = { title: "Notas fiscais" };

export default async function PaginaNotas() {
  const [origem, notas, clientes] = await Promise.all([
    obterOrigem(),
    listarNotas(),
    listarClientes(),
  ]);

  return (
    <>
      <CabecalhoPagina
        titulo="Notas fiscais"
        descricao="NF-e, NFC-e e CT-e do Q-Drive. Entrada e saída do ponto de vista do cliente."
      />
      {origem.exemplo && <AvisoExemplo />}
      <Cartao>
        <TabelaNotas notas={notas} clientes={clientes} />
      </Cartao>
    </>
  );
}
