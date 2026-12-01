#!/usr/bin/env bash
# SMN-107: sets up an Ubuntu 26.04 server for the Reader. Run once as root (sudo); running it again is safe.
#
#   sudo READER_HOSTS="r2.showmine.com.au r.showmine66.com" \
#        DEPLOY_PUBLIC_KEY="ssh-ed25519 AAAA... github-deploy" \
#        bash deploy/server-setup.sh
#
# READER_HOSTS     the names Caddy serves and gets certificates for (space separated)
# DEPLOY_PUBLIC_KEY the public half of the GitHub Actions deploy key; it can only run the deploy command
# NODE_VERSION     optional, default below (the API server's)
# SETUP_IN_CONTAINER=1 skips systemd, the firewall and SSH (only for testing this script in a container)
#
# See docs/reader-server.md for the whole runbook.
set -euo pipefail

NODE_VERSION="${NODE_VERSION:-26.13.0}"
PM2_VERSION="7.1.1"
YARN_VERSION="1.22.22"
APP_USER="showmine"
APP_DIR="/var/www/showmine-reader"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IN_CONTAINER="${SETUP_IN_CONTAINER:-0}"

say() { printf '\n== %s\n' "$*"; }
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail "run as root (sudo)"
[ -n "${READER_HOSTS:-}" ] || fail "READER_HOSTS is required, for example \"r2.showmine.com.au\""
[ -n "${DEPLOY_PUBLIC_KEY:-}" ] || fail "DEPLOY_PUBLIC_KEY is required (the GitHub deploy key's public half)"
case "$DEPLOY_PUBLIC_KEY" in ssh-ed25519\ *|ssh-rsa\ *|ecdsa-sha2-*) ;; *) fail "DEPLOY_PUBLIC_KEY is not an SSH public key" ;; esac
case "$DEPLOY_PUBLIC_KEY" in *$'\n'*|*$'\r'*) fail "DEPLOY_PUBLIC_KEY must be one line" ;; esac
for host in $READER_HOSTS; do
  [[ "$host" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || fail "not a host name: $host"
done

case "$(uname -m)" in
  aarch64) NODE_ARCH=arm64 ;;
  x86_64) NODE_ARCH=x64 ;;
  *) fail "unsupported machine: $(uname -m)" ;;
esac

say "Packages and security updates"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -yq
apt-get install -yq curl ca-certificates gnupg xz-utils ufw fail2ban unattended-upgrades logrotate \
  debian-keyring debian-archive-keyring apt-transport-https
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF

if [ "$IN_CONTAINER" != "1" ]; then
  say "SSH: keys only, for root too (Vultr logs in as root with the key chosen when the server was made)"
  cat > /etc/ssh/sshd_config.d/10-showmine.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
X11Forwarding no
EOF
  sshd -t
  systemctl reload ssh

  # Vultr's image adds a sudo user "linuxuser" with a locked password and no key: unused here, so removed
  if id linuxuser >/dev/null 2>&1 && [ "$(id -u linuxuser)" -ge 1000 ] && ! pgrep -u linuxuser >/dev/null; then
    say "Removing the unused linuxuser account"
    userdel -r linuxuser 2>/dev/null || userdel linuxuser
  fi

  say "Services a web server does not need"
  for unit in ModemManager.service udisks2.service multipathd.service multipathd.socket snapd.service snapd.socket snapd.seeded.service; do
    systemctl disable --now "$unit" >/dev/null 2>&1 || true
  done

  say "Firewall: SSH, HTTP, HTTPS"
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 443/udp
  ufw --force enable

  say "fail2ban for SSH"
  cat > /etc/fail2ban/jail.d/showmine.local <<'EOF'
[sshd]
enabled = true
EOF
  systemctl enable --now fail2ban
  systemctl restart fail2ban
fi

say "Node ${NODE_VERSION} (${NODE_ARCH})"
NODE_DIR="/opt/node-v${NODE_VERSION}"
if [ ! -x "${NODE_DIR}/bin/node" ]; then
  tmp="$(mktemp -d)"
  file="node-v${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/${file}" -o "${tmp}/${file}"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" -o "${tmp}/SHASUMS256.txt"
  (cd "$tmp" && grep " ${file}\$" SHASUMS256.txt | sha256sum -c -) || fail "Node download does not match its checksum"
  mkdir -p "$NODE_DIR"
  tar -xJf "${tmp}/${file}" -C "$NODE_DIR" --strip-components=1
  rm -rf "$tmp"
fi
ln -sfn "$NODE_DIR" /opt/node
export PATH="/opt/node/bin:$PATH"
npm install -g --no-fund --no-audit "pm2@${PM2_VERSION}" "yarn@${YARN_VERSION}"
# On everyone's PATH, so `pm2 ls` and `yarn` work by hand (their scripts start with "env node")
for tool in node npm npx pm2 yarn; do ln -sfn "/opt/node/bin/$tool" "/usr/local/bin/$tool"; done

