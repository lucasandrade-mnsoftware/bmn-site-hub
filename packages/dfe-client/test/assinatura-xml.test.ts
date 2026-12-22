import assert from "node:assert/strict";
import { describe, it } from "node:test";
import forge from "node-forge";
import { SignedXml } from "xml-crypto";

import { assinarXmlDctfweb } from "../src/assinatura-xml.ts";

/** Certificado fictício autoassinado num .pfx, só para o teste. */
function pfxFicticio(senha: string): { pfx: Buffer; certPem: string } {
  const chaves = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = chaves.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 86_400_000);
  cert.setSubject([{ name: "commonName", value: "Teste" }]);
  cert.setIssuer([{ name: "commonName", value: "Teste" }]);
  cert.sign(chaves.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(chaves.privateKey, [cert], senha, { algorithm: "3des" });
  return {
    pfx: Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary"),
    certPem: forge.pki.certificateToPem(cert),
  };
}

const XML =
  '<DeclaracaoDctfWeb><ConteudoDeclaracao Id="CD1"><Debito valor="10.00"/></ConteudoDeclaracao></DeclaracaoDctfWeb>';

describe("assinarXmlDctfweb", () => {
  it("assina sem mudar o conteúdo e a assinatura confere", () => {
    const { pfx, certPem } = pfxFicticio("123");
    const assinado = assinarXmlDctfweb(XML, pfx, "123");
    // Tirando a <Signature>, o XML é o mesmo, caractere a caractere.
    assert.equal(assinado.replace(/<Signature[\s\S]*<\/Signature>/, ""), XML);
    assert.match(assinado, /rsa-sha256/);
    assert.match(assinado, /URI="#CD1"/);

    const v = new SignedXml({ publicCert: certPem });
    v.loadSignature(/<Signature[\s\S]*<\/Signature>/.exec(assinado)?.[0] as string);
    assert.equal(v.checkSignature(assinado), true);
  });
});
