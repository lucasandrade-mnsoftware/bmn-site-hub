import type { Db } from "@zen/db";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  entrar,
  limitadorDeTentativas,
  sair,
  type UsuarioLogado,
  type ValidarSessao,
} from "../services/autenticacao.ts";

declare module "fastify" {
  interface FastifyRequest {
    usuario?: UsuarioLogado;
  }
}

/** Rotas abertas (sem sessão). Todo o resto exige `Authorization: Bearer <token>`. */
const ABERTAS = new Set(["/saude", "/auth/entrar"]);

/** Token do cabeçalho Authorization, se houver. */
export function tokenDe(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  return h?.startsWith("Bearer ") ? h.slice(7).trim() || null : null;
}

/**
 * Login do painel. O web guarda o token num cookie httpOnly e repassa à API em cada
 * pedido. Sem `validar` (testes), as rotas ficam abertas como antes.
 */
export function rotasAutenticacao(app: FastifyInstance, db: Db, validar?: ValidarSessao) {
  if (validar) {
    app.addHook("onRequest", async (req, res) => {
      const caminho = req.url.split("?")[0] ?? "";
      if (ABERTAS.has(caminho)) return;
      const token = tokenDe(req);
      const usuario = token ? await validar(token) : null;
      if (!usuario) return res.code(401).send({ erro: "Faça login para continuar." });
      req.usuario = usuario;
    });
  }

  const limite = limitadorDeTentativas();

  app.post<{ Body: { email: string; senha: string } }>(
    "/auth/entrar",
    {
      schema: {
        body: {
          type: "object",
          properties: {
            email: { type: "string", minLength: 3, maxLength: 200 },
            senha: { type: "string", minLength: 1, maxLength: 200 },
          },
          required: ["email", "senha"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const chave = req.body.email.trim().toLowerCase();
      if (limite.bloqueado(chave)) {
        return res
          .code(429)
          .send({ erro: "Muitas tentativas. Espere 15 minutos e tente de novo." });
      }
      const r = await entrar(db, req.body.email, req.body.senha);
      if (!r) {
        limite.errou(chave);
        // Mesma mensagem para e-mail inexistente e senha errada.
        return res.code(401).send({ erro: "E-mail ou senha incorretos." });
      }
      limite.acertou(chave);
      return { token: r.token, expiraEm: r.expiraEm.toISOString(), usuario: r.usuario };
    },
  );

  app.post("/auth/sair", async (req) => {
    const token = tokenDe(req);
    if (token) await sair(db, token);
    return { ok: true };
  });

  app.get("/auth/eu", async (req, res) =>
    req.usuario ? req.usuario : res.code(401).send({ erro: "Faça login para continuar." }),
  );
}
