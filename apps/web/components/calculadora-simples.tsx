"use client";

import { ATIVIDADES_SIMPLES, receitasPorMercado } from "@zen/shared";
import { useId, useState } from "react";

import { documento, mesLongo, reais } from "@/lib/formatar";
import type { CalculoSimples, PedidoCalculoSimples, RespostaErroIntegra } from "@/lib/tipos";

type LinhaAtividade = { chave: number; idAtividade: number; valor: string };
type LinhaEstabelecimento = { chave: number; cnpj: string; atividades: LinhaAtividade[] };

type Estado =
  | { tipo: "inicial" }
  | { tipo: "calculando" }
  | { tipo: "pronto"; resultado: CalculoSimples }
  | { tipo: "erro"; mensagem: string };

/** "1.234,56" ou "1234.56" → 1234.56; vazio → 0; inválido → NaN. */
function lerValor(texto: string): number {
  const t = texto.trim();
  if (t === "") return 0;
  const normal = t.includes(",") ? t.replaceAll(".", "").replace(",", ".") : t;
  return /^\d+(\.\d{1,2})?$/.test(normal) ? Number(normal) : Number.NaN;
}

/** Os 12 meses antes do período (AAAA-MM), do mais antigo ao mais recente. */
function dozeMesesAntes(periodo: string): string[] {
  const base = Number(periodo.slice(0, 4)) * 12 + Number(periodo.slice(5, 7)) - 1;
  return Array.from({ length: 12 }, (_, i) => {
    const n = base - 12 + i;
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
  });
}

const campo =
  "rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";

let proximaChave = 1;

/**
 * Simulação do PGDAS-D: informa a receita do mês por atividade e devolve o valor devido
 * por tributo. Regime de competência; isenções, reduções e valores fixos não estão aqui.
 * A declaração NÃO é transmitida (o sistema só envia indicadorTransmissao=false).
 */
