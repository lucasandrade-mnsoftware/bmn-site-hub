/// <reference lib="dom" />
/**
 * Guia do mês de um parcelamento da PGFN pelo SISPAR (sem API). O robô abre uma janela
 * VISÍVEL (só no worker local), preenche CNPJ e número e espera a PESSOA resolver o captcha.
 * Nada aqui resolve ou contorna o captcha. Depois que a pessoa marca o "Sou humano":
 *   1. clica em Consultar;
 *   2. acha na tabela de prestações a linha do mês pedido (Data Vencimento Prestação);
 *   3. se a linha tem o aviso (documento já emitido), clica na borracha (Limpar) e depois
 *      na impressora; senão, direto na impressora;
 *   4. o PDF baixado (ou aberto numa aba) vai para o armazenamento (`criarArmazenamento`: hoje a
 *      pasta `parcelamento/`; com o R2, o bucket) e o caminho fica em `pgfn_emissoes`.
 * Se algum passo automático falhar, a janela continua aberta para a pessoa terminar à mão.
 * Perfil persistente em `.pgfn-navegador/`.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { clientes, criarArmazenamento, type Db, pgfnEmissoes, pgfnParcelamentos } from "@zen/db";
import { mascararDocumentos } from "@zen/dfe-client";
import { NOME_NATUREZA_PGFN, type PedidoPgfnParcela } from "@zen/shared";
import { eq } from "drizzle-orm";
import { type BrowserContext, chromium, type Page } from "playwright";

export const URL_SISPAR =
  "https://sisparnet.pgfn.fazenda.gov.br/sisparInternet/internet/darf/consultaParcelamentoDarfInternet.xhtml";
/** Quanto a janela espera a pessoa (captcha) e a guia sair. */
const ESPERA_PESSOA = 15 * 60_000;

export type ConfigJanelaPgfn = {
  /** Pasta dos PDFs (padrão: `parcelamento/` na pasta atual). */
  pasta: string;
  /** Perfil do Chromium. */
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
  cnpjFmt: string;
  nome: string;
  numero: string;
  natureza: string;
  /** MM/AAAA */
  competencia: string;
};

const cnpjFormatado = (c: string) =>
  c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

/** Faixa na base da página com os dados do pedido (clique copia). */
function faixaDaJanela(d: DadosPedido) {
  if (window.top !== window) return;
  const pronto = () => {
    if (!document.body || document.getElementById("bmn-faixa")) return;
    const f = document.createElement("div");
    f.id = "bmn-faixa";
    f.style.cssText =
      "position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:#06283f;color:#fff;" +
      "font:14px system-ui;padding:8px 14px;display:flex;gap:18px;flex-wrap:wrap;align-items:center;box-shadow:0 -2px 8px #0005";
    const item = (r: string, v: string) => {
      const s = document.createElement("span");
      const b = document.createElement("b");
      b.style.opacity = ".7";
      b.textContent = `${r} `;
      const c = document.createElement("code");
      c.textContent = v;
      c.title = "Clique para copiar";
      c.style.cssText = "cursor:pointer;background:#ffffff1a;padding:2px 6px;border-radius:4px";
      c.onclick = () => navigator.clipboard?.writeText(v);
      s.append(b, c);
      return s;
    };
    const aviso = document.createElement("span");
    aviso.style.opacity = ".8";
    aviso.textContent =
      "Marque o captcha. O robô consulta e emite a guia do mês sozinho; o PDF é salvo na pasta.";
    f.append(
      item("Cliente", d.nome),
      item("CNPJ", d.cnpjFmt),
      item("Parcelamento", d.numero),
      item(d.natureza, d.competencia),
      aviso,
    );
    document.body.appendChild(f);
  };
  setInterval(pronto, 1000);
}

/** Preenche CNPJ (com máscara: tecla a tecla) e número do parcelamento, e marca "Parcela". */
async function preencherFormulario(p: Page, d: DadosPedido): Promise<void> {
  const cnpj = p.locator('input[id$="imNrCpfCnpjParcelamento"]');
  const numero = p.locator('input[id$="imNrContaParcelamento"]');
  await cnpj.waitFor({ state: "visible", timeout: 30_000 });
  if ((await cnpj.inputValue()).replace(/\D/g, "") !== d.cnpj) {
    await cnpj.click();
    await cnpj.fill("");
    await cnpj.pressSequentially(d.cnpj, { delay: 50 });
    await cnpj.press("Tab");
  }
  if ((await numero.inputValue()).trim() !== d.numero) {
    await numero.click();
    await numero.fill(d.numero);
  }
  await p.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  await p
    .locator('input[type="radio"][value="P"]')
    .check()
    .catch(() => {});
}

