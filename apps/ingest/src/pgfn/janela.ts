/// <reference lib="dom" />
/**
 * Guia do mês de um parcelamento da PGFN. Não há API e o portal tem captcha: o robô abre o
 * SISPAR numa janela VISÍVEL (só no worker local), mostra uma faixa com os dados do
 * pedido, tenta preencher CNPJ e número do parcelamento e espera a pessoa resolver o captcha
 * e gerar o DARF. O PDF baixado (ou aberto numa aba) vai para a pasta `parcelamento/`.
 * Nada aqui resolve ou contorna o captcha.
 *
 * Perfil persistente em `.pgfn-navegador/`: o login no gov.br fica salvo entre pedidos.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { clientes, type Db, pgfnEmissoes, pgfnParcelamentos } from "@zen/db";
import { mascararDocumentos } from "@zen/dfe-client";
import { NOME_NATUREZA_PGFN, type PedidoPgfnParcela } from "@zen/shared";
import { eq } from "drizzle-orm";
import { type BrowserContext, chromium, type Page } from "playwright";

export const URL_SISPAR =
  "https://sisparnet.pgfn.fazenda.gov.br/sisparInternet/internet/darf/consultaParcelamentoDarfInternet.xhtml";
/** Quanto a janela espera a pessoa gerar a guia. */
const ESPERA_PESSOA = 15 * 60_000;

export type ConfigJanelaPgfn = {
  /** Pasta dos PDFs (padrão: `parcelamento/` na pasta atual). */
  pasta: string;
  /** Perfil do Chromium (login salvo). */
  perfil: string;
  url: string;
};

export function configJanelaPgfn(env: NodeJS.ProcessEnv): ConfigJanelaPgfn {
  return {
    pasta: resolve(env.PGFN_PASTA || "parcelamento"),
    perfil: resolve(env.PGFN_PERFIL || ".pgfn-navegador"),
    url: env.PGFN_URL || URL_SISPAR,
  };
}

type DadosPedido = {
  cnpj: string;
  nome: string;
  numero: string;
  natureza: string;
  competencia: string;
};

const cnpjFormatado = (c: string) =>
  c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

/** Faixa no topo da página + preenchimento dos campos vazios que casarem pelo rótulo. */
function scriptDaJanela(d: DadosPedido & { cnpjFmt: string }) {
  // Só na página principal: o captcha vem num iframe e ganharia outra faixa por cima.
  if (window.top !== window) return;
  const pronto = () => {
    if (!document.body) return;
    if (!document.getElementById("bmn-faixa")) {
      const f = document.createElement("div");
      f.id = "bmn-faixa";
      f.style.cssText =
        "position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:#06283f;color:#fff;" +
        "font:14px system-ui;padding:8px 14px;display:flex;gap:18px;flex-wrap:wrap;align-items:center;box-shadow:0 -2px 8px #0005";
      const item = (r: string, v: string) => {
        const s = document.createElement("span");
        s.innerHTML = `<b style="opacity:.7">${r}</b> `;
        const c = document.createElement("code");
        c.textContent = v;
        c.title = "Clique para copiar";
        c.style.cssText = "cursor:pointer;background:#ffffff1a;padding:2px 6px;border-radius:4px";
        c.onclick = () => navigator.clipboard?.writeText(v);
        s.appendChild(c);
        return s;
      };
      f.append(
        item("Cliente", d.nome),
        item("CNPJ", d.cnpjFmt),
        item("Parcelamento", d.numero),
        item(d.natureza, d.competencia),
      );
      const aviso = document.createElement("span");
      aviso.style.opacity = ".75";
      aviso.textContent = "Resolva o captcha e emita o DARF: o PDF é salvo sozinho.";
      f.append(aviso);
      document.body.appendChild(f);
    }
    // Preenche só campos vazios e visíveis cujo rótulo casa. O CPF/CNPJ tem máscara e é
    // digitado pelo Playwright (preencherCnpj); aqui fica só o número do parcelamento.
    const valorPara = (t: string) =>
      /cnpj|cpf|contribuinte/i.test(t)
        ? null
        : /parcelamento|negocia|n[uú]mero da conta|conta/i.test(t)
          ? d.numero
          : null;
    for (const el of Array.from(document.querySelectorAll<HTMLInputElement>("input"))) {
      if (el.value || el.type === "hidden" || el.offsetParent === null) continue;
      const rotulo = [
        el.labels?.[0]?.textContent,
        el.placeholder,
        el.name,
        el.id,
        el.getAttribute("aria-label"),
        el.getAttribute("formcontrolname"),
      ].join(" ");
      if (/captcha/i.test(rotulo)) continue;
      const v = valorPara(rotulo);
      if (!v) continue;
      const campo: HTMLInputElement = el;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(campo, v);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
      campo.dispatchEvent(new Event("change", { bubbles: true }));
    }
  };
  setInterval(pronto, 1500);
}

