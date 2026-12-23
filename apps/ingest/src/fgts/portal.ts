/**
 * Passos no portal FGTS Digital com Playwright. Só role, label e texto: os ids mudam a cada
 * render. Seletores escritos a partir da especificação; o primeiro teste real com UMA
 * empresa confirma (ou ajusta) cada passo.
 */
import type { BrowserContext, Locator, Page } from "playwright";
import {
  lerCabecalhoBloco,
  lerValor,
  telaDizSemDebito,
  telaTemCaptcha,
  textoTemCnpj,
} from "./leitura.ts";

const URL_SERVICOS = "https://fgtsdigital.sistema.gov.br/portal/servicos";
const URL_EMISSAO_RAPIDA =
  "https://fgtsdigital.sistema.gov.br/cobranca/#/gestao-guias/emissao-guia-rapida";

const ESPERA_CURTA = 15_000;
const ESPERA_LONGA = 60_000;

export class LoginBloqueado extends Error {}
export class SessaoCaiu extends Error {}
export class SemProcuracao extends Error {}
export class TelaInesperada extends Error {}

/** Voltou para o login do gov.br no meio do caminho = sessão caiu. */
function conferirSessao(page: Page): void {
  if (/sso\.acesso\.gov\.br/.test(page.url())) throw new SessaoCaiu("A sessão do gov.br caiu.");
}

async function textoDaPagina(page: Page): Promise<string> {
  return (
    (await page
      .locator("body")
      .innerText()
      .catch(() => "")) ?? ""
  );
}

/** Clica no primeiro botão visível cujo nome casa. true se clicou. */
async function clicarSeVisivel(escopo: Page | Locator, nome: RegExp): Promise<boolean> {
  const b = escopo.getByRole("button", { name: nome }).first();
  if (await b.isVisible().catch(() => false)) {
    await b.click();
    return true;
  }
  return false;
}

/** Login com o certificado do contexto. Logado = botão "Trocar Perfil" visível. */
/**
 * Desafio do CAPTCHA aberto na tela: iframe do desafio visível e com tamanho. O iframe
 * invisível do hCaptcha que o gov.br sempre carrega não conta.
 */
async function temCaptcha(page: Page): Promise<boolean> {
  return telaTemCaptcha(await textoDaPagina(page)) || (await desafioCaptchaVisivel(page));
}

async function desafioCaptchaVisivel(page: Page): Promise<boolean> {
  const frames = page.locator(
    'iframe[src*="hcaptcha.com"][src*="challenge"], iframe[src*="recaptcha"][src*="bframe"], iframe[title*="desafio" i], iframe[title*="challenge" i]',
  );
  for (const f of await frames.all()) {
    if (!(await f.isVisible().catch(() => false))) continue;
    const caixa = await f.boundingBox().catch(() => null);
    if (caixa && caixa.width > 100 && caixa.height > 100) return true;
  }
  return false;
}

/**
 * `esperaCaptchaMs` > 0 (janela visível na tela do servidor): no CAPTCHA, espera a pessoa
 * resolver pelo painel em vez de desistir. 0 = headless, CAPTCHA vira LoginBloqueado.
 */
