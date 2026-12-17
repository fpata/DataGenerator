#!/usr/bin/env bash
# Ubuntu / Debian Linux VPS Setup Script for ANSI SQL Dummy Data Generator
# Usage: sudo bash deploy/setup-vps.sh

set -euo pipefail

APP_DIR="/opt/ansi-sql-generator"
APP_USER="datagenerator"
SERVICE_NAME="ansi-sql-generator"
DOMAIN="mockdata.pioneerautomations.tech"

echo "==> Checking Node.js 22+..."
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 22 ]; then
  echo "==> Installing Node.js 22 LTS via NodeSource..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
echo "Node.js version: $(node -v)"

echo "==> Creating dedicated service user (${APP_USER})..."
if ! id -u "${APP_USER}" >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin "${APP_USER}"
fi

echo "==> Syncing application files to ${APP_DIR}..."
mkdir -p "${APP_DIR}"
cp -r package.json package-lock.json .env.example src public scripts "${APP_DIR}/"
mkdir -p "${APP_DIR}/samples" "${APP_DIR}/data"

echo "==> Installing production npm dependencies..."
(cd "${APP_DIR}" && npm ci --omit=dev)

if [ ! -f "${APP_DIR}/.env" ]; then
  cp "${APP_DIR}/.env.example" "${APP_DIR}/.env"
  echo "==> Created ${APP_DIR}/.env from .env.example (edit PORT if 3000 is already used by aidatacleaner)."
fi

echo "==> Creating and populating SQLite dictionary tables upfront..."
(cd "${APP_DIR}" && node scripts/seed-dictionaries.js)

APP_PORT=$(grep -E '^PORT=' "${APP_DIR}/.env" | cut -d= -f2 | tr -d '[:space:]' || echo "3000")
APP_PORT="${APP_PORT:-3000}"

chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

echo "==> Installing and starting systemd service..."
cp deploy/ansi-sql-generator.service "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"

sleep 2
echo "==> Verifying health endpoint on 127.0.0.1:${APP_PORT}..."
curl -fsS "http://127.0.0.1:${APP_PORT}/api/health"
echo ""
echo "==> Next: Install Nginx virtual host for ${DOMAIN} (without touching aidatacleaner):"
echo "    sudo cp deploy/nginx.conf /etc/nginx/sites-available/${DOMAIN}"
echo "    sudo ln -sf /etc/nginx/sites-available/${DOMAIN} /etc/nginx/sites-enabled/${DOMAIN}"
echo "    sudo nginx -t && sudo systemctl reload nginx"
echo "    sudo certbot --nginx -d ${DOMAIN}"
echo "==> Check logs with: sudo journalctl -u ${SERVICE_NAME} -f"
