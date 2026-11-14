import type { Metadata } from "next";

import { TabelaCertidoes } from "@/components/tabela-certidoes";
import { AvisoExemplo, CabecalhoPagina, Cartao } from "@/components/ui";
import { listarCertidoes, obterOrigem } from "@/lib/dados";
import { data } from "@/lib/formatar";
import { DIAS_ALERTA } from "@/lib/regras";

export const metadata: Metadata = { title: "Certidões" };

export default async function PaginaCertidoes() {
  const [origem, certidoes] = await Promise.all([obterOrigem(), listarCertidoes()]);

  return (
    <>
      <CabecalhoPagina
        titulo="Certidões"
        descricao={`CNDs federais, estaduais e municipais em ${data(origem.dataReferencia)}. Alerta a partir de ${DIAS_ALERTA} dias do vencimento.`}
      />
      {origem.exemplo && <AvisoExemplo />}
      <Cartao>
        <TabelaCertidoes certidoes={certidoes} hoje={origem.dataReferencia} />
      </Cartao>
    </>
  );
}
