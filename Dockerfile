FROM node:22-alpine

WORKDIR /app

# Copy package manifests and install production dependencies (e.g. mssql)
COPY package.json package-lock.json* .env.example ./
RUN npm install --omit=dev

COPY src ./src
COPY public ./public
COPY scripts ./scripts

RUN mkdir -p /app/samples /app/data \
  && node scripts/seed-dictionaries.js \
  && chown -R node:node /app

USER node

ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
