#!/usr/bin/env bash
# Builds the images, applies database migrations and (re)starts TaskBan (docker-compose.yml).
# Public site: https://taskban.aban.dev through /opt/infrastructure/nginx/conf.d/taskban.conf.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env.docker ] || { echo "✗ .env.docker is missing (see .env.example)" >&2; exit 1; }
dc() { docker compose --env-file .env.docker "$@"; }

# NEXT_PUBLIC_* are baked into the client bundle at build time.
args=()
for name in NEXT_PUBLIC_SERVER_URL NEXT_PUBLIC_REALTIME_URL NEXT_PUBLIC_GOOGLE_CLIENT_ID; do
  args+=(--build-arg "$name=$(sed -n "s/^$name=//p" .env.docker)")
done

# Uploads live on the host; the app runs as uid 1001.
[ -d /home/app/taskban-media ] || { mkdir -p /home/app/taskban-media && chown 1001:1001 /home/app/taskban-media; }

echo "→ building images"
dc --profile tools build "${args[@]}"
echo "→ migrating"
dc --profile tools run --rm -T migrate </dev/null
echo "→ starting"
dc up -d taskban realtime

for name in taskban taskban-realtime; do
  waited=0
  until [ "$(docker inspect -f '{{.State.Health.Status}}' "$name")" = healthy ]; do
    if [ "$waited" -ge 180 ]; then
      echo "✗ $name is not healthy" >&2
      docker logs --tail 40 "$name" >&2
      exit 1
    fi
    sleep 2
    waited=$((waited + 2))
  done
done
echo "✓ deployed"
