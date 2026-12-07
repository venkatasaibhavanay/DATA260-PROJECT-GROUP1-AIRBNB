#!/usr/bin/env bash
set -euo pipefail
env_file="${1:?path to protected environment file}"
contact="${2:?ACME contact email}"
host="$(awk -F= '$1=="PUBLIC_HOST"{print $2;exit}' "$env_file")"
[[ -n "$host" ]]
here="$(cd "$(dirname "$0")" && pwd)"
compose=(docker compose --env-file "$env_file" -f "$here/compose.yaml")
identifier=(-d "$host")
if [[ "$host" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  identifier=(--preferred-profile shortlived --ip-address "$host")
fi
"${compose[@]}" --profile tools run --rm --no-deps certbot certonly --webroot -w /var/www/acme \
  --cert-name "$host" "${identifier[@]}" --email "$contact" --agree-tos --non-interactive
