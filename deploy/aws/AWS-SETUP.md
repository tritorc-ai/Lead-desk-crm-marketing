# Hosting the Marketing CRM on AWS

The CRM is one small Node.js program that keeps its data in a folder of files. On AWS it runs on **one small Linux server** with a permanent disk, behind **Caddy**, which gives it HTTPS automatically. Plan on about an hour the first time.

What you need before starting:
- Access to the AWS account (Lightsail, or EC2 if you prefer).
- Access to the DNS of your domain, to create `crm.tritorc.com` or similar.
- The CRM zip, and the current `data` folder from the office PC.

> Not suitable: S3, CloudFront or Amplify hosting (static files only), Lambda / "serverless", and auto-scaling groups. The CRM must be a single server with a permanent disk.

---

## 1. Create the server (Lightsail)

1. In the AWS console, open **Lightsail → Create instance**.
2. Choose the **Region**: Mumbai (`ap-south-1`) if most users are in India, Bahrain (`me-south-1`) or UAE (`me-central-1`) if most are in the Gulf.
3. Choose **Linux/Unix → OS Only → Ubuntu 24.04 LTS** (22.04 also works).
4. Choose a plan with **2 GB memory**. That is enough for tens of thousands of leads.
5. Name it `marketing-crm` and create it.
6. Open **Networking**:
   - **Attach a static IP**. The address must never change, because Brevo and your DNS point to it.
   - In the **IPv4 firewall** keep **SSH (22)** and add **HTTPS (443)** and **HTTP (80)**. Port 80 is only used to obtain the certificate; Caddy redirects it to HTTPS.
   - Optional, stricter: limit **SSH (22)** to your office IP address.
7. Open **Snapshots** and turn on **Automatic snapshots** (daily). This is your disaster-recovery copy of the whole server.

On EC2 the equivalent is: a t3.small Ubuntu instance, an Elastic IP, a security group with 22/80/443, and Data Lifecycle Manager for daily EBS snapshots.

## 2. Point your domain at it

At your DNS provider, add an **A record**:

| Name | Type | Value |
|---|---|---|
| `crm` (for `crm.tritorc.com`) | A | *the static IP from step 1* |

Wait until `ping crm.tritorc.com` answers with that IP (usually minutes, sometimes an hour). Caddy can only get the HTTPS certificate once this works.

## 3. Copy the program and your data to the server

1. On the office PC, **stop the CRM** (close its window) so the data is not changing.
2. Unzip the CRM program.
3. Copy the office **`data` folder** inside the unzipped folder, next to `server.js`.
   - This brings your leads and your users with their passwords.
   - Without it, a brand-new CRM starts with `admin / admin123`. Never open a fresh install to the internet without changing that password immediately.
4. Upload the folder to the server. Two ways:
   - **Lightsail**: zip the folder, then use the browser SSH window's upload button.
   - **From a PC with OpenSSH**: `scp -r marketing-crm ubuntu@<static-ip>:~/`

## 4. Run the setup script (one command)

In the server's SSH window:

```bash
cd ~/marketing-crm
sudo bash deploy/aws/setup-ubuntu.sh crm.tritorc.com Asia/Kolkata
```

Replace the domain with yours. The time zone sets what "today" means for follow-ups, reminders and the financial year: use `Asia/Riyadh` or `Asia/Dubai` if the team works on Gulf time.

The script does all of this:
- Sets the server's time zone.
- Installs Node.js 22 LTS and Caddy.
- Creates a locked-down `crm` user.
- Puts the program in `/opt/marketing-crm` and your data in `/var/lib/marketing-crm`.
- Installs the CRM as a service that starts with the server and restarts itself after a crash.
- Configures HTTPS for your domain.

When it finishes, open `https://crm.tritorc.com` and sign in.

## 5. Connect Brevo, Claude and ERPNext (all optional)

The API keys live in the data folder, so if you copied the office `data` folder they are already there. Otherwise add them in the CRM under **Admin**:

- **Brevo e-mail.** If Brevo's **Security → Authorised IPs** setting is on in your Brevo account, add the server's static IP there, or Brevo will refuse the CRM's requests.
- **Ask Claude.** Uses the Anthropic API key. Usage is billed by Anthropic per request. Customer details of the lead being discussed are sent to the API when someone uses it.
- **ERPNext.** Admin → ERPNext. Off until switched on, read-only towards ERPNext, and changes can be previewed before applying. If ERPNext only accepts requests from known addresses, allow the server's static IP.

## 6. Give the team access

- **Accounts:** Admin → Users → add each person with a temporary password. They must choose their own at first sign-in, at least 8 characters.
- **Lockout:** after 5 wrong passwords, that user ID is locked for 5 minutes from that address.
- **Address:** send people the `https://` address. Bookmarks to the old office address will not work.

## 7. Daily running

| Task | Command (in the server's SSH window) |
|---|---|
| Is it running? | `systemctl status marketing-crm` |
| See the log live | `journalctl -u marketing-crm -f` |
| Restart | `sudo systemctl restart marketing-crm` |
| Install a new version | Upload and unzip the new zip, then from inside it: `sudo bash deploy/aws/update.sh` |
| Where is the data | `/var/lib/marketing-crm` |
| CRM's own backups | `/var/lib/marketing-crm/backups` (also downloadable under Admin → Backup) |

`update.sh` makes a dated safety copy of the data in `/var/backups/marketing-crm/` before replacing the program and keeps the last 10. Data is never overwritten by an update.

### Off-site backup (recommended)

Lightsail snapshots live in the same AWS account. For a second copy elsewhere, `deploy/aws/backup-to-s3.sh` sends a nightly archive to an S3 bucket; the instructions are at the top of the file. You can also simply download a backup from Admin → Backup to OneDrive from time to time.

## 8. Costs (approximate; check current AWS pricing)

| Item | Approximate cost |
|---|---|
| Lightsail 2 GB instance | about USD 10–12 a month |
| Static IP | free while attached |
| Automatic snapshots | a few dollars a month |
| HTTPS certificate | free (Let's Encrypt via Caddy) |
| Brevo and Claude | billed by those companies |

## Troubleshooting

- **Browser says the site cannot be reached.** Check that the Lightsail firewall has ports 80 and 443 open, and that the DNS A record points at the static IP. Then `sudo systemctl status caddy`.
- **Certificate errors.** Caddy retries automatically once DNS is correct. See its log with `journalctl -u caddy -f`.
- **"502 Bad Gateway".** The CRM itself is not running. See `journalctl -u marketing-crm -n 50`.
- **Dates are a day off near midnight.** Check the time zone: `timedatectl`, and the `TZ=` line in `/etc/systemd/system/marketing-crm.service`.
