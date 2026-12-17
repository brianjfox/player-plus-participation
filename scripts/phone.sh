#!/bin/bash
# Starts everything needed to run the Player+ prototype on a phone:
# the API (which also serves the web app), a public address for it, and Expo with a QR code.
#
#   npm run phone          # through tunnels: works from any network
#   npm run phone -- --lan # no tunnels: phone and computer on the same Wi-Fi
#
# Press Ctrl-C to stop everything this script started.

set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API_PORT="${PP_API_PORT:-8787}"
EXPO_PORT="${PP_EXPO_PORT:-8081}"
MODE=tunnel
[ "${1:-}" = "--lan" ] && MODE=lan
LOGS="${TMPDIR:-/tmp}/playerplus-phone"
mkdir -p "$LOGS"

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
say() { printf '\033[35m▸\033[0m %s\n' "$*"; }
die() { printf '\n\033[31mStopped:\033[0m %s\n' "$1"; shift; for line in "$@"; do printf '  %s\n' "$line"; done; echo; exit 1; }

API_PID=""; CF_PID=""
cleanup() {
  [ -n "$CF_PID" ] && kill "$CF_PID" 2>/dev/null
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null
  [ -n "$API_PID$CF_PID" ] && echo && say "Stopped the API and the tunnel."
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# ---- What must be installed -------------------------------------------------
command -v node >/dev/null || die "Node.js is not installed." "Install it from https://nodejs.org (version 24 or later), then run this again."
[ "$(node -p 'process.versions.node.split(".")[0] >= 24')" = "true" ] || die "Node.js $(node -v) is too old." "Install version 24 or later from https://nodejs.org, then run this again."
if [ "$MODE" = tunnel ] && ! command -v cloudflared >/dev/null; then
  die "cloudflared is not installed. It gives the API a public address." "Run this, then run the script again:" "" "    brew install cloudflared"
fi
command -v ffmpeg >/dev/null || say "FFmpeg is not installed: clips will upload but get no preview or length check. To add it: brew install ffmpeg"

cd "$ROOT" || exit 1
[ -d node_modules ] || { say "Installing server and web app packages (first run only)…"; npm install --no-fund --no-audit >"$LOGS/install.log" 2>&1 || die "npm install failed." "See $LOGS/install.log"; }
[ -d apps/mobile/node_modules ] || { say "Installing phone app packages (first run only, a few minutes)…"; (cd apps/mobile && npm install --no-fund --no-audit) >"$LOGS/install-mobile.log" 2>&1 || die "npm install for the phone app failed." "See $LOGS/install-mobile.log"; }

say "Building the web app…"
npm run build -w @playerplus/web >"$LOGS/web-build.log" 2>&1 || die "The web app did not build." "See $LOGS/web-build.log"

# ---- Clear the ports, but only of our own earlier runs ----------------------
port_pids() { lsof -nP -tiTCP:"$1" -sTCP:LISTEN 2>/dev/null; }
free_port() { # port, what, how we know it is ours
  local pids; pids="$(port_pids "$1")"
  [ -z "$pids" ] && return 0
  if eval "$3"; then
    say "Stopping the $2 that was already running on port $1…"
    kill $pids 2>/dev/null; sleep 1
    [ -n "$(port_pids "$1")" ] && { kill -9 $(port_pids "$1") 2>/dev/null; sleep 1; }
    return 0
  fi
  die "Port $1 is in use by another program (process $(echo $pids | tr '\n' ' '))." "Quit that program, or find it with:  lsof -nP -iTCP:$1 -sTCP:LISTEN" "Then run this again."
}
free_port "$API_PORT" "Player+ API" "curl -s -m 3 http://127.0.0.1:$API_PORT/api/health | grep -q '\"ok\":true'"
free_port "$EXPO_PORT" "Expo server" "curl -s -m 3 http://127.0.0.1:$EXPO_PORT/status | grep -q packager-status"

# An earlier tunnel to the same port (for example from "npm run tunnel") is ours too, and now useless.
OLD_TUNNELS="$(pgrep -f "cloudflared tunnel.*localhost:$API_PORT\$" 2>/dev/null)"
[ -n "$OLD_TUNNELS" ] && { say "Stopping an earlier tunnel…"; kill $OLD_TUNNELS 2>/dev/null; }

# ---- A public address for the API -------------------------------------------
if [ "$MODE" = tunnel ]; then
  say "Opening a public address for the API…"
  : >"$LOGS/tunnel.log"
  cloudflared tunnel --no-autoupdate --url "http://localhost:$API_PORT" >"$LOGS/tunnel.log" 2>&1 &
  CF_PID=$!
  API_URL=""
  for _ in $(seq 1 45); do
    API_URL="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOGS/tunnel.log" | head -1)"
    [ -n "$API_URL" ] && break
    kill -0 "$CF_PID" 2>/dev/null || break
    sleep 1
  done
  [ -n "$API_URL" ] || die "The tunnel did not start. This usually means no internet connection, or a network that blocks Cloudflare." "See $LOGS/tunnel.log" "If your phone and this computer are on the same Wi-Fi, use:  npm run phone -- --lan"