export async function entrar(page: Page, esperaCaptchaMs = 0): Promise<void> {
  await page.goto(URL_SERVICOS, { waitUntil: "domcontentloaded", timeout: ESPERA_LONGA });
  const trocar = page.getByRole("button", { name: /Trocar Perfil/i });
  if (await trocar.isVisible().catch(() => false)) return;

  // Janela visível: quem entra é a pessoa (Entrar com gov.br → certificado → captcha); o robô
  // não clica em nada no login, só espera o portal logado e continua.
  if (esperaCaptchaMs > 0) {
    console.log("[fgts] Esperando a pessoa entrar no gov.br pela tela.");
    await trocar.waitFor({ state: "visible", timeout: esperaCaptchaMs }).catch(() => {
      throw new LoginBloqueado("Ninguém entrou no gov.br a tempo (15 min).");
    });
    return;
  }

  for (let passo = 0; passo < 4; passo++) {
    if (await temCaptcha(page)) {
      throw new LoginBloqueado("O gov.br pediu CAPTCHA: login não automatizado.");
    }
    // Tela inicial do portal: "Entrar com GOV.BR" leva ao login do gov.br.
    const entrarGovBr = page
      .getByRole("button", { name: /Entrar com gov\.?br/i })
      .or(page.getByRole("link", { name: /Entrar com gov\.?br/i }))
      .first();
    if (await entrarGovBr.isVisible().catch(() => false)) {
      await entrarGovBr.click();
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      await page.waitForTimeout(1_500);
    }
    // Escolher "certificado digital" no gov.br (link ou botão).
    const certificado = page
      .getByRole("link", { name: /certificado digital/i })
      .or(page.getByRole("button", { name: /certificado digital/i }))
      .first();
    if (await certificado.isVisible().catch(() => false)) {
      await certificado.click();
      await page.waitForLoadState("domcontentloaded").catch(() => {});
    }
    // Autorização de uso dos dados (aparece na primeira vez).
    await clicarSeVisivel(page, /^Autorizar$/i);
    if (await trocar.isVisible().catch(() => false)) return;
    await page.waitForTimeout(2_000);
  }
  await trocar.waitFor({ state: "visible", timeout: ESPERA_LONGA }).catch(() => {
    throw new TelaInesperada("Não chegou ao portal logado (botão Trocar Perfil não apareceu).");
  });
}

/** Digita no campo com máscara; se o valor não bater, usa o setter nativo + eventos. */
async function preencherComMascara(campo: Locator, digitos: string): Promise<void> {
  await campo.click();
  await campo.fill("");
  await campo.pressSequentially(digitos, { delay: 80 });
  const valor = (await campo.inputValue()).replace(/\D/g, "");
  if (valor === digitos) return;
  await campo.evaluate((el, v) => {
    // biome-ignore lint/suspicious/noExplicitAny: DOM do navegador (o ingest não tem lib DOM)
    const proto = (globalThis as any).HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, v);
    // biome-ignore lint/suspicious/noExplicitAny: idem
    const Evento = (globalThis as any).Event;
    for (const tipo of ["input", "change", "blur"])
      el.dispatchEvent(new Evento(tipo, { bubbles: true }));
  }, digitos);
}

/**
 * Perfil de procurador para o CNPJ. Deu certo = modal fecha e o cabeçalho "Empregador:"
 * mostra o CNPJ. Senão, SemProcuracao (o chamador tenta o e-CNPJ da empresa).
 */
