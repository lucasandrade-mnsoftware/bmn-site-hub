import { NOME_REGIME } from "@zen/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { CartaoSincronizacao } from "@/components/cartao-sincronizacao";
import { ConsultarCnd } from "@/components/consultar-cnd";
import { FormCertificado } from "@/components/form-certificado";
import { FormCliente } from "@/components/form-cliente";
import { CabecalhoPagina, Cartao, Etiqueta } from "@/components/ui";
import { ValidadeCertificado } from "@/components/validade-certificado";
import { ApiIndisponivel } from "@/lib/api";
import {
  cndFederalCliente,
  listarCertificados,
  listarEquipe,
  obterCliente,
  sincronizacaoCliente,
} from "@/lib/dados";
import { documento } from "@/lib/formatar";
import type { CndFederal } from "@/lib/tipos";

export const metadata: Metadata = { title: "Opções do cliente" };

type Props = PageProps<"/clientes/[cnpj]/opcoes">;

/** Opções do cliente: cadastro, certificado, sincronização e certidão (o painel fica em /clientes/[cnpj]). */
export default function PaginaOpcoesCliente({ params, searchParams }: Props) {
  return (
    <>
      <VoltarPainel params={params} />
      {/* O CNPJ só existe na requisição: fica dentro do Suspense. */}
      <Suspense
        fallback={<div className="h-96 animate-pulse rounded-2xl bg-(--color-superficie)" />}
      >
        <Conteudo params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Conteudo({ params, searchParams }: Props) {
  const { cnpj } = await params;
  // Vindo do cadastro novo: o cliente foi criado, mas o certificado não foi guardado.
  const falhaCertificado = (await searchParams).certificado;
  const resultado = await Promise.all([
    obterCliente(cnpj),
    listarEquipe(),
    // Sem o status não é motivo para falhar a página inteira.
    sincronizacaoCliente(cnpj).catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
    listarCertificados(cnpj).catch((e: unknown) => {
      unstable_rethrow(e);
      return [];
    }),
    cndFederalCliente(cnpj).catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
  ]).then(
    ([cliente, equipe, sincronizacao, certificados, cnd]) => ({
      cliente,
      equipe,
      sincronizacao,
      certificados,
      cnd,
    }),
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
          <p className="font-medium text-critico">Não foi possível carregar o cliente.</p>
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
  const { cliente, equipe, sincronizacao, certificados } = resultado;
  const atual = certificados.find((c) => c.status === "ativo" || c.status === "vencido");
  if (!cliente) notFound();

  return (
    <>
      <CabecalhoPagina
        titulo={cliente.nome}
        descricao={
          <span className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">{documento(cliente.cnpj)}</span>
            {cliente.regimeTributario && (
              <Etiqueta>{NOME_REGIME[cliente.regimeTributario]}</Etiqueta>
            )}
            {!cliente.ativo && <Etiqueta>Inativo</Etiqueta>}
            {cliente.codigoZen && <Etiqueta>Zen nº {cliente.codigoZen}</Etiqueta>}
          </span>
        }
      />
      <Cartao
        className="mb-6"
        titulo="Zen"
        descricao="Cadastro e notas trazidos do Zen pelo worker. Acontece sozinho ao cadastrar."
      >
        <CartaoSincronizacao cnpj={cliente.cnpj} sincronizacao={sincronizacao} />
      </Cartao>
      <Cartao
        className="mb-6"
        titulo="Certidão federal (RFB/PGFN)"
        descricao="Consulta CND do SERPRO, feita ao cadastrar o cliente e renovada sozinha 15 dias antes de vencer. Válida por 180 dias."
      >
        <CndFederalResumo cnpj={cliente.cnpj} cnd={resultado.cnd} />
      </Cartao>
      <Cartao
        className="mb-6"
        titulo="Certificado digital"
        descricao={
          atual
            ? "Enviar outro substitui o atual. Arquivo e senha ficam cifrados no Infisical."
            : "Nenhum certificado guardado. Envie o A1 (.pfx) do cliente."
        }
      >
        {atual && (
          <dl className="mb-5 grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-suave">Titular</dt>
              <dd>{atual.titularNome ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-suave">Validade</dt>
              <dd>
                <ValidadeCertificado c={atual} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-suave">Enviado</dt>
              <dd>
                {new Date(atual.dataUpload).toLocaleDateString("pt-BR")} · {atual.enviadoPor}
              </dd>
            </div>
          </dl>
        )}
        {typeof falhaCertificado === "string" && !atual && (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-critico-suave px-3 py-2 text-sm text-critico"
          >
            O cliente foi cadastrado, mas o certificado não foi guardado: {falhaCertificado} Envie
            de novo abaixo.
          </p>
        )}
        <FormCertificado cliente={cliente.cnpj} />
      </Cartao>
      <Cartao>
        <div className="p-5">
          {/* key: depois de enviar o certificado, a validade muda e o formulário recarrega. */}
          <FormCliente
            key={cliente.certificadoValidade ?? ""}
            modo="editar"
            cliente={cliente}
            equipe={equipe}
          />
        </div>
      </Cartao>
    </>
  );
}

const TEXTO_CND: Record<CndFederal["situacao"], string> = {
  emitida: "Emitida",
  nao_emitida: "Não emitida: há pendência na Receita ou na PGFN",
  impeditiva: "Não emitida: situação cadastral impeditiva",
  nao_cadastrado: "CNPJ não cadastrado na Receita",
};

function CndFederalResumo({ cnpj, cnd }: { cnpj: string; cnd: CndFederal | null }) {
  if (!cnd) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-suave">
          Ainda não consultada. A consulta acontece na sincronização do cadastro ou aqui (cobrada).
        </p>
        <ConsultarCnd cnpj={cnpj} jaConsultada={false} />
      </div>
    );
  }
  const hoje = new Date().toISOString().slice(0, 10);
  const vencida = cnd.validaAte !== null && cnd.validaAte < hoje;
  const ok = cnd.situacao === "emitida" && !vencida;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-medium ${ok ? "bg-ok-suave text-ok" : "bg-critico-suave text-critico"}`}
      >
        {vencida ? "Vencida" : TEXTO_CND[cnd.situacao]}
      </span>
      {cnd.tipo && (
        <span className="text-suave">
          {cnd.tipo === "negativa" ? "Negativa" : "Positiva com efeitos de negativa"}
        </span>
      )}
      {cnd.validaAte && (
        <span className="text-suave">
          válida até {cnd.validaAte.split("-").reverse().join("/")}
        </span>
      )}
      <span className="text-xs text-apagado">
        consultada em {new Date(cnd.consultadaEm).toLocaleDateString("pt-BR")}
      </span>
      <span className="ml-auto flex items-center gap-2">
        <ConsultarCnd cnpj={cnpj} jaConsultada />
      </span>
      {cnd.temPdf && (
        <a
          href={`/clientes/${cnpj}/cnd/${cnd.id}/pdf`}
          className="rounded-full border border-linha px-3 py-1 text-xs font-medium text-tinta hover:border-turquesa hover:text-turquesa"
        >
          Baixar PDF
        </a>
      )}
    </div>
  );
}

/** Volta para o painel do cliente (o CNPJ só existe na requisição: fica no Suspense). */
function VoltarPainel({ params }: { params: Props["params"] }) {
  return (
    <Suspense fallback={<span className="mb-4 inline-block h-5" />}>
      <LinkPainel params={params} />
    </Suspense>
  );
}

async function LinkPainel({ params }: { params: Props["params"] }) {
  const { cnpj } = await params;
  return (
    <Link
      href={`/clientes/${cnpj}`}
      className="mb-4 inline-block text-sm font-medium text-turquesa hover:underline"
    >
      ← Painel do cliente
    </Link>
  );
}
