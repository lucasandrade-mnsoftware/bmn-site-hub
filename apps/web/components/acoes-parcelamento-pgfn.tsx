"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { botao, botaoContorno, campo, mesAtual, mesBr, postar } from "./parcelamentos-pgfn";
import { TelaSispar } from "./tela-sispar";

/** Gerar a guia de um mês e desativar o parcelamento (no detalhe). */
export function AcoesParcelamentoPgfn({
  id,
  descricao,
  ativo,
  emAndamento,
  emissaoAberta,
  telaUrl,
  rodando,
}: {
  id: number;
  descricao: string;
  ativo: boolean;
  emAndamento: boolean;
  /** Id do pedido na fila ou aberto (para cancelar). */
  emissaoAberta: number | null;
  /** noVNC da tela do robô; null = robô local. */
  telaUrl: string | null;
  /** O robô está com a janela aberta (esperando o captcha). */
  rodando: boolean;
}) {
  const router = useRouter();
  const [competencia, setCompetencia] = useState(mesAtual);
  const [pendentes, setPendentes] = useState(false);
  const [enviar, setEnviar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  // Enquanto há pedido na fila ou aberto, atualiza para o botão da tela aparecer.
  useEffect(() => {
    if (!emAndamento) return;
    const t = setInterval(() => router.refresh(), 5_000);
    return () => clearInterval(t);
  }, [emAndamento, router]);

  async function gerar() {
    setOcupado(true);
    const erro = await postar(`pgfn/parcelamentos/${id}/emitir`, {
      competencia,
      pendentes,
      enviar,
    });
    setOcupado(false);
    setMsg(
      erro
        ? { ok: false, texto: erro }
        : {
            ok: true,
            texto: `Guia de ${mesBr(competencia)} na fila${enviar ? "" : " (sem envio ao cliente)"}: a janela do SISPAR abre na tela.`,
          },
    );
    if (!erro) router.refresh();
  }

  async function cancelarPedido() {
    if (!emissaoAberta || !confirm("Cancelar o pedido de guia em andamento?")) return;
    setOcupado(true);
    const erro = await postar(`pgfn/emissoes/${emissaoAberta}/cancelar`);
    setOcupado(false);
    setMsg(erro ? { ok: false, texto: erro } : { ok: true, texto: "Pedido cancelado." });
    if (!erro) router.refresh();
  }

  async function desativar() {
    if (!confirm(`Desativar ${descricao}? Ele sai da lista e do "Gerar e enviar guias".`)) return;
    setOcupado(true);
    const erro = await postar(`pgfn/parcelamentos/${id}/desativar`);
    setOcupado(false);
    if (erro) return setMsg({ ok: false, texto: erro });
    router.push("/parcelamentos/pgfn");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="month"
          className={campo}
          value={competencia}
          onChange={(e) => setCompetencia(e.target.value)}
          aria-label="Mês da guia"
        />
        <select
          className={campo}
          value={pendentes ? "todas" : "mes"}
          onChange={(e) => setPendentes(e.target.value === "todas")}
          aria-label="Quais guias"
        >
          <option value="mes">Só a guia do mês</option>
          <option value="todas">Mês + pendentes</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-tinta">
          <input
            type="checkbox"
            className="size-4 accent-turquesa"
            checked={enviar}
            onChange={(e) => setEnviar(e.target.checked)}
          />
          Mandar pro cliente
        </label>
        <button
          type="button"
          className={botao}
          onClick={gerar}
          disabled={ocupado || emAndamento || !ativo || !competencia}
        >
          {emAndamento ? "Guia em andamento…" : pendentes ? "Gerar guias" : "Gerar guia do mês"}
        </button>
        {rodando && telaUrl && <TelaSispar url={telaUrl} />}
        {emAndamento && (
          <button
            type="button"
            className={`${botaoContorno} text-critico`}
            onClick={cancelarPedido}
            disabled={ocupado}
          >
            Cancelar pedido
          </button>
        )}
        {ativo && (
          <button
            type="button"
            className={`${botaoContorno} hover:text-critico`}
            onClick={desativar}
            disabled={ocupado}
          >
            Desativar parcelamento
          </button>
        )}
      </div>
      {msg && (
        <p role="status" className={`text-xs ${msg.ok ? "text-ok" : "text-critico"}`}>
          {msg.texto}
        </p>
      )}
    </div>
  );
}
