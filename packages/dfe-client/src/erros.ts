/**
 * Erros dos serviços oficiais. A mensagem nunca leva o certificado nem a senha;
 * quem registra o erro em log ainda deve tratar o CNPJ consultado como dado de cliente.
 */
export class DfeError extends Error {
  /** Qual serviço falhou ("NF-e", "CT-e", "NFS-e"). */
  readonly servico: string;
  /** Status HTTP, quando houve resposta. */
  readonly status: number | undefined;
  /** cStat da SEFAZ ou código do ADN (ex.: "656", "E2245"). */
  readonly codigo: string | undefined;
  /** Vale tentar de novo daqui a pouco (rede, 5xx, 429, serviço paralisado). */
  readonly temporario: boolean;

  constructor(
    message: string,
    opcoes: {
      servico: string;
      status?: number;
      codigo?: string;
      temporario?: boolean;
      cause?: unknown;
    },
  ) {
    super(message, { cause: opcoes.cause });
    this.name = "DfeError";
    this.servico = opcoes.servico;
    this.status = opcoes.status;
    this.codigo = opcoes.codigo;
    this.temporario = opcoes.temporario ?? false;
  }
}

/**
 * cStat 656 da SEFAZ: consumo indevido. O CNPJ fica bloqueado por 1 hora, e a
 * contagem recomeça se houver nova consulta antes disso. Desde a NT 2014.002 v1.14
 * a rejeição traz o ultNSU que a SEFAZ espera; quando vier, é dele que se continua.
 */
export class ConsumoIndevidoError extends DfeError {
  readonly ultNSU: number | null;

  constructor(servico: string, motivo: string, ultNSU: number | null) {
    super(`${servico}: consumo indevido (656). Aguarde 1 hora. ${motivo}`, {
      servico,
      codigo: "656",
    });
    this.name = "ConsumoIndevidoError";
    this.ultNSU = ultNSU;
  }
}
