/**
 * Login do painel: usuários e sessões no banco. O token da sessão é aleatório (32 bytes);
 * o banco guarda só o SHA-256 dele. Sessão dura 12 horas.
 */
import { createHash, randomBytes } from "node:crypto";
import { type Db, sessoes, usuarios } from "@zen/db";
import { and, eq, gt, lt } from "drizzle-orm";
import { conferirSenha, gerarHashSenha } from "./senha.ts";

export const DURACAO_SESSAO_MS = 12 * 60 * 60 * 1000;

export type UsuarioLogado = { id: number; email: string; nome: string; admin: boolean };

/** Valida o token de uma requisição. Injetado no servidor (nos testes, um falso). */
export type ValidarSessao = (token: string) => Promise<UsuarioLogado | null>;

const sha256 = (t: string) => createHash("sha256").update(t).digest("hex");

/** Hash fixo para gastar o mesmo tempo quando o e-mail não existe (não revela quem existe). */
let hashFalso: Promise<string> | null = null;

export async function entrar(
  db: Db,
  email: string,
  senha: string,
): Promise<{ token: string; expiraEm: Date; usuario: UsuarioLogado } | null> {
  const [u] = await db
    .select()
    .from(usuarios)
    .where(eq(usuarios.email, email.trim().toLowerCase()));
  if (!u?.ativo) {
    hashFalso ??= gerarHashSenha("senha-que-nao-existe-1");
    await conferirSenha(senha, await hashFalso);
    return null;
  }
  if (!(await conferirSenha(senha, u.senhaHash))) return null;

  const token = randomBytes(32).toString("base64url");
  const expiraEm = new Date(Date.now() + DURACAO_SESSAO_MS);
  await db.insert(sessoes).values({ tokenHash: sha256(token), usuarioId: u.id, expiraEm });
  await db.update(usuarios).set({ ultimoLogin: new Date() }).where(eq(usuarios.id, u.id));
  // Limpeza das sessões vencidas (barato e sem agendamento).
  await db.delete(sessoes).where(lt(sessoes.expiraEm, new Date()));
  return { token, expiraEm, usuario: { id: u.id, email: u.email, nome: u.nome, admin: u.admin } };
}

export function validadorDeSessao(db: Db): ValidarSessao {
  return async (token) => {
    const [l] = await db
      .select({
        id: usuarios.id,
        email: usuarios.email,
        nome: usuarios.nome,
        ativo: usuarios.ativo,
        admin: usuarios.admin,
      })
      .from(sessoes)
      .innerJoin(usuarios, eq(usuarios.id, sessoes.usuarioId))
      .where(and(eq(sessoes.tokenHash, sha256(token)), gt(sessoes.expiraEm, new Date())));
    return l?.ativo ? { id: l.id, email: l.email, nome: l.nome, admin: l.admin } : null;
  };
}

export async function sair(db: Db, token: string): Promise<void> {
  await db.delete(sessoes).where(eq(sessoes.tokenHash, sha256(token)));
}

/** Limite simples de tentativas de login, em memória: 5 erros por e-mail em 15 minutos. */
export function limitadorDeTentativas(maximo = 5, janelaMs = 15 * 60 * 1000) {
  const erros = new Map<string, number[]>();
  const recentes = (chave: string) =>
    (erros.get(chave) ?? []).filter((t) => Date.now() - t < janelaMs);
  return {
    bloqueado: (chave: string) => recentes(chave).length >= maximo,
    errou: (chave: string) => erros.set(chave, [...recentes(chave), Date.now()]),
    acertou: (chave: string) => erros.delete(chave),
  };
}