export function CalculadoraSimples({ cnpj, mesSugerido }: { cnpj: string; mesSugerido: string }) {
  const id = useId();
  const [periodo, setPeriodo] = useState(mesSugerido);
  const [tipo, setTipo] = useState<"original" | "retificadora">("original");
  const [estabelecimentos, setEstabelecimentos] = useState<LinhaEstabelecimento[]>([
    { chave: 0, cnpj, atividades: [{ chave: 0, idAtividade: 1, valor: "" }] },
  ]);
  const [comFolha, setComFolha] = useState(false);
  const [folha, setFolha] = useState<Record<string, string>>({});
  const [estado, setEstado] = useState<Estado>({ tipo: "inicial" });

  const mesesFolha = /^\d{4}-\d{2}$/.test(periodo) ? dozeMesesAntes(periodo) : [];

  const todas = estabelecimentos.flatMap((e) =>
    e.atividades.map((a) => ({ idAtividade: a.idAtividade, valor: lerValor(a.valor) })),
  );
  const invalido = todas.some((a) => Number.isNaN(a.valor));
  const receitas = invalido ? null : receitasPorMercado(todas);

  function mudarEstab(chave: number, f: (e: LinhaEstabelecimento) => LinhaEstabelecimento) {
    setEstabelecimentos((lista) => lista.map((e) => (e.chave === chave ? f(e) : e)));
  }

  async function calcular() {
    if (invalido) {
      setEstado({ tipo: "erro", mensagem: "Há valor inválido. Use o formato 1.234,56." });
      return;
    }
    const pedido: PedidoCalculoSimples = {
      periodo,
      tipoDeclaracao: tipo,
      estabelecimentos: estabelecimentos.map((e) => ({
        cnpj: e.cnpj,
        atividades: e.atividades
          .map((a) => ({ idAtividade: a.idAtividade, valor: lerValor(a.valor) }))
          .filter((a) => a.valor > 0),
      })),
      ...(comFolha
        ? {
            folhasSalario: mesesFolha.map((m) => ({ periodo: m, valor: lerValor(folha[m] ?? "") })),
          }
        : {}),
    };
    if (pedido.folhasSalario?.some((f) => Number.isNaN(f.valor))) {
      setEstado({ tipo: "erro", mensagem: "Há valor de folha inválido. Use o formato 1.234,56." });
      return;
    }

    setEstado({ tipo: "calculando" });
    try {
      const r = await fetch(`/simples/${encodeURIComponent(cnpj)}/calcular`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pedido),
      });
      if (!r.ok) {
        const corpo = (await r.json().catch(() => null)) as RespostaErroIntegra | null;
        setEstado({ tipo: "erro", mensagem: corpo?.erro ?? `Falha na API (HTTP ${r.status}).` });
        return;
      }
      setEstado({ tipo: "pronto", resultado: (await r.json()) as CalculoSimples });
    } catch {
      setEstado({ tipo: "erro", mensagem: "Sem conexão com o painel." });
    }
  }

  return (
    <div className="space-y-5">
      <p className="rounded-xl border border-dashed border-turquesa/50 bg-turquesa-suave/60 px-4 py-2.5 text-sm text-oceano">
        <strong className="font-semibold">Só simulação.</strong> O cálculo é feito pela Receita, mas
        a declaração <strong className="font-semibold">não é transmitida</strong>. Cada cálculo é
        uma consulta cobrada no Integra Contador.
      </p>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-col gap-1 text-xs font-medium text-suave" htmlFor={`${id}-pa`}>
          Mês (período de apuração)
          <input
            id={`${id}-pa`}
            type="month"
            value={periodo}
            onChange={(e) => setPeriodo(e.target.value)}
            className={campo}
          />
        </label>
        <label
          className="flex flex-col gap-1 text-xs font-medium text-suave"
          htmlFor={`${id}-tipo`}
        >
          Declaração
          <select
            id={`${id}-tipo`}
            value={tipo}
            onChange={(e) => setTipo(e.target.value as "original" | "retificadora")}
            className={campo}
          >
            <option value="original">Original</option>
            <option value="retificadora">Retificadora</option>
          </select>
        </label>
      </div>

      {estabelecimentos.map((e, i) => (
        <fieldset key={e.chave} className="rounded-xl border border-linha p-4">
          <legend className="px-1 text-sm font-semibold text-tinta">
            {i === 0 ? "Estabelecimento" : `Filial ${i}`}
          </legend>
          {i === 0 ? (
            <p className="mb-3 text-xs text-suave tabular-nums">{documento(e.cnpj)}</p>
          ) : (
            <div className="mb-3 flex items-center gap-2">
              <input
                aria-label={`CNPJ da filial ${i}`}
                placeholder="CNPJ da filial (mesma raiz)"
                value={e.cnpj}
                onChange={(ev) => mudarEstab(e.chave, (x) => ({ ...x, cnpj: ev.target.value }))}
                className={`${campo} w-56 tabular-nums`}
              />
              <button
                type="button"
                onClick={() => setEstabelecimentos((l) => l.filter((x) => x.chave !== e.chave))}
                className="text-xs font-medium text-critico hover:underline"
              >
                Remover filial
              </button>
            </div>
          )}

          <ul className="space-y-2">
            {e.atividades.map((a) => (
              <li key={a.chave} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  aria-label="Atividade"
                  value={a.idAtividade}
                  onChange={(ev) =>
                    mudarEstab(e.chave, (x) => ({
                      ...x,
                      atividades: x.atividades.map((y) =>
                        y.chave === a.chave ? { ...y, idAtividade: Number(ev.target.value) } : y,
                      ),
                    }))
                  }
                  className={`${campo} min-w-0 flex-1`}
                >
                  {ATIVIDADES_SIMPLES.map((g) => (
                    <optgroup key={g.grupo} label={g.grupo}>
                      {g.atividades.map((at) => (
                        <option key={at.id} value={at.id}>
                          {at.id}. {at.descricao}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <input
                  aria-label="Receita da atividade no mês (R$)"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={a.valor}
                  onChange={(ev) =>
                    mudarEstab(e.chave, (x) => ({
                      ...x,
                      atividades: x.atividades.map((y) =>
                        y.chave === a.chave ? { ...y, valor: ev.target.value } : y,
                      ),
                    }))
                  }
                  className={`${campo} w-40 text-right tabular-nums ${
                    Number.isNaN(lerValor(a.valor)) ? "border-critico" : ""
                  }`}
                />
                {e.atividades.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remover atividade"
                    onClick={() =>
                      mudarEstab(e.chave, (x) => ({
                        ...x,
                        atividades: x.atividades.filter((y) => y.chave !== a.chave),
                      }))
                    }
                    className="text-xs font-medium text-suave hover:text-critico"
                  >
                    Remover
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() =>
              mudarEstab(e.chave, (x) => ({
                ...x,
                atividades: [...x.atividades, { chave: proximaChave++, idAtividade: 1, valor: "" }],
              }))
            }
            className="mt-3 text-xs font-medium text-turquesa hover:underline"
          >
            + Atividade
          </button>
        </fieldset>
      ))}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() =>
            setEstabelecimentos((l) => [
              ...l,
              {
                chave: proximaChave++,
                cnpj: "",
                atividades: [{ chave: proximaChave++, idAtividade: 1, valor: "" }],
              },
            ])
          }
          className="text-xs font-medium text-turquesa hover:underline"
        >
          + Filial
        </button>
        <label className="flex items-center gap-2 text-xs font-medium text-suave">
          <input
            type="checkbox"
            checked={comFolha}
            onChange={(e) => setComFolha(e.target.checked)}
          />
          Informar folha de salários (fator “r”; obrigatória a partir de nov/2026)
        </label>
      </div>

      {comFolha && mesesFolha.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {mesesFolha.map((m) => (
            <label key={m} className="flex flex-col gap-1 text-xs text-suave">
              {mesLongo(m)}
              <input
                inputMode="decimal"
                placeholder="0,00"
                value={folha[m] ?? ""}
                onChange={(ev) => setFolha((f) => ({ ...f, [m]: ev.target.value }))}
                className={`${campo} text-right tabular-nums`}
              />
            </label>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-linha pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-suave">
          Receita do mês:{" "}
          {receitas ? (
            <strong className="font-semibold text-tinta tabular-nums">
              {reais(receitas.interna + receitas.externa)}
            </strong>
          ) : (
            "—"
          )}
          {receitas && receitas.externa > 0 && (
            <span className="tabular-nums"> (exterior {reais(receitas.externa)})</span>
          )}
        </p>
        <button
          type="button"
          onClick={calcular}
          disabled={estado.tipo === "calculando" || !/^\d{4}-\d{2}$/.test(periodo)}
          className="rounded-full bg-turquesa px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
        >
          {estado.tipo === "calculando" ? "Calculando…" : "Calcular (não transmite)"}
        </button>
      </div>

      {estado.tipo === "erro" && (
        <p role="alert" className="rounded-xl bg-critico-suave px-4 py-3 text-sm text-critico">
          {estado.mensagem}
        </p>
      )}

      {estado.tipo === "pronto" && (
        <section aria-live="polite" className="rounded-xl bg-papel p-4">
          <h3 className="mb-3 text-sm font-semibold text-tinta">
            Devido em {mesLongo(estado.resultado.periodo)}
          </h3>
          {estado.resultado.avisos.length > 0 && (
            <ul className="mb-3 space-y-1 text-xs text-alerta-texto">
              {estado.resultado.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          {estado.resultado.valores.length === 0 ? (
            <p className="text-sm text-suave">Nenhum valor devido.</p>
          ) : (
            <table className="w-full max-w-md text-sm tabular-nums">
              <tbody className="divide-y divide-grade">
                {estado.resultado.valores.map((v) => (
                  <tr key={v.codigoTributo}>
                    <th scope="row" className="py-1.5 text-left font-normal text-suave">
                      {v.tributo}
                    </th>
                    <td className="py-1.5 text-right text-tinta">{reais(v.valor)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-linha">
                  <th scope="row" className="pt-2 text-left font-semibold text-tinta">
                    Total
                  </th>
                  <td className="pt-2 text-right font-semibold text-tinta">
                    {reais(estado.resultado.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </section>
      )}
    </div>
  );
}
