/**
 * Medidor da receita do ano contra o sublimite (R$ 3,6 mi, ICMS/ISS) e o limite do Simples
 * (R$ 4,8 mi). A escala vai até o limite; o preenchimento carrega a gravidade (turquesa,
 * âmbar a partir de 80% do sublimite, vermelho acima dele) e a trilha é um tom claro.
 * O texto embaixo diz o mesmo em palavras (nunca só a cor).
 */
import { LIMITE_SIMPLES, SUBLIMITE_SIMPLES } from "@zen/shared";

import { reais, reaisCompacto } from "@/lib/formatar";
import { IconeAlerta, IconeOk, IconeProibido } from "./icones";

const CX = 100;
const CY = 100;
const RAIO = 78;

/** Ponto do arco para a fração f (0 = esquerda, 1 = direita). */
function ponto(f: number, raio = RAIO): [number, number] {
  const ang = Math.PI * (1 - f);
  return [CX + raio * Math.cos(ang), CY - raio * Math.sin(ang)];
}

const ARCO = `M ${ponto(0).join(" ")} A ${RAIO} ${RAIO} 0 0 1 ${ponto(1).join(" ")}`;

export function MedidorSublimite({ valor, ano }: { valor: number; ano: number }) {
  const fracao = Math.min(1, Math.max(0, valor / LIMITE_SIMPLES));
  const fracaoSub = SUBLIMITE_SIMPLES / LIMITE_SIMPLES;
  const gravidade =
    valor >= SUBLIMITE_SIMPLES ? "critico" : valor >= 0.8 * SUBLIMITE_SIMPLES ? "alerta" : "ok";
  const cor = { ok: "#139a9e", alerta: "#f29a1f", critico: "#b42318" }[gravidade];
  const [tx1, ty1] = ponto(fracaoSub, RAIO - 13);
  const [tx2, ty2] = ponto(fracaoSub, RAIO + 13);
  const [lx, ly] = ponto(fracaoSub, RAIO + 24);

  const aviso =
    valor >= LIMITE_SIMPLES
      ? {
          icone: <IconeProibido className="size-5 text-critico" />,
          fundo: "bg-critico-suave",
          texto: `Acima do limite de ${reais(LIMITE_SIMPLES)} do Simples Nacional.`,
        }
      : valor >= SUBLIMITE_SIMPLES
        ? {
            icone: <IconeAlerta className="size-5 text-critico" />,
            fundo: "bg-critico-suave",
            texto: `Acima do sublimite: ICMS e ISS passam a ser recolhidos fora do DAS. Faltam ${reais(LIMITE_SIMPLES - valor)} para o limite do Simples.`,
          }
        : {
            icone:
              gravidade === "alerta" ? (
                <IconeAlerta className="size-5 text-alerta-texto" />
              ) : (
                <IconeOk className="size-5 text-ok" />
              ),
            fundo: gravidade === "alerta" ? "bg-alerta-suave" : "bg-papel",
            texto: `Faltam ${reais(SUBLIMITE_SIMPLES - valor)} para o sublimite de ${reaisCompacto(SUBLIMITE_SIMPLES)}.`,
          };

  return (
    <div>
      <svg
        viewBox="0 0 200 124"
        className="mx-auto w-full max-w-sm"
        role="img"
        aria-label={`Faturamento de ${ano} pelas notas: ${reais(valor)}, ${Math.round((valor / SUBLIMITE_SIMPLES) * 100)}% do sublimite`}
      >
        <path d={ARCO} fill="none" stroke="#eef1f5" strokeWidth="16" strokeLinecap="round" />
        {fracao > 0 && (
          <path
            d={ARCO}
            fill="none"
            stroke={cor}
            strokeWidth="16"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${fracao * 100} 100`}
          />
        )}
        {/* Marca do sublimite */}
        <line x1={tx1} y1={ty1} x2={tx2} y2={ty2} stroke="#1b2333" strokeWidth="1.5" />
        <text x={lx} y={ly} textAnchor="middle" className="fill-suave text-[7px]">
          3,6 mi
        </text>
        <text x={CX} y={CY - 16} textAnchor="middle" className="fill-tinta text-[15px] font-bold">
          {reaisCompacto(valor)}
        </text>
        <text x={CX} y={CY - 2} textAnchor="middle" className="fill-suave text-[7px]">
          faturamento de {ano} pelas notas
        </text>
        <text x={ponto(0)[0]} y={CY + 16} textAnchor="middle" className="fill-apagado text-[7px]">
          0
        </text>
        <text x={ponto(1)[0]} y={CY + 16} textAnchor="middle" className="fill-apagado text-[7px]">
          4,8 mi
        </text>
      </svg>

      <div className={`mt-4 flex items-start gap-3 rounded-xl p-3 ${aviso.fundo}`}>
        <span className="mt-0.5 shrink-0">{aviso.icone}</span>
        <p className="text-sm text-tinta">{aviso.texto}</p>
      </div>
      <p className="mt-2 text-xs text-apagado">
        Estimativa pela soma das notas de saída do ano no Zen. A RBA oficial é a do PGDAS-D; empresa
        em início de atividade tem limite proporcional.
      </p>
    </div>
  );
}