/** Espera a PESSOA marcar o captcha (o token aparece no textarea do hCaptcha). */
async function esperarCaptchaMarcado(p: Page): Promise<void> {
  await p.waitForFunction(
    () =>
      Array.from(
        document.querySelectorAll<HTMLTextAreaElement>('textarea[name="h-captcha-response"]'),
      ).some((t) => t.value.length > 0),
    undefined,
    { timeout: ESPERA_PESSOA, polling: 500 },
  );
}

/**
 * Na tabela de prestações, clica no que precisa na linha do mês: borracha (se houver o
 * aviso) e depois a impressora. As duas últimas células da linha são Emissão e Limpar.
 * Devolve o que fez, para o log.
 */
async function emitirLinhaDoMes(
  p: Page,
  competencia: string,
  log: (m: string) => void,
): Promise<string> {
  const [mm, aaaa] = competencia.split("/");
  const alvo = `/${mm}/${aaaa}`;

  /** Marca a linha do mês e descreve as células Emissão e Limpar (para decidir e logar). */
  const lerLinha = () =>
    p.evaluate((fim) => {
      document.querySelectorAll("[data-bmn-linha]").forEach((e) => {
        e.removeAttribute("data-bmn-linha");
      });
      const descrever = (td?: Element | null) => {
        if (!td) return "";
        const partes: string[] = [];
        for (const el of Array.from(td.querySelectorAll("img, a, input, button, span, i"))) {
          const a = (n: string) => el.getAttribute(n) ?? "";
          partes.push(
            [el.tagName, a("src"), a("alt"), a("title"), a("class"), a("onclick") ? "onclick" : ""]
              .filter(Boolean)
              .join(" "),
          );
        }
        return partes.join(" | ").toLowerCase();
      };
      for (const tr of Array.from(document.querySelectorAll("tr"))) {
        const tds = Array.from(tr.children).filter((c) => c.tagName === "TD");
        if (tds.length < 6) continue;
        // A 1ª data da linha é a "Data Vencimento Prestação".
        const datas = tds
          .map(
            (td) => (td.textContent ?? "").replace(/\s+/g, " ").match(/\d{2}\/\d{2}\/\d{4}/)?.[0],
          )
          .filter((t): t is string => Boolean(t));
        if (!datas[0]?.endsWith(fim)) continue;
        tr.setAttribute("data-bmn-linha", "1");
        const emissao = descrever(tds.at(-2));
        const limpar = descrever(tds.at(-1));
        return {
          emissao,
          limpar,
          temAviso: /alert|aviso|warn|atenc|exclam|triang/.test(emissao),
          temImpressora: /impr|print/.test(emissao),
          temBorracha: limpar.length > 0,
        };
      }
      return null;
    }, alvo);

  /** Clica no 1º elemento clicável da célula (`-2` = Emissão, `-1` = Limpar). */
  const clicar = async (ultima: -1 | -2) => {
    const celulas = p.locator('tr[data-bmn-linha="1"] > td');
    const n = await celulas.count();
    const cel = celulas.nth(n + ultima);
    const alvoEl = cel.locator("a, input, button, img, [onclick]").first();
    await alvoEl.click({ timeout: 15_000 });
  };

  // A tabela pode chegar depois da troca de página: tenta por até ~20 s.
  let linha = await lerLinha();
  for (let i = 0; !linha && i < 20; i++) {
    await p.waitForTimeout(1_000);
    linha = await lerLinha().catch(() => null);
  }
  if (!linha) throw new Error(`Não achei a prestação com vencimento em ${competencia}.`);
  log(
    `linha ${competencia}: emissão [${linha.emissao.slice(0, 160)}] limpar [${linha.limpar.slice(0, 120)}]`,
  );

  if (linha.temAviso && linha.temBorracha) {
    await clicar(-1);
    await p.waitForLoadState("domcontentloaded").catch(() => {});
    await p.waitForTimeout(3000);
    linha = await lerLinha();
    if (!linha) throw new Error(`A linha de ${competencia} sumiu depois de limpar.`);
    log(`depois de limpar: emissão [${linha.emissao.slice(0, 160)}]`);
  }
  if (!linha.temImpressora) {
    throw new Error(`A linha de ${competencia} não mostra a impressora (já paga?).`);
  }
  await clicar(-2);
  log("clicou na impressora; confirmando em Emitir");

  // Quadro "Cálculo e demonstrativo": botão Emitir.
  const emitir = p
    .getByRole("button", { name: /^\s*Emitir\s*$/i })
    .or(p.locator('input[type="submit"][value="Emitir"], input[type="button"][value="Emitir"]'));
  await emitir.first().waitFor({ state: "visible", timeout: 30_000 });
  await emitir.first().click();

  // Página do resultado: o link com o número do documento abre/baixa o PDF.
  await p.waitForURL(/resultadoDarf/i, { timeout: 60_000 });
  await p.waitForLoadState("domcontentloaded").catch(() => {});
  const arquivo = p
    .locator("a")
    .filter({ hasText: /^\s*\d{10,}\s*$/ })
    .or(p.locator('a:has(img[src*="pdf" i])'));
  await arquivo.first().waitFor({ state: "visible", timeout: 30_000 });
  await arquivo.first().click();
  return linha.temAviso
    ? "limpou o documento anterior, emitiu e abriu o arquivo"
    : "emitiu e abriu o arquivo";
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
          const b = await readFile(await d.path());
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

/**
 * Depois do captcha: Consultar e emitir a linha do mês. Qualquer falha só registra no log:
 * a janela fica aberta e a pessoa termina à mão (o PDF é pego do mesmo jeito).
 */
async function fluxoAssistido(p: Page, d: DadosPedido, log: (m: string) => void) {
  try {
    await esperarCaptchaMarcado(p);
    log("captcha marcado pela pessoa; consultando");
    // Mais duas conferências antes de consultar (o SISPAR pode ter apagado o número).
    for (let i = 0; i < 2; i++) {
      await preencherFormulario(p, d).catch(() => {});
      await p.waitForTimeout(800);
    }
    await p.locator('button[id$="btnConsultar"]').click({ timeout: 15_000 });
    await p.waitForURL(/resumoParcelamento/i, { timeout: 60_000 });
    await p.waitForLoadState("domcontentloaded").catch(() => {});
    log(await emitirLinhaDoMes(p, d.competencia, log));
  } catch (e) {
    log(`passo automático parou (${(e as Error).message.slice(0, 150)}); termine na janela`);
  }
}

/**
 * Ao subir o worker: pedidos que ficaram em "rodando" (worker caiu com a janela aberta)
 * viram "falhou", para o painel não esperar para sempre. Devolve quantos.
 */
export async function liberarPedidosPgfnPresos(db: Db): Promise<number> {
  const r = await db
    .update(pgfnEmissoes)
    .set({
      status: "falhou",
      erro: "O worker reiniciou com a janela aberta. Peça a guia de novo.",
      terminadoEm: new Date(),
    })
    .where(eq(pgfnEmissoes.status, "rodando"))
    .returning({ id: pgfnEmissoes.id });
  return r.length;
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

  const log = (m: string) => console.log(`[pgfn] Pedido ${pedido.emissaoId}: ${m}.`);
  let contexto: BrowserContext | undefined;
  try {
    contexto = await chromium.launchPersistentContext(config.perfil, {
      headless: false,
      acceptDownloads: true,
      viewport: null,
      args: ["--start-maximized"],
    });

    const dados: DadosPedido = {
      cnpj: e.cnpj,
      cnpjFmt: cnpjFormatado(e.cnpj),
      nome: e.nome,
      numero: e.numero,
      natureza: NOME_NATUREZA_PGFN[e.natureza],
      competencia: e.competencia.split("-").reverse().join("/"),
    };

    await contexto.addInitScript(faixaDaJanela, dados);
    const pagina = contexto.pages()[0] ?? (await contexto.newPage());
    const pdf = esperarPdf(contexto);

    await pagina.goto(config.url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await pagina.bringToFront();
    await preencherFormulario(pagina, dados).catch(() =>
      log("não consegui preencher; use a faixa"),
    );
    void fluxoAssistido(pagina, dados, log);

    const b = await pdf;
    if (!b) throw new Error("A janela foi fechada antes de gerar a guia.");

    const nome = `pgfn-${e.cnpj}-${e.numero.replace(/[^\w-]+/g, "_")}-${e.competencia}-${pedido.emissaoId}.pdf`;
    const guardado = await criarArmazenamento(process.env, config.pasta).salvar(nome, b);

    await db
      .update(pgfnEmissoes)
      .set({
        status: "ok",
        armazenamento: guardado.armazenamento,
        arquivo: guardado.caminho,
        terminadoEm: new Date(),
      })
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
