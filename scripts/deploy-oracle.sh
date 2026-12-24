#!/usr/bin/env bash
# ==============================================================================
# SUN GAMES — Oracle Cloud Always Free (Ubuntu 22.04/24.04 ARM/x64) Tek Komut Kurulum
# Kullanım:
#   curl -fsSL https://raw.githubusercontent.com/Kadir-72I/Sun-games/main/scripts/deploy-oracle.sh | sudo bash
# Veya kendi alan adınla (DuckDNS vb.):
#   curl -fsSL https://raw.githubusercontent.com/Kadir-72I/Sun-games/main/scripts/deploy-oracle.sh | sudo DOMAIN=sungames.duckdns.org bash
# ==============================================================================
set -euo pipefail

REPO_URL="https://github.com/Kadir-72I/Sun-games.git"
APP_DIR="/opt/sun-games"
APP_PORT=5173

echo ""
echo "======================================================"
echo "  SUN GAMES — Oracle Cloud Always Free Kurulumu"
echo "======================================================"
echo ""

if [ "$(id -u)" -ne 0 ]; then
  echo "[HATA] Lutfen root/sudo ile calistir: sudo bash deploy-oracle.sh"
  exit 1
fi

# 1. Temel paketler + Node.js 22 LTS + Caddy (otomatik ucretsiz HTTPS + WSS)
echo "[1/6] Paketler, Node.js 22 ve Caddy kuruluyor..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg --yes
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

# 2. Projeyi cek veya guncelle
echo "[2/6] Sun Games GitHub deposu indiriliyor/guncelleniyor..."
if [ -d "$APP_DIR/.git" ]; then
  cd "$APP_DIR"
  git fetch origin main
  git reset --hard origin/main
else
  rm -rf "$APP_DIR"
  git clone --depth 1 "$REPO_URL" "$APP_DIR"
  cd "$APP_DIR"
fi

# 3. Bagimliliklari kur & uretim derlemesi al
echo "[3/6] Bagimliliklar kuruluyor ve uretim derlemesi (build:prod) aliniyor..."
npm ci --no-audit --no-fund
npm run build:prod

# 4. Systemd servisi (sunucu kapanirsa veya yeniden baslarsa otomatik acilir!)
echo "[4/6] systemd servisi (sun-games.service) yapilandiriliyor..."
cat >/etc/systemd/system/sun-games.service <<EOF
[Unit]
Description=Sun Games Multiplayer Server
After=network.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
Environment=PORT=$APP_PORT
ExecStart=$(command -v node) $APP_DIR/dist-server/server.cjs
Restart=always
RestartSec=2
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable sun-games.service
systemctl restart sun-games.service

# 5. Ubuntu guvenlik duvari (iptables + ufw) 80/443/5173 portlarini ac
echo "[5/6] Guvenlik duvari portlari (80, 443, 5173) aciliyor..."
if command -v ufw >/dev/null 2>&1 && ufw status | grep -qi "active"; then
  ufw allow 80/tcp || true
  ufw allow 443/tcp || true
  ufw allow 5173/tcp || true
fi
# Oracle Cloud Ubuntu imajlarinda varsayilan iptables DROP kurali olabilir:
iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT 2>/dev/null || true
iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT 2>/dev/null || true
iptables -I INPUT 6 -m state --state NEW -p tcp --dport 5173 -j ACCEPT 2>/dev/null || true
if command -v netfilter-persistent >/dev/null 2>&1; then
  netfilter-persistent save || true
fi

# 6. Caddy Ters Vekil + Otomatik Ucretsiz HTTPS/WSS (sslip.io veya ozel DOMAIN)
echo "[6/6] Caddy otomatik HTTPS/WSS yapilandiriliyor..."
PUBLIC_IP="$(curl -4 -fsSL https://ifconfig.me || curl -4 -fsSL https://api.ipify.org || echo '')"
TARGET_DOMAIN="${DOMAIN:-}"
if [ -z "$TARGET_DOMAIN" ] && [ -n "$PUBLIC_IP" ]; then
  TARGET_DOMAIN="${PUBLIC_IP//./-}.sslip.io"
fi

if [ -n "$TARGET_DOMAIN" ]; then
  cat >/etc/caddy/Caddyfile <<EOF
$TARGET_DOMAIN {
  encode zstd gzip
  reverse_proxy 127.0.0.1:$APP_PORT {
    flush_interval -1
  }
}

:80 {
  encode zstd gzip
  reverse_proxy 127.0.0.1:$APP_PORT {
    flush_interval -1
  }
}
EOF
else
  cat >/etc/caddy/Caddyfile <<EOF
:80 {
  encode zstd gzip
  reverse_proxy 127.0.0.1:$APP_PORT {
    flush_interval -1
  }
}
EOF
fi

systemctl enable caddy
systemctl restart caddy

echo ""
echo "======================================================"
echo "  SUN GAMES ORACLE CLOUD SUNUCUSU HAZIR!"
echo "======================================================"
if [ -n "$TARGET_DOMAIN" ]; then
  echo "  HTTPS Adresi (Onerilen) : https://$TARGET_DOMAIN"
fi
if [ -n "$PUBLIC_IP" ]; then
  echo "  HTTP IP Adresi          : http://$PUBLIC_IP"
fi
echo ""
echo "  Guncellemek icin ayni komutu tekrar calistirman yeterli!"
echo "  Durum kontrolu          : sudo systemctl status sun-games"
echo "======================================================"
