import type { Db } from "@zen/db";
import type { ClienteCnd, ClienteIntegra, Cofre } from "@zen/dfe-client";
import Fastify from "fastify";
import { rotasAutenticacao } from "./routes/autenticacao.ts";
import { rotasCertificados } from "./routes/certificados.ts";
import { rotasClientes } from "./routes/clientes.ts";
import { rotasCnd } from "./routes/cnd.ts";
import { rotasDctfweb } from "./routes/dctfweb.ts";
import { rotasFgts } from "./routes/fgts.ts";
import { rotasMei } from "./routes/mei.ts";
import { rotasNfse } from "./routes/nfse.ts";
import { rotasNotas } from "./routes/notas.ts";
import { rotasParcelamentos } from "./routes/parcelamentos.ts";
import { rotasPgfn } from "./routes/pgfn.ts";
import { rotasSimples } from "./routes/simples.ts";
import { rotasTarefas } from "./routes/tarefas.ts";
import { rotasUsuarios } from "./routes/usuarios.ts";
import { rotasVisaoGeral } from "./routes/visao-geral.ts";
import type { ValidarSessao } from "./services/autenticacao.ts";
import type { FilaEnvio, FilaFgts, FilaPgfn, FilaSync } from "./services/fila.ts";
import type { FonteCnpj } from "./services/receita-cnpj.ts";

/**
 * Monta o servidor sem abrir a porta (os testes usam app.inject).
 * `sessao`: com ele, toda rota (menos /saude e /auth/entrar) exige login (Bearer token).
 * O index.ts sempre passa; só os testes montam o servidor sem login.
 * `integra` é opcional: sem ele, só as rotas que emitem guia ficam indisponíveis.
 * `fonteCnpj` é opcional: sem ela, a consulta de CNPJ responde 503.
 * `fila` é opcional: sem ela, o cadastro não dispara a sincronização com o Zen.
 * `cofre` é opcional: sem ele (INFISICAL_*), o upload de certificados responde 503.
 */
export function criarServidor(
  db: Db,
  opcoes: {
    log?: boolean;
    integra?: ClienteIntegra;
    fonteCnpj?: FonteCnpj;
    fila?: FilaSync;
    filaFgts?: FilaFgts;
    filaPgfn?: FilaPgfn;
    /** Envio pelo worker de guia gerada no painel ("Mandar pro cliente"). */
    filaEnvio?: FilaEnvio;
    sessao?: ValidarSessao;
    cofre?: Cofre;
    /** Consulta CND do SERPRO (certidão federal). Sem ela, "Consultar agora" responde 503. */
    cnd?: ClienteCnd;
  } = {},
) {
  const app = Fastify({
    // Só método, rota e status no log; nada de corpo (dados de clientes).
    logger: opcoes.log ? { level: "info" } : false,
  });

  // Primeiro: o gancho de login vale para todas as rotas registradas depois.
  rotasAutenticacao(app, db, opcoes.sessao);
  app.get("/saude", async () => ({ ok: true }));
  rotasNfse(app, db);
  rotasNotas(app, db);
  rotasParcelamentos(app, db, opcoes.integra);
  rotasSimples(app, db, opcoes.integra);
  rotasMei(app, db, opcoes.integra);
  rotasDctfweb(app, db, opcoes.integra, opcoes.filaEnvio);
  rotasFgts(app, db, opcoes.filaFgts);
  rotasPgfn(app, db, opcoes.filaPgfn);
  rotasUsuarios(app, db);
  rotasTarefas(app, db);
  rotasClientes(app, db, opcoes.fonteCnpj, opcoes.fila);
  rotasCertificados(app, db, opcoes.cofre);
  rotasCnd(app, db, opcoes.cnd);
  rotasVisaoGeral(app, db);

  return app;
}
