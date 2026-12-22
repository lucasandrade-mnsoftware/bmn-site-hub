import { type Db, pdfCndFederal, ultimaCndFederal } from "@zen/db";
import {
  type CndFederal,
  type DadosCliente,
  limparCnpj,
  REGIMES,
  validarCnpj,
  validarCpf,
} from "@zen/shared";
import type { FastifyInstance } from "fastify";
import {
  alterarCliente,
  criarCliente,
  listarCadastro,
  obterCliente,
} from "../services/clientes.ts";
import type { FilaSync } from "../services/fila.ts";
import { type FonteCnpj, FonteCnpjIndisponivel } from "../services/receita-cnpj.ts";
import {
  encerrarSincronizacao,
  pedirSincronizacao,
  ultimaSincronizacao,
} from "../services/sincronizacoes.ts";

const DATA = "^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$";

const textoOpcional = (max: number) => ({ type: ["string", "null"], maxLength: max }) as const;
const dataOpcional = { type: ["string", "null"], pattern: DATA } as const;
const boolOpcional = { type: ["boolean", "null"] } as const;
const idOpcional = { type: ["integer", "null"], minimum: 1 } as const;

/** Campos editáveis no painel (DadosCliente). Nome obrigatório só na criação. */
const camposCliente = {
  nome: { type: "string", minLength: 1, maxLength: 200 },
  nomeFantasia: textoOpcional(200),
  inscricaoEstadual: textoOpcional(30),
  inscricaoMunicipal: textoOpcional(30),
  email: textoOpcional(200),
  telefone: textoOpcional(40),
  logradouro: textoOpcional(200),
  numero: textoOpcional(20),
  complemento: textoOpcional(120),
  bairro: textoOpcional(120),
  cidade: textoOpcional(120),
  estado: { type: ["string", "null"], pattern: "^[A-Za-z]{2}$" },
  cep: { type: ["string", "null"], pattern: "^\\d{5}-?\\d{3}$" },
  municipioIbge: { type: ["string", "null"], pattern: "^\\d{7}$" },
  situacaoCadastral: textoOpcional(60),
  dataAbertura: dataOpcional,
  cnae: { type: ["string", "null"], pattern: "^\\d{7}$" },
  cnaeDescricao: textoOpcional(300),
  regimeTributario: { type: ["string", "null"], enum: [...REGIMES, null] },
  temFuncionarios: boolOpcional,
  contribuinteIcms: boolOpcional,
  contribuinteIss: boolOpcional,
  procuracaoEcac: { type: "boolean" },
  procuracaoEcacValidade: dataOpcional,
  procuracaoAdn: { type: "boolean" },
  autXml: { type: "boolean" },
  certificadoValidade: dataOpcional,
  ativo: { type: "boolean" },
  dataEntrada: dataOpcional,
  dataSaida: dataOpcional,
  responsavelFiscalId: idOpcional,
  responsavelPessoalId: idOpcional,
  responsavelContabilId: idOpcional,
  emailEnvio: textoOpcional(200),
  whatsappEnvio: textoOpcional(40),
  observacoes: textoOpcional(4000),
  /** true quando o formulário foi preenchido (ou atualizado) pela consulta à Receita. */
  daReceita: { type: "boolean" },
} as const;

const paramsCnpj = {
  type: "object",
  properties: { cnpj: { type: "string", maxLength: 18 } },
  required: ["cnpj"],
} as const;

type Corpo<T> = T & { daReceita?: boolean };

/** CPF ou CNPJ, sem máscara (há clientes pessoa física, como produtores rurais). */
function documento(valor: string): string | null {
  const doc = limparCnpj(valor);
  return validarCnpj(doc) || validarCpf(doc) ? doc : null;
}

/** Responsável que não existe em colaboradores: violação de chave estrangeira. */
function erroResponsavel(e: unknown): boolean {
  return /foreign key|23503/i.test(String((e as Error)?.cause ?? e));
}

/** Estado sempre em maiúsculas. */
function ajustar<T extends Partial<DadosCliente>>(d: T): T {
  return typeof d.estado === "string" ? { ...d, estado: d.estado.toUpperCase() } : d;
}

