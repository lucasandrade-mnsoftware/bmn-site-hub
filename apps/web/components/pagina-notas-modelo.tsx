/**
 * Página de um modelo de nota (NF-e, CT-e) com o mesmo cabeçalho e tabela.
 * Por enquanto com os DADOS DE EXEMPLO: o sync de NF-e/CT-e (SEFAZ) ainda não grava no banco.
 */
import { TabelaNotas } from "@/components/tabela-notas";
import { AvisoExemplo, CabecalhoPagina, Cartao } from "@/components/ui";
import { listarClientes, listarNotas, obterOrigem } from "@/lib/dados";

const TEXTOS: Record<"nfe" | "cte", { titulo: string; descricao: string }> = {
  nfe: {
    titulo: "NF-e",
    descricao: "Notas fiscais de produtos, entrada e saída do ponto de vista do cliente.",
  },
  cte: {
    titulo: "CT-e",
    descricao: "Conhecimentos de transporte, entrada e saída do ponto de vista do cliente.",
  },
};

export async function PaginaNotasModelo({ modelo }: { modelo: "nfe" | "cte" }) {
  const [origem, notas, clientes] = await Promise.all([
    obterOrigem(),
    listarNotas(),
    listarClientes(),
  ]);
  const { titulo, descricao } = TEXTOS[modelo];

  return (
    <>
      <CabecalhoPagina titulo={titulo} descricao={descricao} />
      {origem.exemplo && <AvisoExemplo />}
      <Cartao>
        <TabelaNotas notas={notas} clientes={clientes} modelo={modelo} />
      </Cartao>
    </>
  );
}
