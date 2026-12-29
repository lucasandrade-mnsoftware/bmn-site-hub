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
import { basename, isAbsolute, join, resolve } from "node:path";
import {
  clientes,
  criarArmazenamento,
  type Db,
  lerArquivoGuardado,
  pgfnEmissoes,
  pgfnParcelamentos,
} from "@zen/db";
import { mascararDocumentos } from "@zen/dfe-client";
import {
  type AnalisePgfn,
  analisarPrestacoesPgfn,
  formatarReais,
  lerValorSispar,
  NOME_NATUREZA_PGFN,
  numeroWhatsapp,
  type PedidoPgfnParcela,
  type PendenciaPgfn,
} from "@zen/shared";
import { eq } from "drizzle-orm";
import { type Browser, type BrowserContext, chromium, type Page } from "playwright";
import type { CanalEnvio } from "../digisac.ts";

const URL_SISPAR =
  "https://sisparnet.pgfn.fazenda.gov.br/sisparInternet/internet/darf/consultaParcelamentoDarfInternet.xhtml";
/** Quanto a janela espera a pessoa (captcha) e a guia sair. */
const ESPERA_PESSOA = 15 * 60_000;

export type ConfigJanelaPgfn = {
  /** Pasta dos PDFs (padrão: `parcelamento/` na pasta atual). */
  pasta: string;
  /** Perfil do Chromium. */
  perfil: string;
  url: string;
  /**
   * Servidor do Playwright da "tela" (serviço com Xvfb + noVNC): a janela abre lá e a pessoa
   * a vê pelo painel. Sem ele, abre o Chromium local (robô na máquina de alguém).
   */
  tela?: string;
};

