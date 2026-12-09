/**
 * Usuários do painel. A senha é pedida na hora (não aparece na tela nem no histórico) e
 * fica no banco só como hash scrypt.
 *
 *   pnpm --filter @zen/api usuario:criar --email voce@bmn... --nome "Seu Nome"
 *   pnpm --filter @zen/api usuario:senha --email voce@bmn...      # troca a senha
 *   pnpm --filter @zen/api usuario:desativar --email voce@bmn...  # bloqueia e derruba as sessões
 *   pnpm --filter @zen/api usuario:admin --email voce@bmn...      # dá acesso às configurações
 *   pnpm --filter @zen/api usuario:comum --email voce@bmn...      # tira o acesso às configurações
 *   usuario:criar ... --admin                                      # já cria como administrador
 */
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { createDb, sessoes, usuarios } from "@zen/db";
import { eq } from "drizzle-orm";
import { gerarHashSenha, problemaSenha } from "./services/senha.ts";

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

/** Lê uma linha sem mostrar o que é digitado. */
function perguntarOculto(pergunta: string): Promise<string> {
  return new Promise((ok) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const saida = rl as unknown as {
      _writeToOutput: (s: string) => void;
      output: NodeJS.WriteStream;
    };
    let mostrouPergunta = false;
    saida._writeToOutput = (s: string) => {
      if (!mostrouPergunta) {
        saida.output.write(s);
        mostrouPergunta = true;
      } else if (s.includes("\n") || s.includes("\r")) saida.output.write("\n");
    };
    rl.question(pergunta, (r) => {
      rl.close();
      ok(r);
    });
  });
}

async function pedirSenhaNova(): Promise<string> {
  const senha = await perguntarOculto("Senha nova: ");
  const problema = problemaSenha(senha);
  if (problema) sair(problema);
  if ((await perguntarOculto("Repita a senha: ")) !== senha) sair("As senhas não conferem.");
  return senha;
}

const acao = process.argv[2];
const { values } = parseArgs({
  args: process.argv.slice(3),
  options: { email: { type: "string" }, nome: { type: "string" }, admin: { type: "boolean" } },
  strict: true,
});
const email = values.email?.trim().toLowerCase();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) sair("Informe um --email válido.");
const { DATABASE_URL } = process.env;
if (!DATABASE_URL) sair("Defina DATABASE_URL no .env.");

const { db, fechar } = createDb(DATABASE_URL);
try {
  const [existente] = await db.select().from(usuarios).where(eq(usuarios.email, email));
  if (acao === "criar") {
    if (existente) sair("Já existe usuário com esse e-mail. Para trocar a senha: usuario:senha.");
    const nome = values.nome?.trim() || email.split("@")[0] || email;
    const senhaHash = await gerarHashSenha(await pedirSenhaNova());
    const admin = values.admin === true;
    await db.insert(usuarios).values({ email, nome, senhaHash, admin });
    console.log(`Usuário criado: ${email}${admin ? " (administrador)" : ""}.`);
  } else if (acao === "senha") {
    if (!existente) sair("Usuário não encontrado.");
    const senhaHash = await gerarHashSenha(await pedirSenhaNova());
    await db.update(usuarios).set({ senhaHash, ativo: true }).where(eq(usuarios.id, existente.id));
    // Senha nova derruba as sessões abertas.
    await db.delete(sessoes).where(eq(sessoes.usuarioId, existente.id));
    console.log(`Senha trocada para ${email}. Sessões abertas foram encerradas.`);
  } else if (acao === "desativar") {
    if (!existente) sair("Usuário não encontrado.");
    await db.update(usuarios).set({ ativo: false }).where(eq(usuarios.id, existente.id));
    await db.delete(sessoes).where(eq(sessoes.usuarioId, existente.id));
    console.log(`Usuário ${email} desativado.`);
  } else if (acao === "admin" || acao === "comum") {
    if (!existente) sair("Usuário não encontrado.");
    await db
      .update(usuarios)
      .set({ admin: acao === "admin" })
      .where(eq(usuarios.id, existente.id));
    console.log(`${email} agora é ${acao === "admin" ? "administrador" : "usuário comum"}.`);
  } else {
    sair("Use: usuario:criar | usuario:senha | usuario:desativar | usuario:admin | usuario:comum");
  }
} finally {
  await fechar();
}
