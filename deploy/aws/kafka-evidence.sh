#!/usr/bin/env bash
set -euo pipefail
env_file="${1:?path to protected environment file}"
here="$(cd "$(dirname "$0")" && pwd)"
dc=(docker compose --env-file "$env_file" -f "$here/compose.yaml")
kafka() { "${dc[@]}" exec -T kafka "/opt/kafka/bin/$1" "${@:2}" --bootstrap-server kafka:29092; }
kafka kafka-broker-api-versions.sh
kafka kafka-topics.sh --describe
kafka kafka-consumer-groups.sh --list
kafka kafka-consumer-groups.sh --describe --all-groups
for topic in user.registered booking.requested booking.pending booking.approved booking.declined booking.cancelled ai.requests ai.results ai.decisions; do
  kafka kafka-get-offsets.sh --topic "$topic"
done
