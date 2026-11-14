/**
 * DADOS DE EXEMPLO — fictícios, gerados de forma determinística.
 * Empresas, nomes e números são inventados (os CNPJs só têm dígito verificador válido).
 * Servem para desenhar a interface antes do apps/api existir; nada aqui vem do Zen.
 */
import type { Certidao, Cliente, DocumentoFiscal, Origem } from "./tipos";

export const ORIGEM_EXEMPLO: Origem = {
  dataReferencia: "2026-11-14",
  ultimaSincronizacao: "2026-11-14T08:30:00-03:00",
  exemplo: true,
};

// ---------------------------------------------------------------------------
// Utilitários determinísticos (nada de Math.random nem new Date() sem argumento)
// ---------------------------------------------------------------------------

/** Gerador pseudoaleatório mulberry32: mesma semente, mesma sequência. */
function gerador(semente: number) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const aleatorio = gerador(20261114);
const inteiro = (min: number, max: number) => min + Math.floor(aleatorio() * (max - min + 1));
const hex = (tamanho: number) =>
  Array.from({ length: tamanho }, () => inteiro(0, 15).toString(16)).join("");

/** Soma dias a uma data ISO. Date com argumento fixo é determinístico. */
function somarDias(iso: string, dias: number): string {
  return new Date(Date.parse(iso) + dias * 86_400_000).toISOString().slice(0, 10);
}

