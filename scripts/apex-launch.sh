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

if ! flock -n 9; then
  if command -v wmctrl >/dev/null 2>&1; then
    wmctrl -a "Apex by Spyro Companies" 2>/dev/null || true
  elif command -v xdotool >/dev/null 2>&1; then
    xdotool search --name "Apex by Spyro Companies" windowactivate 2>/dev/null || true
  fi
  exit 0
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
image_stamp="$(stat -c '%s %Y' "$APPIMAGE")"
runtime_stamp=""
if [[ -f "$RUNTIME_DIR/.stamp" ]]; then
  runtime_stamp="$(cat "$RUNTIME_DIR/.stamp")"
fi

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
