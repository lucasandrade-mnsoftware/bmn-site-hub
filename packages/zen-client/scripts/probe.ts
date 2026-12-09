/**
 * Probe do Zen: consulta a API real, salva as respostas cruas e confere os schemas.
 *
 *   pnpm --filter @zen/zen-client probe --cnpj <CNPJ> --inicio AAAA-MM-DD --fim AAAA-MM-DD
 *
 * - Só chama as consultas de CONSULTAS_PERMITIDAS; nada que grave no Zen.
 * - Respostas cruas vão para probe-output/ (ignorado pelo git: são dados de clientes).
 * - O resumo no console mostra caminhos de campos, tipos e valores de campos de código,
 *   nunca nomes, documentos ou valores de notas. É ele que pode ser compartilhado.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { limparCnpj, validarCnpj } from "@zen/shared";
import type { z } from "zod";
import { createZenClient } from "../src/client.ts";
import { ZenError } from "../src/errors.ts";
import { paginaCertidoesSchema } from "../src/schemas/cnd/certidao.ts";
import { dataIso, dataParaZen } from "../src/schemas/conversores.ts";
import { clienteSchema } from "../src/schemas/crm/cliente.ts";
import { categoriasSchema } from "../src/schemas/edoc/categoria.ts";
import { cteSchema } from "../src/schemas/qdrive/cte.ts";
import { nfceSchema } from "../src/schemas/qdrive/nfce.ts";
import { nfeSchema } from "../src/schemas/qdrive/nfe.ts";
import { nfseSchema } from "../src/schemas/qdrive/nfse.ts";
import { paginaQDrive } from "../src/schemas/qdrive/pagina.ts";

// ---------------------------------------------------------------------------
// Trava de segurança: só estas consultas podem sair daqui.
// ---------------------------------------------------------------------------

/**
 * Lista fechada de consultas. Qualquer outra combinação de método + rota é recusada
 * antes de sair da máquina. A chave inclui o método porque a mesma rota pode gravar:
 * GET clientes/{cnpj} consulta, mas PUT clientes/{cnpj} edita o cadastro.
 */
const CONSULTAS_PERMITIDAS = new Set([
  "GET clientes/:cnpj",
  "GET categorias",
  "POST pegarcertidoesmesanocnpj",
  "POST obternfeporfiltro",
  "POST obternfceporfiltro",
  "POST obtercteporfiltro",
  // Consultar NFS-e (POST nfse/filter). Nunca "POST nfse" (importa nota) nem nfse/cancelar.
  "POST nfse/filter",
  "POST operacoesativas",
  // Sem documentação nem exemplo na collection; nomes de consulta ("Consultar ...").
  "GET grupoclientes",
  "POST buscarcontatos",
]);

/** "clientes/12345678000195" → "clientes/:cnpj", para comparar com a lista. */
function rotaGenerica(endpoint: string): string {
  return endpoint.replace(/^clientes\/[0-9A-Z]{14}$/, "clientes/:cnpj");
}

// ---------------------------------------------------------------------------
// Configuração e argumentos
// ---------------------------------------------------------------------------

/** Lê uma variável do .env. A mensagem de erro cita o nome, nunca o valor. */
function lerVariavel(nome: string): string {
  const valor = process.env[nome]?.trim();
  if (!valor) throw new Error(`Variável ${nome} ausente ou vazia no .env da raiz.`);
  return valor;
}

function lerArgumentos() {
  const { values } = parseArgs({
    options: {
      cnpj: { type: "string" },
      inicio: { type: "string" },
      fim: { type: "string" },
    },
  });
  const { cnpj, inicio, fim } = values;

  if (!cnpj || !validarCnpj(cnpj)) throw new Error("Informe um CNPJ válido em --cnpj.");
  if (!inicio || !dataIso.safeParse(inicio).success)
    throw new Error("--inicio deve ser AAAA-MM-DD.");
  if (!fim || !dataIso.safeParse(fim).success) throw new Error("--fim deve ser AAAA-MM-DD.");
  if (inicio > fim) throw new Error("--inicio é posterior a --fim.");

  return { cnpj: limparCnpj(cnpj), inicio, fim };
}

const args = lerArgumentos();
const http = createZenClient({ url: lerVariavel("ZEN_URL"), token: lerVariavel("ZEN_TOKEN") });

async function consultar(metodo: "GET" | "POST", endpoint: string, corpo?: unknown) {
  const chave = `${metodo} ${rotaGenerica(endpoint)}`;
  if (!CONSULTAS_PERMITIDAS.has(chave)) {
    throw new Error(`Bloqueado: "${chave}" não está na lista de consultas do probe.`);
  }
  return http.request(metodo, endpoint, corpo);
}

// ---------------------------------------------------------------------------
// Sondas: cada uma é uma pergunta feita a um endpoint de consulta.
// ---------------------------------------------------------------------------

