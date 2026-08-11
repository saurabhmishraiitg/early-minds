#!/usr/bin/env bash
# Startup script for Early Minds (Express + React/Vite + SQLite)
set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

TARGET_DIR="$PROJECT_DIR/target"
API_PORT="${API_PORT:-3100}"
UI_PORT="${UI_PORT:-5174}"
RUN_MODE="${RUN_MODE:-dev}"

# shellcheck source=scripts/lib/workspace-logs.sh
source "$PROJECT_DIR/scripts/lib/workspace-logs.sh"

APP_LOGS_DIR="$(workspace_logs_prepare early-minds)"
export WORKSPACE_LOGS_ROOT
export LOG_DIR="$APP_LOGS_DIR"
export APP_LOG_NAME="early-minds"
export LOG_CONSOLE="${LOG_CONSOLE:-0}"
export DATA_DIR="$TARGET_DIR/data"
export DATABASE_PATH="$DATA_DIR/early-minds.db"
export HOST=127.0.0.1
export PORT="$API_PORT"

log_startup() {
  printf '%s | %s\n' "$(date -u +"%Y-%m-%d %H:%M:%S")" "$*" >> "$APP_LOGS_DIR/startup.log"
}

: > "$APP_LOGS_DIR/startup.log"
: > "$APP_LOGS_DIR/server.log"
: > "$APP_LOGS_DIR/ui.log"
: > "$APP_LOGS_DIR/frontend-dev.log"

stop_port_listeners() {
  local port=$1
  local label=$2
  local pids

  if ! command -v lsof &>/dev/null; then
    echo "⚠️  lsof not found; cannot check port $port for $label"
    return 0
  fi

  pids=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)
  if [ -z "$pids" ]; then
    return 0
  fi

  echo "🔄 Stopping existing $label listener(s) on port $port (PIDs: $pids)..."
  log_startup "Stopping existing $label on port $port (PIDs: $pids)"
  kill -TERM $pids 2>/dev/null || true

  local i=1
  while [ "$i" -le 5 ]; do
    if ! lsof -nP -iTCP:"$port" -sTCP:LISTEN -t &>/dev/null; then
      echo "✅ Port $port is free for $label"
      return 0
    fi
    sleep 1
    i=$((i + 1))
  done

  pids=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)
  if [ -n "$pids" ]; then
    echo "⚠️  Force-stopping process(es) still on port $port..."
    kill -KILL $pids 2>/dev/null || true
    sleep 1
  fi
}

wait_for_port() {
  local port=$1
  local label=$2
  local max_wait=${3:-45}
  local i=1
  while [ "$i" -le "$max_wait" ]; do
    if nc -z 127.0.0.1 "$port" 2>/dev/null; then
      echo "✅ $label listening on port $port"
      log_startup "$label listening on port $port"
      return 0
    fi
    sleep 1
    i=$((i + 1))
  done
  echo "⚠️  $label not ready on port $port after ${max_wait}s (continuing anyway)"
  log_startup "WARN $label not ready on port $port after ${max_wait}s"
  return 1
}

API_PID=""
UI_PID=""

shutdown() {
  echo "🛑 Shutting down Early Minds..."
  log_startup "Shutting down"
  if command -v caddy &>/dev/null; then
    caddy stop &>/dev/null || true
  fi
  if [ -n "${UI_PID:-}" ]; then
    kill -TERM -"$UI_PID" 2>/dev/null || kill -TERM "$UI_PID" 2>/dev/null || true
  fi
  if [ -n "${API_PID:-}" ]; then
    kill -TERM -"$API_PID" 2>/dev/null || kill -TERM "$API_PID" 2>/dev/null || true
  fi
  wait "$API_PID" 2>/dev/null || true
  wait "$UI_PID" 2>/dev/null || true
  stop_port_listeners "$API_PORT" "API"
  stop_port_listeners "$UI_PORT" "Vite"
}

