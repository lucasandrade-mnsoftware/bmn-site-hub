import type { EmissaoFgts, LinhaFgts } from "@/lib/tipos";

const ESTADO: Record<EmissaoFgts["status"], { classe: string; texto: string }> = {
  na_fila: { classe: "bg-papel text-suave", texto: "Na fila" },
  rodando: { classe: "bg-turquesa-suave text-turquesa", texto: "Emitindo…" },
  ok: { classe: "bg-ok-suave text-ok", texto: "Concluída" },
  falhou: { classe: "bg-critico-suave text-critico", texto: "Falhou" },
};

/** Situação do pedido de emissão (fila → rodando → concluída/falhou). */
export function SeloEmissaoFgts({ status }: { status: EmissaoFgts["status"] }) {
  const e = ESTADO[status];
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${e.classe}`}>{e.texto}</span>
  );
}

const LINHA: Record<LinhaFgts["status"], { classe: string; texto: string }> = {
  EMITIDA: { classe: "bg-ok-suave text-ok", texto: "Emitida" },
  "SEM DEBITO": { classe: "bg-papel text-suave", texto: "Sem débito" },
  "SEM PROCURACAO": { classe: "bg-critico-suave text-critico", texto: "Sem procuração" },
  "CERTIFICADO VENCIDO": { classe: "bg-critico-suave text-critico", texto: "Certificado vencido" },
  "LOGIN BLOQUEADO": { classe: "bg-alerta-suave text-alerta-texto", texto: "Login bloqueado" },
  ERRO: { classe: "bg-critico-suave text-critico", texto: "Erro" },
};

/** Resultado de uma guia (ou da empresa, quando não houve guia). */
export function SeloLinhaFgts({ status }: { status: LinhaFgts["status"] }) {
  const e = LINHA[status];
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${e.classe}`}>{e.texto}</span>
  );
}
