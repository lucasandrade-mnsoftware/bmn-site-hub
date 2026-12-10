/**
 * Usuários do painel, geridos por um admin. Senha só como hash scrypt; desativar, trocar a
 * senha ou tirar o admin derruba as sessões abertas da pessoa.
 */
import { type Db, sessoes, usuarios } from "@zen/db";
import type { AlteracaoUsuario, NovoUsuario, UsuarioPainel } from "@zen/shared";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { gerarHashSenha } from "./senha.ts";

export class UsuarioInvalido extends Error {}

const paraPainel = (u: typeof usuarios.$inferSelect): UsuarioPainel => ({
  id: u.id,
  email: u.email,
  nome: u.nome,
  admin: u.admin,
  ativo: u.ativo,
  ultimoLogin: u.ultimoLogin?.toISOString() ?? null,
  criadoEm: u.criadoEm.toISOString(),
});

export async function listarUsuarios(db: Db): Promise<UsuarioPainel[]> {
  const lista = await db
    .select()
    .from(usuarios)
    .orderBy(desc(usuarios.ativo), desc(usuarios.admin), asc(usuarios.nome));
  return lista.map(paraPainel);
}

export async function criarUsuario(db: Db, novo: NovoUsuario): Promise<UsuarioPainel> {
  const email = novo.email.trim().toLowerCase();
  const [existe] = await db
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(eq(usuarios.email, email));
  if (existe) throw new UsuarioInvalido("Já existe usuário com esse e-mail.");
  const [u] = await db
    .insert(usuarios)
    .values({
      email,
      nome: novo.nome.trim(),
      admin: novo.admin,
      senhaHash: await gerarHashSenha(novo.senha),
    })
    .returning();
  if (!u) throw new Error("Falha ao criar o usuário.");
  return paraPainel(u);
}

/** Quantos admins ativos ficariam sem contar `id` (para não trancar o painel sem admin). */
async function outrosAdminsAtivos(db: Db, id: number): Promise<number> {
  const linhas = await db
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(and(eq(usuarios.admin, true), eq(usuarios.ativo, true), ne(usuarios.id, id)));
  return linhas.length;
}

export async function alterarUsuario(
  db: Db,
  id: number,
  alteracao: AlteracaoUsuario,
): Promise<UsuarioPainel | null> {
  const [atual] = await db.select().from(usuarios).where(eq(usuarios.id, id));
  if (!atual) return null;
  const perdeAdmin =
    atual.admin && atual.ativo && (alteracao.admin === false || alteracao.ativo === false);
  if (perdeAdmin && (await outrosAdminsAtivos(db, id)) === 0) {
    throw new UsuarioInvalido("O painel precisa de pelo menos um admin ativo.");
  }
  const mudancas: Partial<typeof usuarios.$inferInsert> = {};
  if (alteracao.nome !== undefined) mudancas.nome = alteracao.nome.trim();
  if (alteracao.admin !== undefined) mudancas.admin = alteracao.admin;
  if (alteracao.ativo !== undefined) mudancas.ativo = alteracao.ativo;
  if (alteracao.senha !== undefined) mudancas.senhaHash = await gerarHashSenha(alteracao.senha);
  const [u] = await db.update(usuarios).set(mudancas).where(eq(usuarios.id, id)).returning();
  // Desativado, senha nova ou papel alterado: as sessões abertas caem (entra de novo).
  if (
    alteracao.ativo === false ||
    alteracao.senha !== undefined ||
    (alteracao.admin !== undefined && alteracao.admin !== atual.admin)
  ) {
    await db.delete(sessoes).where(eq(sessoes.usuarioId, id));
  }
  return u ? paraPainel(u) : null;
}