/**
 * Cadastro de clientes. O painel manda; o Zen só preenche o que estiver vazio.
 * `fonteCnpj` é a consulta pública de CNPJ (hoje BrasilAPI): só lê, nunca grava.
 * `fila`: ao cadastrar, pede ao worker do ingest que traga do Zen cadastro e notas.
 */
export function rotasClientes(
  app: FastifyInstance,
  db: Db,
  fonteCnpj?: FonteCnpj,
  fila?: FilaSync,
) {
  app.get("/clientes", async () => listarCadastro(db));

  app.get<{ Params: { cnpj: string } }>(
    "/clientes/:cnpj",
    { schema: { params: paramsCnpj } },
    async (req, res) => {
      const cnpj = documento(req.params.cnpj);
      if (!cnpj) return res.code(400).send({ erro: "CPF/CNPJ inválido." });
      const c = await obterCliente(db, cnpj);
      return c ?? res.code(404).send({ erro: "Cliente não encontrado." });
    },
  );

  app.post<{ Body: Corpo<DadosCliente & { cnpj: string }> }>(
    "/clientes",
    {
      schema: {
        body: {
          type: "object",
          properties: { cnpj: { type: "string", maxLength: 18 }, ...camposCliente },
          required: ["cnpj", "nome"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const { cnpj: bruto, daReceita = false, ...dados } = req.body;
      const cnpj = documento(bruto);
      if (!cnpj) return res.code(400).send({ erro: "CPF/CNPJ inválido." });
      try {
        const criado = await criarCliente(db, cnpj, ajustar(dados as DadosCliente), {
          daReceita,
        });
        if (!criado) return res.code(409).send({ erro: "Já existe cliente com esse CNPJ." });
      } catch (e) {
        if (erroResponsavel(e)) return res.code(400).send({ erro: "Responsável não existe." });
        throw e;
      }
      // Traz do Zen em segundo plano. Se a fila falhar, o cliente continua cadastrado.
      if (fila) {
        await pedirSincronizacao(db, fila, cnpj, "cadastro").catch((e) =>
          req.log.warn({ motivo: (e as Error).message }, "fila de sincronização indisponível"),
        );
      }
      return res.code(201).send(await obterCliente(db, cnpj));
    },
  );

  app.get<{ Params: { cnpj: string } }>(
    "/clientes/:cnpj/sincronizacao",
    { schema: { params: paramsCnpj } },
    async (req, res) => {
      const cnpj = documento(req.params.cnpj);
      if (!cnpj) return res.code(400).send({ erro: "CPF/CNPJ inválido." });
      const s = await ultimaSincronizacao(db, cnpj);
      return s ?? res.code(404).send({ erro: "Este cliente ainda não foi sincronizado." });
    },
  );

  // Certidão federal mais recente (Consulta CND, gravada na sincronização do cadastro).
  app.get<{ Params: { cnpj: string } }>(
    "/clientes/:cnpj/cnd",
    { schema: { params: paramsCnpj } },
    async (req, res) => {
      const cnpj = documento(req.params.cnpj);
      if (!cnpj) return res.code(400).send({ erro: "CPF/CNPJ inválido." });
      const c = await ultimaCndFederal(db, cnpj);
      if (!c) return res.code(404).send({ erro: "Certidão federal ainda não consultada." });
      return {
        ...c,
        emitidaEm: c.emitidaEm?.toISOString() ?? null,
        consultadaEm: c.consultadaEm.toISOString(),
      } satisfies CndFederal;
    },
  );

  app.get<{ Params: { cnpj: string; id: string } }>(
    "/clientes/:cnpj/cnd/:id/pdf",
    {
      schema: {
        params: {
          type: "object",
          properties: {
            cnpj: { type: "string", maxLength: 18 },
            id: { type: "string", pattern: "^\\d{1,9}$" },
          },
          required: ["cnpj", "id"],
        },
      },
    },
    async (req, res) => {
      const cnpj = documento(req.params.cnpj);
      if (!cnpj) return res.code(400).send({ erro: "CPF/CNPJ inválido." });
      const pdf = await pdfCndFederal(db, cnpj, Number(req.params.id));
      if (!pdf) return res.code(404).send({ erro: "PDF da certidão não encontrado." });
      return res
        .type("application/pdf")
        .header("Content-Disposition", `attachment; filename="cnd-federal-${cnpj}.pdf"`)
        .header("Cache-Control", "no-store")
        .send(pdf);
    },
  );

  // Botão "Sincronizar" (completa: Zen + Receita) ou { automatica: true } ao abrir o cliente (também completa).
  app.post<{ Params: { cnpj: string }; Body: { automatica?: boolean } | undefined }>(
    "/clientes/:cnpj/sincronizar",
    { schema: { params: paramsCnpj } },
    async (req, res) => {
      const cnpj = documento(req.params.cnpj);
      if (!cnpj) return res.code(400).send({ erro: "CPF/CNPJ inválido." });
      if (!fila) return res.code(503).send({ erro: "Fila de sincronização desligada." });
      if (!(await obterCliente(db, cnpj))) {
        return res.code(404).send({ erro: "Cliente não encontrado." });
      }
      try {
        return res
          .code(202)
          .send(
            await pedirSincronizacao(
              db,
              fila,
              cnpj,
              req.body?.automatica === true ? "abertura" : "botao",
            ),
          );
      } catch {
        return res.code(503).send({ erro: "Fila de sincronização indisponível agora." });
      }
    },
  );

  // Encerrar a sincronização aberta (worker caiu ou travou): destrava o "Sincronizar".
  app.post<{ Params: { cnpj: string } }>(
    "/clientes/:cnpj/sincronizacao/encerrar",
    { schema: { params: paramsCnpj } },
    async (req, res) => {
      const cnpj = documento(req.params.cnpj);
      if (!cnpj) return res.code(400).send({ erro: "CPF/CNPJ inválido." });
      if (!(await encerrarSincronizacao(db, cnpj))) {
        return res.code(409).send({ erro: "Não há sincronização em andamento." });
      }
      return { ok: true };
    },
  );

  app.patch<{ Params: { cnpj: string }; Body: Corpo<Partial<DadosCliente>> }>(
    "/clientes/:cnpj",
    {
      schema: {
        params: paramsCnpj,
        body: {
          type: "object",
          properties: camposCliente,
          additionalProperties: false,
          minProperties: 1,
        },
      },
    },
    async (req, res) => {
      const cnpj = documento(req.params.cnpj);
      if (!cnpj) return res.code(400).send({ erro: "CPF/CNPJ inválido." });
      const { daReceita = false, ...dados } = req.body;
      try {
        const ok = await alterarCliente(db, cnpj, ajustar(dados), { daReceita });
        if (!ok) return res.code(404).send({ erro: "Cliente não encontrado." });
      } catch (e) {
        if (erroResponsavel(e)) return res.code(400).send({ erro: "Responsável não existe." });
        throw e;
      }
      return obterCliente(db, cnpj);
    },
  );

  // Consulta pública do CNPJ para preencher o formulário. Não grava nada.
  app.get<{ Params: { cnpj: string } }>(
    "/receita/cnpj/:cnpj",
    { schema: { params: paramsCnpj } },
    async (req, res) => {
      const cnpj = limparCnpj(req.params.cnpj);
      if (!validarCnpj(cnpj)) return res.code(400).send({ erro: "CNPJ inválido." });
      if (!fonteCnpj) return res.code(503).send({ erro: "Consulta de CNPJ desligada." });
      try {
        const dados = await fonteCnpj(cnpj);
        return dados ?? res.code(404).send({ erro: "CNPJ não encontrado na Receita." });
      } catch (e) {
        if (e instanceof FonteCnpjIndisponivel) {
          req.log.warn({ motivo: e.message }, "consulta de CNPJ indisponível");
          return res.code(503).send({ erro: "Consulta à Receita indisponível agora." });
        }
        throw e;
      }
    },
  );
}