type Sonda = {
  /** Identifica a sonda no resumo e dá nome ao arquivo salvo. */
  nome: string;
  metodo: "GET" | "POST";
  endpoint: string;
  corpo?: unknown;
  /** Schema da resposta inteira. Sem schema, a resposta só é salva para estudo. */
  schema?: z.ZodType;
  /** O que queremos descobrir com ela. */
  pergunta: string;
  /** Linha extra para o resumo. Deve devolver só contagens, nunca dados de clientes. */
  resumo?: (resposta: unknown) => string;
};

/** Corpo de consulta do Q-Drive para o cliente e o período do probe; só uma página. */
function corpoQDrive(type: 0 | 1 | 2) {
  return {
    search: {
      Client: [args.cnpj],
      DateEmissionStart: dataParaZen(args.inicio),
      DateEmissionEnd: dataParaZen(args.fim),
      Type: type,
      Json: true,
      Take: 100,
      Skip: 0,
    },
  };
}

const corpoCnd = { Month: args.inicio.slice(5, 7), Year: args.inicio.slice(0, 4), PageNumber: 1 };

// Nenhuma sonda manda Client: [] — poderia trazer notas de todos os clientes do escritório.
const SONDAS: Sonda[] = [
  {
    nome: "cliente",
    metodo: "GET",
    endpoint: `clientes/${args.cnpj}`,
    schema: clienteSchema,
    pergunta: 'Campos vazios vêm null ou ""? Valores de Desativado e Regime.',
  },
  {
    nome: "categorias",
    metodo: "GET",
    endpoint: "categorias",
    schema: categoriasSchema,
    pergunta: "Formato real de DeadFile e CategoriaSugestoes.",
  },
  {
    nome: "cnd",
    metodo: "POST",
    endpoint: "pegarcertidoesmesanocnpj",
    // CNPJ como texto: em número o Zen responde 400 (descoberto pelo próprio probe).
    corpo: { Cnpj: [args.cnpj], ...corpoCnd },
    schema: paginaCertidoesSchema,
    pergunta: "Valores reais de esfera, situação, Conferred e Current.",
  },
  {
    nome: "nfe-ambos",
    metodo: "POST",
    endpoint: "obternfeporfiltro",
    corpo: corpoQDrive(2),
    schema: paginaQDrive(nfeSchema),
    pergunta: "O schema aceita NF-e reais? Tipos reais de Canceled, Type e Events.",
  },
  {
    nome: "nfe-entrada",
    metodo: "POST",
    endpoint: "obternfeporfiltro",
    corpo: corpoQDrive(0),
    schema: paginaQDrive(nfeSchema),
    pergunta: 'Type 0 traz só MovementType "Entrada"? (filtro pelo lado do cliente)',
  },
  {
    nome: "nfe-saida",
    metodo: "POST",
    endpoint: "obternfeporfiltro",
    corpo: corpoQDrive(1),
    schema: paginaQDrive(nfeSchema),
    pergunta: 'Type 1 traz só MovementType "Saída(s)"? (filtro pelo lado do cliente)',
  },
  {
    nome: "nfce",
    metodo: "POST",
    endpoint: "obternfceporfiltro",
    corpo: corpoQDrive(2),
    schema: paginaQDrive(nfceSchema),
    pergunta: 'Como vem o consumidor não identificado? ("" ou null)',
  },
  {
    nome: "cte",
    metodo: "POST",
    endpoint: "obtercteporfiltro",
    corpo: corpoQDrive(2),
    schema: paginaQDrive(cteSchema),
    pergunta: "Valores reais de Finality e formato de Plates.",
  },
  {
    nome: "nfse",
    metodo: "POST",
    endpoint: "nfse/filter",
    // Pela collection, a NFS-e NÃO vai dentro de { search } e não tem Type na consulta.
    corpo: {
      Client: [args.cnpj],
      DateEmissionStart: dataParaZen(args.inicio),
      DateEmissionEnd: dataParaZen(args.fim),
      FileNfseXmlType: 0,
      Json: true,
      Take: 100,
      Skip: 0,
    },
    schema: paginaQDrive(nfseSchema),
    pergunta:
      "Formato real da NFS-e (Code, datas, LiquidValue, Canceled, Type). O cliente aparece como prestador, tomador ou os dois?",
    resumo: (resposta) => {
      const r = resposta as { items?: { ProviderCPFCNPJ?: unknown; TakerCPFCNPJ?: unknown }[] };
      const lista = Array.isArray(r.items) ? r.items : [];
      const limpo = (v: unknown) => String(v ?? "").replace(/D/g, "");
      const prestadas = lista.filter((n) => limpo(n.ProviderCPFCNPJ) === args.cnpj).length;
      const tomadas = lista.filter((n) => limpo(n.TakerCPFCNPJ) === args.cnpj).length;
      return `${lista.length} NFS-e: ${prestadas} prestadas pelo cliente, ${tomadas} tomadas`;
    },
  },
  {
    nome: "operacoes",
    metodo: "POST",
    endpoint: "operacoesativas",
    pergunta: "Formato da lista de operações (base para o schema do Q5).",
  },

  // --- Etapa 1 do MVP: de onde vem a lista de clientes? ---
  {
    nome: "cnd-todos",
    metodo: "POST",
    endpoint: "pegarcertidoesmesanocnpj",
    corpo: { Cnpj: [], ...corpoCnd },
    schema: paginaCertidoesSchema,
    pergunta: "Cnpj: [] traz as certidões de todos os clientes. Quantos CNPJs distintos aparecem?",
    resumo: (resposta) => {
      const r = resposta as {
        pages?: unknown;
        certificates?: { ClientContactFederalRegistration?: unknown }[];
      };
      const lista = Array.isArray(r.certificates) ? r.certificates : [];
      const cnpjs = new Set(lista.map((c) => c.ClientContactFederalRegistration));
      return `${cnpjs.size} CNPJs distintos em ${lista.length} certidões (página 1 de ${String(r.pages)})`;
    },
  },
  {
    nome: "grupos-clientes",
    metodo: "GET",
    endpoint: "grupoclientes",
    pergunta: "Sem documentação. Lista os grupos? Traz os clientes de cada grupo?",
  },
  {
    nome: "contatos",
    metodo: "POST",
    endpoint: "buscarcontatos",
    pergunta: "Sem documentação. É a lista de clientes (contatos do CRM)? Quantos itens?",
  },
];

