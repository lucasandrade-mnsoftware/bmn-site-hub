/**
 * Dados públicos do CNPJ para preencher o cadastro. A fonte é trocável: hoje a
 * BrasilAPI (gratuita, reflete os dados abertos da Receita); quando houver contrato,
 * a Consulta CNPJ do SERPRO entra como outra FonteCnpj, sem mudar rotas nem telas.
 *
 * Formato da BrasilAPI conferido em 25/11/2026 com o CNPJ público 00.000.000/0001-91.
 */
import { type ConsultaCnpj, sugerirRegime } from "@zen/shared";
import { z } from "zod";

/** null = CNPJ não existe na fonte. Lança em falha de rede ou formato. */
export type FonteCnpj = (cnpj: string) => Promise<ConsultaCnpj | null>;

export class FonteCnpjIndisponivel extends Error {}

const texto = z
  .string()
  .nullish()
  .transform((v) => (v?.trim() ? v.trim() : null));

const brasilApiSchema = z.object({
  cnpj: z.string(),
  razao_social: z.string().min(1),
  nome_fantasia: texto,
  descricao_situacao_cadastral: texto,
  data_inicio_atividade: texto,
  cnae_fiscal: z.number().int().nullish(),
  cnae_fiscal_descricao: texto,
  descricao_tipo_de_logradouro: texto,
  logradouro: texto,
  numero: texto,
  complemento: texto,
  bairro: texto,
  municipio: texto,
  uf: texto,
  cep: texto,
  codigo_municipio_ibge: z.number().int().nullish(),
  email: texto,
  ddd_telefone_1: texto,
  opcao_pelo_mei: z.boolean().nullish(),
  opcao_pelo_simples: z.boolean().nullish(),
  regime_tributario: z
    .array(z.object({ ano: z.number().int(), forma_de_tributacao: z.string() }))
    .nullish(),
});

/** "SAUN QUADRA 5" com tipo "QUADRA" não repete; "BELA VISTA" com tipo "RUA" vira "RUA BELA VISTA". */
function juntarLogradouro(tipo: string | null, nome: string | null): string | null {
  if (!nome) return null;
  if (!tipo || nome.toUpperCase().startsWith(tipo.toUpperCase())) return nome;
  return `${tipo} ${nome}`;
}

export function deBrasilApi(dado: unknown, nomeFonte = "BrasilAPI"): ConsultaCnpj {
  const d = brasilApiSchema.parse(dado);
  const regime = sugerirRegime({
    mei: d.opcao_pelo_mei === true,
    simples: d.opcao_pelo_simples === true,
    formasPorAno: (d.regime_tributario ?? []).map((r) => ({
      ano: r.ano,
      forma: r.forma_de_tributacao,
    })),
  });
  return {
    cnpj: d.cnpj,
    nome: d.razao_social.trim(),
    nomeFantasia: d.nome_fantasia,
    email: d.email?.toLowerCase() ?? null,
    telefone: d.ddd_telefone_1,
    logradouro: juntarLogradouro(d.descricao_tipo_de_logradouro, d.logradouro),
    numero: d.numero,
    complemento: d.complemento,
    bairro: d.bairro,
    cidade: d.municipio,
    estado: d.uf,
    cep: d.cep,
    municipioIbge: d.codigo_municipio_ibge ? String(d.codigo_municipio_ibge) : null,
    situacaoCadastral: d.descricao_situacao_cadastral,
    dataAbertura: d.data_inicio_atividade,
    cnae: d.cnae_fiscal ? String(d.cnae_fiscal).padStart(7, "0") : null,
    cnaeDescricao: d.cnae_fiscal_descricao,
    regimeSugerido: regime.regime,
    motivoRegime: regime.motivo,
    fonte: `${nomeFonte} (dados abertos da Receita)`,
  };
}

/**
 * Consulta uma API pública no formato da BrasilAPI (dados abertos da Receita). Só o CNPJ
 * sai daqui (dado público). A Minha Receita é a base da própria BrasilAPI: mesmo formato.
 */
function fonteNoFormatoBrasilApi(
  nome: string,
  url: (cnpj: string) => string,
  timeoutMs: number,
): FonteCnpj {
  return async (cnpj) => {
    let r: Response;
    try {
      r = await fetch(url(cnpj), {
        headers: { Accept: "application/json", "User-Agent": "painel-bmn/1.0" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (erro) {
      throw new FonteCnpjIndisponivel(`${nome} fora do ar ou lenta.`, { cause: erro });
    }
    if (r.status === 404) return null;
    if (!r.ok) throw new FonteCnpjIndisponivel(`${nome} respondeu ${r.status}.`);
    try {
      return deBrasilApi(await r.json(), nome);
    } catch (erro) {
      throw new FonteCnpjIndisponivel(`${nome} respondeu em formato inesperado.`, {
        cause: erro,
      });
    }
  };
}

export function fonteBrasilApi(opcoes: { timeoutMs?: number } = {}): FonteCnpj {
  return fonteNoFormatoBrasilApi(
    "BrasilAPI",
    (c) => `https://brasilapi.com.br/api/cnpj/v1/${c}`,
    opcoes.timeoutMs ?? 15_000,
  );
}

export function fonteMinhaReceita(opcoes: { timeoutMs?: number } = {}): FonteCnpj {
  return fonteNoFormatoBrasilApi(
    "Minha Receita",
    (c) => `https://minhareceita.org/${c}`,
    opcoes.timeoutMs ?? 15_000,
  );
}

/**
 * Tenta as fontes em ordem: a próxima só entra se a anterior estiver indisponível (ex.: a
 * BrasilAPI responde 403 para IPs de datacenter). "Não encontrado" (null) vale como resposta.
 */
export function fonteComReserva(...fontes: FonteCnpj[]): FonteCnpj {
  return async (cnpj) => {
    const motivos: string[] = [];
    for (const fonte of fontes) {
      try {
        return await fonte(cnpj);
      } catch (e) {
        if (!(e instanceof FonteCnpjIndisponivel)) throw e;
        motivos.push(e.message);
      }
    }
    throw new FonteCnpjIndisponivel(motivos.join(" "));
  };
}
