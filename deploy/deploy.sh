#!/usr/bin/env bash
# Deploys or updates RemitWise on a web server (run on Web01 and on Web02).
# Usage:  sudo bash deploy/deploy.sh web-01        (or web-02)
set -euo pipefail

SERVER_NAME="${1:-$(hostname)}"
APP_DIR=/var/www/remitwise
REPO_URL="${REPO_URL:-https://github.com/YOUR_GITHUB_USERNAME/remitwise.git}"
APP_USER="${APP_USER:-ubuntu}"

echo "==> Installing Node.js 20 and Nginx (skipped if present)"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
command -v nginx >/dev/null || apt-get install -y nginx
command -v git >/dev/null || apt-get install -y git

echo "==> Fetching code"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone "$REPO_URL" "$APP_DIR"
fi
chown -R "$APP_USER":"$APP_USER" "$APP_DIR"

echo "==> Installing production dependencies"
cd "$APP_DIR"
sudo -u "$APP_USER" npm ci --omit=dev

if [ ! -f .env ]; then
  echo "==> Creating .env (edit it to add your API key)"
  cp .env.example .env
  sed -i "s/^SERVER_NAME=.*/SERVER_NAME=$SERVER_NAME/" .env
  sed -i "s/^TRUST_PROXY=.*/TRUST_PROXY=2/" .env
  chmod 600 .env
  chown "$APP_USER":"$APP_USER" .env
fi

echo "==> Configuring systemd"
sed "s/^User=.*/User=$APP_USER/" deploy/remitwise.service > /etc/systemd/system/remitwise.service
systemctl daemon-reload
systemctl enable remitwise
systemctl restart remitwise

echo "==> Configuring Nginx"
cp deploy/nginx-web.conf /etc/nginx/sites-available/remitwise
ln -sf /etc/nginx/sites-available/remitwise /etc/nginx/sites-enabled/remitwise
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo "==> Health check"
sleep 2
curl -fsS http://127.0.0.1/api/health && echo
echo "Done. $SERVER_NAME is serving RemitWise on port 80."
