import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lerCertificadoIntegra, temCertificadoIntegra } from "../src/certificado.ts";

describe("certificado do Integra pelo ambiente", () => {
  it("base64 tem prioridade e aceita quebras de linha", async () => {
    const b64 = Buffer.from("conteudo-ficticio").toString("base64");
    const env = { INTEGRA_CERTIFICADO_PFX_BASE64: `${b64.slice(0, 5)}\n${b64.slice(5)}` };
    assert.equal(temCertificadoIntegra(env), true);
    assert.equal((await lerCertificadoIntegra(env)).toString(), "conteudo-ficticio");
  });

  it("sem nenhum dos dois: não tem e ler falha", async () => {
    assert.equal(temCertificadoIntegra({}), false);
    await assert.rejects(lerCertificadoIntegra({}));
  });
});
