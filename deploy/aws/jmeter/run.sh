#!/usr/bin/env bash
set -euo pipefail
umask 077
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
host="${1:?usage: run.sh host dashboard|ingest threads loops [ramp_seconds]}"
plan="${2:?dashboard or ingest required}"
threads="${3:?thread count required}"
loops="${4:?loop count required}"
ramp="${5:-10}"
protocol="${JMETER_PROTOCOL:-https}"
port="${JMETER_PORT:-443}"
[[ "$port" =~ ^[1-9][0-9]{0,4}$ && "$port" -le 65535 ]] || exit 2
case "$protocol" in
  https) ;;
  http) [[ "$host" == 127.0.0.1 || "$host" == localhost ]] || exit 2 ;;
  *) exit 2 ;;
esac
[[ "$host" =~ ^[a-z0-9.-]+$ && "$threads" =~ ^[1-9][0-9]*$ && "$loops" =~ ^[1-9][0-9]*$ && "$ramp" =~ ^[1-9][0-9]*$ ]] || exit 2
case "$plan" in dashboard|ingest) ;; *) exit 2 ;; esac
if [ -z "${AIRBNB_JMETER_TOKEN:-}" ]; then
  read -r -s -p "Short-lived $plan bearer token: " AIRBNB_JMETER_TOKEN
  echo
fi
[ -n "$AIRBNB_JMETER_TOKEN" ] || exit 2
export AIRBNB_JMETER_TOKEN
export JVM_ARGS="${JVM_ARGS:-} -Duser.timezone=UTC"
curl -fsS --max-time 10 "$protocol://$host:$port/healthz" >/dev/null
out="$(mktemp -d "${TMPDIR:-/tmp}/airbnb-jmeter.XXXXXXXX")"
printf 'Results directory: %s\n' "$out"
"${JMETER:-jmeter}" -n -q "$here/client.properties" -t "$here/$plan.jmx" \
  -l "$out/results.jtl" -j "$out/jmeter.log" -e -o "$out/report" \
  -Jhost="$host" -Jport="$port" -Jprotocol="$protocol" -Jthreads="$threads" -Jloops="$loops" -Jramp="$ramp"
python3 - "$out/results.jtl" <<'PY'
import csv
import sys

with open(sys.argv[1], newline="") as results:
    rows = list(csv.DictReader(results))
failures = sum(row.get("success", "").lower() != "true" for row in rows)
print(f"{len(rows)} samples, {failures} failed")
raise SystemExit(not rows or failures > 0)
PY
