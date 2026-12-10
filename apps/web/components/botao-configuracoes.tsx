import { usuarioAtual } from "@/lib/api";
import { IconeEngrenagem, IconePessoa } from "./icones";
import { LinkIconeLateral } from "./link-icone-lateral";

/**
 * Ícones ao lado do "Sair": Minha conta (todo usuário logado) e a engrenagem de
 * Configurações (só administradores).
 */
export async function BotaoConfiguracoes() {
  const usuario = await usuarioAtual();
  if (!usuario) return null;
  return (
    <>
      <LinkIconeLateral href="/conta" rotulo={`Minha conta (${usuario.nome})`}>
        <IconePessoa className="size-5" />
      </LinkIconeLateral>
      {usuario.admin && (
        <LinkIconeLateral href="/configuracoes" rotulo="Configurações">
          <IconeEngrenagem className="size-5" />
        </LinkIconeLateral>
      )}
    </>
  );
}
