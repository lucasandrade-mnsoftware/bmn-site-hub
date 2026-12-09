/**
 * Cadastro de clientes. O painel manda: aqui se grava o que o usuário editou. O Zen
 * (sync:clientes) só preenche campos vazios (ver apps/ingest/src/gravar.ts).
 */
import { clientes, type Db } from "@zen/db";
import type { ClienteCadastro, ClienteLista, DadosCliente } from "@zen/shared";
import { asc, desc, eq, sql } from "drizzle-orm";

export async function listarCadastro(db: Db): Promise<ClienteLista[]> {
  const linhas = await db
    .select({
      cnpj: clientes.cnpj,
      nome: clientes.nome,
      nomeFantasia: clientes.nomeFantasia,
      cidade: clientes.cidade,
      estado: clientes.estado,
      regimeTributario: clientes.regimeTributario,
      ativo: clientes.ativo,
      procuracaoEcac: clientes.procuracaoEcac,
      autXml: clientes.autXml,
      codigo: clientes.codigo,
    })
    .from(clientes)
    .orderBy(desc(clientes.ativo), asc(clientes.nome));
  return linhas.map(({ codigo, ...l }) => ({ ...l, doZen: codigo !== null }));
}

const colunasCadastro = {
  cnpj: clientes.cnpj,
  codigoZen: clientes.codigo,
  receitaConsultadaEm: clientes.receitaConsultadaEm,
  nome: clientes.nome,
  nomeFantasia: clientes.nomeFantasia,
  inscricaoEstadual: clientes.inscricaoEstadual,
  inscricaoMunicipal: clientes.inscricaoMunicipal,
  email: clientes.email,
  telefone: clientes.telefone,
  logradouro: clientes.logradouro,
  numero: clientes.numero,
  complemento: clientes.complemento,
  bairro: clientes.bairro,
  cidade: clientes.cidade,
  estado: clientes.estado,
  cep: clientes.cep,
  municipioIbge: clientes.municipioIbge,
  situacaoCadastral: clientes.situacaoCadastral,
  dataAbertura: clientes.dataAbertura,
  cnae: clientes.cnae,
  cnaeDescricao: clientes.cnaeDescricao,
  regimeTributario: clientes.regimeTributario,
  temFuncionarios: clientes.temFuncionarios,
  contribuinteIcms: clientes.contribuinteIcms,
  contribuinteIss: clientes.contribuinteIss,
  procuracaoEcac: clientes.procuracaoEcac,
  procuracaoEcacValidade: clientes.procuracaoEcacValidade,
  procuracaoAdn: clientes.procuracaoAdn,
  autXml: clientes.autXml,
  certificadoValidade: clientes.certificadoValidade,
  ativo: clientes.ativo,
  dataEntrada: clientes.dataEntrada,
  dataSaida: clientes.dataSaida,
  responsavelFiscalId: clientes.responsavelFiscalId,
  responsavelPessoalId: clientes.responsavelPessoalId,
  responsavelContabilId: clientes.responsavelContabilId,
  emailEnvio: clientes.emailEnvio,
  whatsappEnvio: clientes.whatsappEnvio,
  observacoes: clientes.observacoes,
};

export async function obterCliente(db: Db, cnpj: string): Promise<ClienteCadastro | null> {
  const [l] = await db.select(colunasCadastro).from(clientes).where(eq(clientes.cnpj, cnpj));
  if (!l) return null;
  return { ...l, receitaConsultadaEm: l.receitaConsultadaEm?.toISOString() ?? null };
}

/** Texto vazio vira nulo; o resto vai como veio (o schema da rota já validou). */
function normalizar<T extends Partial<DadosCliente>>(d: T): T {
  const saida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    saida[k] = typeof v === "string" ? v.trim() || null : v;
  }
  if (typeof saida.nome !== "string" && "nome" in d) delete saida.nome;
  return saida as T;
}

/** Cria o cliente. Devolve false se o CNPJ já existe. */
export async function criarCliente(
  db: Db,
  cnpj: string,
  d: DadosCliente,
  opcoes: { daReceita: boolean },
): Promise<boolean> {
  const r = await db
    .insert(clientes)
    .values({
      ...normalizar(d),
      cnpj,
      nome: d.nome.trim(),
      receitaConsultadaEm: opcoes.daReceita ? new Date() : null,
    })
    .onConflictDoNothing({ target: clientes.cnpj })
    .returning({ cnpj: clientes.cnpj });
  return r.length > 0;
}

/** Altera só os campos enviados. Devolve false se o cliente não existe. */
export async function alterarCliente(
  db: Db,
  cnpj: string,
  d: Partial<DadosCliente>,
  opcoes: { daReceita: boolean },
): Promise<boolean> {
  const r = await db
    .update(clientes)
    .set({
      ...normalizar(d),
      ...(opcoes.daReceita ? { receitaConsultadaEm: new Date() } : {}),
      sincronizadoEm: sql`now()`,
    })
    .where(eq(clientes.cnpj, cnpj))
    .returning({ cnpj: clientes.cnpj });
  return r.length > 0;
}
