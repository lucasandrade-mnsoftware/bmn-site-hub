import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CertificadoFgtsInvalido, prepararCertificado } from "../src/fgts/certificado.ts";
import {
  competenciaParaPeriodo,
  dataParaIso,
  ehCompetencia,
  lerCabecalhoBloco,
  lerValor,
  telaDizSemDebito,
  telaTemCaptcha,
  textoTemCnpj,
} from "../src/fgts/leitura.ts";

/** Certificados FICTÍCIOS (openssl), CN "EMPRESA FICTICIA LTDA:11222333000181". */
const PFX_MODERNO = Buffer.from(
  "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",
  "base64",
); // senha-teste-1, AES
const PFX_LEGADO = Buffer.from(
  "MIIJoQIBAzCCCWcGCSqGSIb3DQEHAaCCCVgEgglUMIIJUDCCBAcGCSqGSIb3DQEHBqCCA/gwggP0AgEAMIID7QYJKoZIhvcNAQcBMBwGCiqGSIb3DQEMAQYwDgQIACfQ0OwWZZoCAggAgIIDwNBSWfBaVOKAmrXW5+0+h4Sz3HE3rTf79HJR0nAYg3lsMbSKOLbvH6EYhmvwxm1Ry5CCwWuxgU3X6yi5ktg9HRG8yYRbDB6aEibdjrGzLPKFyXwwHDlzj/BXvQtfAOiDg3hEp11JpSACx2OsmHTjO/2v2YtlwkudRdIeaa7QJBndYg0J2PZc6ZzsIMpDv9c21xYu+26B86Uturilu5C1aFGiXjWM6Vhy23cWwS+q1JpnbOm3KgsyWrXhGxe67y1gr87/XmMWVvFfNhdySoQ3EjWT3gYZtKtHohRhkV4g6qiq/iRx69IMZjPPR1A2bnAgm8MH2KH5O1Gd6TnAA9ChV5R+k24b+z0t2FWjKQAnkf9F695GNLdtDZy4uCa3dyIgjGd3szkak80IQbWSwCEY+X4CugWsxcVEKC4sEs3iEfcuH6muFs27g+fXF+Oyam1kRnuBd6Dmi7HmlaU5lZBqdnhyGQzLhZLldkuvOk956giHOrqiAbsw8rdITEzdnJtmQzgu6+tUGKPDRWTGfMtg7kMpXz4Y6wbRPuWejDNlzc0/zhS+IqbxO9+AAYFuopEaF/LVBwkfWA122C607UVzW2/h6EBXeYP7grXmK+e2x4K6szsyhmcXmiBrRmREsxfKEgpKOANxxFHHcySkY+E8I/jP1FGcuCLzeYgXiQ9BAyEFGH7bDv3xkicTNZkj7W3zJmKuln76NmHcWQ9yZCNrJ4FbmVxXe01M1NVtWPROIJln5h9YwbK8lNkzy4f62t7LmsgNKMLQg0U+otYaSoJuqNBIkiR8AgftnRjT2Ziwk3wNaeozFvbeZKbbeRbo4qQxll9gCReuaIocPHndNPywCcA8l1RN3RalB02B0F72U9d6OHPH/XWAOlVnksU6JpBsR/o0SIVIp7jnTDKRoZTNuwDJ0FU/Ic8sTbKDDUks03kkpq5ZgUFeu8/RZp1fPNyDvyB0W8Jwmn/KTi05E88hS2OSirzYG0rL0N6vklp7anez7dNfTbGAYqhUT0W4Te4Gh7qEZM4xn/QDmL9GQuKhE/PP15vtSEZglJtS7ydBKmAC/pSCqKm1r1EPt1I1m7rjfTzoCgkU2EqptnZvn8kXmi1rUGbGojlNlFlRthnlvXC/stbiNrouMk0MGxQcDytDtgEFpIyoYIlfR27RAqptMTXOHUQCItbH5dK6qAua7OzzoOkZIi/CTWKFSRlgB9hsfPifW7lkPdsfQcH1dlzpbCCVN5B0NKFYNjANUULI3Slr+bou96r3qO1Wq/brk7BK7zCCBUEGCSqGSIb3DQEHAaCCBTIEggUuMIIFKjCCBSYGCyqGSIb3DQEMCgECoIIE7jCCBOowHAYKKoZIhvcNAQwBAzAOBAgMo33oKfXIXAICCAAEggTI7mVG6RdXQaNrcbhOITfTA0KgXj8xS5fnoxUlXAOmOD672HZEhRqzBpIAyHf4LwjroRQrXTRLG6Ax4Trqak8hjnSuczpjrDJX2pjORZg8TaEjj2KlgRaFJZKXR5+008vZgm7GgMnXlBBxiSDreDrBBC1kH1IJv2vYtLDgmETzGxm2teEcxdOWX7OHIZHIexrpkDPtiaWZ8Ggp4z5nHB040CKDVe6uqSt5t2w6EVBg7LpjFx0/Foi6JXg55VYT2Tj+fjjaAFAqUtGmFWkoCEuO4BaJFLhkCGbhmOCsjb205F66KUmVQttunfNRN8oazt7Omi11CpVdJ1gbArOJ32tqS+fsFwfMynEE3wDXoOXMKNlfyVnCkhvnDaFtE6d1DhMTVM/eEAzIv4NLBPgtcjz8vMNJmYOqFd+XsfV8qMvjOFYaeBoSJo5YKFXqdQfnp3pIgVy92fiCfb0KNxyDjIDXmausG57tb2+jEM/qKZo2md9cprnaIQMqHiGoYtiKC08dRdYQzqkNJH5WILo5SUckPlLmXO8E/Zse4Cn2/FknZa5TgUO0wjkml+j5Ppwq7deWG2/4xiYUeGnn8dZZ8R/xLtfiya9fQpdMQdOF+d3Gf+lewuv/9NEd/y+oFAPZae0VLmk8x7jCuoJOTKgnha8ZgntfOx2NVBErHK/Xqv7c0ixau7rqzHrUYZ6+tiveoOWvUmDrN27FzPhjoHkogkeSXTLXAmE4gl7Vaqo/gwUl+MgYWJaXiWYZTZKHOt8ECvKeaESr0qw+Zt7iyuTkIODT6f8cH3NE5/myFyjLpwgWtP9bG4X+4xs7+16IGXGNnff7zjLnQ/YTK0RnU1k2STrzRuJHVGy4Ut+gdX4R+lpwixjdO77sblS1IppbxtaBzf9XWDeVJQ7pccR/J1lvgQgH0EZuvd6elAfrw0VCEl5DNMl16XuZDFxKau2Orv/gWQ5UTBL38gDpaLx2tLxT5HMuF77Q3qafYju8xc+Ie/PReQG77O1XPP0ue1EcCa+p3HXmIIEd6IerH6V3IoxqRDiO6ezuAvRU8SqljqKoilOzGtUCbbODZBUTm+stQFbjA0kARxaLPY2CFcHo0fkWNqPrq5rbPtYYLe3LLfu9NdAkfb+pM35RjnZi5MBP84WhKOhokwCLNe9bv9+iUymfqDcY0rqcXiVaEUMXAwEQsHc25LgdPyzVc5n0eAok4nIUcMfu+4MH5qGCphwwhFJNmn4M5ZdNr+nUwXsyg2fYtdpCjGwGLk0yedSgqXSWMJLdEjzxZlIkXNxNFbnvApKqdFRS1SK0yrViXzb6DzdG//wK8rtwwPm1o04JohecwfKmXt7eYUJRSPnOopXglQJ03lO5u7a8jyzq+7GNoqXsXuOb9BqNva+K32ifPudeRceNWHW+5ajPdaF+2e25QheGJkov5ye1ecvQJl7K7DgSErvwaZOg2oVhiNL0M5NuUM0JlplRGre2bIh60459+PtOLWpB0SlzGOsuR+GB28iAzpqb0VUMZzd+kbp7RutW85pOV38kprQjTBc6MZ/0L4M/V2GPByQXuQk8W12j/P28iiweUUC5w1Itxlr+WvR4y4NWj2wVmcsHKZXt37RBfNMcEgq2Pq1HhAAcYjRMMSUwIwYJKoZIhvcNAQkVMRYEFNCVOcjIoxbRqm/uSaPp66grP9nkMDEwITAJBgUrDgMCGgUABBSlZWjpGiEu632rApJLVYc9WqesKgQIHXMIudcRENMCAggA",
  "base64",
); // senha-legada-1, RC2/3DES