// ---------------------------------------------------------------------------
// Resumo sem dados de clientes
// ---------------------------------------------------------------------------

/**
 * Campos cujos VALORES podem aparecer no resumo: são códigos, flags e contadores,
 * nunca nomes, documentos ou valores. Os demais campos aparecem só com o tipo.
 */
const CAMPOS_DE_CODIGO = new Set([
  // Q-Drive
  "Canceled",
  "Type",
  "MovementType",
  "Manifestacao",
  "Finality",
  "Uf",
  "UfBegin",
  "UfEnd",
  // paginação
  "HasNextPage",
  "IsLastPage",
  "PageCount",
  "PageNumber",
  "PageSize",
  "TotalItemCount",
  "pages",
  // CND
  "CategoryOwnerDescription",
  "Situation",
  "Status",
  "Typerequest",
  "Conferred",
  "Current",
  // CRM e eDoc
  "Regime",
  "Desativado",
  "DeadFile",
]);

/** caminho do campo → rótulo (tipo ou valor) → quantas vezes apareceu */
type Perfil = Map<string, Map<string, number>>;

/** Junta segmentos repetidos: "[].Categorias[].Categorias[]" → "[].Categorias[]". */
function compactar(caminho: string): string {
  return caminho.replace(/(\.\w+\[\])\1+/g, "$1");
}

function tipoDe(v: unknown): string {
  if (v === null) return "null";
  if (v === "") return '""';
  if (Array.isArray(v)) return v.length === 0 ? "[] vazio" : "array";
  return typeof v;
}

function anotar(perfil: Perfil, caminho: string, rotulo: string) {
  const chave = compactar(caminho) || "(raiz)";
  const contagem = perfil.get(chave) ?? new Map<string, number>();
  contagem.set(rotulo, (contagem.get(rotulo) ?? 0) + 1);
  perfil.set(chave, contagem);
}

/** Percorre a resposta anotando o tipo de cada campo (e o valor, se for campo de código). */
function perfilar(valor: unknown, caminho: string, campo: string, perfil: Perfil) {
  const ehPrimitivo = valor === null || typeof valor !== "object";
  const rotulo = CAMPOS_DE_CODIGO.has(campo) && ehPrimitivo ? JSON.stringify(valor) : tipoDe(valor);
  anotar(perfil, caminho, rotulo);

  if (Array.isArray(valor)) {
    for (const item of valor) perfilar(item, `${caminho}[]`, campo, perfil);
  } else if (!ehPrimitivo) {
    for (const [chave, filho] of Object.entries(valor as Record<string, unknown>)) {
      // Objeto indexado por dado ({ "41941664000132": {...} } ou { "PADARIA X LTDA": ... }):
      // a chave é um dado, não um nome de campo, e não pode ir para o resumo. Nomes de
      // campo do Zen são identificadores (CnjpClient, metaData); o resto vira <chave>.
      const nome =
        /^[A-Za-z_][A-Za-z0-9_]*$/.test(chave) && !/\d{5,}/.test(chave) ? chave : "<chave>";
      perfilar(filho, caminho ? `${caminho}.${nome}` : nome, nome, perfil);
    }
  }
}

