#!/usr/bin/env bash
# Install a new version of the program. Data is never touched (it lives in /var/lib/marketing-crm).
# Unzip the new version anywhere on the server, then from inside it:   sudo bash deploy/aws/update.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run it with sudo."; exit 1; }
APP_SRC="$(cd "$(dirname "$0")/../.." && pwd)"
[ -f "$APP_SRC/server.js" ] || { echo "Run this from the unzipped new version."; exit 1; }
STAMP=$(date +%Y%m%d-%H%M%S); mkdir -p /var/backups/marketing-crm
echo "== Safety copy of the data: /var/backups/marketing-crm/data-$STAMP.tar.gz"
tar -czf /var/backups/marketing-crm/data-$STAMP.tar.gz -C /var/lib marketing-crm
ls -1t /var/backups/marketing-crm/data-*.tar.gz | tail -n +11 | xargs -r rm -f   # keep the last 10
echo "== New program files"
systemctl stop marketing-crm
rsync -a --delete --exclude data --exclude deploy "$APP_SRC"/ /opt/marketing-crm/
chown -R root:root /opt/marketing-crm && chmod -R a+rX /opt/marketing-crm
systemctl start marketing-crm; sleep 3
systemctl --no-pager --lines=8 status marketing-crm || true
echo "Updated. Ask everyone to press Ctrl+F5 once."