describe("FGTS Digital: leitura da tela", () => {
  it("competência MM/AAAA e conversões", () => {
    assert.equal(ehCompetencia("11/2026"), true);
    for (const ruim of ["2026-11", "13/2026", "1/2026"]) assert.equal(ehCompetencia(ruim), false);
    assert.equal(competenciaParaPeriodo("11/2026"), "2026-11");
    assert.equal(dataParaIso("20/12/2026"), "2026-12-20");
  });

  it("cabeçalho do bloco e valor", () => {
    assert.deepEqual(lerCabecalhoBloco("Mensal - Vencimento da Guia: 20/12/2026"), {
      tipo: "Mensal",
      vencimento: "20/12/2026",
    });
    assert.deepEqual(lerCabecalhoBloco("Processo Trabalhista - Vencimento da Guia: 05/01/2027"), {
      tipo: "Processo Trabalhista",
      vencimento: "05/01/2027",
    });
    assert.equal(lerCabecalhoBloco("Outra coisa"), null);
    assert.equal(lerValor("Valor total R$ 1.234,56 Emitir guia"), 1234.56);
    assert.equal(lerValor("sem valor"), null);
  });

  it("SEM DEBITO só com a frase explícita; CAPTCHA; CNPJ no cabeçalho", () => {
    assert.equal(telaDizSemDebito("Nenhum débito encontrado para a competência"), true);
    assert.equal(telaDizSemDebito("Não foram encontrados registros"), true);
    assert.equal(telaDizSemDebito("Carregando..."), false);
    assert.equal(telaTemCaptcha("Confirme que não sou um robô"), true);
    assert.equal(telaTemCaptcha("Entrar"), false); // script do hCaptcha no HTML não conta
    assert.equal(telaTemCaptcha("Entrar com gov.br"), false);
    assert.equal(textoTemCnpj("Empregador: 11.222.333/0001-81 - EMPRESA", "11222333000181"), true);
    assert.equal(textoTemCnpj("Empregador: 99.999.999/0001-99", "11222333000181"), false);
  });
});

