#!/usr/bin/env bash
set -euo pipefail

# Apex on Render: one ingress port ($PORT), internal bridge + workbench.

# Render injects PORT; do NOT let it collide with internal services.
INGRESS_PORT="${PORT:-10000}"
export BRIDGE_PORT="${BRIDGE_PORT:-3001}"
export WORKBENCH_PORT="${WORKBENCH_PORT:-5173}"
export HOSTNAME="0.0.0.0"
export NODE_ENV=production
export NEXT_TELEMETRY_DISABLED=1

# Bridge listens on its own internal port, not Render's ingress.
PORT="${BRIDGE_PORT}"; export PORT

mkdir -p /opt/apex/apps/web/.data

cd /opt/apex
node apps/web/server.js &
bridge_pid=$!

cd /opt/apex/workbench
node node_modules/vite/bin/vite.js preview --host 0.0.0.0 --port "${WORKBENCH_PORT}" --strictPort &
workbench_pid=$!

cd /opt/apex
PORT="${INGRESS_PORT}" BRIDGE_PORT="${BRIDGE_PORT}" WORKBENCH_PORT="${WORKBENCH_PORT}" \
  node scripts/render-proxy.mjs &
proxy_pid=$!

shutdown() {
  kill "${bridge_pid}" "${workbench_pid}" "${proxy_pid}" 2>/dev/null || true
}

trap shutdown EXIT INT TERM

# Keep running; restart-free Render expects the entrypoint to stay alive.
wait -n "${bridge_pid}" "${workbench_pid}" "${proxy_pid}"
