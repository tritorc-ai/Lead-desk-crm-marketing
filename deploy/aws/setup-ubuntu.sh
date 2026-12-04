#!/usr/bin/env bash
# First-time setup of the Marketing CRM on a fresh Ubuntu 22.04 / 24.04 server (AWS Lightsail or EC2).
# Run from inside the unzipped program folder:   sudo bash deploy/aws/setup-ubuntu.sh crm.tritorc.com Asia/Kolkata
set -euo pipefail
DOMAIN="${1:-}"; ZONE="${2:-Asia/Kolkata}"
if [ -z "$DOMAIN" ]; then echo "Usage: sudo bash deploy/aws/setup-ubuntu.sh <your.crm.domain> [time zone, default Asia/Kolkata]"; exit 1; fi
if [ "$(id -u)" -ne 0 ]; then echo "Run it with sudo."; exit 1; fi
APP_SRC="$(cd "$(dirname "$0")/../.." && pwd)"
[ -f "$APP_SRC/server.js" ] || { echo "Cannot find server.js next to deploy/ - run this from the unzipped program folder."; exit 1; }

echo "== Time zone: $ZONE"; timedatectl set-timezone "$ZONE"

echo "== Packages"
apt-get update -y
apt-get install -y curl ca-certificates gnupg rsync debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  echo "== Node.js 22 LTS"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null; then
  echo "== Caddy (HTTPS)"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi

echo "== User and folders"
id crm >/dev/null 2>&1 || useradd --system --home /opt/marketing-crm --shell /usr/sbin/nologin crm
mkdir -p /opt/marketing-crm /var/lib/marketing-crm
rsync -a --delete --exclude data --exclude deploy "$APP_SRC"/ /opt/marketing-crm/
if [ -d "$APP_SRC/data" ] && [ -z "$(ls -A /var/lib/marketing-crm 2>/dev/null)" ]; then
  echo "   copying your existing data folder"; rsync -a "$APP_SRC/data"/ /var/lib/marketing-crm/
fi
chown -R root:root /opt/marketing-crm && chmod -R a+rX /opt/marketing-crm
chown -R crm:crm /var/lib/marketing-crm && chmod 750 /var/lib/marketing-crm

echo "== Service"
sed "s#Environment=TZ=.*#Environment=TZ=$ZONE#" "$APP_SRC/deploy/aws/marketing-crm.service" > /etc/systemd/system/marketing-crm.service
systemctl daemon-reload && systemctl enable --now marketing-crm
sleep 3; systemctl --no-pager --lines=5 status marketing-crm || true

echo "== HTTPS for $DOMAIN"
sed "s#CRM_DOMAIN#$DOMAIN#" "$APP_SRC/deploy/aws/Caddyfile.template" > /etc/caddy/Caddyfile
systemctl reload caddy || systemctl restart caddy

echo
echo "Done. Open https://$DOMAIN"
echo "If this is a brand-new data folder: sign in as admin / admin123 and choose a new password at once."
echo "Logs: journalctl -u marketing-crm -f      Restart: sudo systemctl restart marketing-crm"
