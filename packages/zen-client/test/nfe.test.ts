import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { nfeSchema } from "../src/schemas/qdrive/nfe.ts";

// Item de exemplo de "Consultar NF-e" na collection do Zen (dados de demonstração da Questor).
// Campos que o schema não declara (Code, Model, Events, Type) são descartados pelo zod.
const exemplo = {
  Id: "6200fc094f284c10749f8bc3",
  Key: "43211297103493000127550000000245851555955421",
  Code: "43211297103493000127550000000245851555955421",
  Model: null,
  DateEntry: "2022-05-02",
  CnjpClient: "97103493000127",
  Issuer: "EMPRESA DEMONSTRACAO QUESTOR",
  CnjpIssuer: "90996281000177",
  Recipient: "EMPRESA DEMONSTRACAO",
  CnpjRecipient: "97103493000127",
  Value: "395,2",
  DateEmission: "2022-01-03",
  Canceled: "False",
  File: "6200fc094f284c10749f8bc1",
  Events: "",
  Type: "1",
  Serie: "0",
  Manifestacao: "100",
  MovementType: "Entrada",
  Observations: null,
  NfeOperationTypeId: "5e282d6e0c22d02e32c6d248",
  NfeOperationTypeName: "Compra de Imobilizado",
  NfeNumber: 24585,
};

/** Nomes dos campos recusados, ou [] se o item passou. */
function camposRecusados(item: unknown): string[] {
  const r = nfeSchema.safeParse(item);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
}

describe("nfeSchema", () => {
  it("converte o exemplo da collection", () => {
    assert.deepEqual(nfeSchema.parse(exemplo), {
      id: "6200fc094f284c10749f8bc3",
      chave: "43211297103493000127550000000245851555955421",
      numero: 24585,
      serie: 0,
      cliente: "97103493000127",
      emitente: { nome: "EMPRESA DEMONSTRACAO QUESTOR", documento: "90996281000177" },
      destinatario: { nome: "EMPRESA DEMONSTRACAO", documento: "97103493000127" },
      valor: 395.2,
      dataEmissao: "2022-01-03",
      dataEntrada: "2022-05-02",
      cancelada: false,
      movimento: "entrada",
      manifestacao: "100",
      operacao: { id: "5e282d6e0c22d02e32c6d248", nome: "Compra de Imobilizado" },
      observacoes: null,
      arquivoId: "6200fc094f284c10749f8bc1",
    });
  });

  describe("movimento", () => {
    for (const tipo of ["Saída", "Saídas"]) {
      it(`"${tipo}" → "saida"`, () =>
        assert.equal(nfeSchema.parse({ ...exemplo, MovementType: tipo }).movimento, "saida"));
    }
    // Sem acento não está documentado: se aparecer, o probe precisa avisar.
    it('recusa "Saida" sem acento', () =>
      assert.deepEqual(camposRecusados({ ...exemplo, MovementType: "Saida" }), ["MovementType"]));
  });

  it("sem operação → operacao null", () => {
    const nota = nfeSchema.parse({
      ...exemplo,
      NfeOperationTypeId: null,
      NfeOperationTypeName: null,
    });
    assert.equal(nota.operacao, null);
  });

  it("nota ainda não lançada → dataEntrada null", () =>
    assert.equal(nfeSchema.parse({ ...exemplo, DateEntry: null }).dataEntrada, null));

  it("aceita destinatário pessoa física (CPF)", () =>
    assert.equal(
      nfeSchema.parse({ ...exemplo, CnpjRecipient: "111.444.777-35" }).destinatario.documento,
      "11144477735",
    ));

  // Série e número vêm da chave de acesso; Serie e NfeNumber são ignorados.
  it("série e número saem da chave, não de Serie/NfeNumber", () => {
    const nota = nfeSchema.parse({ ...exemplo, Serie: "9", NfeNumber: 1 });
    assert.deepEqual([nota.serie, nota.numero], [0, 24585]);
  });

  // Type é o tipo para o EMITENTE (tpNF); MovementType é o lado do cliente. Confirmado com nota real.
  it('ignora Type: Type "1" (saída do emitente) com MovementType "Entrada" → entrada', () =>
    assert.equal(nfeSchema.parse({ ...exemplo, Type: "1" }).movimento, "entrada"));

  // A doc avisa: cancelada sem o evento de cancelamento vem com File vazio.
  it('File "" → arquivoId null', () =>
    assert.equal(nfeSchema.parse({ ...exemplo, File: "", Canceled: "True" }).arquivoId, null));

  // Na prática o Zen manda null, não "" (visto no probe com nota real cancelada).
  it("cancelada sem evento: File null → arquivoId null, cancelada true", () => {
    const nota = nfeSchema.parse({ ...exemplo, File: null, Canceled: "True" });
    assert.deepEqual([nota.arquivoId, nota.cancelada], [null, true]);
  });

  // A documentação diz "Bool", o exemplo manda "False". Ficamos estritos até o probe confirmar.
  it("recusa Canceled como boolean de verdade", () =>
    assert.deepEqual(camposRecusados({ ...exemplo, Canceled: false }), ["Canceled"]));

  const invalidos: [string, Record<string, unknown>, string][] = [
    ["chave com 43 dígitos", { Key: exemplo.Key.slice(1) }, "Key"],
    ["CNPJ do emitente com DV errado", { CnjpIssuer: "90996281000178" }, "CnjpIssuer"],
    ["valor numérico em vez de texto", { Value: 395.2 }, "Value"],
    ["data de emissão em dd/mm/aaaa", { DateEmission: "03/01/2022" }, "DateEmission"],
    ["manifestação ausente (null)", { Manifestacao: null }, "Manifestacao"],
  ];
  for (const [motivo, troca, campo] of invalidos) {
    it(`recusa ${motivo}`, () =>
      assert.deepEqual(camposRecusados({ ...exemplo, ...troca }), [campo]));
  }

  it("recusa item sem campo obrigatório", () => {
    const { File: _, ...semArquivo } = exemplo;
    assert.deepEqual(camposRecusados(semArquivo), ["File"]);
  });
});