export function configJanelaPgfn(env: NodeJS.ProcessEnv): ConfigJanelaPgfn {
  return {
    pasta: resolve(env.PGFN_PASTA || "parcelamento"),
    perfil: resolve(env.PGFN_PERFIL || ".pgfn-navegador"),
    url: env.PGFN_URL || URL_SISPAR,
    tela: env.PGFN_TELA_WS || undefined,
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
  contexto: BrowserContext,
  competencia: string,
  incluirPendentes: boolean,
  log: (m: string) => void,
  aoAnalisar: (a: AnalisePgfn | null) => void,
  aoParar: (motivo: string) => void,
): Promise<{ competencia: string; pdf: Buffer }[]> {
  const [mm, aaaa] = competencia.split("/");
  const alvo = `/${mm}/${aaaa}`;

  /** Todas as prestações da tabela (número, vencimento, saldo devedor, ✓ de paga). */
  const lerTabela = () =>
    p.evaluate(() => {
      const linhas: {
        prestacao: string;
        vencimento: string;
        saldo: string;
        valor: string;
        pagamento: string | null;
        emissao: string;
      }[] = [];
      // Saldo pela coluna "Valor Sd. Devedor" do cabeçalho da própria tabela; sem ele, a 3ª.
      const colunaSaldo = (tr: Element) =>
        Array.from(tr.closest("table")?.querySelectorAll("th") ?? []).findIndex((th) =>
          /Sd\.? ?Devedor/i.test(th.textContent ?? ""),
        );
      for (const tr of Array.from(document.querySelectorAll("tr"))) {
        const tds = Array.from(tr.children).filter((c) => c.tagName === "TD");
        if (tds.length < 6) continue;
        const texto = tds.map((td) => (td.textContent ?? "").replace(/\s+/g, " ").trim());
        const datas = texto
          .map((t) => t.match(/\d{2}\/\d{2}\/\d{4}/)?.[0])
          .filter((d): d is string => Boolean(d));
        const vencimento = datas[0];
        if (!vencimento || !/^\d+$/.test(texto[0] ?? "")) continue;
        const emissao = Array.from(tds.at(-2)?.querySelectorAll("img, a, span, i") ?? [])
          .map((el) =>
            ["src", "alt", "title", "class"].map((n) => el.getAttribute(n) ?? "").join(" "),
          )
          .join(" ")
          .toLowerCase();
        linhas.push({
          prestacao: texto[0] ?? "",
          vencimento,
          saldo: texto[colunaSaldo(tr) >= 0 ? colunaSaldo(tr) : 2] ?? "",
          // 2ª coluna = valor da prestação; 2ª data da linha = pagamento.
          valor: texto[1] ?? "",
          pagamento: datas[1] ?? null,
          emissao,
        });
      }
      return linhas;
    });

  /** Marca a linha do mês e descreve as células Emissão e Limpar (para decidir e logar). */
  const lerLinha = (fimAlvo: string) =>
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
    }, fimAlvo);

  /** Clica no 1º elemento clicável da célula (`-2` = Emissão, `-1` = Limpar). */
  const clicar = async (ultima: -1 | -2) => {
    const celulas = p.locator('tr[data-bmn-linha="1"] > td');
    const n = await celulas.count();
    const cel = celulas.nth(n + ultima);
    const alvoEl = cel.locator("a, input, button, img, [onclick]").first();
    await alvoEl.click({ timeout: 15_000 });
  };

  // A tabela pode chegar depois da troca de página: tenta por até ~20 s.
  const esperarLinha = async (fim: string) => {
    let l = await lerLinha(fim).catch(() => null);
    for (let i = 0; !l && i < 20; i++) {
      await p.waitForTimeout(1_000);
      l = await lerLinha(fim).catch(() => null);
    }
    return l;
  };

  if (!(await esperarLinha(alvo))) {
    aoAnalisar(null);
    throw new Error(`Não achei a prestação com vencimento em ${competencia}.`);
  }

  // Situação do mês pela tabela inteira (pendências = prestações anteriores em aberto).
  const tabela = await lerTabela().catch(() => []);
  const analise = analisarPrestacoesPgfn(
    tabela.map((l) => {
      // Saldo que não se lê NUNCA conta como pago (antes virava 0,00 = pago).
      const saldo = lerValorSispar(l.saldo);
      return {
        prestacao: l.prestacao,
        vencimento: l.vencimento,
        saldo: saldo ?? 0,
        // Só o saldo 0,00 lido diz que está paga (o ícone acertava "ok"/"pag" em tudo).
        paga: saldo === 0,
      };
    }),
    `${aaaa}-${mm}`,
  );
  if (analise) {
    analise.prestacoes = tabela.map((l) => ({
      prestacao: l.prestacao,
      vencimento: l.vencimento,
      valor: lerValorSispar(l.valor),
      saldo: lerValorSispar(l.saldo),
      pagamento: l.pagamento,
    }));
    analise.dataAdesao =
      (
        await p
          .locator("body")
          .innerText()
          .catch(() => "")
      ).match(/Data da Ades[ãa]o:\s*(\d{2}\/\d{2}\/\d{4})/)?.[1] ?? null;
  }
  aoAnalisar(analise);
  log(
    `tabela: ${tabela.length} prestação(ões); saldos lidos ${tabela.filter((l) => lerValorSispar(l.saldo) !== null).length}`,
  );

  // O que emitir: a do mês (se não paga) e, se pedido, cada parcela em atraso.
  const alvos: { competencia: string; fim: string }[] = [];
  if (!analise?.mesPago) alvos.push({ competencia: `${aaaa}-${mm}`, fim: alvo });
  if (incluirPendentes) {
    for (const x of analise?.pendencias ?? []) {
      const [, m2, a2] = x.vencimento.split("/");
      alvos.push({ competencia: `${a2}-${m2}`, fim: `/${m2}/${a2}` });
    }
  }
  log(
    `situação: ${analise?.situacao ?? "?"}; ${analise?.pendencias.length ?? 0} pendência(s); ` +
      `a emitir: ${alvos.map((x) => x.competencia).join(", ") || "nada"}`,
  );

  /** "Valor da Prestação" do quadro de emissão aberto (com juros), ou null. */
  const lerValorPrestacao = async (): Promise<number | null> => {
    // O quadro pode demorar a preencher: tenta por até ~6 s.
    for (let t = 0; t < 6; t++) {
      const texto = await p
        .evaluate(() => {
          const todos = Array.from(document.querySelectorAll("body *"));
          const rotulo = todos.find(
            (el) =>
              el.children.length === 0 &&
              /Valor da Presta[çc][ãa]o/i.test(el.textContent ?? "") &&
              !/juros/i.test(el.textContent ?? ""),
          );
          if (!rotulo) return null;
          // 1º valor (campo ou texto) depois do rótulo, na ordem do documento; pula campos
          // escondidos e vazios.
          for (const el of todos.slice(todos.indexOf(rotulo) + 1)) {
            const v =
              el.tagName === "INPUT"
                ? (el.getAttribute("value") ?? "")
                : el.children.length === 0
                  ? (el.textContent ?? "")
                  : "";
            if (/^\s*[\d.]+,\d{2}\s*$/.test(v)) return v.trim();
          }
          return null;
        })
        .catch(() => null);
      const valor = texto ? lerValorSispar(texto) : null;
      if (valor !== null) return valor;
      await p.waitForTimeout(1_000);
    }
    log("não achei o Valor da Prestação no quadro de emissão");
    return null;
  };
  const guardarValor = (v: number | null) => {
    if (analise && v !== null && analise.valorPrestacao == null) analise.valorPrestacao = v;
  };

  /** Emite a linha do mês `fim` (/MM/AAAA) e devolve o PDF. */
  const emitirUma = async (fim: string): Promise<Buffer> => {
    let linha = await esperarLinha(fim);
    if (!linha) throw new Error(`Não achei a prestação de ${fim.slice(1)}.`);
    log(
      `linha ${fim.slice(1)}: emissão [${linha.emissao.slice(0, 160)}] limpar [${linha.limpar.slice(0, 120)}]`,
    );
    if (linha.temAviso && linha.temBorracha) {
      await clicar(-1);
      await p.waitForLoadState("domcontentloaded").catch(() => {});
      await p.waitForTimeout(3000);
      linha = await lerLinha(fim);
      if (!linha) throw new Error(`A linha de ${fim.slice(1)} sumiu depois de limpar.`);
    }
    if (!linha.temImpressora) {
      throw new Error(`A linha de ${fim.slice(1)} não mostra a impressora (já paga?).`);
    }
    await clicar(-2);
    // Quadro "Cálculo e demonstrativo": botão Emitir.
    const emitir = p
      .getByRole("button", { name: /^\s*Emitir\s*$/i })
      .or(p.locator('input[type="submit"][value="Emitir"], input[type="button"][value="Emitir"]'));
    await emitir
      .first()
      .waitFor({ state: "visible", timeout: 30_000 })
      .catch(async () => {
        // Para saber o que o SISPAR mostrou no lugar (ex.: parcela vencida pede outro passo).
        const botoes = await p
          .locator('button, input[type="submit"], input[type="button"]')
          .evaluateAll((els) =>
            els.map((el) => (el as HTMLInputElement).value || el.textContent?.trim()).join(" | "),
          )
          .catch(() => "?");
        throw new Error(
          `Sem o botão Emitir no quadro de ${fim.slice(1)}; botões: ${botoes.slice(0, 200)}`,
        );
      });
    guardarValor(await lerValorPrestacao());
    await emitir.first().click();
    // Página do resultado: o link com o número do documento abre/baixa o PDF.
    await p.waitForURL(/resultadoDarf/i, { timeout: 60_000 });
    await p.waitForLoadState("domcontentloaded").catch(() => {});
    const arquivo = p
      .locator("a")
      .filter({ hasText: /^\s*\d{10,}\s*$/ })
      .or(p.locator('a:has(img[src*="pdf" i])'));
    await arquivo.first().waitFor({ state: "visible", timeout: 30_000 });
    const pdf = esperarPdf(contexto);
    await arquivo.first().click();
    const b = await pdf;
    if (!b) throw new Error("A janela foi fechada antes do PDF.");
    return b;
  };

  // Mês pago: abre o quadro da próxima prestação em aberto só para ler o valor e volta
  // (não emite). Falhar aqui não atrapalha nada.
  if (analise?.mesPago) {
    const proxima = tabela.find((l) => {
      const [, m2, a2] = l.vencimento.split("/");
      return `${a2}-${m2}` > `${aaaa}-${mm}` && (lerValorSispar(l.saldo) ?? 0) > 0;
    });
    if (proxima) {
      try {
        const fim = proxima.vencimento.slice(2);
        if ((await esperarLinha(fim))?.temImpressora) {
          await clicar(-2);
          const voltar = p
            .getByRole("button", { name: /Voltar/i })
            .or(
              p.locator(
                'input[type="button"][value*="Voltar"], input[type="submit"][value*="Voltar"]',
              ),
            );
          await voltar.first().waitFor({ state: "visible", timeout: 30_000 });
          guardarValor(await lerValorPrestacao());
          await voltar.first().click();
          await p.waitForTimeout(1_500);
        }
      } catch (e) {
        log(`valor da próxima prestação não lido (${(e as Error).message.slice(0, 100)})`);
      }
    }
  }

  const guias: { competencia: string; pdf: Buffer }[] = [];
  for (const [i, g] of alvos.entries()) {
    try {
      if (i > 0) await voltarParaTabela(p);
      guias.push({ competencia: g.competencia, pdf: await emitirUma(g.fim) });
      log(`guia ${g.competencia} emitida`);
    } catch (err) {
      // Já há guia emitida: fica com ela e avisa das que faltaram, em vez de travar a janela.
      if (guias.length === 0) throw err;
      const resto = alvos
        .slice(i)
        .map((x) => x.competencia)
        .join(", ");
      log(
        `parou em ${g.competencia} (${(err as Error).message.slice(0, 150)}); sem guia: ${resto}`,
      );
      aoParar(`Guias de ${resto} não emitidas: ${(err as Error).message.slice(0, 200)}`);
      break;
    }
  }
  log(`prestação ${analise?.valorPrestacao ?? "?"} × ${analise?.restantes ?? "?"} restante(s)`);
  return guias;
}

