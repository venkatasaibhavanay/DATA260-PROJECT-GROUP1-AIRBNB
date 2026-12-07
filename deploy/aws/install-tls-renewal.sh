#!/usr/bin/env bash
set -euo pipefail

env_file="$(realpath "${1:?protected Compose environment file required}")"
compose_file="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/compose.yaml"
[[ -f "$env_file" && -f "$compose_file" && "$EUID" -eq 0 ]]

{
  printf '#!/usr/bin/env bash\nset -euo pipefail\n'
  printf 'compose=(docker compose --env-file %q -f %q)\n' "$env_file" "$compose_file"
  printf '"${compose[@]}" --profile tools run --rm --no-deps certbot renew --quiet\n'
  printf '"${compose[@]}" exec -T web nginx -s reload\n'
} | install -m 700 /dev/stdin /usr/local/sbin/staynest-renew-tls
install -m 644 /dev/stdin /etc/systemd/system/staynest-tls-renew.service <<'UNIT'
[Unit]
Description=Renew the StayNest HTTPS certificate
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/staynest-renew-tls
UNIT
install -m 644 /dev/stdin /etc/systemd/system/staynest-tls-renew.timer <<'UNIT'
[Unit]
Description=Check StayNest HTTPS renewal twice daily
[Timer]
OnCalendar=*-*-* 04,16:15:00
Persistent=true
RandomizedDelaySec=20m
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now staynest-tls-renew.timer
