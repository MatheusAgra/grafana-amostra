#!/bin/sh
set -eu
: "${GF_SECURITY_ADMIN_PASSWORD:?}" "${VIEWER_PASSWORD:?}" "${GRAFANA_READER_PASSWORD:?}" "${DATABASE_URL:?}"
(
  unset GF_SECURITY_ADMIN_PASSWORD VIEWER_PASSWORD GRAFANA_READER_PASSWORD
  exec node --max-old-space-size=80 /opt/collector/dist/index.js
) &
collector=$!
unset GITHUB_TOKEN DATABASE_URL
export GF_SERVER_ROOT_URL="${RENDER_EXTERNAL_URL:-http://localhost:3000}/"
/bin/sh /opt/infra-start.sh &
grafana=$!
trap 'kill "$collector" "$grafana" 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT
while kill -0 "$collector" && kill -0 "$grafana"; do
  sleep 5
done
exit 1
