/**
 * Leitura do PDF da guia da DCTFWeb (DARF/DAE do SENDA). A API do Integra só devolve o PDF;
 * o texto é gerado por sistema, então regras fixas bastam. A ordem dos blocos no texto
 * extraído não é a visual: cada campo é procurado pelo próprio rótulo. A linha "Totais" sai
 * grudada na extração; por isso principal, multa e juros vêm da soma da composição, conferida
 * contra o valor total. Campo que não for achado fica null (a guia sai do mesmo jeito).
 */
import { extractText, getDocumentProxy } from "unpdf";

export type ItemGuiaDctfweb = {
  codigo: string;
  denominacao: string;
  principal: number;
  multa: number;
  juros: number;
  total: number;
  vencimento: string | null;
};

export type LeituraGuiaDctfweb = {
  numeroDocumento: string | null;
  /** AAAA-MM-DD. O mais cedo da composição (o do cabeçalho). */
  vencimento: string | null;
  pagarAte: string | null;
  reciboDeclaracao: string | null;
  principal: number | null;
  multa: number | null;
  juros: number | null;
  total: number | null;
  itens: ItemGuiaDctfweb[];
};

const VALOR = String.raw`(\d{1,3}(?:\.\d{3})*,\d{2})`;
const DATA = String.raw`(\d{2})/(\d{2})/(\d{4})`;

const valor = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const iso = (d: string, m: string, a: string) => `${a}-${m}-${d}`;
const centavos = (n: number) => Math.round(n * 100);

/** Texto do PDF (todas as páginas). */
export async function textoDoPdf(pdf: Buffer): Promise<string> {
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const { text } = await extractText(doc, { mergePages: true });
  return text;
}

export function lerGuiaDctfweb(texto: string): LeituraGuiaDctfweb {
  const achar = (re: RegExp) => re.exec(texto);

  const total =
    achar(new RegExp(String.raw`Valor Total do Documento\s*${VALOR}`)) ??
    achar(new RegExp(String.raw`Valor:\s*${VALOR}`));
  const pagarAte =
    achar(new RegExp(String.raw`Pagar este documento até\s*${DATA}`)) ??
    achar(new RegExp(String.raw`Pagar até:\s*${DATA}`));
  const numero = achar(/\b\d{2}\.\d{2}\.\d{5}\.\d{7}-\d\b/);
  const recibo = achar(/Recibo Declara[çc][ãa]o:\s*(\d+)/);

  // Composição: "1138 DENOMINAÇÃO principal multa juros total", e o vencimento logo abaixo.
  const itens: ItemGuiaDctfweb[] = [];
  const linhas = texto.split(/\r?\n/);
  const reItem = new RegExp(
    String.raw`^(\d{4})\s+(.+?)\s+${VALOR}\s+${VALOR}\s+${VALOR}\s+${VALOR}\s*$`,
  );
  for (const [i, linha] of linhas.entries()) {
    const m = reItem.exec(linha.trim());
    if (!m) continue;
    const [, codigo, denominacao, p, mu, j, t] = m as unknown as string[];
    let vencimento: string | null = null;
    for (const seguinte of linhas.slice(i + 1, i + 4)) {
      const v = new RegExp(String.raw`Vencimento:\s*${DATA}`).exec(seguinte);
      if (v) {
        vencimento = iso(v[1] as string, v[2] as string, v[3] as string);
        break;
      }
    }
    itens.push({
      codigo: codigo as string,
      denominacao: (denominacao as string).trim(),
      principal: valor(p as string),
      multa: valor(mu as string),
      juros: valor(j as string),
      total: valor(t as string),
      vencimento,
    });
  }

  const totalLido = total ? valor(total[1] as string) : null;
  const somaConfere =
    itens.length > 0 &&
    totalLido !== null &&
    centavos(itens.reduce((s, i) => s + i.total, 0)) === centavos(totalLido);
  const soma = (campo: "principal" | "multa" | "juros") =>
    somaConfere ? centavos(itens.reduce((s, i) => s + i[campo], 0)) / 100 : null;

  const vencimentos = itens.map((i) => i.vencimento).filter((v): v is string => v !== null);
  const vencimentosTexto = [
    ...texto.matchAll(new RegExp(String.raw`Vencimento:\s*${DATA}`, "g")),
  ].map((v) => iso(v[1] as string, v[2] as string, v[3] as string));
  const todas = vencimentos.length > 0 ? vencimentos : vencimentosTexto;

  return {
    numeroDocumento: numero ? numero[0] : null,
    vencimento: todas.length > 0 ? ([...todas].sort()[0] ?? null) : null,
    pagarAte: pagarAte
      ? iso(pagarAte[1] as string, pagarAte[2] as string, pagarAte[3] as string)
      : null,
    reciboDeclaracao: recibo ? (recibo[1] as string) : null,
    principal: soma("principal"),
    multa: soma("multa"),
    juros: soma("juros"),
    total: totalLido,
    itens: somaConfere ? itens : [],
  };
}

/** Lê a guia sem nunca derrubar a emissão: qualquer falha vira null. */
export async function lerPdfGuiaDctfweb(pdf: Buffer): Promise<LeituraGuiaDctfweb | null> {
  try {
    return lerGuiaDctfweb(await textoDoPdf(pdf));
  } catch {
    return null;
  }
}