else
  IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)"
  [ -n "$IP" ] || die "This computer has no Wi-Fi address." "Connect to Wi-Fi, or run without --lan to use tunnels."
  API_URL="http://$IP:$API_PORT"
fi

# ---- The API ----------------------------------------------------------------
say "Starting the API…"
PORT="$API_PORT" PUBLIC_URL="$API_URL" node --env-file-if-exists="$ROOT/.env" "$ROOT/services/api/src/server.ts" >"$LOGS/api.log" 2>&1 &
API_PID=$!
for _ in $(seq 1 30); do
  curl -s -m 2 "http://127.0.0.1:$API_PORT/api/health" | grep -q '"ok":true' && break
  kill -0 "$API_PID" 2>/dev/null || die "The API stopped while starting." "See $LOGS/api.log" "$(tail -5 "$LOGS/api.log")"
  sleep 1
done
curl -s -m 2 "http://127.0.0.1:$API_PORT/api/health" | grep -q '"ok":true' || die "The API did not answer." "See $LOGS/api.log"

if [ "$MODE" = tunnel ]; then
  say "Waiting for the public address to come alive (up to a minute)…"
  HOST="${API_URL#https://}"; LIVE=""
  for _ in $(seq 1 45); do
    ADDR="$(dig +short @1.1.1.1 "$HOST" 2>/dev/null | grep -E '^[0-9.]+$' | head -1)"
    if [ -n "$ADDR" ] && curl -s -m 8 --resolve "$HOST:443:$ADDR" "$API_URL/api/health" | grep -q '"ok":true'; then LIVE=yes; break; fi
    sleep 2
  done
  [ -n "$LIVE" ] || die "The public address never answered." "See $LOGS/tunnel.log" "Try again; if it keeps failing, the network here may block tunnels."
fi

echo
bold "──────────────────────────────────────────────────────────────"
bold " Player+ is running"
echo  "   Web app and API:  $API_URL"
[ "$MODE" = tunnel ] && echo "   (same thing on this computer: http://localhost:$API_PORT)"
if grep -q "First run" "$LOGS/api.log"; then
  echo
  bold " An administrator account was just created. Write this down:"
  grep -E "^\s+(email|password):" "$LOGS/api.log"
fi
echo
bold " On your iPhone"
echo  "   1. Install \"Expo Go\" from the App Store (once)."
echo  "   2. When the QR code appears below, scan it with the Camera app"
echo  "      and tap the yellow \"Open in Expo Go\" banner."
echo  "   3. The app already knows the server address. Create an account or sign in."
echo
echo  "   The first load takes a minute or two. Press Ctrl-C here to stop everything."
bold "──────────────────────────────────────────────────────────────"
echo

# ---- Expo, in the foreground so its QR code and keys work -------------------
cd "$ROOT/apps/mobile" || exit 1
export EXPO_PUBLIC_API_URL="$API_URL"
if [ "$MODE" = tunnel ]; then
  npx expo start --tunnel ngrok --port "$EXPO_PORT" --clear
else
  npx expo start --lan --port "$EXPO_PORT" --clear
fi
