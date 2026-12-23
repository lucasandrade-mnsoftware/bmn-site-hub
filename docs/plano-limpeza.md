# Plano de limpeza (23/12/2026)

Levantamento com `knip` + grep. Nada foi apagado ainda. Marque o que vai e a gente executa
fase por fase (cada fase = `pnpm -r typecheck && pnpm -r test && pnpm check` + 1 commit).

## Fase 1 — Código morto, risco zero (só apagar)

| O quê | Onde | Por quê |
| --- | --- | --- |
| `estadoCertidao`, `piorEstado`, `totaisPorMes` | `apps/web/lib/regras.ts` | Ninguém chama (sobra do dashboard de exemplo). |
| `IconeSeta` | `apps/web/components/icones.tsx` | Ninguém usa. |
| Tipos `Cliente`, `Origem`, `DebitoParcelado`, `GuiaResumo`, `MesNotas`, `PagamentoParcelaResumo`, `SimplesResumo` | `apps/web/lib/tipos.ts` | Ninguém importa. `Origem` ainda fala em "dados de exemplo", que já saíram. Rever o comentário do topo do arquivo junto. |
| `Segmentos` (tipo) | `apps/web/lib/painel-cliente.ts` | Não usado. |
| `PaginaCertidoes` (tipo) | `zen-client/src/schemas/cnd/certidao.ts` | Não usado. |
| Entrada `tsx` no `catalog` | `pnpm-workspace.yaml` | Nenhum pacote usa (scripts rodam com `node` direto). |

## Fase 2 — Exports desnecessários (tirar o `export`, a função fica)

Usados só dentro do próprio arquivo: `tokenDe`, `DURACAO_SESSAO_MS`, `aplicarBaixasAutomaticas`,
`DigisacError`, `ORIGEM_CERTIFICADO_GOVBR`, `URL_SERVICOS`, `URL_EMISSAO_RAPIDA`, `conferirSessao`,
`MESES_RETROATIVOS`, `ANOS_DIVIDA_MEI`, `sincronizarDividaMeiCliente`, `sincronizarParcelamentosCliente`,
`nfseParaLinha`, `eventoParaLinha`, `URL_SISPAR`, `ROTULO_ESTADO`, `DICA_ESTADO`, `SITUACAO_TAREFA`,
`dataBr` (validade-certificado), `dataHora`, `ultimos12Meses`, `lerPfx`, `URL_AUTENTICACAO_INTEGRA`,
tipos `Evolution`, `CertificadoPlaywright`, `Modelo`.

Ganho pequeno (só deixa claro o que é interno). Conferir antes se algum teste importa o símbolo.
**Opinião: fazer junto da fase 1, é mecânico.**

## Fase 3 — Recursos parados ou duplicados (precisa da sua decisão)

1. **Dois canais de WhatsApp** (`digisac.ts` + `evolution.ts`, escolha por `CANAL_ENVIO`). O CLAUDE.md
   só fala em Evolution. Qual está em produção? Se for só a Evolution: apagar `digisac.ts`, o ramo em
   `config-envio.ts` e as variáveis `DIGISAC_*`.
2. **NFS-e pelo ADN** (`sync:nfse`, `apps/ingest/src/nfse.ts`, `dfe-client/src/nfse.ts`, tabelas `nfse`
   e `nfse_eventos`): o CLAUDE.md diz "parado e sem dados"; as NFS-e vêm do Zen (`nfse_zen`).
   Opções: (a) manter parado, (b) apagar código + migration que dropa as tabelas.
   **Opinião: manter** enquanto a troca do Zen pelas fontes oficiais for o objetivo da branch.
3. **`packages/dfe-client/scripts/conferir-nfse.ts`**: script avulso que nenhum comando chama
   (conferia XMLs do probe). Apagar se o ADN estiver parado.
4. **`ecac:parcelamento`** (`apps/ingest/src/ecac/parcelamento.ts`): robô do SIEFPAR, sem fila, sem
   tela, fora do CLAUDE.md. Experimento ou vai virar recurso? Se experimento: apagar + `ECAC_*` +
   pasta `.ecac-navegador/`.
5. **`envio:teste`**: útil para testar o canal sem custo. **Opinião: manter.**

## Fase 4 — Arquivos soltos (fora do git, só no seu disco)

- `guia-dctfweb-34654070000185-2026-10.pdf` e `recibo-dctfweb-42608094000126-2026-10 (2).pdf` na raiz:
  **dados reais de clientes**. Apagar ou mover para fora do projeto.
- `cerificado-digital/` (nome com erro de digitação) na raiz: confirmar que não tem `.pfx` que deveria
  estar em outro lugar.
- `apps/ingest/.dctfweb-teste/`: sobra de teste.
- `docs/ZEN_postman_collection.json` (2.867 linhas, versionado): o próprio CLAUDE.md diz que a
  collection erra em vários pontos. Manter como referência ou apagar? **Opinião: manter**, ainda
  é a única doc das rotas do Zen.

## Fase 5 — CLAUDE.md

Tem 437 linhas e é carregado em toda conversa. Muito detalhe de "confirmado em produção em tal
data" que já está no código/commits. Enxugar para regras + mapa, movendo o histórico para
`docs/`. Fazer por último, depois que as fases acima mudarem o que ele descreve.

## Fora do escopo (não checado)

- Componentes grandes (`config-tarefas.tsx`, `parcelamentos-pgfn.tsx`, `form-cliente.tsx`) podem
  ter duplicação interna; isso é refatoração, não limpeza.
- Dependências npm não usadas: knip não acusou nenhuma.
