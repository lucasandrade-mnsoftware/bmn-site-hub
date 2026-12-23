/**
 * Emissão das guias do FGTS Digital (GFD) pelo portal, com Playwright (não há API). Recebe
 * CNPJs e uma competência (MM/AAAA), entra com o certificado e devolve uma linha por guia,
 * com o PDF.
 *
 * Ordem do certificado: 1º o do escritório (um login para várias empresas, troca de perfil
 * para Procurador); se a troca falhar, o e-CNPJ da empresa (contexto separado). Sessão que
 * cai (volta ao gov.br) loga de novo e repete a empresa (até 2x). CAPTCHA = LOGIN BLOQUEADO,
 * sem contornar. Guia já registrada (CNPJ + competência + tipo + vencimento) não é reemitida.
 * Em ERRO: screenshot + HTML em `evidencias`. Nunca registra senha, PFX ou cookies; o contexto
 * do navegador é descartado no fim.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  abrirCertificadoAtivo,
  clientes,
  type Db,
  guias,
  registrarGuia,
  salvarPdfGuia,
} from "@zen/db";
import type { Cofre } from "@zen/dfe-client";
import { and, eq, sql } from "drizzle-orm";
import { type Browser, type BrowserContext, chromium, type Page } from "playwright";
import { rotuloCnpj } from "../cadastro-zen.ts";
import { CertificadoFgtsInvalido, prepararCertificado } from "./certificado.ts";
import {
  competenciaParaPeriodo,
  dataParaIso,
  ehCompetencia,
  type LinhaGuiaFgts,
  type StatusGuiaFgts,
  type ViaFgts,
} from "./leitura.ts";
import {
  emitirBloco,
  entrar,
  LoginBloqueado,
  pesquisarGuias,
  SemProcuracao,
  SessaoCaiu,
  TelaInesperada,
  trocarPerfilProcurador,
} from "./portal.ts";

export type DependenciasFgts = {
  db: Db;
  cofre: Cofre;
  /** Pasta das evidências de erro (screenshot + HTML). Dados de clientes: fora do git. */
  evidencias: string;
  log?: (mensagem: string) => void;
  /** Para testes: abre o navegador. Padrão: Chromium headless. */
  abrirNavegador?: () => Promise<Browser>;
  /** Janela visível (tela do servidor): tempo para a pessoa resolver o CAPTCHA. 0 = desiste. */
  esperaCaptchaMs?: number;
};

const pausa = (min: number, max: number) =>
  new Promise((ok) => setTimeout(ok, min + Math.random() * (max - min)));

/** Linha sem guia (status da empresa inteira). */
function linhaDaEmpresa(
  cnpj: string,
  razaoSocial: string | null,
  competencia: string,
  status: StatusGuiaFgts,
  via: ViaFgts | null,
  detalhe: string | null,
): LinhaGuiaFgts {
  return {
    cnpj,
    razaoSocial,
    competencia,
    tipo: null,
    vencimento: null,
    valor: null,
    pdf: null,
    via,
    status,
    detalhe,
  };
}