/** Chave de acesso de 44 dígitos com DV válido (módulo 11, pesos 2 a 9). */
function chaveDeAcesso(
  anoMes: string,
  cnpjEmitente: string,
  modelo: string,
  serie: number,
  numero: number,
) {
  const base =
    "26" +
    anoMes.slice(2, 4) +
    anoMes.slice(5, 7) +
    cnpjEmitente +
    modelo +
    String(serie).padStart(3, "0") +
    String(numero).padStart(9, "0") +
    "1" +
    String(inteiro(0, 99_999_999)).padStart(8, "0");
  let soma = 0;
  let peso = 2;
  for (let i = base.length - 1; i >= 0; i--) {
    soma += Number(base[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return base + (resto < 2 ? 0 : 11 - resto);
}

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------

type Perfil = "varejo" | "servicos" | "transporte" | "industria";

const CADASTRO: (Cliente & { perfil: Perfil; ticket: number })[] = [
  {
    cnpj: "41230567000131",
    nome: "Padaria Pão Dourado Ltda",
    cidade: "Olinda",
    estado: "PE",
    grupos: ["Comércio"],
    perfil: "varejo",
    ticket: 45,
  },
  {
    cnpj: "52871034000155",
    nome: "Clínica Bem Viver Ltda",
    cidade: "Recife",
    estado: "PE",
    grupos: ["Serviços", "Saúde"],
    perfil: "servicos",
    ticket: 3_800,
  },
  {
    cnpj: "38004219000131",
    nome: "Transportes Rota Norte Ltda",
    cidade: "Jaboatão dos Guararapes",
    estado: "PE",
    grupos: ["Transporte"],
    perfil: "transporte",
    ticket: 6_500,
  },
  {
    cnpj: "47219830000178",
    nome: "Mercadinho Bom Preço Ltda",
    cidade: "Paulista",
    estado: "PE",
    grupos: ["Comércio"],
    perfil: "varejo",
    ticket: 80,
  },
  {
    cnpj: "29384751000130",
    nome: "Studio Arte & Design Ltda",
    cidade: "Recife",
    estado: "PE",
    grupos: ["Serviços"],
    perfil: "servicos",
    ticket: 2_400,
  },
  {
    cnpj: "60918423000117",
    nome: "Construtora Alicerce Ltda",
    cidade: "Recife",
    estado: "PE",
    grupos: ["Construção"],
    perfil: "industria",
    ticket: 28_000,
  },
  {
    cnpj: "33857012000196",
    nome: "Farmácia Saúde Já Ltda",
    cidade: "Olinda",
    estado: "PE",
    grupos: ["Comércio", "Saúde"],
    perfil: "varejo",
    ticket: 60,
  },
  {
    cnpj: "45102986000149",
    nome: "Tech Nordeste Soluções Ltda",
    cidade: "Recife",
    estado: "PE",
    grupos: ["Serviços", "Tecnologia"],
    perfil: "servicos",
    ticket: 9_200,
  },
];

export const CLIENTES_EXEMPLO: Cliente[] = CADASTRO.map((c) => ({
  cnpj: c.cnpj,
  nome: c.nome,
  cidade: c.cidade,
  estado: c.estado,
  grupos: c.grupos,
}));

const FORNECEDORES = [
  { cnpj: "51239870000159", nome: "Distribuidora Recife Atacado Ltda" },
  { cnpj: "27740165000156", nome: "Papelaria e Suprimentos Capibaribe Ltda" },
  { cnpj: "39981204000196", nome: "Combustíveis Litoral Sul Ltda" },
  { cnpj: "44120538000105", nome: "Materiais de Construção Boa Vista Ltda" },
  { cnpj: "58302217000136", nome: "Informática Marco Zero Ltda" },
];

// ---------------------------------------------------------------------------
// Certidões
// ---------------------------------------------------------------------------

const CATEGORIAS = [
  { categoria: "Receita Federal - PGFN", esfera: "Federal", validade: 180, automatica: true },
  { categoria: "FGTS", esfera: "Federal", validade: 30, automatica: true },
  { categoria: "Trabalhista - TST", esfera: "Federal", validade: 180, automatica: true },
  {
    categoria: "Sefaz-PE Regularidade Fiscal",
    esfera: "Estadual",
    validade: 90,
    automatica: false,
  },
  { categoria: "Prefeitura", esfera: "Municipal", validade: 30, automatica: false },
] as const;

/** Dias até vencer, por cliente e categoria (mesma ordem de CATEGORIAS). */
const PRAZOS = [
  [120, 12, 150, 60, 20],
  [95, 25, 160, 45, 3],
  [-4, 18, 140, 30, 22],
  [130, 9, 170, 75, 26],
  [110, 27, 120, 50, 28],
  [80, 20, 90, -10, 14],
  [140, 24, 175, 66, 19],
  [100, 29, 165, 80, 25],
];

/** Exceções para a interface mostrar todos os casos: [cliente, categoria] → ajuste. */
const POSITIVAS = new Set(["2-0", "5-0"]); // "positiva com efeitos de negativa": ainda regular
const IRREGULARES = new Set(["3-3"]);

export const CERTIDOES_EXEMPLO: Certidao[] = CADASTRO.flatMap((cliente, i) =>
  CATEGORIAS.map((cat, j) => {
    const dias = PRAZOS[i]?.[j] ?? 30;
    const dataValidade = somarDias(ORIGEM_EXEMPLO.dataReferencia, dias);
    return {
      id: hex(24),
      cnpj: cliente.cnpj,
      clienteNome: cliente.nome,
      categoria: cat.esfera === "Municipal" ? `Prefeitura de ${cliente.cidade}` : cat.categoria,
      esfera: cat.esfera,
      dataEmissao: somarDias(dataValidade, -cat.validade),
      dataValidade,
      situacao: POSITIVAS.has(`${i}-${j}`) ? "positiva" : "negativa",
      status: IRREGULARES.has(`${i}-${j}`) ? "Irregular" : "Regular",
      tipoSolicitacao: cat.automatica ? "automatica" : "manual",
      conferida: (i + j) % 3 === 0,
    };
  }),
);

// ---------------------------------------------------------------------------
// Notas fiscais (jun a nov/2026; novembro só até a data de referência)
// ---------------------------------------------------------------------------

const MESES = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const CODIGO_MODELO = { nfe: "55", nfce: "65", cte: "57" } as const;
const MODELO_SAIDA: Record<Perfil, DocumentoFiscal["modelo"]> = {
  varejo: "nfce",
  servicos: "nfe",
  transporte: "cte",
  industria: "nfe",
};

const numeracao = new Map<string, number>();
function proximoNumero(emitente: string) {
  const n = (numeracao.get(emitente) ?? inteiro(1_000, 40_000)) + 1;
  numeracao.set(emitente, n);
  return n;
}

function nota(
  cliente: (typeof CADASTRO)[number],
  mes: string,
  movimento: DocumentoFiscal["movimento"],
): DocumentoFiscal {
  const fornecedor = FORNECEDORES[inteiro(0, FORNECEDORES.length - 1)] ?? FORNECEDORES[0]!;
  const modelo = movimento === "saida" ? MODELO_SAIDA[cliente.perfil] : "nfe";
  const emitente = movimento === "saida" ? cliente : fornecedor;
  const ultimoDia = mes === "2026-11" ? 14 : 28;
  const serie = modelo === "nfce" ? 1 : 0;
  const numero = proximoNumero(emitente.cnpj);
  const cancelada = aleatorio() < 0.04;
  const base = movimento === "saida" ? cliente.ticket : cliente.ticket * 0.6 + 400;

  return {
    cliente: cliente.cnpj,
    chave: chaveDeAcesso(mes, emitente.cnpj, CODIGO_MODELO[modelo], serie, numero),
    modelo,
    serie,
    numero,
    emitenteNome: emitente.nome,
    destinatarioNome:
      movimento === "entrada"
        ? cliente.nome
        : modelo === "nfce"
          ? null // consumidor não identificado
          : `Cliente ${String.fromCharCode(65 + inteiro(0, 25))}${inteiro(10, 99)} Comércio Ltda`,
    valor: Math.round(base * (0.5 + aleatorio() * 1.5) * 100) / 100,
    dataEmissao: `${mes}-${String(inteiro(1, ultimoDia)).padStart(2, "0")}`,
    movimento,
    cancelada,
    arquivoId: cancelada && aleatorio() < 0.5 ? null : hex(24),
  };
}

export const NOTAS_EXEMPLO: DocumentoFiscal[] = CADASTRO.flatMap((cliente) =>
  MESES.flatMap((mes) => {
    const parcial = mes === "2026-11" ? 0.5 : 1;
    const saidas = Math.round(
      (cliente.perfil === "varejo" ? inteiro(10, 16) : inteiro(2, 5)) * parcial,
    );
    const entradas = Math.round(inteiro(2, 5) * parcial);
    return [
      ...Array.from({ length: entradas }, () => nota(cliente, mes, "entrada")),
      ...Array.from({ length: saidas }, () => nota(cliente, mes, "saida")),
    ];
  }),
).sort((a, b) => b.dataEmissao.localeCompare(a.dataEmissao));
