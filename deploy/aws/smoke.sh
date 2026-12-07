#!/usr/bin/env bash
set -euo pipefail
config="${1:?usage: smoke.sh /path/to/airbnb.env https://public.example.com}"
origin="${2:?HTTPS origin required}"
[[ "$origin" == https://* ]] || { echo "HTTPS required." >&2; exit 2; }
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dc=(docker compose --env-file "$config" -f "$here/compose.yaml")
curl --fail --silent --show-error --max-time 10 "$origin/healthz" >/dev/null
curl --fail --silent --show-error --max-time 10 "$origin/" >/dev/null
for entry in user:8101 property:8111 booking:8121 messaging:8131 ai:8141 analytics:8151; do
  service="${entry%:*}"
  port="${entry#*:}"
  "${dc[@]}" exec -T "$service" python - "$port" <<'PY'
from json import load
from sys import argv
from urllib.request import urlopen

for path in ("/health", "/health/dependencies"):
    with urlopen(f"http://127.0.0.1:{argv[1]}{path}", timeout=15) as response:
        payload = load(response)
        if payload.get("status") != "ok":
            raise SystemExit(f"{path}: {payload.get('status')}")
        print(f"{path}: ok")
PY
done
"${dc[@]}" logs --tail 20 kafka-init
"${dc[@]}" ps --all
