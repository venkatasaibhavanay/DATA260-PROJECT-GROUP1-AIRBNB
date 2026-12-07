#!/usr/bin/env bash
set -euo pipefail
dnf install -y docker
install -d -m 755 /usr/local/lib/docker/cli-plugins
temp="$(mktemp)"
trap 'rm -f "$temp"' EXIT
curl -fsSL --retry 3 https://github.com/docker/compose/releases/download/v2.40.3/docker-compose-linux-x86_64 -o "$temp"
printf '%s  %s\n' dba9d98e1ba5bfe11d88c99b9bd32fc4a0624a30fafe68eea34d61a3e42fd372 "$temp" | sha256sum -c -
install -m 755 "$temp" /usr/local/lib/docker/cli-plugins/docker-compose
systemctl enable --now docker
docker version
docker compose version
