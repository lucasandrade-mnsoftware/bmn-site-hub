"use client";

import {
  limparCnpj,
  NOME_DEPARTAMENTO,
  NOME_REGIME,
  REGIMES,
  type Regime,
  validarCnpj,
  validarCpf,
} from "@zen/shared";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { CampoArquivoPfx } from "@/components/campo-arquivo";
import { enviarCertificado } from "@/components/form-certificado";
import { dataLocal, documento } from "@/lib/formatar";
import type { ClienteCadastro, Colaborador, ConsultaCnpj, DadosCliente } from "@/lib/tipos";

const campo =
  "w-full rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30 disabled:bg-papel disabled:text-suave";
const botaoPrimario =
  "rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60";
const botaoSecundario =
  "rounded-full border border-linha px-4 py-2 text-sm font-medium text-tinta hover:border-turquesa hover:text-turquesa disabled:opacity-60";

/** Campos de texto do cadastro (no formulário, nulo vira ""). */
const TEXTOS = [
  "nome",
  "nomeFantasia",
  "inscricaoEstadual",
  "inscricaoMunicipal",
  "email",
  "telefone",
  "logradouro",
  "numero",
  "complemento",
  "bairro",
  "cidade",
  "estado",
  "cep",
  "municipioIbge",
  "situacaoCadastral",
  "dataAbertura",
  "cnae",
  "cnaeDescricao",
  "procuracaoEcacValidade",
  "certificadoValidade",
  "dataEntrada",
  "dataSaida",
  "emailEnvio",
  "whatsappEnvio",
  "observacoes",
] as const satisfies readonly (keyof DadosCliente)[];
type CampoTexto = (typeof TEXTOS)[number];

const SIM_NAO = ["temFuncionarios", "contribuinteIcms", "contribuinteIss"] as const;
type CampoSimNao = (typeof SIM_NAO)[number];

const MARCAS = ["procuracaoEcac", "procuracaoAdn", "autXml", "ativo"] as const;
type CampoMarca = (typeof MARCAS)[number];

const RESPONSAVEIS = [
  { campo: "responsavelFiscalId", departamento: "fiscal" },
  { campo: "responsavelPessoalId", departamento: "pessoal" },
  { campo: "responsavelContabilId", departamento: "contabil" },
] as const;
type CampoResponsavel = (typeof RESPONSAVEIS)[number]["campo"];

type Form = Record<CampoTexto, string> &
  Record<CampoSimNao, "" | "sim" | "nao"> &
  Record<CampoMarca, boolean> &
  Record<CampoResponsavel, string> & { regimeTributario: Regime | "" };

function paraForm(c: DadosCliente | null): Form {
  const f = {} as Form;
  for (const k of TEXTOS) f[k] = c?.[k] ?? "";
  for (const k of SIM_NAO) f[k] = c?.[k] == null ? "" : c[k] ? "sim" : "nao";
  for (const k of MARCAS) f[k] = c ? c[k] : k === "ativo";
  for (const { campo: k } of RESPONSAVEIS) f[k] = c?.[k] == null ? "" : String(c[k]);
  f.regimeTributario = c?.regimeTributario ?? "";
  return f;
}

function paraDados(f: Form): DadosCliente {
  const d = {} as Record<string, unknown>;
  for (const k of TEXTOS) d[k] = f[k].trim() || null;
  for (const k of SIM_NAO) d[k] = f[k] === "" ? null : f[k] === "sim";
  for (const k of MARCAS) d[k] = f[k];
  for (const { campo: k } of RESPONSAVEIS) d[k] = f[k] ? Number(f[k]) : null;
  d.regimeTributario = f.regimeTributario || null;
  d.nome = f.nome.trim();
  d.estado = f.estado.trim().toUpperCase() || null;
  return d as DadosCliente;
}

