#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

export PATH="$HOME/.bun/bin:$HOME/.local/bin:/usr/local/bin:$PATH"

PORT="${PORT:-5173}"
LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"

open_browser_when_ready() {
  if ! command -v xdg-open >/dev/null 2>&1; then
    return 0
  fi
  for _ in $(seq 1 30); do
    if (echo >/dev/tcp/127.0.0.1/"$PORT") >/dev/null 2>&1; then
      xdg-open "http://localhost:$PORT" >/dev/null 2>&1 || true
      return 0
    fi
    sleep 0.5
  done
}

echo "========================================="
echo "       SUN GAMES - Linux Sunucusu        "
echo "========================================="
echo "Yerel Adres : http://localhost:$PORT"
[ -n "$LAN_IP" ] && echo "LAN (Ağ)    : http://$LAN_IP:$PORT"
echo "Durdurmak için Ctrl+C tuşlarına basın."
echo "========================================="

if command -v bun >/dev/null 2>&1; then
  echo "[Sun Games] Bun bulundu!"
  [ ! -d "node_modules" ] && bun install
  open_browser_when_ready &
  exec bun run dev -- --port "$PORT"
elif command -v npm >/dev/null 2>&1; then
  echo "[Sun Games] Node.js / npm bulundu!"
  [ ! -d "node_modules" ] && npm install
  open_browser_when_ready &
  exec npm run dev -- --port "$PORT"
else
  echo "[HATA] Bun veya Node.js (npm) kurulu değil."
  echo "Kurulum: https://bun.sh veya https://nodejs.org"
  read -r -p "Kapatmak için Enter'a basın..." _
  exit 1
fi
