/**
 * Probe das APIs oficiais: faz UMA consulta e confere certificado, conexão e formato.
 *
 *   pnpm --filter @zen/dfe-client probe --servico nfe --cnpj <CNPJ> [--uf PE] [--ambiente homologacao] [--nsu 0]
 *
 * Variáveis no .env da raiz:
 *   CERTIFICADO_PFX    caminho do .pfx (FORA do repositório)
 *   CERTIFICADO_SENHA  senha do .pfx
 *
 * Ambiente padrão: homologação (SEFAZ) e produção restrita (ADN), que não consomem a fila
 * real de NSU. Em PRODUÇÃO, cada consulta distNSU conta: anote o ultNSU impresso e use-o
 * na próxima (--nsu), senão a SEFAZ responde 656 e bloqueia o CNPJ por 1 hora.
 *
 * Os XMLs vão para probe-output/<carimbo>/ (no .gitignore). O console mostra só
 * contagens e códigos, nunca nomes, valores ou documentos.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  type AmbienteAdn,
  type AmbienteSefaz,
  CODIGO_UF,
  criarAgente,
  criarDistribuicao,
  criarDistribuicaoNfse,
  DfeError,
  DISTRIBUICAO_CTE,
  DISTRIBUICAO_NFE,
  mascararDocumentos,
  transporteHttps,
  type Uf,
} from "../src/index.ts";

const { values } = parseArgs({
  options: {
    servico: { type: "string" },
    cnpj: { type: "string" },
    uf: { type: "string", default: "PE" },
    ambiente: { type: "string" },
    nsu: { type: "string", default: "0" },
  },
  strict: true,
});

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

const servico = values.servico;
if (servico !== "nfe" && servico !== "cte" && servico !== "nfse") {
  sair("Use --servico nfe | cte | nfse");
}
if (!values.cnpj) sair("Informe --cnpj do interessado.");
if (!(values.uf in CODIGO_UF)) sair(`UF inválida: ${values.uf}`);
const nsu = Number(values.nsu);
if (!Number.isSafeInteger(nsu) || nsu < 0) sair("--nsu deve ser um inteiro >= 0.");

const caminhoPfx = process.env.CERTIFICADO_PFX;
const senha = process.env.CERTIFICADO_SENHA;
if (!caminhoPfx || senha === undefined) sair("Defina CERTIFICADO_PFX e CERTIFICADO_SENHA no .env.");

const agente = criarAgente({ pfx: await readFile(caminhoPfx), senha });
const transporte = transporteHttps(agente);

const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
const pasta = new URL(`../probe-output/${carimbo}/`, import.meta.url);
await mkdir(pasta, { recursive: true });

async function salvar(nome: string, xml: string) {
  await writeFile(new URL(nome, pasta), xml, "utf8");
}

function contar(itens: string[]): string {
  const mapa = new Map<string, number>();
  for (const i of itens) mapa.set(i, (mapa.get(i) ?? 0) + 1);
  return [...mapa].map(([k, v]) => `${k}: ${v}`).join(", ") || "nenhum";
}

try {
  if (servico === "nfse") {
    const ambiente = (values.ambiente ?? "producao-restrita") as AmbienteAdn;
    if (ambiente !== "producao" && ambiente !== "producao-restrita") {
      sair("NFS-e: --ambiente producao | producao-restrita");
    }
    const consultar = criarDistribuicaoNfse({ transporte, ambiente });
    const docs = await consultar({ cnpj: values.cnpj }, nsu);
    for (const d of docs) await salvar(`nfse-${d.nsu}.xml`, d.xml);
    const maior = Math.max(nsu, ...docs.map((d) => d.nsu));
    console.log(`NFS-e (${ambiente}): ${docs.length} documento(s)`);
    console.log(
      `  tipos: ${contar(docs.map((d) => `${d.tipoDocumento}${d.tipoEvento ? `/${d.tipoEvento}` : ""}`))}`,
    );
    console.log(`  maior NSU recebido: ${maior}`);
  } else {
    const ambiente = (values.ambiente ?? "homologacao") as AmbienteSefaz;
    if (ambiente !== "producao" && ambiente !== "homologacao") {
      sair("NF-e/CT-e: --ambiente producao | homologacao");
    }
    const def = servico === "nfe" ? DISTRIBUICAO_NFE : DISTRIBUICAO_CTE;
    const consultar = criarDistribuicao(def, { transporte, ambiente });
    const r = await consultar({
      interessado: { cnpj: values.cnpj },
      uf: values.uf as Uf,
      consulta: { ultNSU: nsu },
    });
    for (const d of r.documentos) await salvar(`${servico}-${d.nsu}-${d.tipo}.xml`, d.xml);
    console.log(`${def.nome} (${ambiente}): cStat ${r.cStat} – ${mascararDocumentos(r.motivo)}`);
    console.log(`  ultNSU: ${r.ultNSU ?? "-"}  maxNSU: ${r.maxNSU ?? "-"}`);
    console.log(`  documentos: ${contar(r.documentos.map((d) => d.schema))}`);
    if (r.cStat === 656) {
      console.log(
        "  >>> 656: CNPJ bloqueado por 1 hora. Se o ultNSU acima não veio deste probe, outro\n" +
          "      sistema (ex.: Q-Drive do Zen) consulta este CNPJ. NÃO continue dele: avançar o\n" +
          "      cursor tira o outro sistema da sequência e bloqueia a captura dele.",
      );
    } else if (ambiente === "producao") {
      console.log(
        `  >>> Próxima consulta (após 1 h se ultNSU == maxNSU) deve usar --nsu ${r.ultNSU ?? nsu}`,
      );
    }
  }
  console.log(`XMLs em ${pasta.pathname}`);
} catch (erro) {
  if (erro instanceof DfeError) {
    sair(
      `${erro.name} [${erro.servico}${erro.codigo ? ` ${erro.codigo}` : ""}${erro.status ? ` HTTP ${erro.status}` : ""}]: ${erro.message}`,
    );
  }
  // Erros de TLS (certificado recusado) chegam aqui pela cause.
  const causa =
    erro instanceof Error && erro.cause instanceof Error ? ` (${erro.cause.message})` : "";
  sair(`${erro instanceof Error ? erro.message : String(erro)}${causa}`);
}
