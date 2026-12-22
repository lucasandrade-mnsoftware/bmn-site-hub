import type { CertificadoResumo, MesDctfweb } from "@/lib/tipos";
import { BotaoTransmitirDctfweb } from "./botao-transmitir-dctfweb";

const mesBr = (m: string) => m.split("-").reverse().join("/");

type Requisito = { ok: boolean | null; titulo: string; detalhe: string };

/**
 * Transmissão da DCTFWeb (TRANSDECLARACAO310): mostra o que é
 * necessário, o que este cliente já tem e o botão (mês em andamento + CNPJ como confirmação).
 */
export function TransmissaoDctfweb({
  cnpj,
  meses,
  certificados,
}: {
  cnpj: string;
  meses: MesDctfweb[];
  /** Todos os certificados (o do escritório é o sem cliente). */
  certificados: CertificadoResumo[] | null;
}) {
  const emAndamento = meses.filter((m) => m.situacao === "em_andamento");
  const semProcuracao = meses.some((m) => m.situacao === "sem_procuracao");
  const comResposta = meses.some((m) => m.situacao !== "sem_procuracao");
  const hoje = new Date().toISOString().slice(0, 10);
  const doEscritorio = certificados?.find(
    (c) => c.cliente === null && c.status === "ativo" && c.validoAte >= hoje,
  );

  const requisitos: Requisito[] = [
    {
      ok: semProcuracao ? false : comResposta ? true : null,
      titulo: "Procuração no e-CAC para a BMN",
      detalhe: semProcuracao
        ? "A Receita negou acesso: o cliente precisa dar procuração eletrônica à BMN com o serviço da DCTFWeb."
        : comResposta
          ? "Os recibos responderam: a procuração cobre a DCTFWeb."
          : "Ainda não confirmada: consulte um recibo para testar.",
    },
    {
      ok: certificados === null ? null : Boolean(doEscritorio),
      titulo: "Certificado do escritório (e-CNPJ A1)",
      detalhe: doEscritorio
        ? `Válido até ${doEscritorio.validoAte.split("-").reverse().join("/")}: é ele que assina o XML.`
        : "Envie o e-CNPJ da BMN em Configurações: a declaração precisa ser assinada digitalmente.",
    },
    {
      ok: emAndamento.length > 0,
      titulo: "Declaração em andamento",
      detalhe:
        emAndamento.length > 0
          ? `Aberta e não transmitida: ${emAndamento.map((m) => mesBr(m.periodo)).join(", ")}.`
          : "Só se transmite declaração aberta (fechada no eSocial/Reinf/MIT e ainda não enviada). Nenhum mês consultado está assim.",
    },
    {
      ok: null,
      titulo: "XML da declaração e assinatura",
      detalhe:
        "Automático no clique: baixa o XML (CONSXMLDECLARACAO38), assina com o certificado acima sem alterar nada e envia; a resposta traz o número do recibo.",
    },
  ];

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {requisitos.map((r) => (
          <li key={r.titulo} className="flex gap-3 rounded-xl px-3 py-2.5 ring-1 ring-linha">
            <span
              aria-hidden
              className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold ${
                r.ok === true
                  ? "bg-ok-suave text-ok"
                  : r.ok === false
                    ? "bg-critico-suave text-critico"
                    : "bg-papel text-suave"
              }`}
            >
              {r.ok === true ? "✓" : r.ok === false ? "!" : "?"}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-tinta">{r.titulo}</span>
              <span className="block text-xs text-suave">{r.detalhe}</span>
            </span>
          </li>
        ))}
      </ul>
      <BotaoTransmitirDctfweb cnpj={cnpj} meses={emAndamento.map((m) => m.periodo)} />
      {emAndamento.length === 0 && (
        <p className="text-xs text-apagado">Nenhum mês em andamento para transmitir.</p>
      )}
    </div>
  );
}
