#!/usr/bin/env bash
# OPTIONAL off-site copy: send a dated archive of the data folder to an S3 bucket every night.
# Needs the AWS CLI (sudo apt install awscli) and permission to write to the bucket (an IAM role on EC2, or `aws configure`).
# Install:  sudo cp deploy/aws/backup-to-s3.sh /usr/local/bin/crm-backup-to-s3 && sudo chmod +x /usr/local/bin/crm-backup-to-s3
# Daily at 01:30:  echo "30 1 * * * root /usr/local/bin/crm-backup-to-s3 s3://YOUR-BUCKET/crm" | sudo tee /etc/cron.d/crm-s3
set -euo pipefail
DEST="${1:?Usage: backup-to-s3.sh s3://bucket/folder}"
F=/tmp/crm-data-$(date +%Y%m%d-%H%M).tar.gz
tar -czf "$F" -C /var/lib marketing-crm
aws s3 cp "$F" "$DEST/" --only-show-errors && rm -f "$F"
