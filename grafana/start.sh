#!/bin/sh
set -eu
case "$VIEWER_PASSWORD" in
  *[!a-zA-Z0-9]*) echo "Use uma senha alfanumérica para viewer"; exit 1;;
esac
nginx -e stderr
(
  api=http://127.0.0.1:3001/api
  until curl -fs "$api/health" >/dev/null; do sleep 2; done
  admin() { curl -fs -u "admin:$GF_SECURITY_ADMIN_PASSWORD" "$@"; }
  admin -X PATCH -H "Content-Type: application/json" --data '{"homeDashboardUID":"infra-citi"}' "$api/org/preferences" >/dev/null ||
    echo "Falha ao definir o painel inicial."
  if ! admin "$api/users/lookup?loginOrEmail=viewer" >/dev/null; then
    printf '{"name":"Leitura","login":"viewer","email":"viewer@infra.invalid","password":"%s"}' "$VIEWER_PASSWORD" |
      admin -H 'Content-Type: application/json' --data-binary @- "$api/admin/users" >/dev/null ||
      echo "Falha ao criar viewer. Confira o acesso administrativo."
  fi
) &
unset VIEWER_PASSWORD
exec /run.sh
