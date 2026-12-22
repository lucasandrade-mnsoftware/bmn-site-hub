/**
 * Assinatura XMLDSig da DCTFWeb para transmitir (TRANSDECLARACAO310): enveloped, RSA-SHA256,
 * digest SHA-256, C14N, só o certificado final (EndCertOnly). A Receita confere que o XML
 * assinado é idêntico, caractere a caractere, ao baixado: aqui só se acrescenta a <Signature>.
 */
import forge from "node-forge";
import { SignedXml } from "xml-crypto";

/** Chave privada (PEM) e certificado (base64 DER) de um .pfx/.p12. */
export function lerPfx(pfx: Buffer, senha: string): { chave: string; certificado: string } {
  const p12 = forge.pkcs12.pkcs12FromAsn1(
    forge.asn1.fromDer(forge.util.createBuffer(pfx.toString("binary"))),
    senha,
  );
  const bolsas = (tipo: string) => p12.getBags({ bagType: tipo })[tipo] ?? [];
  const chave = (
    bolsas(forge.pki.oids.pkcs8ShroudedKeyBag as string)[0] ??
    bolsas(forge.pki.oids.keyBag as string)[0]
  )?.key as forge.pki.rsa.PrivateKey | undefined;
  // O certificado final é o que tem a chave pública da chave privada.
  const certs = bolsas(forge.pki.oids.certBag as string).flatMap((b) => (b.cert ? [b.cert] : []));
  const cert =
    certs.find((c) => chave && (c.publicKey as forge.pki.rsa.PublicKey).n.equals(chave.n)) ??
    certs[0];
  if (!chave || !cert) throw new Error("O certificado não tem chave privada ou certificado.");
  return {
    chave: forge.pki.privateKeyToPem(chave),
    certificado: forge.util.encode64(
      forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(),
    ),
  };
}

/**
 * Assina o elemento ConteudoDeclaracao (pelo Id dele, se tiver; senão o documento todo,
 * URI="") e põe a <Signature> no fim da raiz.
 * shortcut: o XML real da Receita ainda não foi visto; se a transmissão recusar a assinatura,
 * conferir onde a Receita espera a <Signature> e a referência.
 */
export function assinarXmlDctfweb(xml: string, pfx: Buffer, senha: string): string {
  const { chave, certificado } = lerPfx(pfx, senha);
  const id = /<(?:\w+:)?ConteudoDeclaracao\b[^>]*\s(?:Id|id|ID)="([^"]+)"/.exec(xml)?.[1];
  const sig = new SignedXml({
    privateKey: chave,
    canonicalizationAlgorithm: "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    getKeyInfoContent: () =>
      `<X509Data><X509Certificate>${certificado}</X509Certificate></X509Data>`,
  });
  sig.addReference({
    xpath: id ? `//*[local-name()='ConteudoDeclaracao']` : "/*",
    transforms: [
      "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
      "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
    ],
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
    ...(id ? { uri: `#${id}` } : { isEmptyUri: true }),
  });
  sig.computeSignature(xml, { location: { reference: "/*", action: "append" } });
  return sig.getSignedXml();
}