/** Problemas do schema agrupados por campo: "items[].Value: mensagem" → quantidade. */
function agruparProblemas(issues: z.core.$ZodIssue[]): Map<string, number> {
  const grupos = new Map<string, number>();
  for (const issue of issues) {
    const caminho = issue.path
      .map((p, i) => (typeof p === "number" ? "[]" : i === 0 ? String(p) : `.${String(p)}`))
      .join("");
    // A mensagem do zod descreve o problema sem repetir o valor recebido.
    const chave = `${compactar(caminho) || "(raiz)"}: ${issue.message}`;
    grupos.set(chave, (grupos.get(chave) ?? 0) + 1);
  }
  return grupos;
}

const MAX_ROTULOS = 8;

function formatarContagem(contagem: Map<string, number>): string {
  const ordenados = [...contagem].sort((a, b) => b[1] - a[1]);
  const visiveis = ordenados.slice(0, MAX_ROTULOS).map(([r, n]) => `${r} ×${n}`);
  const resto = ordenados.length - MAX_ROTULOS;
  return visiveis.join(", ") + (resto > 0 ? `, … +${resto}` : "");
}

/** Quantos registros a resposta trouxe, para a tabela final. */
function contarItens(resposta: unknown): string {
  if (Array.isArray(resposta)) return String(resposta.length);
  if (resposta && typeof resposta === "object") {
    for (const chave of ["items", "certificates"]) {
      const lista = (resposta as Record<string, unknown>)[chave];
      if (Array.isArray(lista)) return String(lista.length);
    }
    return "1";
  }
  return "—";
}

// ---------------------------------------------------------------------------
// Execução
// ---------------------------------------------------------------------------

// Pasta por execução, ao lado de scripts/: probe-output/2026-11-14T13-05-00/ (horário UTC).
const carimbo = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
const pastaSaida = new URL(`../probe-output/${carimbo}/`, import.meta.url);
mkdirSync(pastaSaida, { recursive: true });

function salvar(arquivo: string, conteudo: unknown) {
  writeFileSync(new URL(arquivo, pastaSaida), `${JSON.stringify(conteudo, null, 2)}\n`);
}

salvar("_parametros.json", { ...args, executadoEm: new Date().toISOString() });

type Linha = { nome: string; status: string; schema: string; itens: string };
const tabela: Linha[] = [];

console.log(`probe: ${SONDAS.length} sondas, período de ${args.inicio} a ${args.fim}`);
console.log(`respostas cruas em ${fileURLToPath(pastaSaida)}`);

for (const sonda of SONDAS) {
  const { nome, metodo, endpoint, corpo, schema, pergunta } = sonda;
  console.log(`\n━━ ${nome}  (${metodo} ${rotaGenerica(endpoint)})`);
  console.log(`   ${pergunta}`);

  let resposta: unknown;
  try {
    resposta = await consultar(metodo, endpoint, corpo);
  } catch (erro) {
    const status = erro instanceof ZenError ? (erro.status ?? "sem status") : "erro local";
    const mensagem = (erro as Error).message;
    salvar(`${nome}.erro.json`, { sonda: { metodo, endpoint, corpo }, status, mensagem });
    // A mensagem pode citar o endpoint (com o CNPJ); no console mostramos só a rota genérica.
    console.log(`   ERRO ${status}: ${mensagem.replaceAll(args.cnpj, "<cnpj>")}`);
    tabela.push({ nome, status: `ERRO ${status}`, schema: "—", itens: "—" });
    continue;
  }

  salvar(`${nome}.json`, { sonda: { metodo, endpoint, corpo }, resposta });

  let veredito = "sem schema";
  if (schema) {
    const resultado = schema.safeParse(resposta);
    if (resultado.success) {
      veredito = "aceita";
      console.log("   schema: aceita");
    } else {
      const problemas = agruparProblemas(resultado.error.issues);
      veredito = `${resultado.error.issues.length} problema(s)`;
      console.log(`   schema: ${veredito}`);
      for (const [problema, n] of problemas) console.log(`     ✗ ${problema}  ×${n}`);
    }
  }

  if (sonda.resumo) console.log(`   resumo: ${sonda.resumo(resposta)}`);

  const perfil: Perfil = new Map();
  perfilar(resposta, "", "", perfil);
  console.log("   campos:");
  const largura = Math.max(...[...perfil.keys()].map((k) => k.length));
  for (const [caminho, contagem] of perfil) {
    console.log(`     ${caminho.padEnd(largura)}  ${formatarContagem(contagem)}`);
  }

  tabela.push({ nome, status: "ok", schema: veredito, itens: contarItens(resposta) });
}

console.log("\n━━ resumo");
console.table(tabela);
