/// <reference lib="dom" />
/**
 * Guias dos parcelamentos especiais pelo e-CAC ("Parcelamento - Solicitar e acompanhar",
 * SIEFPAR). Não há API. Janela VISÍVEL: o robô tenta entrar no gov.br com o certificado
 * (e-CPF do procurador, `clientCertificates`); se aparecer captcha, a PESSOA resolve e o
 * robô continua (nada aqui contorna captcha). Depois: perfil de procurador do CNPJ →
 * Consultar parcelamentos → em cada negociação, Extrato → Demonstrativo de parcelas →
 * situação (pendências, como na PGFN) → marca a parcela do mês → Emitir DARF → Imprimir.
 *
 *   pnpm --filter @zen/ingest ecac:parcelamento --cnpj <CNPJ> --competencia MM/AAAA
 *
 * Certificado: ECAC_CERTIFICADO_PFX (caminho do .pfx) e ECAC_CERTIFICADO_SENHA no .env.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { analisarPrestacoesPgfn, lerValorSispar, limparCnpj, validarCnpj } from "@zen/shared";
import { chromium, type Frame, type Locator, type Page } from "playwright";
import { prepararCertificado } from "../fgts/certificado.ts";
import { esperarPdf } from "../pgfn/janela.ts";

const URL_LOGIN = "https://cav.receita.fazenda.gov.br/autenticacao/login";
const URL_PARCELAMENTO =
  "https://cav.receita.fazenda.gov.br/ecac/Aplicacao.aspx?id=10014&origem=menu";
/** Quanto espera a pessoa (captcha) em cada ponto em que ela pode precisar agir. */
const ESPERA_PESSOA = 15 * 60_000;

const log = (m: string) => console.log(`[ecac] ${m}`);

/** O primeiro elemento visível que casa em qualquer frame (o e-CAC abre o serviço em iframe). */
async function achar(p: Page, criar: (f: Frame) => Locator, ms = 30_000): Promise<Locator> {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    for (const f of p.frames()) {
      const l = criar(f).first();
      if (await l.isVisible().catch(() => false)) return l;
    }
    await p.waitForTimeout(500);
  }
  throw new Error("Elemento não apareceu na tela.");
}

