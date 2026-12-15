/**
 * Certificado A1 (.pfx) no formato que o Playwright aceita em `clientCertificates`, para o
 * login gov.br por certificado sem janela do Windows. PFX moderno vai direto; PFX antigo
 * (RC2/3DES), que o OpenSSL 3 recusa, é convertido para PEM (cert + key) em memória.
 * Nada aqui grava em disco nem registra senha ou chave.
 */
import { createSecureContext, TLSSocket } from "node:tls";
import forge from "node-forge";

/** Onde o gov.br pede o certificado do cliente (TLS mútuo). */
export const ORIGEM_CERTIFICADO_GOVBR = "https://certificado.sso.acesso.gov.br";

export type CertificadoPlaywright =
  | { origin: string; pfx: Buffer; passphrase: string }
  | { origin: string; cert: Buffer; key: Buffer };

export class CertificadoFgtsInvalido extends Error {}

/** Data de validade (fim) do certificado. */
export type CertificadoPronto = { playwright: CertificadoPlaywright; validoAte: Date };

/** PFX antigo → PEM via node-forge (aceita RC2/3DES). */
function converterParaPem(pfx: Buffer, senha: string): CertificadoPronto {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfx.toString("binary")), senha);
  } catch {
    throw new CertificadoFgtsInvalido("Senha do certificado incorreta ou arquivo inválido.");
  }
  const oidChave = forge.pki.oids.pkcs8ShroudedKeyBag as string;
  const oidCert = forge.pki.oids.certBag as string;
  const chaves: forge.pkcs12.Bag[] = p12.getBags({ bagType: oidChave })[oidChave] ?? [];
  const certs: forge.pkcs12.Bag[] = p12.getBags({ bagType: oidCert })[oidCert] ?? [];
  const chave = chaves[0]?.key;
  // O certificado do titular é o que não é de AC (a cadeia traz também as ACs).
  const titular = certs.find(
    (b) => b.cert && !b.cert.extensions.some((e: { cA?: boolean }) => e.cA),
  )?.cert;
  if (!chave || !titular) throw new CertificadoFgtsInvalido("Certificado sem chave ou titular.");
  return {
    playwright: {
      origin: ORIGEM_CERTIFICADO_GOVBR,
      cert: Buffer.from(forge.pki.certificateToPem(titular)),
      key: Buffer.from(forge.pki.privateKeyToPem(chave)),
    },
    validoAte: titular.validity.notAfter,
  };
}

export function prepararCertificado(pfx: Buffer, senha: string): CertificadoPronto {
  let socket: TLSSocket | undefined;
  try {
    socket = new TLSSocket(null as never, {
      secureContext: createSecureContext({ pfx, passphrase: senha }),
    });
    const c = socket.getCertificate();
    if (!c || !("valid_to" in c)) throw new CertificadoFgtsInvalido("Certificado sem dados.");
    return {
      playwright: { origin: ORIGEM_CERTIFICADO_GOVBR, pfx, passphrase: senha },
      validoAte: new Date(c.valid_to),
    };
  } catch (e) {
    if (e instanceof CertificadoFgtsInvalido) throw e;
    const msg = String((e as Error).message);
    if (/mac verify|bad decrypt|invalid password/i.test(msg)) {
      throw new CertificadoFgtsInvalido("Senha do certificado incorreta.");
    }
    // OpenSSL 3 recusa RC2/3DES ("unsupported"): converte para PEM.
    return converterParaPem(pfx, senha);
  } finally {
    socket?.destroy();
  }
}