async function salvarEvidencia(
  deps: DependenciasFgts,
  page: Page | null,
  cnpj: string,
): Promise<string | null> {
  if (!page) return null;
  try {
    await mkdir(deps.evidencias, { recursive: true });
    const base = join(deps.evidencias, `${cnpj}-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    await page.screenshot({ path: `${base}.png`, fullPage: true });
    await writeFile(`${base}.html`, await page.content());
    return base;
  } catch {
    return null;
  }
}

async function nomeDoCliente(db: Db, cnpj: string): Promise<string | null> {
  const [c] = await db
    .select({ nome: clientes.nome })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  return c?.nome ?? null;
}

/** Guia já registrada (não reemitir)? */
async function jaEmitida(db: Db, cnpj: string, periodo: string, tipo: string, vencimento: string) {
  const [g] = await db
    .select({ id: guias.id })
    .from(guias)
    .where(
      and(
        eq(guias.cliente, cnpj),
        eq(guias.tipo, "fgts"),
        eq(guias.periodo, periodo),
        eq(guias.vencimento, vencimento),
        sql`${guias.detalhe}->>'tipoGuia' = ${tipo}`,
      ),
    )
    .limit(1);
  return g?.id ?? null;
}

/** Abre um contexto com o certificado. null + status quando o certificado não serve. */
async function abrirContexto(
  navegador: Browser,
  certificado: { pfx: Buffer; senha: string } | null,
): Promise<{ contexto: BrowserContext } | { status: StatusGuiaFgts; detalhe: string }> {
  if (!certificado) return { status: "ERRO", detalhe: "Certificado não cadastrado." };
  try {
    const pronto = prepararCertificado(certificado.pfx, certificado.senha);
    if (pronto.validoAte.getTime() < Date.now()) {
      return {
        status: "CERTIFICADO VENCIDO",
        detalhe: `Venceu em ${pronto.validoAte.toISOString().slice(0, 10)}.`,
      };
    }
    const contexto = await navegador.newContext({
      clientCertificates: [pronto.playwright],
      acceptDownloads: true,
      locale: "pt-BR",
      // Cabe na tela virtual do servidor (1366×768) quando a janela é visível.
      viewport: { width: 1366, height: 680 },
    });
    return { contexto };
  } catch (e) {
    if (e instanceof CertificadoFgtsInvalido) return { status: "ERRO", detalhe: e.message };
    throw e;
  }
}

/** Emite todas as guias de UMA empresa na página já logada (e no perfil certo). */
async function emitirNaPagina(
  deps: DependenciasFgts,
  page: Page,
  cnpj: string,
  razaoSocial: string | null,
  competencia: string,
  via: ViaFgts,
): Promise<LinhaGuiaFgts[]> {
  const periodo = competenciaParaPeriodo(competencia);
  const blocos = await pesquisarGuias(page, competencia);
  if (blocos.length === 0) {
    return [
      linhaDaEmpresa(
        cnpj,
        razaoSocial,
        competencia,
        "SEM DEBITO",
        via,
        "O portal informou que não há débito.",
      ),
    ];
  }
  const linhas: LinhaGuiaFgts[] = [];
  for (const bloco of blocos) {
    const base = {
      cnpj,
      razaoSocial,
      competencia,
      tipo: bloco.tipo,
      vencimento: bloco.vencimento,
      valor: bloco.valor,
      via,
    };
    const vencimentoIso = dataParaIso(bloco.vencimento);
    const existente = await jaEmitida(deps.db, cnpj, periodo, bloco.tipo, vencimentoIso);
    if (existente !== null) {
      linhas.push({
        ...base,
        pdf: null,
        status: "EMITIDA",
        detalhe: "Já emitida antes: não reemitida.",
        guiaId: existente,
      });
      continue;
    }
    const { pdf, como } = await emitirBloco(page, bloco);
    deps.log?.(
      `[fgts] ${rotuloCnpj(cnpj)} ${bloco.tipo} ${bloco.vencimento}: PDF chegou por ${como}.`,
    );
    // Registra a guia e guarda o PDF (o painel baixa depois, sem rodar o robô de novo).
    const guiaId = await registrarGuia(deps.db, {
      cliente: cnpj,
      tipo: "fgts",
      periodo,
      vencimento: vencimentoIso,
      valores: bloco.valor === null ? null : { total: bloco.valor },
      detalhe: { tipoGuia: bloco.tipo, via, comoPdf: como },
      origem: "envio",
    })
      .then(async (id) => {
        await salvarPdfGuia(deps.db, id, pdf);
        return id;
      })
      .catch((e) => {
        deps.log?.(
          `[fgts] ${rotuloCnpj(cnpj)}: guia emitida, mas não registrada (${(e as Error).message.slice(0, 80)}).`,
        );
        return null;
      });
    linhas.push({ ...base, pdf, status: "EMITIDA", detalhe: null, comoPdf: como, guiaId });
  }
  return linhas;
}

/** Caminho do e-CNPJ da própria empresa, num contexto separado. */
async function viaEcnpj(
  deps: DependenciasFgts,
  navegador: Browser,
  cnpj: string,
  razaoSocial: string | null,
  competencia: string,
  // Por que o caminho do escritório não serviu (falha no login dele, ou sem procuração).
  motivo: { status: StatusGuiaFgts; detalhe: string },
): Promise<LinhaGuiaFgts[]> {
  const certificado = await abrirCertificadoAtivo(deps.db, cnpj, deps.cofre.decifrar);
  if (!certificado) {
    return [
      linhaDaEmpresa(cnpj, razaoSocial, competencia, motivo.status, "PROCURACAO", motivo.detalhe),
    ];
  }
  const aberto = await abrirContexto(navegador, certificado);
  if (!("contexto" in aberto)) {
    return [linhaDaEmpresa(cnpj, razaoSocial, competencia, aberto.status, "ECNPJ", aberto.detalhe)];
  }
  const page = await aberto.contexto.newPage();
  try {
    await entrar(page, deps.esperaCaptchaMs);
    return await emitirNaPagina(deps, page, cnpj, razaoSocial, competencia, "ECNPJ");
  } catch (e) {
    return [await linhaDeErro(deps, page, cnpj, razaoSocial, competencia, "ECNPJ", e)];
  } finally {
    await aberto.contexto.close().catch(() => {});
  }
}

async function linhaDeErro(
  deps: DependenciasFgts,
  page: Page | null,
  cnpj: string,
  razaoSocial: string | null,
  competencia: string,
  via: ViaFgts,
  e: unknown,
): Promise<LinhaGuiaFgts> {
  const evidencia = await salvarEvidencia(deps, page, cnpj);
  if (e instanceof LoginBloqueado) {
    const msg = evidencia ? `${e.message} Evidência: ${evidencia}.*` : e.message;
    return linhaDaEmpresa(cnpj, razaoSocial, competencia, "LOGIN BLOQUEADO", via, msg);
  }
  const msg =
    e instanceof TelaInesperada
      ? e.message
      : `Falha inesperada: ${(e as Error).message.slice(0, 200)}`;
  return linhaDaEmpresa(
    cnpj,
    razaoSocial,
    competencia,
    "ERRO",
    via,
    evidencia ? `${msg} Evidência: ${evidencia}.*` : msg,
  );
}

/**
 * Emite as guias do FGTS Digital de cada CNPJ na competência (MM/AAAA). Uma empresa por vez,
 * pausa de 2 a 4 s entre elas. Devolve uma linha por guia (ou por empresa, sem guia).
 */
export async function emitirGuiasFgts(
  deps: DependenciasFgts,
  cnpjs: string[],
  competencia: string,
): Promise<LinhaGuiaFgts[]> {
  if (!ehCompetencia(competencia)) throw new Error("Competência deve ser MM/AAAA.");
  const navegador = await (deps.abrirNavegador ?? (() => chromium.launch({ headless: true })))();
  const linhas: LinhaGuiaFgts[] = [];
  let escritorio: { contexto: BrowserContext; page: Page } | null = null;
  try {
    // Login do escritório (uma vez para todas as empresas).
    const certEscritorio = await abrirCertificadoAtivo(deps.db, null, deps.cofre.decifrar);
    const aberto = await abrirContexto(navegador, certEscritorio);
    let falhaEscritorio: { status: StatusGuiaFgts; detalhe: string } | null = null;
    if ("contexto" in aberto) {
      const page = await aberto.contexto.newPage();
      escritorio = { contexto: aberto.contexto, page };
      try {
        await entrar(page, deps.esperaCaptchaMs);
      } catch (e) {
        const l = await linhaDeErro(deps, page, "escritorio", null, competencia, "PROCURACAO", e);
        falhaEscritorio = { status: l.status, detalhe: `Login do escritório: ${l.detalhe ?? ""}` };
      }
    } else {
      falhaEscritorio = {
        status: aberto.status,
        detalhe: `Certificado do escritório: ${aberto.detalhe}`,
      };
    }

    for (const [i, cnpj] of cnpjs.entries()) {
      if (i > 0) await pausa(2_000, 4_000);
      const razaoSocial = await nomeDoCliente(deps.db, cnpj);
      if (!escritorio || falhaEscritorio) {
        // Sem o escritório: só o e-CNPJ da empresa.
        linhas.push(
          ...(await viaEcnpj(
            deps,
            navegador,
            cnpj,
            razaoSocial,
            competencia,
            falhaEscritorio ?? { status: "SEM PROCURACAO", detalhe: "" },
          )),
        );
        continue;
      }
      for (let tentativa = 1; ; tentativa++) {
        try {
          const nomePortal = await trocarPerfilProcurador(escritorio.page, cnpj);
          linhas.push(
            ...(await emitirNaPagina(
              deps,
              escritorio.page,
              cnpj,
              razaoSocial ?? nomePortal,
              competencia,
              "PROCURACAO",
            )),
          );
          break;
        } catch (e) {
          if (e instanceof SessaoCaiu && tentativa <= 2) {
            deps.log?.(
              `[fgts] ${rotuloCnpj(cnpj)}: sessão caiu, entrando de novo (${tentativa}/2).`,
            );
            await entrar(escritorio.page, deps.esperaCaptchaMs);
            continue;
          }
          if (e instanceof SemProcuracao) {
            linhas.push(
              ...(await viaEcnpj(deps, navegador, cnpj, razaoSocial, competencia, {
                status: "SEM PROCURACAO",
                detalhe: e.message,
              })),
            );
            break;
          }
          linhas.push(
            await linhaDeErro(
              deps,
              escritorio.page,
              cnpj,
              razaoSocial,
              competencia,
              "PROCURACAO",
              e,
            ),
          );
          break;
        }
      }
    }
    return linhas;
  } finally {
    await escritorio?.contexto.close().catch(() => {});
    await navegador.close().catch(() => {});
  }
}
