# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Apex core / bridge — Next.js standalone runtime.
# ---------------------------------------------------------------------------
FROM node:22.23.5-bookworm-slim AS core-build

WORKDIR /workspace

ENV HUSKY=0 \
    CI=true \
    NEXT_TELEMETRY_DISABLED=1

RUN corepack enable && corepack prepare pnpm@12.6.0 --activate \
  && apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile
RUN NODE_ENV=production pnpm --filter @apex/web build

# ---------------------------------------------------------------------------
# Apex full workbench — Vite/React Router production build.
# ---------------------------------------------------------------------------
FROM node:22.23.5-bookworm-slim AS workbench-build

WORKDIR /workspace/vendor/bolt

ENV HUSKY=0 \
    CI=true \
    NEXT_TELEMETRY_DISABLED=1

ARG VITE_APEX_DEFAULT_PROVIDER=OpenAILike
ARG VITE_APEX_DEFAULT_MODEL=poolside/laguna-xs-2.1
ARG OPENAI_LIKE_API_BASE_URL=http://localhost:3001/api/nvidia/v1
ARG OPENAI_LIKE_API_KEY=apex-local-bridge
ARG OPENAI_LIKE_API_MODELS=nvidia/nemotron-3.5-lightning-30b-a3b:128000;nvidia/nemotron-3.5-bolt-e4b:128000;nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:128000;meta/muse-glimmer-30b:128000;mistralai/mistral-large-4-1t-a52b:128000;nvidia/ising-calibration-1.5-31b:128000;nvidia/nemotron-3-ultra-550b-a55b:128000;poolside/laguna-xs-2.1:128000

RUN corepack enable && corepack prepare pnpm@9.15.9 --activate \
  && apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY vendor/bolt/package.json vendor/bolt/pnpm-lock.yaml vendor/bolt/pnpm-workspace.yaml ./
RUN pnpm fetch

COPY vendor/bolt ./

RUN printf '%s\n' \
    '# Generated for the Apex image. Contains no real NVIDIA key.' \
    "OPENAI_LIKE_API_BASE_URL=${OPENAI_LIKE_API_BASE_URL}" \
    "OPENAI_LIKE_API_KEY=${OPENAI_LIKE_API_KEY}" \
    "OPENAI_LIKE_API_MODELS=${OPENAI_LIKE_API_MODELS}" \
    "VITE_APEX_DEFAULT_PROVIDER=${VITE_APEX_DEFAULT_PROVIDER}" \
    "VITE_APEX_DEFAULT_MODEL=${VITE_APEX_DEFAULT_MODEL}" \
    > .env.local

RUN pnpm install --offline --frozen-lockfile \
  && NODE_OPTIONS=--max-old-space-size=4096 pnpm build

# ---------------------------------------------------------------------------
# Single runtime image containing both services.
# ---------------------------------------------------------------------------
FROM node:22.23.5-bookworm-slim AS apex

WORKDIR /opt/apex

ENV NODE_ENV=production \
    PORT=3001 \
    HOSTNAME=0.0.0.0 \
    WORKBENCH_PORT=5173 \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_WORKBENCH_URL=http://localhost:5173

RUN apt-get update && apt-get install -y --no-install-recommends bash curl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /opt/apex/scripts

COPY --from=core-build /workspace/apps/web/.next/standalone/ ./
COPY --from=core-build /workspace/apps/web/.next/static ./apps/web/.next/static

COPY --from=workbench-build /workspace/vendor/bolt ./workbench

COPY scripts/docker-entrypoint.sh /usr/local/bin/apex-entrypoint.sh
COPY scripts/docker-entrypoint-render.sh /usr/local/bin/apex-entrypoint-render.sh
COPY scripts/render-proxy.mjs /opt/apex/scripts/render-proxy.mjs
RUN chmod +x /usr/local/bin/apex-entrypoint.sh /usr/local/bin/apex-entrypoint-render.sh \
  && mkdir -p /opt/apex/apps/web/.data

EXPOSE 3001 5173

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD curl -fsS http://127.0.0.1:3001/api/health || exit 1

ENTRYPOINT ["apex-entrypoint.sh"]