describe("FGTS Digital: certificado para o Playwright", () => {
  it("PFX moderno vai direto (pfx + senha) com a validade", () => {
    const c = prepararCertificado(PFX_MODERNO, "senha-teste-1");
    assert.ok("pfx" in c.playwright);
    assert.equal(c.playwright.origin, "https://certificado.sso.acesso.gov.br");
    assert.ok(c.validoAte instanceof Date && !Number.isNaN(c.validoAte.getTime()));
  });

  it("PFX antigo (RC2/3DES) vira PEM em memória", () => {
    const c = prepararCertificado(PFX_LEGADO, "senha-legada-1");
    assert.ok("cert" in c.playwright && "key" in c.playwright);
    if ("cert" in c.playwright) {
      assert.match(c.playwright.cert.toString(), /BEGIN CERTIFICATE/);
      assert.match(c.playwright.key.toString(), /BEGIN (RSA )?PRIVATE KEY/);
    }
  });

  it("senha errada: CertificadoFgtsInvalido, sem a senha na mensagem", () => {
    for (const [pfx, nome] of [
      [PFX_MODERNO, "moderno"],
      [PFX_LEGADO, "legado"],
    ] as const) {
      assert.throws(
        () => prepararCertificado(pfx, "errada-123"),
        (e: Error) => {
          assert.ok(e instanceof CertificadoFgtsInvalido, nome);
          assert.ok(!e.message.includes("errada-123"));
          return true;
        },
      );
    }
  });
});

describe("FGTS Digital: pedido da fila", () => {
  it("competência da fila (AAAA-MM) vira a do portal (MM/AAAA); linha sem o PDF", async () => {
    const { paraLinhaFgts, periodoParaCompetencia } = await import("../src/fgts/pedido.ts");
    assert.equal(periodoParaCompetencia("2026-11"), "11/2026");
    const linha = paraLinhaFgts({
      cnpj: "11222333000181",
      razaoSocial: "X",
      competencia: "11/2026",
      tipo: "Mensal",
      vencimento: "20/12/2026",
      valor: 10,
      pdf: Buffer.from("%PDF"),
      via: "PROCURACAO",
      status: "EMITIDA",
      detalhe: null,
      comoPdf: "download",
      guiaId: 7,
    });
    assert.equal("pdf" in linha, false);
    assert.equal(linha.guiaId, 7);
  });
});
