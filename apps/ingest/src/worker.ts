/**
 * Worker do ingest: fica rodando e consome as filas do pg-boss (no próprio Postgres).
 * - "sync-cliente": a API publica quando um cliente é cadastrado (ou no botão "Sincronizar
 *   com o Zen"); aqui, com o token do Zen, trazemos cadastro e notas e, pelo Integra
 *   Contador, o Simples e os parcelamentos (conforme o regime; cobrado).
 * - "agenda-envio-guias": roda todo dia às 8h (Recife). No dia 10 (ou no próximo dia
 *   útil) enfileira um "envio-guia" por parcelamento ativo; cada um emite a guia no Integra
 *   e manda pelo WhatsApp (Evolution API), com pausa entre mensagens.
 *
 *   pnpm --filter @zen/ingest worker          # sobe junto no `pnpm dev` da raiz
 *
 * Usa ZEN_URL, ZEN_TOKEN e DATABASE_URL do .env; para o envio, INTEGRA_*, EVOLUTION_* e
 * ENVIO_GUIAS_MODO (sem "real", tudo vai para EVOLUTION_NUMERO_ENSAIO). No console, só contagens e CNPJ mascarado.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clientesCndARenovar, createDb, fgtsEmissoes } from "@zen/db";
import { configCnd, configCofre, criarCnd, criarCofreInfisical } from "@zen/dfe-client";
import {
  DIA_ENVIO_GUIAS_PADRAO,
  diaEnvioGuias,
  FILA_AGENDA_ENVIO_GUIAS,
  FILA_ENVIO_GUIA,
  FILA_FGTS,
  FILA_PGFN_PARCELA,
  FILA_SYNC_CLIENTE,
  lerDiaEnvioGuias,
  type PedidoEnvioGuia,
  type PedidoFgts,
  type PedidoPgfnParcela,
  type PedidoSyncCliente,
} from "@zen/shared";
import { createZen } from "@zen/zen-client";
import { eq } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { chromium } from "playwright";
import { rotuloCnpj } from "./cadastro-zen.ts";
import { sincronizarCndCliente } from "./cnd-cliente.ts";
import {
  avisoModo,
  configurarCanal,
  configurarEnvio,
  configurarIntegra,
  configurarModo,
  pausaEntreEnvios,
} from "./config-envio.ts";
import { enviarGuia, pedidosDoMes } from "./envio-guias.ts";
import { emitirGuiasFgts } from "./fgts/emitir.ts";
import { processarPedidoFgts } from "./fgts/pedido.ts";
import { configJanelaPgfn, liberarPedidosPgfnPresos, processarPedidoPgfn } from "./pgfn/janela.ts";
import { sincronizarCliente } from "./sincronizar-cliente.ts";

const { ZEN_URL, ZEN_TOKEN, DATABASE_URL } = process.env;
if (!ZEN_URL || !ZEN_TOKEN || !DATABASE_URL) {
  console.error("Defina ZEN_URL, ZEN_TOKEN e DATABASE_URL no .env.");
  process.exit(1);
}

const hojeRecife = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife" }).format(new Date());

const { db, fechar } = createDb(DATABASE_URL);
const configZen = { url: ZEN_URL, token: ZEN_TOKEN };
const zen = createZen(configZen);

// Integra para a sincronização do cliente novo (Simples e parcelamentos). Sem ele, só Zen.
const integraSync = await configurarIntegra(process.env, db);
if (!integraSync.ok) {
  console.warn(`[fila] Simples e parcelamentos fora da sincronização: ${integraSync.motivo}.`);
}

// Consulta CND do SERPRO (certidão federal no cadastro). Sem CND_*, fica de fora.
const configDaCnd = configCnd(process.env);
const cnd = configDaCnd ? criarCnd(configDaCnd) : undefined;
if (!configDaCnd) {
  console.warn("[fila] Certidão federal fora da sincronização: faltam CND_CONSUMER_KEY/SECRET.");
} else if (configDaCnd.ambiente === "trial") {
  console.warn("[fila] Consulta CND em demonstração (CND_AMBIENTE=trial): só CNPJs de teste.");
}

const boss = new PgBoss(DATABASE_URL);
// Erros internos do pg-boss (conexão, manutenção): mensagem só, sem a URL do banco.
boss.on("error", (e) => console.error(`[fila] ${e.message}`));
await boss.start();
// "short": no máximo um pedido esperando por CNPJ (singletonKey); um segundo é descartado.
if (!(await boss.getQueue(FILA_SYNC_CLIENTE))) {
  await boss.createQueue(FILA_SYNC_CLIENTE, { policy: "short", retryLimit: 2, retryDelay: 60 });
}

// Um pedido por vez: o zen-client já respeita um intervalo mínimo entre requisições, e
// várias sincronizações em paralelo só disputariam esse limite.
await boss.work<PedidoSyncCliente>(FILA_SYNC_CLIENTE, { batchSize: 1 }, async (jobs) => {
  for (const job of jobs) {
    const rotulo = rotuloCnpj(job.data.cnpj);
    console.log(`[fila] ${rotulo}: sincronizando desde ${job.data.desde} (${job.data.origem}).`);
    const r = await sincronizarCliente(
      {
        db,
        zen,
        configZen,
        hoje: hojeRecife(),
        integra: integraSync.ok ? integraSync.integra : undefined,
        cnd,
      },
      job.data,
    );
    const n = r.notas;
    console.log(
      `[fila] ${rotulo}: pronto. Cadastro ${r.cadastro}; NF-e ${n.nfe}, NFC-e ${n.nfce}, ` +
        `CT-e ${n.cte}, NFS-e ${n.nfse}; ${r.falhasNotas} mês(es) com falha; ` +
        `Simples ${r.simples?.situacao}; MEI ${r.mei?.situacao} ` +
        `(${r.mei?.dividas ?? 0} dívida(s)); parcelamentos ${r.parcelamentos?.situacao}` +
        `${r.parcelamentos?.grupo ? ` ${r.parcelamentos.grupo}` : ""} ` +
        `(${r.parcelamentos?.ativos ?? 0} ativo(s)); DCTFWeb ${r.dctfweb?.situacao}` +
        `${r.dctfweb?.periodo ? ` ${r.dctfweb.periodo} ${r.dctfweb.declarada ? "declarada" : r.dctfweb.emAndamento ? "em andamento" : "sem recibo"}` : ""}` +
        `${r.cnd ? ` CND federal ${r.cnd.situacao}${r.cnd.validaAte ? ` até ${r.cnd.validaAte}` : ""};` : ""}` +
        `${r.dctfweb?.meses ? ` (${r.dctfweb.declarados ?? 0}/${r.dctfweb.meses} meses declarados)` : ""}.`,
    );
  }
});
console.log("[fila] Worker esperando pedidos de sincronização de clientes.");

// ----- Certidão federal: renova sozinha as que vencem nos próximos 15 dias (todo dia, 7h)
const FILA_RENOVA_CND = "renova-cnd";
const DIAS_ANTES_RENOVAR_CND = 15;
if (cnd) {
  if (!(await boss.getQueue(FILA_RENOVA_CND))) {
    await boss.createQueue(FILA_RENOVA_CND, { policy: "short", retryLimit: 1, retryDelay: 1800 });
  }
  await boss.schedule(FILA_RENOVA_CND, "0 7 * * *", null, { tz: "America/Recife" });
  await boss.work(FILA_RENOVA_CND, async () => {
    const limite = new Date(`${hojeRecife()}T12:00:00Z`);
    limite.setUTCDate(limite.getUTCDate() + DIAS_ANTES_RENOVAR_CND);
    const cnpjs = await clientesCndARenovar(db, limite.toISOString().slice(0, 10));
    for (const cnpj of cnpjs) {
      const r = await sincronizarCndCliente(db, cnd, cnpj);
      console.log(
        `[cnd] ${rotuloCnpj(cnpj)}: renovada (${r.situacao}${r.validaAte ? ` até ${r.validaAte}` : ""}).`,
      );
    }
    if (cnpjs.length > 0) console.log(`[cnd] ${cnpjs.length} certidão(ões) renovada(s).`);
  });
  console.log(
    `[cnd] Renovação da certidão federal ligada (7h, ${DIAS_ANTES_RENOVAR_CND} dias antes de vencer).`,
  );
}

// ----- FGTS Digital: robô no portal (Playwright + Chromium), um pedido por vez
const configDoCofreFgts = configCofre(process.env);
// Navegador: serviço próprio no Easypanel (imagem do Playwright, mesma versão, run-server),
// em PLAYWRIGHT_WS (ws://bmn-dashboard_navegador:3000/). Sem ela, abre o Chromium local.
const { PLAYWRIGHT_WS } = process.env;
const abrirNavegadorFgts = PLAYWRIGHT_WS ? () => chromium.connect(PLAYWRIGHT_WS) : undefined;
console.log(
  `[fgts] Navegador do robô: ${PLAYWRIGHT_WS ? "serviço remoto (PLAYWRIGHT_WS)" : "Chromium local"}.`,
);
if (!(await boss.getQueue(FILA_FGTS))) {
  await boss.createQueue(FILA_FGTS, { policy: "short", retryLimit: 0 });
}
await boss.work<PedidoFgts>(FILA_FGTS, { batchSize: 1 }, async (jobs) => {
  for (const job of jobs) {
    const rotulo = `${rotuloCnpj(job.data.cnpj)} ${job.data.competencia}`;
    if (!configDoCofreFgts) {
      await marcarEmissaoSemCofre(job.data.emissaoId);
      console.warn(`[fgts] ${rotulo}: sem INFISICAL_* (certificados), pedido marcado como falhou.`);
      continue;
    }
    console.log(`[fgts] ${rotulo}: emitindo guias.`);
    const linhas = await processarPedidoFgts(
      {
        db,
        cofre: criarCofreInfisical(configDoCofreFgts),
        evidencias: join(tmpdir(), "fgts-evidencias"),
        abrirNavegador: abrirNavegadorFgts,
        log: (m) => console.log(m),
      },
      job.data,
      emitirGuiasFgts,
    ).catch((e: unknown) => {
      console.error(`[fgts] ${rotulo}: falhou (${(e as Error).message.slice(0, 120)}).`);
      return null;
    });
    if (linhas) {
      console.log(`[fgts] ${rotulo}: pronto (${linhas.map((l) => l.status).join(", ")}).`);
    }
  }
});
console.log("[fgts] Worker esperando pedidos de emissão das guias do FGTS Digital.");

// ----- PGFN: janela visível do SISPAR (captcha resolvido por uma pessoa). Só no worker
// local (PGFN_ROBO_LOCAL=1): no servidor não há tela, e o pedido fica na fila até alguém abrir.
if (!(await boss.getQueue(FILA_PGFN_PARCELA))) {
  await boss.createQueue(FILA_PGFN_PARCELA, { retryLimit: 0 });
}
if (process.env.PGFN_ROBO_LOCAL === "1" || process.env.PGFN_TELA_WS) {
  const configPgfn = configJanelaPgfn(process.env);
  // WhatsApp das guias: modo teste (padrão) manda tudo para ENVIO_NUMERO_ENSAIO;
  // ENVIO_GUIAS_MODO=real manda ao "WhatsApp para envio" de cada cliente.
  const canalPgfn = configurarCanal(process.env);
  const modoPgfn = configurarModo(process.env);
  // Envio das guias da PGFN pelo WhatsApp: DESLIGADO por padrão; liga com PGFN_ENVIO=1.
  const envioPgfn =
    process.env.PGFN_ENVIO === "1" && canalPgfn.ok && modoPgfn.ok
      ? { canal: canalPgfn.envio, modo: modoPgfn.modo, numeroTeste: modoPgfn.numeroEnsaio }
      : undefined;
  console.log(
    envioPgfn
      ? `[pgfn] ${avisoModo(envioPgfn.modo, canalPgfn.ok ? canalPgfn.canal : "digisac", envioPgfn.numeroTeste)}`
      : `[pgfn] Guias da PGFN sem WhatsApp (${process.env.PGFN_ENVIO !== "1" ? "desligado; PGFN_ENVIO=1 liga" : !canalPgfn.ok ? canalPgfn.motivo : !modoPgfn.ok ? modoPgfn.motivo : ""}).`,
  );
  const presos = await liberarPedidosPgfnPresos(db);
  if (presos) console.log(`[pgfn] ${presos} pedido(s) presos em "rodando" marcados como falhos.`);
  await boss.work<PedidoPgfnParcela>(FILA_PGFN_PARCELA, { batchSize: 1 }, async (jobs) => {
    for (const job of jobs) {
      console.log(`[pgfn] Pedido ${job.data.emissaoId}: abrindo a janela do SISPAR.`);
      const r = await processarPedidoPgfn(db, configPgfn, job.data, envioPgfn);
      console.log(`[pgfn] Pedido ${job.data.emissaoId}: ${r}.`);
    }
  });
  console.log(`[pgfn] Janela da PGFN ligada; PDFs em ${configPgfn.pasta}.`);
} else {
  console.log(
    "[pgfn] Janela da PGFN desligada (defina PGFN_ROBO_LOCAL=1 no worker desta máquina).",
  );
}

async function marcarEmissaoSemCofre(id: number) {
  await db
    .update(fgtsEmissoes)
    .set({
      status: "falhou",
      erro: "Worker sem INFISICAL_*: não há como ler os certificados.",
      terminadoEm: new Date(),
    })
    .where(eq(fgtsEmissoes.id, id));
}

// ----- Envio mensal das guias de parcelamento
const envio = await configurarEnvio(process.env, db);
if (!envio.ok) {
  console.warn(`[envio] Envio de guias desligado: ${envio.motivo}.`);
} else {
  for (const fila of [FILA_AGENDA_ENVIO_GUIAS, FILA_ENVIO_GUIA]) {
    if (!(await boss.getQueue(fila))) {
      // Um envio esperando por parcelamento e mês; nova tentativa em 10 min se falhar.
      await boss.createQueue(fila, { policy: "short", retryLimit: 2, retryDelay: 600 });
    }
  }
  // Dia do envio: ENVIO_GUIAS_DIA (1 a 28); sem ela, dia 10. Inválido: avisa e usa o 10.
  const diaLido = lerDiaEnvioGuias(process.env.ENVIO_GUIAS_DIA);
  if (diaLido === null) {
    console.warn(
      `[envio] ENVIO_GUIAS_DIA inválido (use um número de 1 a 28): usando o dia ${DIA_ENVIO_GUIAS_PADRAO}.`,
    );
  }
  const diaEnvio = diaLido ?? DIA_ENVIO_GUIAS_PADRAO;

  // Todo dia às 8h; o próprio trabalho confere se hoje é o dia do envio.
  await boss.schedule(FILA_AGENDA_ENVIO_GUIAS, "0 8 * * *", null, { tz: "America/Recife" });

  await boss.work(FILA_AGENDA_ENVIO_GUIAS, async () => {
    const hoje = hojeRecife();
    const mes = hoje.slice(0, 7);
    if (hoje !== diaEnvioGuias(mes, diaEnvio)) return;
    const pedidos = await pedidosDoMes(db, mes);
    for (const p of pedidos) {
      await boss.send(FILA_ENVIO_GUIA, p, { singletonKey: `${p.cnpj}:${p.sistema}:${p.mes}` });
    }
    console.log(`[envio] ${pedidos.length} guia(s) de ${mes} na fila. ${envio.aviso}`);
  });

  // Uma mensagem por vez, com pausa aleatória depois de cada envio.
  await boss.work<PedidoEnvioGuia>(FILA_ENVIO_GUIA, { batchSize: 1 }, async (jobs) => {
    for (const job of jobs) {
      const rotulo = `${rotuloCnpj(job.data.cnpj)} ${job.data.sistema} ${job.data.mes}`;
      const r = await enviarGuia({ db, ...envio.deps }, job.data);
      console.log(`[envio] ${rotulo}: ${r}.`);
      if (r === "enviado") await pausaEntreEnvios();
    }
  });
  console.log(
    `[envio] Agenda das guias ligada (dia ${diaEnvio} ou próximo dia útil, 8h). ` +
      `Este mês: ${diaEnvioGuias(hojeRecife().slice(0, 7), diaEnvio).split("-").reverse().join("/")}.`,
  );
  console.log(`[envio] ${envio.aviso}`);
}

async function desligar() {
  await boss.stop({ graceful: true, timeout: 20_000 });
  if (envio.ok) envio.fechar();
  if (integraSync.ok) integraSync.fechar();
  await fechar();
  process.exit(0);
}
process.on("SIGINT", desligar);
process.on("SIGTERM", desligar);
