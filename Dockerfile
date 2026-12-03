# ---------------------------------------------------------------------------
# Estágio 1 — build
# O .env (somente valores públicos VITE_*) existe APENAS neste estágio:
# o Vite incorpora os VITE_* no bundle durante o `bun run build`.
# Nada deste estágio vai para a imagem final, exceto o que é copiado abaixo.
# ---------------------------------------------------------------------------
FROM oven/bun:1-alpine AS build

WORKDIR /app

# Copia dependências
COPY package.json bun.lock* ./
RUN bun install

# Copia o código do projeto
COPY . .

# Gera o build de produção
RUN bun run build

# ---------------------------------------------------------------------------
# Estágio 2 — imagem final de produção
# Contém somente o build (.output) e o servidor. Sem .env, código-fonte,
# scripts de manutenção, node_modules ou arquivos de configuração.
# ---------------------------------------------------------------------------
FROM oven/bun:1-alpine AS runtime

WORKDIR /app

# Configuração de portas e ambiente
ENV NODE_ENV=production
ENV PORT=8080

COPY --from=build /app/.output ./.output
COPY --from=build /app/server.prod.js /app/static-path.js ./

EXPOSE 8080

# Inicia o servidor com suporte completo a SSR, CSS, imagens e arquivos estáticos
CMD ["bun", "server.prod.js"]
