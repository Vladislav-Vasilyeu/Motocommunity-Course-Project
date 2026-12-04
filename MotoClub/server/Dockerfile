FROM node:24-bookworm-slim
WORKDIR /app/server
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build
ENV NODE_ENV=production
ENV PORT=3000
ENV MEDIA_DIRECTORY=/data/media
RUN mkdir -p /data/media && chown -R node:node /data /app
USER node
EXPOSE 3000
CMD ["sh", "-c", "node -e \"if ((process.env.AUTH_SECRET || '').length < 32) { console.error('Set AUTH_SECRET to at least 32 characters'); process.exit(1); }\" && npm run db:deploy && exec node dist/index.js"]
