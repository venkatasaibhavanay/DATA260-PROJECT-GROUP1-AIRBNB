#!/usr/bin/env bash
set -euo pipefail
env_file="${1:?path to protected environment file}"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
dc=(docker compose --env-file "$env_file" -f "$here/compose.yaml")
"${dc[@]}" run --rm --no-deps -T -v "$root:/release:ro" -w /release property python - <<'PY'
import json
from sqlalchemy import create_engine, text
from scripts.load_property_seed import SEED, load, invalidate_cache
from shared.config import InfraSettings

settings = InfraSettings()
engine = create_engine(settings.mysql_url)
with engine.connect() as connection:
    for table in ('properties', 'property_photos', 'property_amenities', 'availability_blocks'):
        if connection.execute(text(f'SELECT COUNT(*) FROM {table}')).scalar():
            raise SystemExit(f'Seeding stopped: {table} is populated.')
fixture = json.loads(SEED.read_text())
load(engine, fixture)
print(invalidate_cache(settings, [property['property_id'] for property in fixture['properties']]))
print(f"Loaded {len(fixture['properties'])} project fixture properties. New bookings require verified host ownership.")
PY
