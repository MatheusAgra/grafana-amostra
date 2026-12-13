#!/bin/sh
set -euC
umask 077
test ! -e .env || { echo ".env já existe. Arquivo preservado."; exit 1; }
for key in POSTGRES_PASSWORD GRAFANA_READER_PASSWORD GF_SECURITY_ADMIN_PASSWORD VIEWER_PASSWORD; do
  value=$(openssl rand -hex 20)
  export "$key=$value"
done
sed -e "s/^POSTGRES_PASSWORD=$/&$POSTGRES_PASSWORD/" \
    -e "s/^GRAFANA_READER_PASSWORD=$/&$GRAFANA_READER_PASSWORD/" \
    -e "s/^VIEWER_PASSWORD=$/&$VIEWER_PASSWORD/" \
    -e "s/^GF_SECURITY_ADMIN_PASSWORD=$/&$GF_SECURITY_ADMIN_PASSWORD/" .env.example > .env
