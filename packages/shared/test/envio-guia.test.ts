import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  diaEnvioGuias,
  mensagemGuia,
  numeroWhatsapp,
  ultimoDiaUtil,
  vencimentoParcela,
} from "../src/index.ts";

describe("datas do envio", () => {
  it("dia 10, ou o próximo dia útil", () => {
    assert.equal(diaEnvioGuias("2026-12"), "2026-12-10"); // quinta
    assert.equal(diaEnvioGuias("2027-01"), "2027-01-11"); // 10/01/2027 é domingo
    assert.equal(diaEnvioGuias("2026-10"), "2026-10-13"); // sáb 10, dom 11, seg 12 feriado
  });

  it("vencimento: último dia útil do mês", () => {
    assert.equal(vencimentoParcela("2026-12"), "2026-12-31");
    assert.equal(vencimentoParcela("2026-10"), "2026-10-30"); // 31/10/2026 é sábado
    assert.equal(ultimoDiaUtil("2026-05"), "2026-05-29"); // 31 dom, 30 sáb
  });
});

describe("numeroWhatsapp", () => {
  it("normaliza para 55 + DDD + número", () => {
    assert.equal(numeroWhatsapp("(81) 99999-0000"), "5581999990000");
    assert.equal(numeroWhatsapp("+55 81 99999-0000"), "5581999990000");
    assert.equal(numeroWhatsapp("8133334444"), "558133334444");
  });
  it("recusa o que não é telefone", () => {
    assert.equal(numeroWhatsapp(""), null);
    assert.equal(numeroWhatsapp(null), null);
    assert.equal(numeroWhatsapp("12345"), null);
  });
});

describe("mensagemGuia", () => {
  const base = {
    clienteNome: "Padaria Exemplo",
    sistema: "PARCSN" as const,
    numeroParcelamento: 3,
    mes: "2026-12",
    valor: 1234.5,
  };

  it("em dia", () => {
    const m = mensagemGuia({ ...base, atrasadas: [] });
    assert.match(m, /^Olá, Padaria Exemplo! 👋/);
    assert.match(m, /parcela de \*dez\/2026\* do seu parcelamento do Simples Nacional \(nº 3\)/);
    assert.match(m, /Valor: \*R\$ 1\.234,50\*/);
    assert.match(m, /Vencimento: \*31\/12\/2026\*/);
    assert.match(m, /estão em dia/);
    assert.doesNotMatch(m, /rescis/i);
    assert.match(m, /BMN Contabilidade Estratégica$/);
  });

  it("com atrasos, em ordem e sem falar de rescisão", () => {
    const m = mensagemGuia({ ...base, sistema: "PARCMEI", atrasadas: ["2026-10", "2026-09"] });
    assert.match(m, /parcelamento do MEI/);
    assert.match(m, /\*2 parcela\(s\) em atraso\*: set\/2026 e out\/2026\./);
    assert.doesNotMatch(m, /estão em dia/);
    assert.doesNotMatch(m, /rescis/i);
  });
});

describe("dia do envio configurável (ENVIO_GUIAS_DIA)", () => {
  it("lê de 1 a 28; vazio = 10; inválido = null", async () => {
    const { lerDiaEnvioGuias } = await import("../src/envio-guia.ts");
    assert.equal(lerDiaEnvioGuias(undefined), 10);
    assert.equal(lerDiaEnvioGuias(""), 10);
    assert.equal(lerDiaEnvioGuias(" 5 "), 5);
    assert.equal(lerDiaEnvioGuias("28"), 28);
    for (const ruim of ["0", "29", "31", "abc", "7.5", "-3"]) {
      assert.equal(lerDiaEnvioGuias(ruim), null, ruim);
    }
  });

  it("outro dia também vai para o próximo dia útil", async () => {
    const { diaEnvioGuias } = await import("../src/envio-guia.ts");
    assert.equal(diaEnvioGuias("2026-12", 5), "2026-12-07"); // sábado 5 → segunda 7
    assert.equal(diaEnvioGuias("2026-12", 15), "2026-12-15"); // terça
  });
});
