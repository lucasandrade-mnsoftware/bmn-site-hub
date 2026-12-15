# API e worker (mesma imagem). O Node 24 roda TypeScript direto: não há build.
# SERVICO=api (padrão): aplica as migrations pendentes e sobe a API.
# SERVICO=worker: filas (cliente novo → Zen; envio das guias no dia 10).
FROM node:24-slim
ENV NODE_ENV=production
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
# O navegador do robô do FGTS não fica aqui: é um serviço próprio no Easypanel (imagem do
# Playwright rodando run-server) e o worker conecta nele por PLAYWRIGHT_WS.
ENV API_HOST=0.0.0.0
EXPOSE 3333
CMD ["sh", "-c", "if [ \"$SERVICO\" = worker ]; then exec node apps/ingest/src/worker.ts; else pnpm migrate && exec node apps/api/src/index.ts; fi"]
