#!/usr/bin/env bash
set -euo pipefail
umask 077
set -o noclobber

destination="${1:?usage: create-env.sh /path/to/airbnb.env public.example.com}"
host="${2:?public DNS hostname or IPv4 address required}"
[[ "$host" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || {
  echo "Use a lowercase fully qualified DNS hostname." >&2
  exit 2
}
for tool in openssl tr; do command -v "$tool" >/dev/null; done
mysql_root="$(openssl rand -hex 24)"
mysql_app="$(openssl rand -hex 24)"
mongo_admin="$(openssl rand -hex 24)"
mongo_app="$(openssl rand -hex 24)"
redis="$(openssl rand -hex 24)"
jwt="$(openssl rand -hex 32)"
kafka_id="$(openssl rand -base64 16 | tr -- '+/' '-_' | tr -d '=\n')"
cat > "$destination" <<EOF
PUBLIC_HOST=$host
AIRBNB_RELEASE=staynest-final
MYSQL_ROOT_PASSWORD=$mysql_root
MYSQL_PASSWORD=$mysql_app
MONGO_ADMIN_PASSWORD=$mongo_admin
MONGO_APP_PASSWORD=$mongo_app
REDIS_PASSWORD=$redis
JWT_SECRET=$jwt
JWT_EXPIRY_MINUTES=30
KAFKA_CLUSTER_ID=$kafka_id
KAFKA_RETENTION_HOURS=168
EOF
printf 'Created private configuration at %s\n' "$destination"