/** Do resultado da emissão de volta à tabela de prestações (botão Voltar ou voltar do navegador). */
async function voltarParaTabela(p: Page): Promise<void> {
  const voltar = p
    .getByRole("button", { name: /Voltar/i })
    .or(p.locator('input[type="button"][value*="Voltar"], input[type="submit"][value*="Voltar"]'));
  if (
    await voltar
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    await voltar
      .first()
      .click()
      .catch(() => {});
    await p.waitForURL(/resumoParcelamento/i, { timeout: 30_000 }).catch(() => {});
  }
  for (let i = 0; i < 4 && !/resumoParcelamento/i.test(p.url()); i++) {
    await p.goBack({ waitUntil: "domcontentloaded" }).catch(() => null);
  }
  if (!/resumoParcelamento/i.test(p.url())) {
    throw new Error("Não consegui voltar à tabela de prestações.");
  }
}

/** Espera o PDF: download em qualquer aba, ou PDF aberto numa aba. null = janela fechada. */
export function esperarPdf(contexto: BrowserContext): Promise<Buffer | null> {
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
          // Navegador remoto (tela) não tem caminho local: lê pelo fluxo.
          const b = await d
            .path()
            .then((c) => readFile(c))
            .catch(async () => {
              const partes: Buffer[] = [];
              for await (const x of await d.createReadStream()) partes.push(x as Buffer);
              return Buffer.concat(partes);
            });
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
async function fluxoAssistido(
  p: Page,
  contexto: BrowserContext,
  d: DadosPedido,
  incluirPendentes: boolean,
  log: (m: string) => void,
  aoAnalisar: (a: AnalisePgfn | null) => void,
  aoParar: (motivo: string) => void,
): Promise<{ competencia: string; pdf: Buffer }[] | null> {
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
    return await emitirLinhaDoMes(
      p,
      contexto,
      d.competencia,
      incluirPendentes,
      log,
      aoAnalisar,
      aoParar,
    );
  } catch (e) {
    const motivo = (e as Error).message.slice(0, 200);
    log(`passo automático parou (${motivo}); termine na janela`);
    aoParar(`Passo automático parou: ${motivo}. Termine na janela da tela (o PDF é pego).`);
    return null;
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

/**
 * WhatsApp das guias. `teste`: tudo vai para `numeroTeste` (o do escritório). `real`: para o
 * "WhatsApp para envio" do cadastro do cliente.
 */
export type EnvioGuiaPgfn = {
  canal: CanalEnvio;
  modo: "teste" | "real";
  numeroTeste: string | null;
};

type DadosEnvio = DadosPedido & { whatsapp: string | null; pendencias: PendenciaPgfn[] };

/**
 * Manda o PDF e marca a emissão como enviada (`enviada_cliente`, `enviada_modo`). Nunca lança:
 * devolve o texto para o log. Sem número (cliente sem WhatsApp no real), não manda.
 */
async function enviarGuia(
  db: Db,
  envio: EnvioGuiaPgfn | undefined,
  emissaoId: number,
  d: DadosEnvio,
  pdf: Uint8Array,
  nomeArquivo: string,
): Promise<string> {
  if (!envio) return "WhatsApp desligado no worker";
  const numero = envio.modo === "teste" ? envio.numeroTeste : numeroWhatsapp(d.whatsapp);
  if (!numero) return "cliente sem WhatsApp para envio no cadastro; não enviada";
  const linhas = [
    envio.modo === "teste" ? "🧪 TESTE (não enviado ao cliente)" : null,
    `Guia do parcelamento PGFN de ${d.competencia}`,
    `${d.nome} (${d.cnpjFmt})`,
    `Parcelamento ${d.numero} · ${d.natureza}`,
    d.pendencias.length > 0
      ? `⚠️ Há ${d.pendencias.length} parcela(s) em atraso: ` +
        d.pendencias
          .map((x) => `${x.prestacao} (venc. ${x.vencimento}, ${formatarReais(x.valor)})`)
          .join("; ")
      : null,
  ].filter(Boolean);
  try {
    await envio.canal.enviarPdf({
      numero,
      pdf: Buffer.from(pdf),
      nomeArquivo,
      legenda: linhas.join("\n"),
    });
  } catch (err) {
    return `WhatsApp falhou: ${mascararDocumentos((err as Error).message).slice(0, 120)}`;
  }
  await db
    .update(pgfnEmissoes)
    .set({ enviadaCliente: true, enviadaEm: new Date(), enviadaModo: envio.modo })
    .where(eq(pgfnEmissoes.id, emissaoId));
  return envio.modo === "teste" ? "enviada no WhatsApp de teste" : "enviada ao cliente";
}

/**
 * Um pedido da fila. Emissão ainda sem guia: abre a janela do SISPAR, salva o PDF e envia.
 * Emissão já `ok` (guia gerada, não enviada): só lê o PDF guardado e envia, sem janela.
 */
export async function processarPedidoPgfn(
  db: Db,
  config: ConfigJanelaPgfn,
  pedido: PedidoPgfnParcela,
  envio?: EnvioGuiaPgfn,
): Promise<string> {
  const [e] = await db
    .select({
      competencia: pgfnEmissoes.competencia,
      status: pgfnEmissoes.status,
      armazenamento: pgfnEmissoes.armazenamento,
      arquivo: pgfnEmissoes.arquivo,
      enviadaCliente: pgfnEmissoes.enviadaCliente,
      cnpj: pgfnParcelamentos.cliente,
      numero: pgfnParcelamentos.numero,
      natureza: pgfnParcelamentos.natureza,
      nome: clientes.nome,
      whatsapp: clientes.whatsappEnvio,
      pendencias: pgfnEmissoes.pendencias,
      parcelamento: pgfnEmissoes.parcelamento,
      incluirPendentes: pgfnEmissoes.incluirPendentes,
      pedidoPor: pgfnEmissoes.pedidoPor,
    })
    .from(pgfnEmissoes)
    .innerJoin(pgfnParcelamentos, eq(pgfnParcelamentos.id, pgfnEmissoes.parcelamento))
    .innerJoin(clientes, eq(clientes.cnpj, pgfnParcelamentos.cliente))
    .where(eq(pgfnEmissoes.id, pedido.emissaoId));
  if (!e) return "pedido sumiu";

  const dados: DadosEnvio = {
    cnpj: e.cnpj,
    cnpjFmt: cnpjFormatado(e.cnpj),
    nome: e.nome,
    numero: e.numero,
    natureza: NOME_NATUREZA_PGFN[e.natureza],
    competencia: e.competencia.split("-").reverse().join("/"),
    whatsapp: e.whatsapp,
    pendencias: e.pendencias ?? [],
  };

  // Guia já gerada: só envia (o pedido veio do "Gerar e enviar todas do mês").
  if (e.status === "ok") {
    if (e.enviadaCliente) return "já enviada";
    // Guias de antes do armazenamento gravaram só o nome do arquivo, na pasta local.
    const caminho =
      e.arquivo && !e.armazenamento && !isAbsolute(e.arquivo)
        ? join(config.pasta, e.arquivo)
        : e.arquivo;
    const pdf = caminho
      ? await lerArquivoGuardado({ armazenamento: e.armazenamento ?? "local", caminho }, db)
      : null;
    const r = pdf
      ? await enviarGuia(db, envio, pedido.emissaoId, dados, pdf, basename(caminho as string))
      : "PDF da guia não achado; gere a guia de novo";
    if (!r.startsWith("enviada")) {
      await db
        .update(pgfnEmissoes)
        .set({ erro: `Não enviada: ${r}.` })
        .where(eq(pgfnEmissoes.id, pedido.emissaoId));
    } else {
      await db
        .update(pgfnEmissoes)
        .set({ erro: null })
        .where(eq(pgfnEmissoes.id, pedido.emissaoId));
    }
    return r;
  }

  // Cancelado no painel (ou já terminado): o pedido ficou na fila, mas não abre janela.
  if (e.status !== "na_fila") return `ignorado (${e.status})`;
  await db
    .update(pgfnEmissoes)
    .set({ status: "rodando", erro: null })
    .where(eq(pgfnEmissoes.id, pedido.emissaoId));

  const log = (m: string) => console.log(`[pgfn] Pedido ${pedido.emissaoId}: ${m}.`);
  let contexto: BrowserContext | undefined;
  let navegador: Browser | undefined;
  // Cancelado no painel enquanto a janela está aberta: fecha o navegador para liberar a fila
  // (senão o robô segue esperando o captcha e o próximo pedido não começa).
  let cancelado = false;
  const vigia = setInterval(async () => {
    const [l] = await db
      .select({ status: pgfnEmissoes.status })
      .from(pgfnEmissoes)
      .where(eq(pgfnEmissoes.id, pedido.emissaoId))
      .catch(() => []);
    if (l && l.status !== "rodando" && !cancelado) {
      cancelado = true;
      log("cancelado no painel; fechando a janela");
      await contexto?.close().catch(() => {});
      await navegador?.close().catch(() => {});
    }
  }, 3_000);
  try {
    if (config.tela) {
      // Janela visível na tela virtual do servidor (a pessoa usa pelo noVNC no painel).
      navegador = await chromium.connect(config.tela, {
        // Tela fora do ar: falha em 60 s em vez de travar a fila.
        timeout: 60_000,
        headers: {
          "x-playwright-launch-options": JSON.stringify({
            headless: false,
            args: ["--window-position=0,0", "--window-size=1366,768"],
          }),
        },
      });
      contexto = await navegador.newContext({
        acceptDownloads: true,
        viewport: { width: 1366, height: 680 },
        // O SISPAR formata números pelo idioma do navegador: em inglês, "24,623.80" não se lê.
        locale: "pt-BR",
        timezoneId: "America/Recife",
      });
    } else {
      contexto = await chromium.launchPersistentContext(config.perfil, {
        headless: false,
        acceptDownloads: true,
        viewport: null,
        args: ["--start-maximized"],
      });
    }

    await contexto.addInitScript(faixaDaJanela, dados);
    const pagina = contexto.pages()[0] ?? (await contexto.newPage());
    const pdf = esperarPdf(contexto);

    await pagina.goto(config.url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await pagina.bringToFront();
    await preencherFormulario(pagina, dados).catch(() =>
      log("não consegui preencher; use a faixa"),
    );
    let analise: AnalisePgfn | null = null;
    let aviso: string | null = null;
    let guias = await fluxoAssistido(
      pagina,
      contexto,
      dados,
      e.incluirPendentes,
      log,
      (a) => {
        analise = a;
      },
      // Aparece no painel enquanto a janela espera a pessoa (antes parecia travado).
      (motivo) => {
        aviso = motivo;
        db.update(pgfnEmissoes)
          .set({ erro: motivo })
          .where(eq(pgfnEmissoes.id, pedido.emissaoId))
          .catch(() => {});
      },
    );
    const lida = analise as AnalisePgfn | null;
    if (lida) dados.pendencias = lida.pendencias;
    // Guias automáticas com aviso = parou no meio (pendentes sem guia): o aviso fica gravado.
    const faltaram = guias ? (aviso as string | null) : null;
    // Passo automático parou: a pessoa termina na janela e o PDF que sair é a guia do mês.
    if (!guias) {
      const b = await pdf;
      if (!b) throw new Error("A janela foi fechada antes de gerar a guia.");
      guias = [{ competencia: e.competencia, pdf: b }];
    }
    await contexto.close().catch(() => {});
    contexto = undefined;

    const situacao = {
      situacao: lida?.situacao ?? null,
      pendencias: lida?.pendencias ?? [],
      parcelasRestantes: lida?.restantes ?? null,
      valorPrestacao: lida?.valorPrestacao ?? null,
      prestacoes: lida?.prestacoes ?? null,
      dataAdesao: lida?.dataAdesao ?? null,
    };
    // A emissão pedida fica com a guia do mês; sem ela (mês pago), fica sem PDF.
    if (!guias.some((g) => g.competencia === e.competencia)) {
      await db
        .update(pgfnEmissoes)
        .set({ status: "ok", ...situacao, erro: null, terminadoEm: new Date() })
        .where(eq(pgfnEmissoes.id, pedido.emissaoId));
    }
    const saidas: string[] = [];
    for (const g of guias) {
      // Parcela em atraso: vira outra emissão, com o mês dela.
      const id =
        g.competencia === e.competencia
          ? pedido.emissaoId
          : ((
              await db
                .insert(pgfnEmissoes)
                .values({
                  parcelamento: e.parcelamento,
                  competencia: g.competencia,
                  status: "rodando",
                  pedidoPor: e.pedidoPor,
                })
                .returning({ id: pgfnEmissoes.id })
            )[0]?.id as number);
      const nome = `pgfn-${e.cnpj}-${e.numero.replace(/[^\w-]+/g, "_")}-${g.competencia}-${id}.pdf`;
      const guardado = await criarArmazenamento(process.env, config.pasta, db).salvar(nome, g.pdf);
      await db
        .update(pgfnEmissoes)
        .set({
          status: "ok",
          ...situacao,
          armazenamento: guardado.armazenamento,
          arquivo: guardado.caminho,
          erro: id === pedido.emissaoId ? faltaram : null,
          terminadoEm: new Date(),
        })
        .where(eq(pgfnEmissoes.id, id));
      // O envio não desfaz a guia: se o WhatsApp falhar, a guia continua salva e o log avisa.
      const mes = { ...dados, competencia: g.competencia.split("-").reverse().join("/") };
      // Pedido com "Mandar pro cliente" desmarcado: só gera.
      if (pedido.enviar === false) {
        saidas.push(`${g.competencia}: gerada, sem envio`);
        continue;
      }
      const r = await enviarGuia(db, envio, id, mes, g.pdf, nome);
      if (!r.startsWith("enviada")) {
        await db
          .update(pgfnEmissoes)
          .set({ erro: `Guia salva, mas não enviada: ${r}.` })
          .where(eq(pgfnEmissoes.id, id));
      }
      saidas.push(`${g.competencia}: ${r}`);
    }
    return saidas.length
      ? `ok (${saidas.join("; ")})`
      : "guia do mês já paga e sem pendentes pedidos; nada emitido";
  } catch (err) {
    if (cancelado) return "cancelado no painel";
    const msg = mascararDocumentos((err as Error).message).slice(0, 500);
    await db
      .update(pgfnEmissoes)
      .set({ status: "falhou", erro: msg, terminadoEm: new Date() })
      .where(eq(pgfnEmissoes.id, pedido.emissaoId));
    return `falhou (${msg.slice(0, 120)})`;
  } finally {
    clearInterval(vigia);
    await contexto?.close().catch(() => {});
    await navegador?.close().catch(() => {});
  }
}