/** Campos que a consulta à Receita preenche (os mesmos de ConsultaCnpj). */
const DA_RECEITA = [
  "nome",
  "nomeFantasia",
  "email",
  "telefone",
  "logradouro",
  "numero",
  "complemento",
  "bairro",
  "cidade",
  "estado",
  "cep",
  "municipioIbge",
  "situacaoCadastral",
  "dataAbertura",
  "cnae",
  "cnaeDescricao",
] as const satisfies readonly CampoTexto[];

/** Mensagem de erro da API (repasse do painel). */
async function lerErro(r: Response): Promise<string> {
  const e = (await r.json().catch(() => null)) as { erro?: string; message?: string } | null;
  return e?.erro ?? e?.message ?? `Falha na API (HTTP ${r.status}).`;
}

type Props =
  | {
      modo: "novo";
      equipe: Colaborador[] /** CNPJ já preenchido (ex.: a empresa do escritório). */;
      cnpjInicial?: string;
    }
  | { modo: "editar"; equipe: Colaborador[]; cliente: ClienteCadastro };

/**
 * Formulário do cadastro. Na criação, o CNPJ busca os dados públicos na Receita (hoje via
 * BrasilAPI) e preenche os campos; tudo continua editável. Nada é gravado até salvar.
 */
export function FormCliente(props: Props) {
  const router = useRouter();
  const original = props.modo === "editar" ? props.cliente : null;
  const [cnpj, setCnpj] = useState(
    original
      ? documento(original.cnpj)
      : props.modo === "novo" && props.cnpjInicial
        ? documento(props.cnpjInicial)
        : "",
  );
  const [form, setForm] = useState<Form>(() => paraForm(original));
  const [consulta, setConsulta] = useState<ConsultaCnpj | null>(null);
  const [alterados, setAlterados] = useState<Set<CampoTexto>>(new Set());
  const [buscando, setBuscando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Só no cadastro novo: certificado A1 opcional, enviado logo depois de criar o cliente.
  const [certArquivo, setCertArquivo] = useState<File | null>(null);
  const [certSenha, setCertSenha] = useState("");

  const doc = limparCnpj(cnpj);
  const ehCnpj = doc.length === 14 && validarCnpj(doc);
  const docValido = ehCnpj || (doc.length === 11 && validarCpf(doc));

  function mudar<K extends keyof Form>(k: K, v: Form[K]) {
    setForm((f) => ({ ...f, [k]: v }));
    setAviso(null);
  }

  async function buscarNaReceita() {
    setErro(null);
    setAviso(null);
    setBuscando(true);
    try {
      const r = await fetch(`/painel-api/receita/cnpj/${doc}`);
      if (!r.ok) {
        setErro(await lerErro(r));
        return;
      }
      const c = (await r.json()) as ConsultaCnpj;
      const mudou = new Set<CampoTexto>();
      setForm((f) => {
        const novo = { ...f };
        for (const k of DA_RECEITA) {
          const v = c[k] ?? "";
          // Na edição, a Receita não apaga o que já está preenchido.
          if (original && !v) continue;
          if (novo[k] !== v) mudou.add(k);
          novo[k] = v;
        }
        if (!novo.regimeTributario && c.regimeSugerido) novo.regimeTributario = c.regimeSugerido;
        return novo;
      });
      setAlterados(mudou);
      setConsulta(c);
      setAviso(
        original
          ? mudou.size > 0
            ? `${mudou.size} campo(s) atualizado(s) pela Receita (em destaque). Confira e salve.`
            : "Os dados da Receita já estão iguais ao cadastro."
          : "Dados da Receita preenchidos. Confira, ajuste o que precisar e salve.",
      );
    } catch {
      setErro("Sem conexão com o painel.");
    } finally {
      setBuscando(false);
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setAviso(null);
    if (!form.nome.trim()) {
      setErro("Informe a razão social (nome).");
      return;
    }
    setSalvando(true);
    try {
      const corpo = { ...paraDados(form), daReceita: consulta !== null };
      const r = original
        ? await fetch(`/painel-api/clientes/${original.cnpj}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corpo),
          })
        : await fetch("/painel-api/clientes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...corpo, cnpj: doc }),
          });
      if (!r.ok) {
        setErro(await lerErro(r));
        return;
      }
      if (original) {
        setAlterados(new Set());
        setConsulta(null);
        setAviso("Cadastro salvo.");
        router.refresh();
      } else {
        // O cliente precisa existir antes do certificado. Se o certificado falhar, o cadastro
        // fica e o motivo aparece na ficha, onde dá para enviar de novo.
        let falha = "";
        if (certArquivo) {
          const c = await enviarCertificado(certArquivo, certSenha, doc);
          if (!c.ok) falha = `?certificado=${encodeURIComponent(c.texto)}`;
        }
        router.push(`/clientes/${doc}${falha}`);
      }
    } catch {
      setErro("Sem conexão com o painel.");
    } finally {
      setSalvando(false);
    }
  }

  const texto = (k: CampoTexto, rotulo: string, extra?: Partial<CampoProps>) => (
    <Campo
      rotulo={rotulo}
      valor={form[k]}
      aoMudar={(v) => mudar(k, v)}
      destaque={alterados.has(k)}
      {...extra}
    />
  );

  return (
    <form onSubmit={salvar} className="space-y-6">
      <Secao titulo="Identificação">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block flex-1 sm:max-w-xs">
            <span className="mb-1 block text-xs font-medium text-suave">CNPJ ou CPF</span>
            <input
              className={`${campo} tabular-nums`}
              value={cnpj}
              onChange={(e) => setCnpj(e.target.value)}
              onBlur={() => docValido && setCnpj(documento(doc))}
              disabled={original !== null}
              inputMode="numeric"
              placeholder="00.000.000/0000-00"
              required
            />
          </label>
          <button
            type="button"
            className={botaoSecundario}
            onClick={buscarNaReceita}
            disabled={!ehCnpj || buscando}
            title={ehCnpj ? undefined : "A consulta à Receita é só para CNPJ"}
          >
            {buscando ? "Buscando…" : original ? "Atualizar da Receita" : "Buscar na Receita"}
          </button>
        </div>
        {doc.length >= 11 && !docValido && (
          <p className="mt-2 text-xs text-critico">CNPJ/CPF inválido (confira os dígitos).</p>
        )}
        {original?.receitaConsultadaEm && (
          <p className="mt-2 text-xs text-apagado">
            Última consulta à Receita gravada em {dataLocal(original.receitaConsultadaEm)}.
          </p>
        )}
        <Grade>
          <div className="sm:col-span-2">{texto("nome", "Razão social *")}</div>
          {texto("nomeFantasia", "Nome fantasia")}
          {texto("situacaoCadastral", "Situação cadastral")}
          {texto("dataAbertura", "Abertura", { tipo: "date" })}
          {texto("inscricaoEstadual", "Inscrição estadual")}
          {texto("inscricaoMunicipal", "Inscrição municipal")}
          {texto("cnae", "CNAE principal", { dica: "7 dígitos" })}
          <div className="sm:col-span-2 lg:col-span-3">
            {texto("cnaeDescricao", "Descrição do CNAE")}
          </div>
        </Grade>
      </Secao>

      <Secao titulo="Perfil fiscal">
        <Grade>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-suave">Regime tributário</span>
            <select
              className={campo}
              value={form.regimeTributario}
              onChange={(e) => mudar("regimeTributario", e.target.value as Regime | "")}
            >
              <option value="">Não informado</option>
              {REGIMES.map((r) => (
                <option key={r} value={r}>
                  {NOME_REGIME[r]}
                </option>
              ))}
            </select>
            {consulta?.regimeSugerido && (
              <span className="mt-1 block text-xs text-suave">
                Receita sugere {NOME_REGIME[consulta.regimeSugerido]}
                {consulta.motivoRegime ? ` (${consulta.motivoRegime.toLowerCase()})` : ""}.
                {consulta.regimeSugerido !== form.regimeTributario && (
                  <>
                    {" "}
                    <button
                      type="button"
                      className="font-medium text-turquesa hover:underline"
                      onClick={() => mudar("regimeTributario", consulta.regimeSugerido ?? "")}
                    >
                      Usar
                    </button>
                  </>
                )}
              </span>
            )}
          </label>
          <SimNao
            rotulo="Tem funcionários"
            valor={form.temFuncionarios}
            aoMudar={(v) => mudar("temFuncionarios", v)}
          />
          <SimNao
            rotulo="Contribuinte de ICMS"
            valor={form.contribuinteIcms}
            aoMudar={(v) => mudar("contribuinteIcms", v)}
          />
          <SimNao
            rotulo="Contribuinte de ISS"
            valor={form.contribuinteIss}
            aoMudar={(v) => mudar("contribuinteIss", v)}
          />
        </Grade>
      </Secao>

      <Secao titulo="Endereço e contato">
        <Grade>
          <div className="sm:col-span-2">{texto("logradouro", "Logradouro")}</div>
          {texto("numero", "Número")}
          {texto("complemento", "Complemento")}
          {texto("bairro", "Bairro")}
          {texto("cep", "CEP", { dica: "8 dígitos" })}
          {texto("cidade", "Cidade")}
          {texto("estado", "UF", { maximo: 2 })}
          {texto("municipioIbge", "Código IBGE do município", { dica: "7 dígitos" })}
          {texto("email", "E-mail", { tipo: "email" })}
          {texto("telefone", "Telefone")}
        </Grade>
      </Secao>

      <Secao titulo="Acessos">
        <div className="grid gap-3 sm:grid-cols-2">
          <Marca
            rotulo="Procuração no e-CAC para o escritório"
            dica="Necessária para PGDAS-D, parcelamentos e demais consultas do Integra Contador."
            valor={form.procuracaoEcac}
            aoMudar={(v) => mudar("procuracaoEcac", v)}
          />
          <Marca
            rotulo="Procuração no Emissor Nacional (ADN)"
            dica="Para baixar as NFS-e com o certificado do escritório."
            valor={form.procuracaoAdn}
            aoMudar={(v) => mudar("procuracaoAdn", v)}
          />
          <Marca
            rotulo="autXML para o escritório"
            dica="O cliente põe o CNPJ do escritório nas NF-e que emite."
            valor={form.autXml}
            aoMudar={(v) => mudar("autXml", v)}
          />
        </div>
        <Grade>
          {texto("procuracaoEcacValidade", "Validade da procuração e-CAC", { tipo: "date" })}
          {texto("certificadoValidade", "Validade do certificado do cliente", { tipo: "date" })}
        </Grade>
      </Secao>

      {!original && (
        <Secao titulo="Certificado digital (opcional)">
          <p className="mb-3 text-xs text-suave">
            A1 (.pfx) do cliente. É guardado cifrado no Infisical logo depois do cadastro; a
            validade é preenchida sozinha. Dá para enviar depois, na ficha do cliente.
          </p>
          <Grade>
            <div className="sm:col-span-2">
              <CampoArquivoPfx arquivo={certArquivo} aoMudar={setCertArquivo} />
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-suave">
                Senha do certificado
              </span>
              <input
                type="password"
                autoComplete="off"
                className={campo}
                required={certArquivo !== null}
                value={certSenha}
                onChange={(e) => setCertSenha(e.target.value)}
              />
            </label>
          </Grade>
        </Secao>
      )}

      <Secao titulo="Escritório">
        <div className="grid gap-3 sm:grid-cols-2">
          <Marca
            rotulo="Cliente ativo"
            dica="Inativos não recebem tarefas novas e vão para o fim da lista."
            valor={form.ativo}
            aoMudar={(v) => mudar("ativo", v)}
          />
        </div>
        <Grade>
          {texto("dataEntrada", "Entrada no escritório", { tipo: "date" })}
          {texto("dataSaida", "Saída do escritório", { tipo: "date" })}
          {RESPONSAVEIS.map(({ campo: k, departamento }) => {
            const opcoes = props.equipe.filter(
              (c) => (c.ativo && c.departamento === departamento) || String(c.id) === form[k],
            );
            return (
              <label key={k} className="block">
                <span className="mb-1 block text-xs font-medium text-suave">
                  Responsável {NOME_DEPARTAMENTO[departamento].toLowerCase()}
                </span>
                <select
                  className={campo}
                  value={form[k]}
                  onChange={(e) => mudar(k, e.target.value)}
                >
                  <option value="">Ninguém</option>
                  {opcoes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
          {texto("emailEnvio", "E-mail para envio de guias", { tipo: "email" })}
          {texto("whatsappEnvio", "WhatsApp para envio de guias")}
        </Grade>
        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-medium text-suave">Observações</span>
          <textarea
            className={`${campo} min-h-24`}
            value={form.observacoes}
            onChange={(e) => mudar("observacoes", e.target.value)}
            maxLength={4000}
          />
        </label>
      </Secao>

      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 border-t border-linha bg-white/95 px-1 py-4 backdrop-blur">
        <button
          type="submit"
          className={botaoPrimario}
          disabled={salvando || !docValido || !form.nome.trim()}
        >
          {salvando ? "Salvando…" : original ? "Salvar alterações" : "Cadastrar cliente"}
        </button>
        {consulta && <span className="text-xs text-apagado">Fonte: {consulta.fonte}</span>}
        {aviso && (
          <p role="status" className="text-sm text-ok">
            {aviso}
          </p>
        )}
        {erro && (
          <p role="alert" className="text-sm text-critico">
            {erro}
          </p>
        )}
      </div>
    </form>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-grade p-4 sm:p-5">
      <legend className="px-1 text-sm font-semibold text-tinta">{titulo}</legend>
      {children}
    </fieldset>
  );
}

function Grade({ children }: { children: ReactNode }) {
  return <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

type CampoProps = {
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  destaque?: boolean;
  tipo?: "text" | "date" | "email";
  dica?: string;
  maximo?: number;
};

function Campo({ rotulo, valor, aoMudar, destaque, tipo = "text", dica, maximo }: CampoProps) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-suave">
        {rotulo}
        {dica && <span className="font-normal text-apagado"> · {dica}</span>}
      </span>
      <input
        type={tipo}
        className={`${campo} ${destaque ? "border-alerta bg-alerta-suave" : ""}`}
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        maxLength={maximo}
      />
    </label>
  );
}

function SimNao({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string;
  valor: "" | "sim" | "nao";
  aoMudar: (v: "" | "sim" | "nao") => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-suave">{rotulo}</span>
      <select
        className={campo}
        value={valor}
        onChange={(e) => aoMudar(e.target.value as "" | "sim" | "nao")}
      >
        <option value="">Não informado</option>
        <option value="sim">Sim</option>
        <option value="nao">Não</option>
      </select>
    </label>
  );
}

function Marca({
  rotulo,
  dica,
  valor,
  aoMudar,
}: {
  rotulo: string;
  dica: string;
  valor: boolean;
  aoMudar: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-linha p-3 hover:border-turquesa">
      <input
        type="checkbox"
        className="mt-0.5 size-4 accent-turquesa"
        checked={valor}
        onChange={(e) => aoMudar(e.target.checked)}
      />
      <span>
        <span className="block text-sm font-medium text-tinta">{rotulo}</span>
        <span className="block text-xs text-suave">{dica}</span>
      </span>
    </label>
  );
}