// ----- Recibo de entrega da DCTFWeb

export type TributoReciboDctfweb = { tributo: string; debito: number; saldo: number };

export type LeituraReciboDctfweb = {
  numeroRecibo: string | null;
  retificadora: boolean | null;
  /** ISO com fuso de Brasília (a Receita imprime o horário local). */
  transmitidaEm: string | null;
  debitosApurados: number | null;
  saldoPagar: number | null;
  /** Só os tributos com débito ou saldo. */
  tributos: TributoReciboDctfweb[];
  /** Origem dos débitos: eSocial, Reinf CP, Reinf RET, MIT... */
  origens: string[];
};

export function lerReciboDctfweb(texto: string): LeituraReciboDctfweb {
  const reais = String.raw`R\$\s*${VALOR}`;
  const total = new RegExp(String.raw`^TOTAL\s+${reais}\s+${reais}\s*$`, "m").exec(texto);
  const numero = /N[ºo°] do recibo de entrega\s*(\d+)/.exec(texto);
  const retif = /Declara[çc][ãa]o Retificadora\s*(Sim|N[ãa]o)/i.exec(texto);
  const recebida = new RegExp(
    String.raw`recebida via Internet.*?em\s*${DATA}\s+(\d{2}:\d{2}:\d{2})`,
  ).exec(texto);

  const tributos: TributoReciboDctfweb[] = [];
  const reLinha = new RegExp(String.raw`^(.+?)\s+${reais}\s+${reais}\s*$`);
  for (const linha of texto.split(/\r?\n/)) {
    const m = reLinha.exec(linha.trim());
    if (!m || m[1] === "TOTAL") continue;
    const debito = valor(m[2] as string);
    const saldo = valor(m[3] as string);
    if (debito === 0 && saldo === 0) continue;
    tributos.push({ tributo: (m[1] as string).trim(), debito, saldo });
  }

  // "176247544 / Reinf CP", "45335757049 / eSocial" (às vezes na mesma linha do rótulo).
  const origens = [
    ...new Set(
      [...texto.matchAll(/\b\d{5,}\s*\/\s*([A-Za-zÀ-ú][\wÀ-ú ]*?)\s*$/gm)].map((m) =>
        (m[1] as string).trim(),
      ),
    ),
  ];

  return {
    numeroRecibo: numero ? (numero[1] as string).replace(/^0+/, "") : null,
    retificadora: retif ? /sim/i.test(retif[1] as string) : null,
    transmitidaEm: recebida
      ? `${iso(recebida[1] as string, recebida[2] as string, recebida[3] as string)}T${recebida[4]}-03:00`
      : null,
    debitosApurados: total ? valor(total[1] as string) : null,
    saldoPagar: total ? valor(total[2] as string) : null,
    tributos,
    origens,
  };
}

/** Lê o recibo sem nunca derrubar a consulta: qualquer falha vira null. */
export async function lerPdfReciboDctfweb(pdf: Buffer): Promise<LeituraReciboDctfweb | null> {
  try {
    return lerReciboDctfweb(await textoDoPdf(pdf));
  } catch {
    return null;
  }
}

/** Um débito do relatório da declaração completa (CONSDECCOMPLETA33). */
export type DebitoDeclaracaoDctfweb = {
  /** "1138-01" */
  codigo: string;
  descricao: string;
  debito: number;
  saldo: number;
};

/**
 * Relatório da declaração completa: um bloco "Débito Apurado e Crédito Vinculado" por código
 * de receita, com "Código da Receita XXXX-XX Descrição ...", "Débito Apurado" e "Saldo a
 * Pagar" (deduções no meio são ignoradas). O relatório não diz a origem de cada débito: ela
 * sai do código (`origemDaReceitaDctfweb`, no @zen/shared).
 */
export function lerDeclaracaoCompletaDctfweb(texto: string): DebitoDeclaracaoDctfweb[] {
  const debitos: DebitoDeclaracaoDctfweb[] = [];
  const blocos = texto.split(/D[ée]bito Apurado e Cr[ée]dito Vinculado/).slice(1);
  for (const b of blocos) {
    const cab = /C[óo]digo da Receita\s*(\d{4}-\d{2})\s*Descri[çc][ãa]o\s*(.+)/.exec(b);
    const deb = new RegExp(String.raw`D[ée]bito Apurado\s*${VALOR}`).exec(b);
    const saldo = new RegExp(String.raw`Saldo a Pagar\s*${VALOR}`).exec(b);
    if (!cab || !deb || !saldo) continue;
    debitos.push({
      codigo: cab[1] as string,
      descricao: (cab[2] as string).trim(),
      debito: valor(deb[1] as string),
      saldo: valor(saldo[1] as string),
    });
  }
  return debitos;
}

/** Lê o relatório sem derrubar a consulta: falha vira null. */
export async function lerPdfDeclaracaoCompletaDctfweb(
  pdf: Buffer,
): Promise<DebitoDeclaracaoDctfweb[] | null> {
  try {
    const doc = await getDocumentProxy(new Uint8Array(pdf));
    // Página a página: o bloco de um débito não atravessa a quebra de página.
    const { text } = await extractText(doc, { mergePages: false });
    return lerDeclaracaoCompletaDctfweb((text as string[]).join("\n"));
  } catch {
    return null;
  }
}
