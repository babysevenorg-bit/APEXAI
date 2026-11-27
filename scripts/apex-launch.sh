#!/usr/bin/env bash
# Apex user-local launcher. One lock means clicking the icon twice focuses the
# existing app instead of starting a second Electron instance.
set -euo pipefail

APEX_DIR="$HOME/.local/share/apex"
APPIMAGE="$APEX_DIR/apex-by-spyro-companies-1.0.4.AppImage"
RUNTIME_DIR="$APEX_DIR/runtime"
ENV_FILE="$HOME/Documents/apex app builder/apps/web/.env.local"
LOCK_FILE="$APEX_DIR/apex.lock"

exec 9>"$LOCK_FILE"

if ! command -v flock >/dev/null 2>&1; then
  echo "flock is required to launch Apex safely." >&2
  exit 1
fi

image_stamp="$(stat -c '%s %Y' "$APPIMAGE")"
runtime_stamp=""
if [[ -f "$RUNTIME_DIR/.stamp" ]]; then
  runtime_stamp="$(cat "$RUNTIME_DIR/.stamp")"
fi

stop_stale_runtime_holder() {
  local holder_pid holder_exe

  if ! command -v fuser >/dev/null 2>&1; then
    return 1
  fi

  holder_pid="$(fuser "$LOCK_FILE" 2>/dev/null | awk '{print $1; exit}')"
  if [[ -z "$holder_pid" || "$holder_pid" == "$$" ]]; then
    return 1
  fi

  holder_exe="$(readlink -f "/proc/$holder_pid/exe" 2>/dev/null || true)"
  if [[ "$holder_exe" != "$RUNTIME_DIR/"* || "$runtime_stamp" == "$image_stamp" ]]; then
    return 1
  fi

  echo "Stopping stale Apex runtime before launch..." >&2
  kill -TERM "$holder_pid" 2>/dev/null || true
  for _ in {1..20}; do
    if ! kill -0 "$holder_pid" 2>/dev/null; then
      break
    fi
    sleep 0.25
  done
  if kill -0 "$holder_pid" 2>/dev/null; then
    pkill -KILL -P "$holder_pid" 2>/dev/null || true
    kill -KILL "$holder_pid" 2>/dev/null || true
  fi
  return 0
}

if ! flock -n 9; then
  if stop_stale_runtime_holder && flock -n 9; then
    :
  else
    if command -v wmctrl >/dev/null 2>&1; then
      wmctrl -a "Apex by Spyro Companies" 2>/dev/null || true
    elif command -v xdotool >/dev/null 2>&1; then
      xdotool search --name "Apex by Spyro Companies" windowactivate 2>/dev/null || true
    fi
    if command -v notify-send >/dev/null 2>&1; then
      notify-send "Apex" "Apex is already running. Close it before launching this build." 2>/dev/null || true
    fi
    exit 0
  fi
fi

if [[ -f "$ENV_FILE" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"

    if [[ -z "$line" || "$line" == \#* ]]; then
      continue
    fi

    if [[ "$line" == export\ * ]]; then
      line="${line#export }"
    fi

    key="${line%%=*}"
    case "$key" in
      NVIDIA_API_KEY|NVIDIA_BASE_URL|APP_KEY_SECRET) ;;
      *) continue ;;
    esac

    value="${line#*=}"
    value="${value#\"}"
    value="${value%\"}"
    value="${value#\'}"
    value="${value%\'}"

    export "$key=$value"
  done < "$ENV_FILE"
fi

# Extract once into a user-local runtime directory. This keeps the installed app
# working on systems where AppImage FUSE mounts are blocked, without paying the
# extraction cost on every launch.
if [[ ! -x "$RUNTIME_DIR/AppRun" || "$runtime_stamp" != "$image_stamp" ]]; then
  echo "Preparing Apex runtime..." >&2
  rm -rf "$RUNTIME_DIR.tmp"
  mkdir -p "$RUNTIME_DIR.tmp"
  (
    cd "$RUNTIME_DIR.tmp"
    "$APPIMAGE" --appimage-extract >/dev/null
  )
  rm -rf "$RUNTIME_DIR"
  mv "$RUNTIME_DIR.tmp/squashfs-root" "$RUNTIME_DIR"
  rm -rf "$RUNTIME_DIR.tmp"
  printf '%s' "$image_stamp" > "$RUNTIME_DIR/.stamp"
fi

exec "$RUNTIME_DIR/AppRun" --no-sandbox "$@"
