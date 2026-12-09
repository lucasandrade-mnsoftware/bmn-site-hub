import type { CertificadoResumo } from "@/lib/tipos";

export const dataBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

function diasAte(data: string): number {
  return Math.ceil((Date.parse(`${data}T23:59:59`) - Date.now()) / 86_400_000);
}

/** Data de validade com selo: verde, amarelo (até 30 dias) ou vermelho (vencido). */
export function ValidadeCertificado({ c }: { c: CertificadoResumo }) {
  if (c.status !== "ativo" && c.status !== "vencido") {
    return <span className="text-apagado">{dataBr(c.validoAte)}</span>;
  }
  const dias = diasAte(c.validoAte);
  const tom =
    dias < 0
      ? "bg-critico-suave text-critico"
      : dias <= 30
        ? "bg-alerta-suave text-alerta-texto"
        : "bg-ok-suave text-ok";
  const texto = dias < 0 ? "vencido" : dias === 0 ? "vence hoje" : `${dias} dias`;
  return (
    <span className="inline-flex items-center gap-2">
      {dataBr(c.validoAte)}
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tom}`}>{texto}</span>
    </span>
  );
}
