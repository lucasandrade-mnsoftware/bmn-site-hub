/**
 * Certificado do Integra Contador (e-CNPJ do escritório) a partir do ambiente:
 * - INTEGRA_CERTIFICADO_PFX_BASE64: o .pfx em base64 (servidor/Easypanel, sem arquivo);
 * - INTEGRA_CERTIFICADO_PFX: caminho do arquivo .pfx (máquina local).
 * O conteúdo nunca vai para log ou mensagem de erro.
 */
import { readFile } from "node:fs/promises";

export function temCertificadoIntegra(env: NodeJS.ProcessEnv): boolean {
  return Boolean(env.INTEGRA_CERTIFICADO_PFX_BASE64 || env.INTEGRA_CERTIFICADO_PFX);
}

export async function lerCertificadoIntegra(env: NodeJS.ProcessEnv): Promise<Buffer> {
  const base64 = env.INTEGRA_CERTIFICADO_PFX_BASE64?.replace(/\s+/g, "");
  if (base64) return Buffer.from(base64, "base64");
  if (env.INTEGRA_CERTIFICADO_PFX) return readFile(env.INTEGRA_CERTIFICADO_PFX);
  throw new Error("Defina INTEGRA_CERTIFICADO_PFX_BASE64 ou INTEGRA_CERTIFICADO_PFX.");
}