/**
 * O CPF/CNPJ do SISPAR tem máscara: valor posto direto some no blur ("CPF/CNPJ inválido").
 * Digita tecla a tecla, como uma pessoa. Se não achar o campo, a faixa tem o CNPJ para copiar.
 */
async function preencherCnpj(pagina: Page, cnpj: string): Promise<void> {
  const campo = pagina
    .getByLabel(/CPF\s*\/\s*CNPJ/i)
    .or(pagina.locator('input[id*="cpf" i], input[id*="cnpj" i], input[name*="cpf" i]'))
    .first();
  try {
    await campo.waitFor({ state: "visible", timeout: 15_000 });
    if ((await campo.inputValue()).replace(/\D/g, "") === cnpj) return;
    await campo.click();
    await campo.press("Home");
    await campo.pressSequentially(cnpj, { delay: 60 });
  } catch {
    // Campo não encontrado: segue, a pessoa cola da faixa.
  }
}

/** Espera o PDF: download em qualquer aba, ou PDF aberto numa aba. null = janela fechada. */
function esperarPdf(contexto: BrowserContext): Promise<Buffer | null> {
  return new Promise((ok, falha) => {
    let feito = false;
    const fim = (v: Buffer | null, e?: Error) => {
      if (feito) return;
      feito = true;
      clearTimeout(relogio);
      e ? falha(e) : ok(v);
    };
    const relogio = setTimeout(
      () => fim(null, new Error("Tempo esgotado (15 min) esperando a guia.")),
      ESPERA_PESSOA,
    );
    const vigiar = (p: Page) => {
      p.on("download", async (d) => {
        try {
          const caminho = await d.path();
          const { readFile } = await import("node:fs/promises");
          const b = await readFile(caminho);
          if (b.subarray(0, 4).toString() === "%PDF") fim(b);
        } catch {}
      });
    };
    contexto.pages().forEach(vigiar);
    contexto.on("page", vigiar);
    contexto.on("response", async (r) => {
      if (!/application\/pdf/i.test(r.headers()["content-type"] ?? "")) return;
      const b = await r.body().catch(() => null);
      if (b && b.subarray(0, 4).toString() === "%PDF") fim(b);
    });
    contexto.on("close", () => fim(null));
  });
}

export async function processarPedidoPgfn(
  db: Db,
  config: ConfigJanelaPgfn,
  pedido: PedidoPgfnParcela,
): Promise<string> {
  const [e] = await db
    .select({
      competencia: pgfnEmissoes.competencia,
      cnpj: pgfnParcelamentos.cliente,
      numero: pgfnParcelamentos.numero,
      natureza: pgfnParcelamentos.natureza,
      nome: clientes.nome,
    })
    .from(pgfnEmissoes)
    .innerJoin(pgfnParcelamentos, eq(pgfnParcelamentos.id, pgfnEmissoes.parcelamento))
    .innerJoin(clientes, eq(clientes.cnpj, pgfnParcelamentos.cliente))
    .where(eq(pgfnEmissoes.id, pedido.emissaoId));
  if (!e) return "pedido sumiu";

  await db
    .update(pgfnEmissoes)
    .set({ status: "rodando", erro: null })
    .where(eq(pgfnEmissoes.id, pedido.emissaoId));

  let contexto: BrowserContext | undefined;
  try {
    contexto = await chromium.launchPersistentContext(config.perfil, {
      headless: false,
      acceptDownloads: true,
      viewport: null,
      args: ["--start-maximized"],
    });
    const dados = {
      cnpj: e.cnpj,
      cnpjFmt: cnpjFormatado(e.cnpj),
      nome: e.nome,
      numero: e.numero,
      natureza: NOME_NATUREZA_PGFN[e.natureza],
      competencia: e.competencia.split("-").reverse().join("/"),
    };
    await contexto.addInitScript(scriptDaJanela, dados);
    const pagina = contexto.pages()[0] ?? (await contexto.newPage());
    const pdf = esperarPdf(contexto);
    await pagina.goto(config.url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await pagina.bringToFront();
    await preencherCnpj(pagina, e.cnpj);

    const b = await pdf;
    if (!b) throw new Error("A janela foi fechada antes de gerar a guia.");
    await mkdir(config.pasta, { recursive: true });
    const nome = `pgfn-${e.cnpj}-${e.numero.replace(/[^\w-]+/g, "_")}-${e.competencia}-${pedido.emissaoId}.pdf`;
    await writeFile(join(config.pasta, nome), b);
    await db
      .update(pgfnEmissoes)
      .set({ status: "ok", arquivo: nome, terminadoEm: new Date() })
      .where(eq(pgfnEmissoes.id, pedido.emissaoId));
    return `ok (${nome})`;
  } catch (err) {
    const msg = mascararDocumentos((err as Error).message).slice(0, 500);
    await db
      .update(pgfnEmissoes)
      .set({ status: "falhou", erro: msg, terminadoEm: new Date() })
      .where(eq(pgfnEmissoes.id, pedido.emissaoId));
    return `falhou (${msg.slice(0, 120)})`;
  } finally {
    await contexto?.close().catch(() => {});
  }
}
