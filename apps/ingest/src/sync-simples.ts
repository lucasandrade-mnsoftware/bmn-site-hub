/**
 * Sincroniza as declarações e os DAS do PGDAS-D (Simples Nacional) para o banco.
 *
 *   pnpm --filter @zen/ingest sync:simples --cnpj <CNPJ> [--cnpj <outro>] [--ano 2026]
 *   pnpm --filter @zen/ingest sync:simples --trial
 *
 * Uma consulta (CONSDECLARACAO13, cobrada) por cliente e por ano. Sem --ano: o ano atual
 * e, em janeiro, também o anterior (o período de dezembro é declarado em janeiro).
 *
 * Produção usa do .env as mesmas variáveis INTEGRA_* do sync:parcelamentos; cada cliente
 * precisa ter dado procuração no e-CAC ao escritório. O nome da empresa vem do cadastro
 * do Zen (ZEN_URL/ZEN_TOKEN), como no sync:parcelamentos.
 *
 * --trial usa a demonstração do SERPRO (ano 2018, dados fictícios gravados no cliente
 * 00000000000000; apague-os com um DELETE quando não quiser mais).
 *
 * Só consulta: nada é transmitido nem emitido. Pode rodar quantas vezes quiser (upsert).
 */
import { parseArgs } from "node:util";
import { createDb } from "@zen/db";
import {
  CNPJ_TRIAL_INTEGRA,
  consultarDeclaracoesPgdas,
  criarAgente,
  criarIntegra,
  DfeError,
  lerCertificadoIntegra,
  temCertificadoIntegra,
  transporteHttps,
} from "@zen/dfe-client";
import { limparCnpj, validarCnpj } from "@zen/shared";
import { rotuloCnpj as rotulo, trazerCadastroDoZen } from "./cadastro-zen.ts";
import { gravarSimples } from "./gravar.ts";
import { operacoesParaLinhas } from "./simples.ts";

const { values } = parseArgs({
  options: {
    cnpj: { type: "string", multiple: true },
    ano: { type: "string", multiple: true },
    trial: { type: "boolean", default: false },
  },
  strict: true,
});

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

const trial = values.trial;
const cnpjs = trial ? [CNPJ_TRIAL_INTEGRA] : (values.cnpj ?? []).map(limparCnpj);
if (cnpjs.length === 0) sair("Informe ao menos um --cnpj (ou --trial).");
if (!trial) for (const c of cnpjs) if (!validarCnpj(c)) sair(`CNPJ inválido: ${c}`);

/** Ano e mês de hoje em Recife. */
function hojeEmRecife(): { ano: number; mes: number } {
  const [ano, mes] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .split("-")
    .map(Number);
  return { ano: ano ?? 0, mes: mes ?? 0 };
}

function anosPadrao(): number[] {
  if (trial) return [2018];
  const hoje = hojeEmRecife();
  return hoje.mes === 1 ? [hoje.ano, hoje.ano - 1] : [hoje.ano];
}

const anos = values.ano ? values.ano.map(Number) : anosPadrao();
for (const a of anos) if (!Number.isInteger(a) || a < 2018 || a > 2100) sair(`Ano inválido: ${a}`);

const env = process.env;
if (!env.DATABASE_URL) sair("Defina DATABASE_URL no .env.");
if (!trial) {
  const faltam = ["INTEGRA_CONSUMER_KEY", "INTEGRA_CONSUMER_SECRET", "INTEGRA_CONTRATANTE"].filter(
    (nome) => !env[nome],
  );
  if (env.INTEGRA_CERTIFICADO_SENHA === undefined) faltam.push("INTEGRA_CERTIFICADO_SENHA");
  if (!temCertificadoIntegra(env))
    faltam.push("INTEGRA_CERTIFICADO_PFX_BASE64 (ou INTEGRA_CERTIFICADO_PFX)");
  if (faltam.length > 0) sair(`Defina no .env: ${faltam.join(", ")} (ou use --trial).`);
}

const agente = trial
  ? undefined
  : criarAgente({
      pfx: await lerCertificadoIntegra(env),
      senha: env.INTEGRA_CERTIFICADO_SENHA as string,
    });
const integra = criarIntegra({
  transporte: transporteHttps(agente),
  ambiente: trial ? "trial" : "producao",
  contratante: env.INTEGRA_CONTRATANTE ?? "",
  consumerKey: env.INTEGRA_CONSUMER_KEY,
  consumerSecret: env.INTEGRA_CONSUMER_SECRET,
  // O trial devolveu 429 em chamadas seguidas.
  intervaloMinimoMs: trial ? 4_000 : 1_000,
});
const { db, fechar } = createDb(env.DATABASE_URL);

let falhou = false;
let consultas = 0;
try {
  if (!trial && env.ZEN_URL && env.ZEN_TOKEN) {
    await trazerCadastroDoZen(db, cnpjs, {
      url: env.ZEN_URL,
      token: env.ZEN_TOKEN,
      soOsQueFaltam: true,
    });
  } else if (!trial) {
    console.warn("ZEN_URL/ZEN_TOKEN ausentes: nomes das empresas não serão buscados no Zen.");
  }

  for (const cnpj of cnpjs) {
    for (const ano of anos) {
      try {
        const periodos = await consultarDeclaracoesPgdas(integra, cnpj, ano);
        consultas++;
        const linhas = operacoesParaLinhas(cnpj, periodos);
        await gravarSimples(db, cnpj, ano, linhas);
        const declaracoes = linhas.filter((l) => l.declaracao).length;
        const das = linhas.length - declaracoes;
        const pagos = linhas.filter((l) => l.dasPago).length;
        console.log(
          `${rotulo(cnpj)} ${ano}: ${periodos.length} mês(es), ${declaracoes} declaração(ões), ` +
            `${das} DAS (${pagos} pago(s))`,
        );
      } catch (erro) {
        falhou = true;
        const extra =
          erro instanceof DfeError
            ? ` [${erro.codigo ?? erro.status ?? ""}${erro.temporario ? ", temporário" : ""}]`
            : "";
        console.error(`${rotulo(cnpj)} ${ano}: ${(erro as Error).message}${extra}`);
        // Sem autenticação nada mais vai funcionar: para aqui.
        if (erro instanceof DfeError && /autenticação/.test(erro.message)) throw erro;
      }
    }
  }
} finally {
  console.log(`${consultas} consulta(s) respondida(s) ao Integra Contador.`);
  await fechar();
  agente?.destroy();
}
if (falhou) process.exit(1);
