import type { MesDctfweb } from "@/lib/tipos";

const ESTILO: Record<MesDctfweb["situacao"], { classe: string; texto: string }> = {
  declarada: { classe: "bg-ok-suave text-ok", texto: "Declarada" },
  em_andamento: { classe: "bg-alerta-suave text-alerta-texto", texto: "Em andamento" },
  sem_procuracao: { classe: "bg-critico-suave text-critico", texto: "Sem procuração" },
  sem_recibo: { classe: "bg-critico-suave text-critico", texto: "Sem recibo" },
};

/** Selo da situação de um mês da DCTFWeb (o aviso da Receita aparece ao passar o mouse). */
export function SeloDctfweb({ mes }: { mes: MesDctfweb }) {
  const e = ESTILO[mes.situacao];
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${e.classe}`}
      title={mes.aviso ?? undefined}
    >
      {e.texto}
    </span>
  );
}
