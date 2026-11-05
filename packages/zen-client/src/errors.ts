export class ZenError extends Error {
  readonly endpoint: string;
  readonly status: number | undefined;

  constructor(message: string, opcoes: { endpoint: string; status?: number; cause?: unknown }) {
    super(message, { cause: opcoes.cause });
    this.name = "ZenError";
    this.endpoint = opcoes.endpoint;
    this.status = opcoes.status;
  }
}
