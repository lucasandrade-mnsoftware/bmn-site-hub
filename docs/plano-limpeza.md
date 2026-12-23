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

## Fase 3 — Recursos parados ou duplicados

Decidido em 23/12/2026:
1. WhatsApp: fica só o **Digisac**; Evolution removida (`evolution.ts`, `EVOLUTION_*`, `CANAL_ENVIO`). ✔
2. NFS-e do ADN: **mantida** parada; as notas vêm do Zen, mas a saída do Zen continua o plano.
3. `conferir-nfse.ts`: **removido**. ✔
4. `ecac:parcelamento`: **mantido** (experimento em andamento).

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
