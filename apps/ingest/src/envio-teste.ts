/**
 * Teste do canal de WhatsApp, SEM consultar o Integra (não custa nada): manda para o seu
 * número (ENVIO_NUMERO_ENSAIO) um PDF de exemplo com os dois modelos de mensagem aprovados
 * (em dia e em atraso). Sempre para o número de teste, mesmo com ENVIO_GUIAS_MODO=real.
 *
 *   pnpm --filter @zen/ingest envio:teste
 */
import { mensagemGuia, numeroWhatsapp } from "@zen/shared";
import { avisoModo, configurarCanal } from "./config-envio.ts";

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

/** PDF mínimo de uma página escrito "TESTE - guia de exemplo" (sem valor nenhum). */
function pdfDeExemplo(): Buffer {
  const texto = "BT /F1 24 Tf 72 720 Td (TESTE - guia de exemplo, sem valor) Tj ET";
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${texto.length} >>\nstream\n${texto}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const posicoes: number[] = [];
  objetos.forEach((o, i) => {
    posicoes.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const p of posicoes) pdf += `${String(p).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

const canal = configurarCanal(process.env);
if (!canal.ok) sair(`Canal desligado: ${canal.motivo}.`);
const numero = numeroWhatsapp(
  process.env.ENVIO_NUMERO_ENSAIO ?? process.env.EVOLUTION_NUMERO_ENSAIO,
);
if (!numero) sair("Defina ENVIO_NUMERO_ENSAIO no .env (seu WhatsApp com DDD).");

console.log(avisoModo("teste", canal.canal, numero));
const exemplo = {
  clienteNome: "Cliente de Teste",
  sistema: "PARCSN" as const,
  numeroParcelamento: 1,
  mes: "2026-12",
  valor: 123.45,
};
const mensagens = [
  mensagemGuia({ ...exemplo, atrasadas: [] }),
  mensagemGuia({ ...exemplo, atrasadas: ["2026-09", "2026-10"] }),
];
for (const [i, legenda] of mensagens.entries()) {
  try {
    await canal.envio.enviarPdf({
      numero,
      pdf: pdfDeExemplo(),
      nomeArquivo: `guia-teste-${i + 1}.pdf`,
      legenda: `🧪 *TESTE do painel BMN* — mensagem ${i + 1} de 2\n\n${legenda}`,
    });
    console.log(`Mensagem ${i + 1} de 2 enviada (${i === 0 ? "em dia" : "com atraso"}).`);
  } catch (e) {
    sair(`Mensagem ${i + 1} falhou: ${(e as Error).message}`);
  }
  if (i === 0) await new Promise((ok) => setTimeout(ok, 5_000));
}