echo "🚀 Starting Early Minds (RUN_MODE=$RUN_MODE)..."
log_startup "Starting Early Minds (RUN_MODE=$RUN_MODE)"
echo "📁 Target artifacts: $TARGET_DIR"
echo "📝 Application logs: $APP_LOGS_DIR"

mkdir -p "$TARGET_DIR"/{data,uploads,node_modules}

echo "🔍 Ensuring ports $API_PORT / $UI_PORT are free..."
stop_port_listeners "$API_PORT" "API server"
stop_port_listeners "$UI_PORT" "Vite UI"

link_modules() {
  # Put package deps at target/<name>/node_modules so Node's realpath-based
  # resolution still sees a parent directory literally named "node_modules".
  # (A flat target/node_modules/server/{express,body-parser} layout breaks Express.)
  local pkg_dir="$1"
  local name="$2"
  local dest="$TARGET_DIR/$name/node_modules"
  mkdir -p "$dest"
  (
    cd "$pkg_dir"
    if [ -L "node_modules" ]; then
      local current
      current="$(readlink node_modules)"
      if [ "$current" != "$dest" ] && [ "$current" != "../target/$name/node_modules" ]; then
        rm -f node_modules
      fi
    fi
    if [ ! -L "node_modules" ]; then
      if [ -d "node_modules" ]; then
        mv node_modules/* "$dest/" 2>/dev/null || true
        rm -rf node_modules
      fi
      ln -sfn "$dest" "node_modules"
    fi
  )
}

# Root deps under target/node_modules (directory is literally named node_modules).
if [ -L "node_modules" ]; then
  current_root="$(readlink node_modules || true)"
  if [ "$current_root" != "$TARGET_DIR/node_modules" ] && [ "$current_root" != "target/node_modules" ]; then
    rm -f node_modules
  fi
fi
if [ ! -L "node_modules" ]; then
  mkdir -p "$TARGET_DIR/node_modules"
  if [ -d "node_modules" ]; then
    mv node_modules/* "$TARGET_DIR/node_modules/" 2>/dev/null || true
    rm -rf node_modules
  fi
  ln -sfn "$TARGET_DIR/node_modules" "node_modules"
fi
link_modules "$PROJECT_DIR/server" "server"
link_modules "$PROJECT_DIR/client" "client"

# Migrate legacy broken layout: target/node_modules/server/{express,...}
if [ -d "$TARGET_DIR/node_modules/server/express" ] && [ ! -d "$TARGET_DIR/server/node_modules/express" ]; then
  echo "🧹 Migrating server deps out of legacy target/node_modules/server/…"
  mkdir -p "$TARGET_DIR/server/node_modules"
  mv "$TARGET_DIR/node_modules/server"/* "$TARGET_DIR/server/node_modules/" 2>/dev/null || true
  rm -rf "$TARGET_DIR/node_modules/server"
  ln -sfn "$TARGET_DIR/server/node_modules" "$PROJECT_DIR/server/node_modules"
fi
if [ -d "$TARGET_DIR/node_modules/client/vite" ] && [ ! -d "$TARGET_DIR/client/node_modules/vite" ]; then
  echo "🧹 Migrating client deps out of legacy target/node_modules/client/…"
  mkdir -p "$TARGET_DIR/client/node_modules"
  mv "$TARGET_DIR/node_modules/client"/* "$TARGET_DIR/client/node_modules/" 2>/dev/null || true
  rm -rf "$TARGET_DIR/node_modules/client"
  ln -sfn "$TARGET_DIR/client/node_modules" "$PROJECT_DIR/client/node_modules"
fi

echo "📦 Installing dependencies..."
log_startup "npm install (root + server + client)"
npm install --silent 2>/dev/null || npm install
npm install --prefix server --silent 2>/dev/null || npm install --prefix server
npm install --prefix client --silent 2>/dev/null || npm install --prefix client

echo "🗄️  Ensuring database is seeded..."
log_startup "db:seed"
npm run db:seed --prefix server >> "$APP_LOGS_DIR/startup.log" 2>&1 || true

trap shutdown EXIT INT TERM
set -m

if [ "$RUN_MODE" = "prod" ]; then
  echo "🏗️  Building client..."
  log_startup "client build"
  npm run build --prefix client
  echo "⚡ Starting Express (serves API + built UI) on 127.0.0.1:$API_PORT..."
  log_startup "server start (prod)"
  (
    cd server
    LOG_CONSOLE=0 npm run start
  ) >> "$APP_LOGS_DIR/server.log" 2>&1 &
  API_PID=$!
  wait_for_port "$API_PORT" "Early Minds API+UI" 60
else
  echo "⚡ Starting API on 127.0.0.1:$API_PORT..."
  log_startup "server dev"
  (
    cd server
    LOG_CONSOLE=0 npm run dev
  ) >> "$APP_LOGS_DIR/server.log" 2>&1 &
  API_PID=$!
  wait_for_port "$API_PORT" "Early Minds API" 45

  echo "🎨 Starting Vite UI on 127.0.0.1:$UI_PORT..."
  log_startup "vite dev"
  (
    cd client
    npm run dev
  ) >> "$APP_LOGS_DIR/frontend-dev.log" 2>&1 &
  UI_PID=$!
  wait_for_port "$UI_PORT" "Early Minds UI" 45
fi

# Prefer Caddy hostname whenever Caddy is available. Do not fall back to
# 127.0.0.1 just because curl's dual-stack DNS for *.local is slow/flaky on macOS.
OPEN_URL="http://127.0.0.1:$UI_PORT"
if [ "$RUN_MODE" = "prod" ]; then
  OPEN_URL="http://127.0.0.1:$API_PORT"
fi

if command -v caddy &>/dev/null; then
  CADDYFILE="$(workspace_resolve_caddyfile "$PROJECT_DIR/Caddyfile")"
  echo "🛡️  Starting Caddy reverse proxy ($CADDYFILE)..."
  log_startup "Caddy start ($CADDYFILE)"
  caddy stop &>/dev/null || true
  caddy start --config "$CADDYFILE"
  OPEN_URL="https://minds.local"
  # Health check forces IPv4 — bare curl often hangs on AAAA/mDNS for *.local.
  sleep 1
  if curl -4 -sk --max-time 5 "https://minds.local/" >/dev/null 2>&1; then
    echo "✅ https://minds.local responds"
    log_startup "minds.local health check OK"
  else
    echo "⚠️  https://minds.local not responding yet (still opening it — check caddy trust / hosts)"
    log_startup "WARN minds.local health check failed; opening URL anyway"
  fi
else
  echo "💡 Tip: brew install caddy nss for https://minds.local (see README)"
fi

echo ""
echo "📁 Workspace sandbox mapping:"
echo "   📊 Database:     $DATABASE_PATH"
echo "   📝 Logs:         $APP_LOGS_DIR"
echo "   📦 node_modules: $TARGET_DIR/node_modules (symlinked)"
echo ""
echo "🔗 Access URLs:"
echo "   -------------------------------------------------------"
echo "   🚀 Main UI:   https://minds.local"
echo "   📊 API base:  https://api.minds.local/api"
echo "   -------------------------------------------------------"
if [ "$RUN_MODE" = "prod" ]; then
  echo "   (Backup: http://127.0.0.1:$API_PORT — UI + /api, same process)"
else
  echo "   (Backup UI: http://127.0.0.1:$UI_PORT  |  API: http://127.0.0.1:$API_PORT/api/health)"
  echo "   (Do not use :$API_PORT for the UI in dev — that is the API only.)"
fi
echo ""
echo "Tailing server.log — Ctrl-C stops the app. Use em_logs full for Vite output."

(
  sleep 1
  echo "🌐 Opening $OPEN_URL"
  log_startup "Opening browser $OPEN_URL"
  open "$OPEN_URL"
) &

workspace_logs_tail early-minds summary