export async function trocarPerfilProcurador(page: Page, cnpj: string): Promise<string | null> {
  conferirSessao(page);
  await page.getByRole("button", { name: /Trocar Perfil/i }).click();
  const dialogo = page.getByRole("dialog").last();
  await dialogo.waitFor({ state: "visible", timeout: ESPERA_CURTA });

  // ng-select do perfil → "Procurador".
  const seletorPerfil = dialogo.getByRole("combobox").first();
  await seletorPerfil.click();
  await page
    .getByRole("option", { name: /Procurador/i })
    .first()
    .click();

  const campo = dialogo
    .getByPlaceholder(/Informe CNPJ ou CPF/i)
    .or(dialogo.getByLabel(/CNPJ ou CPF/i))
    .first();
  await preencherComMascara(campo, cnpj);
  await dialogo.getByRole("button", { name: /^Selecionar$/i }).click();

  // Sucesso: o modal fecha e o cabeçalho mostra o empregador.
  const fechou = await dialogo
    .waitFor({ state: "hidden", timeout: ESPERA_CURTA })
    .then(() => true)
    .catch(() => false);
  conferirSessao(page);
  if (!fechou) {
    const motivo = (await dialogo.innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
    // Fecha o modal para não atrapalhar a próxima empresa.
    if (!(await clicarSeVisivel(dialogo, /^(Cancelar|Fechar)$/i)))
      await page.keyboard.press("Escape");
    throw new SemProcuracao(motivo || "A troca de perfil não foi aceita.");
  }
  const cabecalho = page.getByText(/Empregador:/i).first();
  const texto = (await cabecalho.innerText({ timeout: ESPERA_CURTA }).catch(() => "")) ?? "";
  if (!textoTemCnpj(texto, cnpj)) {
    throw new SemProcuracao("O cabeçalho não mostra o CNPJ escolhido.");
  }
  // Razão social, se vier no cabeçalho ("Empregador: 00.000.000/0001-00 - NOME").
  return (
    texto
      .split(/[-–]\s*/)
      .slice(1)
      .join(" - ")
      .trim() || null
  );
}

/** Abre a Emissão de Guia Rápida, escolhe a competência e marca os tipos de guia. */
async function prepararPesquisa(page: Page, competencia: string): Promise<void> {
  await page.goto(URL_EMISSAO_RAPIDA, { waitUntil: "domcontentloaded", timeout: ESPERA_LONGA });
  conferirSessao(page);
  const titulo = page.getByText(/Emissão de Guia Rápida/i).first();
  if (!(await titulo.isVisible({ timeout: ESPERA_CURTA }).catch(() => false))) {
    await page.reload({ waitUntil: "domcontentloaded" });
    conferirSessao(page);
    await titulo.waitFor({ state: "visible", timeout: ESPERA_LONGA });
  }

  // ng-select "Competência de Apuração".
  const competenciaCampo = page
    .getByRole("combobox", { name: /Compet[êe]ncia de Apura[çc][ãa]o/i })
    .or(page.getByLabel(/Compet[êe]ncia de Apura[çc][ãa]o/i))
    .first();
  await competenciaCampo.click();
  await competenciaCampo.pressSequentially(competencia, { delay: 60 }).catch(() => {});
  await page.getByRole("option", { name: competencia }).first().click({ timeout: ESPERA_CURTA });
  // Conferir o valor selecionado: algum texto VISÍVEL igual à competência (a opção da lista
  // pode continuar no DOM, escondida).
  const escolhido =
    (await page
      .getByText(competencia, { exact: true })
      .filter({ visible: true })
      .count()
      .catch(() => 0)) > 0;
  if (!escolhido) throw new TelaInesperada(`A competência ${competencia} não ficou selecionada.`);

  for (const tipo of [/^Mensal$/i, /^Rescis[óo]rio$/i, /^Processo Trabalhista$/i]) {
    const caixa = page.getByRole("checkbox", { name: tipo }).or(page.getByLabel(tipo)).first();
    if (!(await caixa.count())) continue;
    if (!(await caixa.isEnabled().catch(() => false))) continue; // pula os desabilitados
    if (!(await caixa.isChecked().catch(() => false)))
      await caixa.check().catch(() => caixa.click());
  }
  await page.getByRole("button", { name: /^Pesquisar$/i }).click();
}

export type BlocoGuia = { tipo: string; vencimento: string; valor: number | null; botao: Locator };

/** Pesquisa e lista os blocos de guia. [] = sem débito (só com a frase explícita). */
export async function pesquisarGuias(page: Page, competencia: string): Promise<BlocoGuia[]> {
  await prepararPesquisa(page, competencia);
  const cabecalhos = page.getByText(/ - Vencimento da Guia:\s*\d{2}\/\d{2}\/\d{4}/i);
  const semDebito = page.getByText(/nenhum d[ée]bito|n[ãa]o foram encontrad/i).first();
  const apareceu = await Promise.race([
    cabecalhos
      .first()
      .waitFor({ state: "visible", timeout: ESPERA_LONGA })
      .then(() => "guias" as const),
    semDebito.waitFor({ state: "visible", timeout: ESPERA_LONGA }).then(() => "vazio" as const),
  ]).catch(() => null);
  conferirSessao(page);
  if (apareceu === "vazio" && telaDizSemDebito(await semDebito.innerText())) return [];
  if (apareceu !== "guias")
    throw new TelaInesperada("A pesquisa não mostrou guias nem 'nenhum débito'.");

  const blocos: BlocoGuia[] = [];
  for (const cab of await cabecalhos.all()) {
    const lido = lerCabecalhoBloco(await cab.innerText());
    if (!lido) continue;
    // O bloco = o ancestral mais próximo que tem o botão "Emitir guia".
    const bloco = cab.locator(
      'xpath=ancestor::*[.//button[contains(normalize-space(.), "Emitir guia")]][1]',
    );
    blocos.push({
      ...lido,
      valor: lerValor(await bloco.innerText().catch(() => "")),
      botao: bloco.getByRole("button", { name: /Emitir guia/i }).first(),
    });
  }
  if (blocos.length === 0) throw new TelaInesperada("Havia blocos de guia, mas nenhum foi lido.");
  return blocos;
}

const ehPdf = (b: Buffer) => b.subarray(0, 4).toString() === "%PDF";

/** Bytes de uma aba nova: URL http (com os cookies do contexto) ou blob:. */
async function pdfDaAba(contexto: BrowserContext, aba: Page): Promise<Buffer> {
  await aba.waitForLoadState("domcontentloaded").catch(() => {});
  const url = aba.url();
  if (url.startsWith("blob:")) {
    const base64 = await aba.evaluate(async (u) => {
      const r = await fetch(u);
      const bytes = new Uint8Array(await r.arrayBuffer());
      let s = "";
      for (const b of bytes) s += String.fromCharCode(b);
      return btoa(s);
    }, url);
    return Buffer.from(base64, "base64");
  }
  const r = await contexto.request.get(url);
  return Buffer.from(await r.body());
}

/**
 * Clica em "Emitir guia" e captura o PDF, que pode vir por download, por aba nova (http ou
 * blob:) ou embutido na página (resposta application/pdf). Confirma modais no caminho.
 */
export async function emitirBloco(
  page: Page,
  bloco: BlocoGuia,
): Promise<{ pdf: Buffer; como: "download" | "aba" | "embutido" }> {
  const contexto = page.context();
  // PDF embutido: resposta application/pdf da própria página com corpo legível. Respostas que
  // viram download não têm corpo: a falha é ignorada (sem erro solto no processo).
  let embutido: Buffer | null = null;
  const aoResponder = (r: import("playwright").Response) => {
    const tipo = r.headers()["content-type"] ?? "";
    if (embutido || !/application\/pdf/i.test(tipo)) return;
    r.body()
      .then((b) => {
        const buf = Buffer.from(b);
        if (!embutido && ehPdf(buf)) embutido = buf;
      })
      .catch(() => {});
  };
  page.on("response", aoResponder);
  try {
    const download = page.waitForEvent("download", { timeout: ESPERA_LONGA }).catch(() => null);
    const aba = contexto.waitForEvent("page", { timeout: ESPERA_LONGA }).catch(() => null);
    await bloco.botao.click();
    // Modal de confirmação, se houver.
    const dialogo = page.getByRole("dialog").last();
    if (await dialogo.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await clicarSeVisivel(dialogo, /^(Emitir|Confirmar|Sim|Continuar)$/i);
    }

    const primeiro = await Promise.race([
      download.then((d) => (d ? { tipo: "download" as const, d } : null)),
      aba.then((p) => (p ? { tipo: "aba" as const, p } : null)),
      new Promise<{ tipo: "embutido" } | null>((ok) => {
        const fim = Date.now() + ESPERA_LONGA;
        const olhar = () =>
          embutido
            ? ok({ tipo: "embutido" })
            : Date.now() > fim
              ? ok(null)
              : setTimeout(olhar, 300);
        olhar();
      }),
    ]);
    if (!primeiro)
      throw new TelaInesperada("O PDF da guia não chegou (nem download, aba ou embutido).");

    let pdf: Buffer;
    if (primeiro.tipo === "download") {
      const fluxo = await primeiro.d.createReadStream();
      const partes: Buffer[] = [];
      for await (const p of fluxo) partes.push(Buffer.from(p));
      pdf = Buffer.concat(partes);
    } else if (primeiro.tipo === "aba") {
      pdf = await pdfDaAba(contexto, primeiro.p);
      await primeiro.p.close().catch(() => {});
    } else {
      pdf = embutido as unknown as Buffer;
    }
    if (!ehPdf(pdf)) throw new TelaInesperada(`O arquivo da guia (${primeiro.tipo}) não é um PDF.`);
    return { pdf, como: primeiro.tipo };
  } finally {
    page.off("response", aoResponder);
  }
}
