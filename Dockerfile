# Multi-stage production Dockerfile (Hugging Face Spaces: 2 vCPU / 16 GB RAM, Port 7860)
FROM node:22-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build:prod

FROM node:22-slim AS runner
WORKDIR /app

RUN useradd -m -u 1000 user

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server

RUN chown -R user:user /app
USER user

ENV NODE_ENV=production
ENV PORT=7860
EXPOSE 7860

CMD ["node", "dist-server/server.cjs"]
