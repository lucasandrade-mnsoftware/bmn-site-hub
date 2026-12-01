import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  competenciaGeraTarefa,
  prazoDaTarefa,
  SERVICOS_PADRAO,
  situacaoPrazo,
  somarMeses,
} from "../src/tarefas.ts";

const mensal = { recorrencia: "mensal" as const, mesesAposCompetencia: 1, diaPrazo: 20 };

describe("somarMeses", () => {
  it("vira o ano nos dois sentidos", () => {
    assert.equal(somarMeses("2026-11", 2), "2027-01");
    assert.equal(somarMeses("2026-01", -1), "2025-12");
    assert.equal(somarMeses("2026-05", 0), "2026-05");
  });

  it("recusa competência inválida", () => {
    assert.throws(() => somarMeses("2026-13", 1), /inválida/);
  });
});

describe("prazoDaTarefa", () => {
  it("dia 20 do mês seguinte, inclusive na virada do ano", () => {
    assert.equal(prazoDaTarefa(mensal, "2026-10"), "2026-11-20");
    assert.equal(prazoDaTarefa(mensal, "2026-12"), "2027-01-20");
  });

  it("dia maior que o mês cai no último dia", () => {
    const fimDoMes = { ...mensal, diaPrazo: 31 };
    assert.equal(prazoDaTarefa(fimDoMes, "2027-01"), "2027-02-28");
    assert.equal(prazoDaTarefa(fimDoMes, "2027-12"), "2028-01-31");
    assert.equal(prazoDaTarefa(fimDoMes, "2028-01"), "2028-02-29");
  });

  it("anual: DEFIS de 2026 vence em 31/03/2027", () => {
    const defis = SERVICOS_PADRAO.find((s) => s.codigo === "DEFIS");
    assert.ok(defis);
    assert.equal(prazoDaTarefa(defis, "2026-12"), "2027-03-31");
  });
});

describe("competenciaGeraTarefa", () => {
  it("mensal sempre; trimestral no fim do trimestre; anual no mês configurado", () => {
    assert.equal(competenciaGeraTarefa(mensal, "2026-02"), true);
    const tri = { ...mensal, recorrencia: "trimestral" as const };
    assert.deepEqual(
      ["2026-02", "2026-03", "2026-06", "2026-07", "2026-12"].map((c) =>
        competenciaGeraTarefa(tri, c),
      ),
      [false, true, true, false, true],
    );
    const anual = { ...mensal, recorrencia: "anual" as const };
    assert.equal(competenciaGeraTarefa(anual, "2026-12"), true);
    assert.equal(competenciaGeraTarefa(anual, "2026-11"), false);
    assert.equal(competenciaGeraTarefa({ ...anual, mesCompetenciaAnual: 6 }, "2026-06"), true);
  });
});

describe("situacaoPrazo", () => {
  const HOJE = "2026-11-24";
  const t = (prazo: string, status: "pendente" | "concluida" | "dispensada" = "pendente") => ({
    prazo,
    status,
  });

  it("concluída e dispensada valem mais que o prazo", () => {
    assert.equal(situacaoPrazo(t("2026-11-01", "concluida"), HOJE), "concluida");
    assert.equal(situacaoPrazo(t("2026-11-01", "dispensada"), HOJE), "dispensada");
  });

  it("atrasada, vence hoje, próxima (até 3 dias) e no prazo", () => {
    assert.equal(situacaoPrazo(t("2026-11-23"), HOJE), "atrasada");
    assert.equal(situacaoPrazo(t("2026-11-24"), HOJE), "vence-hoje");
    assert.equal(situacaoPrazo(t("2026-11-27"), HOJE), "proxima");
    assert.equal(situacaoPrazo(t("2026-11-28"), HOJE), "no-prazo");
  });
});

describe("SERVICOS_PADRAO", () => {
  it("códigos únicos e prazos válidos", () => {
    const codigos = SERVICOS_PADRAO.map((s) => s.codigo);
    assert.equal(new Set(codigos).size, codigos.length);
    for (const s of SERVICOS_PADRAO) {
      assert.ok(s.diaPrazo >= 1 && s.diaPrazo <= 31, s.codigo);
      assert.match(prazoDaTarefa(s, "2026-12"), /^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
