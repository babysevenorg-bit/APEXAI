#!/usr/bin/env bash
set -euo pipefail

# Render passes dockerCommand as an argument; it cannot clear ENTRYPOINT.
# Delegate to the single-ingress Render entrypoint when requested.
if [ "${1:-}" = "apex-entrypoint-render.sh" ] || [ "${RENDER:-}" = "true" ]; then
  exec /usr/local/bin/apex-entrypoint-render.sh
fi

export PORT="${PORT:-3001}"
export HOSTNAME="${HOSTNAME:-0.0.0.0}"
export WORKBENCH_PORT="${WORKBENCH_PORT:-5173}"

mkdir -p /opt/apex/apps/web/.data

cd /opt/apex
node apps/web/server.js &
bridge_pid=$!

cd /opt/apex/workbench
node node_modules/vite/bin/vite.js preview --host 0.0.0.0 --port "${WORKBENCH_PORT}" --strictPort &
workbench_pid=$!

shutdown() {
  kill "${bridge_pid}" "${workbench_pid}" 2>/dev/null || true
}

trap shutdown EXIT INT TERM

wait -n "${bridge_pid}" "${workbench_pid}"
