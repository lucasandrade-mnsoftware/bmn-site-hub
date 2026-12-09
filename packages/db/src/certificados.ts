/**
 * Certificado digital ativo de um dono (cliente ou, com null, o escritório). O .pfx e a
 * senha estão cifrados no Infisical: quem chama passa a função que decifra (o db não
 * conhece o cofre). Use o resultado na hora e não guarde nem registre.
 */
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Db } from "./client.ts";
import { certificadosDigitais } from "./schema.ts";

export type Decifrar = (cifrado: string, chave?: string) => Promise<Buffer>;

async function ativo(db: Db, cliente: string | null) {
  const [c] = await db
    .select({
      id: certificadosDigitais.id,
      pfxCifrado: certificadosDigitais.pfxCifrado,
      senhaCifrada: certificadosDigitais.senhaCifrada,
      kmsKeyId: certificadosDigitais.kmsKeyId,
    })
    .from(certificadosDigitais)
    .where(
      and(
        cliente === null
          ? isNull(certificadosDigitais.cliente)
          : eq(certificadosDigitais.cliente, cliente),
        eq(certificadosDigitais.status, "ativo"),
      ),
    )
    .orderBy(desc(certificadosDigitais.dataUpload))
    .limit(1);
  return c ?? null;
}

/** Decifra o certificado ativo. null = nenhum cadastrado. */
export async function abrirCertificadoAtivo(
  db: Db,
  cliente: string | null,
  decifrar: Decifrar,
): Promise<{ id: number; pfx: Buffer; senha: string } | null> {
  const c = await ativo(db, cliente);
  if (!c) return null;
  const chave = c.kmsKeyId ?? undefined;
  const [pfx, senha] = await Promise.all([
    decifrar(c.pfxCifrado, chave),
    decifrar(c.senhaCifrada, chave),
  ]);
  return { id: c.id, pfx, senha: senha.toString("utf8") };
}

/**
 * Fonte para o Integra (formato de FonteCertificado do dfe-client): a versão é o id do
 * certificado ativo; trocar em Configurações muda a versão e o Integra reabre.
 */
export function fonteCertificadoDoBanco(db: Db, cliente: string | null, decifrar: Decifrar) {
  return {
    versao: async () => {
      const c = await ativo(db, cliente);
      return c ? String(c.id) : null;
    },
    abrir: async () => {
      const c = await abrirCertificadoAtivo(db, cliente, decifrar);
      if (!c) throw new Error("O certificado ativo deixou de existir.");
      return { pfx: c.pfx, senha: c.senha };
    },
  };
}
