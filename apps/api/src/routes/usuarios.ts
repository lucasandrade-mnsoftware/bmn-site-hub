import type { Db } from "@zen/db";
import type { AlteracaoUsuario, NovoUsuario } from "@zen/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { senhaDoUsuarioConfere } from "../services/autenticacao.ts";
import { problemaSenha } from "../services/senha.ts";
import {
  alterarUsuario,
  criarUsuario,
  listarUsuarios,
  UsuarioInvalido,
} from "../services/usuarios.ts";

const EMAIL = "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$";

/** Só admin. Sem login (testes) o gancho de autenticação não roda: aqui também recusa. */
function soAdmin(req: FastifyRequest, res: FastifyReply): boolean {
  if (req.usuario?.admin) return true;
  res.code(403).send({ erro: "Só administradores gerenciam usuários." });
  return false;
}

/**
 * Usuários do painel (Configurações). Papel: admin ou colaborador (`admin: false`). A senha
 * inicial é digitada pelo admin e segue as mesmas regras do login; nunca volta na resposta.
 */
export function rotasUsuarios(app: FastifyInstance, db: Db) {
  app.get("/usuarios", async (req, res) => {
    if (!soAdmin(req, res)) return res;
    return listarUsuarios(db);
  });

  app.post<{ Body: NovoUsuario }>(
    "/usuarios",
    {
      schema: {
        body: {
          type: "object",
          properties: {
            email: { type: "string", pattern: EMAIL, maxLength: 200 },
            nome: { type: "string", minLength: 1, maxLength: 120 },
            admin: { type: "boolean" },
            senha: { type: "string", minLength: 1, maxLength: 200 },
          },
          required: ["email", "nome", "admin", "senha"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      if (!soAdmin(req, res)) return res;
      const problema = problemaSenha(req.body.senha);
      if (problema) return res.code(400).send({ erro: problema });
      try {
        return res.code(201).send(await criarUsuario(db, req.body));
      } catch (e) {
        if (e instanceof UsuarioInvalido) return res.code(409).send({ erro: e.message });
        throw e;
      }
    },
  );

  app.patch<{ Params: { id: string }; Body: AlteracaoUsuario }>(
    "/usuarios/:id",
    {
      schema: {
        params: {
          type: "object",
          properties: { id: { type: "string", pattern: "^\\d{1,9}$" } },
          required: ["id"],
        },
        body: {
          type: "object",
          properties: {
            nome: { type: "string", minLength: 1, maxLength: 120 },
            admin: { type: "boolean" },
            ativo: { type: "boolean" },
            senha: { type: "string", minLength: 1, maxLength: 200 },
            senhaAdmin: { type: "string", minLength: 1, maxLength: 200 },
          },
          additionalProperties: false,
          minProperties: 1,
        },
      },
    },
    async (req, res) => {
      if (!soAdmin(req, res) || !req.usuario) return res;
      const id = Number(req.params.id);
      // Ninguém tira o próprio acesso pelo painel (evita se trancar fora).
      if (id === req.usuario.id && (req.body.admin === false || req.body.ativo === false)) {
        return res.code(400).send({ erro: "Você não pode tirar o seu próprio acesso de admin." });
      }
      const { senhaAdmin, ...alteracao } = req.body;
      if (alteracao.senha !== undefined) {
        // A própria senha se troca em /auth/senha (pede a senha atual).
        if (id === req.usuario.id) {
          return res.code(400).send({ erro: "Para trocar a sua senha, use Minha conta." });
        }
        // Redefinir a senha de outra pessoa: o admin confirma com a própria senha.
        if (!senhaAdmin || !(await senhaDoUsuarioConfere(db, req.usuario.id, senhaAdmin))) {
          return res.code(401).send({ erro: "Sua senha não confere. Confirme com a sua senha." });
        }
        const problema = problemaSenha(alteracao.senha);
        if (problema) return res.code(400).send({ erro: problema });
      }
      try {
        const u = await alterarUsuario(db, id, alteracao);
        return u ?? res.code(404).send({ erro: "Usuário não encontrado." });
      } catch (e) {
        if (e instanceof UsuarioInvalido) return res.code(409).send({ erro: e.message });
        throw e;
      }
    },
  );
}
