/**
 * Sincroniza os parcelamentos do Simples Nacional e do MEI (Integra Contador) para o banco.
 *
 *   pnpm --filter @zen/ingest sync:parcelamentos --cnpj <CNPJ> [--cnpj <outro>] [--sistema PARCSN ...]
 *   pnpm --filter @zen/ingest sync:parcelamentos --trial
 *
 * Para cada CNPJ e modalidade: lista os pedidos (PEDIDOSPARC) e detalha só os ativos
 * (OBTERPARC), porque cada consulta respondida é cobrada. São 8 modalidades: use
 * --sistema para consultar só as que interessam.
 *
 * Produção usa do .env: INTEGRA_CONSUMER_KEY, INTEGRA_CONSUMER_SECRET, INTEGRA_CONTRATANTE
 * (CNPJ do escritório) e INTEGRA_CERTIFICADO_PFX/INTEGRA_CERTIFICADO_SENHA (o e-CNPJ do
 * contrato na Loja Serpro). Cada cliente precisa ter dado procuração no e-CAC ao escritório.
 *
 * O nome da empresa vem do cadastro do Zen (ZEN_URL/ZEN_TOKEN): CNPJ que ainda não está na
 * tabela clientes é buscado lá e gravado. Sem Zen, os parcelamentos são gravados assim mesmo.
 *
 * --trial usa a demonstração do SERPRO: sem contrato nem certificado, dados fictícios
 * gravados no cliente 00000000000000 (apague-os com um DELETE quando não quiser mais).
 *
 * Pode rodar quantas vezes quiser (upsert). Por enquanto é um comando manual, como o
 * sync:nfse; o agendamento (pg-boss) vem depois.
 */
import { parseArgs } from "node:util";
import { createDb } from "@zen/db";
import {
  CNPJ_TRIAL_INTEGRA,
  criarAgente,
  criarIntegra,
  DfeError,
  lerCertificadoIntegra,
  listarPedidosParcelamento,
  obterParcelamento,
  temCertificadoIntegra,
  transporteHttps,
} from "@zen/dfe-client";
import {
  ehSistemaParcelamento,
  limparCnpj,
  parcelamentoAtivo,
  SISTEMAS_PARCELAMENTO,
  type SistemaParcelamento,
  validarCnpj,
} from "@zen/shared";
import { rotuloCnpj as rotulo, trazerCadastroDoZen } from "./cadastro-zen.ts";
import { gravarParcelamentos } from "./gravar.ts";
import { parcelamentoParaLinha } from "./parcelamentos.ts";

const { values } = parseArgs({
  options: {
    cnpj: { type: "string", multiple: true },
    sistema: { type: "string", multiple: true },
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

const escolhidos = (values.sistema ?? []).map((s) => s.toUpperCase());
for (const s of escolhidos) {
  if (!ehSistemaParcelamento(s)) {
    sair(`Modalidade desconhecida: ${s}. Use: ${SISTEMAS_PARCELAMENTO.join(", ")}.`);
  }
}
const sistemas: readonly SistemaParcelamento[] =
  escolhidos.length > 0 ? (escolhidos as SistemaParcelamento[]) : SISTEMAS_PARCELAMENTO;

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

/** Nome das empresas: CNPJ que ainda não está em clientes vem do cadastro do Zen. */
async function completarCadastro(): Promise<void> {
  if (trial) return;
  if (!env.ZEN_URL || !env.ZEN_TOKEN) {
    console.warn("ZEN_URL/ZEN_TOKEN ausentes: nomes das empresas não serão buscados no Zen.");
    return;
  }
  await trazerCadastroDoZen(db, cnpjs, {
    url: env.ZEN_URL,
    token: env.ZEN_TOKEN,
    soOsQueFaltam: true,
  });
}

let falhou = false;
let consultas = 0;
try {
  await completarCadastro();
  for (const cnpj of cnpjs) {
    for (const sistema of sistemas) {
      try {
        const lista = await listarPedidosParcelamento(integra, sistema, cnpj);
        consultas++;
        const linhas = [];
        for (const pedido of lista) {
          let detalhe = null;
          if (parcelamentoAtivo(pedido.situacao)) {
            detalhe = await obterParcelamento(integra, sistema, cnpj, pedido.numero);
            consultas++;
          }
          linhas.push(parcelamentoParaLinha(cnpj, sistema, pedido, detalhe));
        }
        await gravarParcelamentos(db, linhas);
        const ativos = lista.filter((p) => parcelamentoAtivo(p.situacao)).length;
        console.log(
          `${rotulo(cnpj)} ${sistema}: ${lista.length} parcelamento(s), ${ativos} ativo(s)`,
        );
      } catch (erro) {
        falhou = true;
        const extra =
          erro instanceof DfeError
            ? ` [${erro.codigo ?? erro.status ?? ""}${erro.temporario ? ", temporário" : ""}]`
            : "";
        console.error(`${rotulo(cnpj)} ${sistema}: ${(erro as Error).message}${extra}`);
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
