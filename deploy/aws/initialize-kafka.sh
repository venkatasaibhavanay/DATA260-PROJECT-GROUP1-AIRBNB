#!/usr/bin/env bash
set -euo pipefail
bash /scripts/create-topics.sh
for topic in ai.parsed ai.parsed.dlq; do
  /opt/kafka/bin/kafka-configs.sh --bootstrap-server kafka:29092 \
    --entity-type topics --entity-name "$topic" --alter --add-config max.message.bytes=4194304
done
