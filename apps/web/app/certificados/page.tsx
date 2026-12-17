import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { FormCertificado } from "@/components/form-certificado";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ValidadeCertificado } from "@/components/validade-certificado";
import { ApiIndisponivel } from "@/lib/api";
import { listarCertificados, listarClientesCadastrados } from "@/lib/dados";
import type { CertificadoResumo } from "@/lib/tipos";

export const metadata: Metadata = { title: "Certificados" };

export default function PaginaCertificados() {
  return (
    <>
      <CabecalhoPagina
        titulo="Certificados digitais"
        descricao="Certificados A1 do escritório e dos clientes. O arquivo e a senha ficam cifrados no Infisical; aqui só aparecem titular e validade."
      />
      <Suspense
        fallback={<div className="h-64 animate-pulse rounded-2xl bg-(--color-superficie)" />}
      >
        <Conteudo />
      </Suspense>
    </>
  );
}

const ROTULO_STATUS: Record<CertificadoResumo["status"], string> = {
  ativo: "Ativo",
  substituido: "Substituído",
  revogado: "Revogado",
  vencido: "Vencido",
};

async function Conteudo() {
  const resultado = await Promise.all([listarCertificados(), listarClientesCadastrados()]).then(
    ([certificados, clientes]) => ({ certificados, clientes }),
    (erro: unknown) => {
      // Deixa passar o redirecionamento para /login (sessão vencida).
      unstable_rethrow(erro);
      return { erro };
    },
  );
  if ("erro" in resultado) {
    const { erro } = resultado;
    return (
      <Cartao>
        <div className="px-6 py-10 text-center text-sm text-suave">
          <p className="font-medium text-critico">Não foi possível carregar os certificados.</p>
          <p className="mt-1">
            {erro instanceof ApiIndisponivel
              ? "A API não está rodando. Inicie com: pnpm dev"
              : erro instanceof Error
                ? erro.message
                : String(erro)}
          </p>
        </div>
      </Cartao>
    );
  }
  const { certificados, clientes } = resultado;
  return (
    <div className="space-y-6">
      <Cartao
        titulo="Enviar certificado"
        descricao="Ao enviar outro do mesmo dono, o anterior fica como substituído."
      >
        <FormCertificado clientes={clientes.filter((c) => c.ativo)} />
      </Cartao>
      <Cartao titulo="Guardados">
        {certificados.length === 0 ? (
          <p className="py-6 text-center text-sm text-suave">Nenhum certificado guardado ainda.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-linha text-left text-xs text-suave">
                  <th className="px-5 py-2 font-medium sm:px-6">Dono</th>
                  <th className="px-3 py-2 font-medium">Titular</th>
                  <th className="px-3 py-2 font-medium">Validade</th>
                  <th className="px-3 py-2 font-medium">Situação</th>
                  <th className="px-5 py-2 font-medium sm:px-6">Enviado</th>
                </tr>
              </thead>
              <tbody>
                {certificados.map((c) => (
                  <tr key={c.id} className="border-b border-grade last:border-0">
                    <td className="px-5 py-3 sm:px-6">
                      {c.cliente ? (c.clienteNome ?? c.cliente) : "Escritório (BMN)"}
                    </td>
                    <td className="px-3 py-3">
                      <div>{c.titularNome ?? "—"}</div>
                      <div className="text-xs text-apagado">
                        {c.titularDocumento ?? ""} {c.emissor ? `· ${c.emissor}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <ValidadeCertificado c={c} />
                    </td>
                    <td className="px-3 py-3">{ROTULO_STATUS[c.status]}</td>
                    <td className="px-5 py-3 text-xs text-suave sm:px-6">
                      {new Date(c.dataUpload).toLocaleDateString("pt-BR")} · {c.enviadoPor}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>
    </div>
  );
}
