/**
 * Cofre de segredos: cifra e decifra pelo KMS do Infisical (self-hosted). A chave nunca
 * sai do Infisical; aqui só passam o texto cifrado e o id da chave.
 *
 * Variáveis: INFISICAL_URL, INFISICAL_CLIENT_ID, INFISICAL_CLIENT_SECRET (identidade de
 * máquina com Universal Auth) e INFISICAL_KMS_KEY_ID. Nenhuma vai para log ou erro.
 */

export type Cofre = {
  /** Id da chave do KMS usada para cifrar (vai para `kms_key_id`). */
  chave: string;
  cifrar(dados: Buffer): Promise<string>;
  /** `chave`: a que cifrou (o registro guarda); sem ela, a atual. */
  decifrar(cifrado: string, chave?: string): Promise<Buffer>;
};

export class CofreIndisponivel extends Error {}

type Config = { url: string; clientId: string; clientSecret: string; chave: string };

export function configCofre(env: NodeJS.ProcessEnv): Config | null {
  const { INFISICAL_URL, INFISICAL_CLIENT_ID, INFISICAL_CLIENT_SECRET, INFISICAL_KMS_KEY_ID } = env;
  if (!INFISICAL_URL || !INFISICAL_CLIENT_ID || !INFISICAL_CLIENT_SECRET || !INFISICAL_KMS_KEY_ID) {
    return null;
  }
  return {
    url: INFISICAL_URL.replace(/\/+$/, ""),
    clientId: INFISICAL_CLIENT_ID,
    clientSecret: INFISICAL_CLIENT_SECRET,
    chave: INFISICAL_KMS_KEY_ID,
  };
}

export function criarCofreInfisical(config: Config, buscar: typeof fetch = fetch): Cofre {
  let token: { valor: string; expira: number } | null = null;

  async function post<T>(caminho: string, corpo: unknown, autorizado = true): Promise<T> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (autorizado) headers.Authorization = `Bearer ${await acesso()}`;
    let r: Response;
    try {
      r = await buscar(`${config.url}${caminho}`, {
        method: "POST",
        headers,
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new CofreIndisponivel("Não foi possível falar com o Infisical.");
    }
    // Só o status: a resposta pode ecoar dados do pedido.
    if (!r.ok) throw new CofreIndisponivel(`O Infisical respondeu ${r.status}.`);
    return (await r.json()) as T;
  }

  async function acesso(): Promise<string> {
    if (token && Date.now() < token.expira) return token.valor;
    const r = await post<{ accessToken: string; expiresIn: number }>(
      "/api/v1/auth/universal-auth/login",
      { clientId: config.clientId, clientSecret: config.clientSecret },
      false,
    );
    // Renova um minuto antes de vencer.
    token = { valor: r.accessToken, expira: Date.now() + (r.expiresIn - 60) * 1000 };
    return token.valor;
  }

  return {
    chave: config.chave,
    async cifrar(dados) {
      const { ciphertext } = await post<{ ciphertext: string }>(
        `/api/v1/kms/keys/${config.chave}/encrypt`,
        { plaintext: dados.toString("base64") },
      );
      return ciphertext;
    },
    async decifrar(cifrado, chave = config.chave) {
      const { plaintext } = await post<{ plaintext: string }>(`/api/v1/kms/keys/${chave}/decrypt`, {
        ciphertext: cifrado,
      });
      return Buffer.from(plaintext, "base64");
    },
  };
}