/** Login gov.br pelo certificado; captcha ou outra tela = espera a pessoa até cair no e-CAC. */
async function entrar(p: Page): Promise<void> {
  await p.goto(URL_LOGIN, { waitUntil: "domcontentloaded", timeout: 60_000 });
  if (/\/ecac\//.test(p.url())) return;
  try {
    await (
      await achar(
        p,
        (f) =>
          f.getByRole("button", { name: /Entrar com/i }).or(f.locator('input[value*="gov" i]')),
        20_000,
      )
    ).click();
    await (await achar(p, (f) => f.getByText(/^\s*Seu certificado digital\s*$/i), 30_000)).click();
    log("certificado escolhido no gov.br");
    const autorizar = p.getByRole("button", { name: /^Autorizar$/i });
    if (await autorizar.isVisible({ timeout: 5_000 }).catch(() => false)) await autorizar.click();
  } catch (e) {
    log(`login automático parou (${(e as Error).message}); termine na janela`);
  }
  await p.waitForURL(/cav\.receita\.fazenda\.gov\.br\/ecac\//, { timeout: ESPERA_PESSOA });
  log("dentro do e-CAC");
}

/** Perfil de procurador do CNPJ (o certificado é do procurador). */
async function perfilProcurador(p: Page, cnpj: string): Promise<void> {
  await (await achar(p, (f) => f.getByText(/Alterar perfil de acesso/i))).click();
  const rotulo = await achar(p, (f) => f.getByText(/Procurador de pessoa jur[íi]dica/i));
  // O campo e o botão "Alterar" ficam logo depois do rótulo.
  const campo = rotulo.locator("xpath=following::input[@type='text'][1]");
  await campo.fill(cnpj);
  await rotulo
    .locator("xpath=following::input[@type='button' or @type='submit'][1] | following::button[1]")
    .first()
    .click();
  await p.waitForLoadState("domcontentloaded").catch(() => {});
  await (
    await achar(p, (f) => f.getByText(new RegExp(`Procurador de:\\s*${cnpj.slice(0, 2)}`)), 30_000)
  ).waitFor();
  log("perfil de procurador ativo");
}

type Parcela = {
  prestacao: string;
  vencimento: string;
  saldo: number;
  paga: boolean;
  linha: Locator;
};

/** Tabela "Parcelas da negociação" do demonstrativo. */
async function lerParcelas(p: Page): Promise<Parcela[]> {
  const tabela = await achar(p, (f) => f.locator("table").filter({ hasText: /Saldo atualizado/i }));
  const linhas = tabela.locator("tr");
  const r: Parcela[] = [];
  for (let i = 0; i < (await linhas.count()); i++) {
    const tr = linhas.nth(i);
    const tds = (await tr.locator("td").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    const iVenc = tds.findIndex((t) => /^\d{2}\/\d{2}\/\d{4}$/.test(t));
    if (iVenc < 1) continue;
    const saldo = lerValorSispar(tds[iVenc + 2] ?? "") ?? 0;
    const situacao = tds[iVenc + 3] ?? "";
    r.push({
      prestacao: tds[iVenc - 1] ?? "",
      vencimento: tds[iVenc] as string,
      saldo,
      paga: /pag/i.test(situacao) || saldo === 0,
      linha: tr,
    });
  }
  return r;
}

async function main() {
  const { values } = parseArgs({
    options: { cnpj: { type: "string" }, competencia: { type: "string" } },
  });
  const cnpj = limparCnpj(values.cnpj ?? "");
  const m = /^(\d{2})\/(\d{4})$/.exec(values.competencia ?? "");
  if (!validarCnpj(cnpj) || !m) throw new Error("Use --cnpj <CNPJ> --competencia MM/AAAA.");
  const periodo = `${m[2]}-${m[1]}`;
  const { ECAC_CERTIFICADO_PFX: caminho, ECAC_CERTIFICADO_SENHA: senha } = process.env;
  if (!caminho || !senha)
    throw new Error("Defina ECAC_CERTIFICADO_PFX e ECAC_CERTIFICADO_SENHA no .env.");
  const cert = prepararCertificado(await readFile(caminho), senha);

  const contexto = await chromium.launchPersistentContext(resolve(".ecac-navegador"), {
    headless: false,
    acceptDownloads: true,
    viewport: null,
    args: ["--start-maximized"],
    clientCertificates: [cert.playwright],
  });
  try {
    const p = contexto.pages()[0] ?? (await contexto.newPage());
    await entrar(p);
    await perfilProcurador(p, cnpj);

    await p.goto(URL_PARCELAMENTO, { waitUntil: "domcontentloaded" });
    await (
      await achar(p, (f) => f.getByText(/Consultar informa[çc][õo]es de seus parcelamentos/i))
    ).click();
    await (
      await achar(p, (f) =>
        f.getByRole("button", { name: /^Consultar$/i }).or(f.locator('input[value="Consultar"]')),
      )
    ).click();
    const negociacoes = await achar(p, (f) =>
      f.locator("table").filter({ hasText: /Modalidade/i }),
    );
    const n = await negociacoes
      .locator("tr")
      .filter({ hasText: /\d{4}\.\d{5}\./ })
      .count();
    log(`${n} negociação(ões)`);

    for (let i = 0; i < n; i++) {
      if (i > 0) {
        await p.goto(URL_PARCELAMENTO, { waitUntil: "domcontentloaded" });
        await (
          await achar(p, (f) => f.getByText(/Consultar informa[çc][õo]es de seus parcelamentos/i))
        ).click();
        await (
          await achar(p, (f) =>
            f
              .getByRole("button", { name: /^Consultar$/i })
              .or(f.locator('input[value="Consultar"]')),
          )
        ).click();
      }
      const linha = (await achar(p, (f) => f.locator("table").filter({ hasText: /Modalidade/i })))
        .locator("tr")
        .filter({ hasText: /\d{4}\.\d{5}\./ })
        .nth(i);
      const numero = ((await linha.innerText()).match(/[\d.]+-\d{2}/) ?? ["?"])[0];
      // Menu das três barrinhas (última célula) → Extrato → Demonstrativo de parcelas.
      await linha.locator("td").last().locator("a, img, span, i, button").first().click();
      await (await achar(p, (f) => f.getByText(/^\s*Extrato\s*$/))).click();
      await (
        await achar(p, (f) =>
          f
            .getByRole("button", { name: /Demonstrativo de parcelas/i })
            .or(f.locator('input[value*="Demonstrativo"]')),
        )
      ).click();

      const parcelas = await lerParcelas(p);
      const analise = analisarPrestacoesPgfn(parcelas, periodo);
      if (!analise) {
        log(`${numero}: sem parcela com vencimento em ${values.competencia}`);
        continue;
      }
      log(
        `${numero}: ${analise.situacao}; pendências: ${analise.pendencias.map((x) => `${x.prestacao} (${x.vencimento})`).join(", ") || "nenhuma"}`,
      );
      if (analise.mesPago) continue;

      const doMes = parcelas.find((x) => x.vencimento.endsWith(`/${m[1]}/${m[2]}`));
      await doMes?.linha.locator('input[type="checkbox"]').check();
      await (
        await achar(p, (f) =>
          f
            .getByRole("button", { name: /Emitir DARF de parcela/i })
            .or(f.locator('input[value*="Emitir DARF"]')),
        )
      ).click();
      const pdf = esperarPdf(contexto);
      await (
        await achar(p, (f) =>
          f
            .getByRole("button", { name: /Imprimir DARF/i })
            .or(f.locator('input[value*="Imprimir"]')),
        )
      ).click();
      const b = await pdf;
      if (!b) throw new Error("A janela foi fechada antes do PDF.");
      await mkdir("parcelamento", { recursive: true });
      const nome = join("parcelamento", `ecac-${cnpj}-${numero.replace(/\D/g, "")}-${periodo}.pdf`);
      await writeFile(nome, b);
      log(`${numero}: DARF salvo em ${resolve(nome)}`);
    }
  } finally {
    await contexto.close().catch(() => {});
  }
}

main().catch((e) => {
  console.error(`[ecac] falhou: ${(e as Error).message}`);
  process.exitCode = 1;
});