say "User ${APP_USER} and ${APP_DIR}"
id "$APP_USER" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$APP_USER"
install -d -o "$APP_USER" -g "$APP_USER" -m 755 "$APP_DIR" "$APP_DIR/releases" "$APP_DIR/shared"
if [ ! -f "$APP_DIR/shared/.env" ]; then
  # Lin fills this in: SHOWMINE_SERVER_KEY=... (the only secret the Reader reads at run time)
  printf 'SHOWMINE_SERVER_KEY=\n' > "$APP_DIR/shared/.env"
fi
chown "$APP_USER:$APP_USER" "$APP_DIR/shared/.env"
chmod 600 "$APP_DIR/shared/.env"
install -o "$APP_USER" -g "$APP_USER" -m 644 "$HERE/ecosystem.config.js" "$APP_DIR/ecosystem.config.js"
install -o root -g root -m 755 "$HERE/showmine-reader-deploy" /usr/local/bin/showmine-reader-deploy

say "Deploy key: it can only run showmine-reader-deploy"
# Root owns the key file and its folder, so code running as showmine (the app, a release) cannot lift the restriction.
# This file holds only the deploy key: running the script again replaces it.
SSH_DIR="/home/${APP_USER}/.ssh"
install -d -o root -g root -m 755 "$SSH_DIR"
printf 'restrict,command="/usr/local/bin/showmine-reader-deploy" %s\n' "$DEPLOY_PUBLIC_KEY" > "$SSH_DIR/authorized_keys"
chown root:root "$SSH_DIR/authorized_keys"
chmod 644 "$SSH_DIR/authorized_keys"

say "PM2 logs rotated daily, 14 kept"
cat > /etc/logrotate.d/showmine-reader <<EOF
/home/${APP_USER}/.pm2/logs/*.log {
  daily
  rotate 14
  compress
  missingok
  notifempty
  copytruncate
}
EOF

if [ "$IN_CONTAINER" != "1" ]; then
  say "PM2 starts with the server"
  env PATH="$PATH" pm2 startup systemd -u "$APP_USER" --hp "/home/${APP_USER}" >/dev/null
fi

say "Caddy"
if ! command -v caddy >/dev/null 2>&1; then
  curl -fsSL 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get install -yq caddy
fi
SITES="$(printf '%s, ' $READER_HOSTS)"
TLS_LINE=""
SITE_TLS="	tls {
		on_demand
	}"
if [ "$IN_CONTAINER" = "1" ]; then
  TLS_LINE="	tls internal"
  SITE_TLS="	tls internal {
		on_demand
	}"
fi
LOG='	log {
		output file /var/log/caddy/reader-access.log {
			roll_size 50MiB
			roll_keep 10
		}
	}'
install -d -o caddy -g caddy /var/log/caddy 2>/dev/null || install -d /var/log/caddy
# Written beside the live one and checked first: a bad file never replaces it (a restart would then fail).
cat > /etc/caddy/Caddyfile.new <<EOF
# Written by deploy/server-setup.sh (SMN-107). Run the script again to change the names.
{
	# SMN-79: a certificate for any other name only once the Reader says it shows a website (pages/api/tls-allowed).
	on_demand_tls {
		ask http://127.0.0.1:3000/api/tls-allowed
	}
}

${SITES%, } {
${TLS_LINE}
	encode zstd gzip
	# Caddy's own certificate question (on_demand_tls below), never asked from outside
	respond /api/tls-allowed* 404
	reverse_proxy 127.0.0.1:3000 {
		# only the sites below may say a request is for a website's own name
		header_up -X-ShowMine-Site
	}
${LOG}
}

# SMN-79: websites on their ShowMine subdomain or own domain. The Reader finds the website by the host (next.config.js rewrites).
https:// {
${SITE_TLS}
	encode zstd gzip
	respond /api/tls-allowed* 404
	reverse_proxy 127.0.0.1:3000 {
		header_up X-ShowMine-Site 1
	}
${LOG}
}

http:// {
	redir https://{host}{uri} 308
}
EOF
caddy fmt --overwrite /etc/caddy/Caddyfile.new
caddy validate --config /etc/caddy/Caddyfile.new --adapter caddyfile
mv /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile
# validate opens the log file as root; Caddy runs as caddy and must own it
chown -R caddy:caddy /var/log/caddy 2>/dev/null || true
if [ "$IN_CONTAINER" != "1" ]; then
  systemctl enable caddy
  # A reload that fails keeps the running configuration; a restart would take the site down.
  if systemctl is-active --quiet caddy; then systemctl reload caddy; else systemctl start caddy; fi
fi

say "Done"
cat <<EOF
Next:
  1. Put the server key in ${APP_DIR}/shared/.env (SHOWMINE_SERVER_KEY=...).
  2. Run the "Deploy" workflow in GitHub (docs/reader-server.md).
  3. Check: curl -fsS https://$(printf '%s' "$READER_HOSTS" | cut -d' ' -f1)/api/health
EOF
