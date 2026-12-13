FROM node:20-alpine AS build
WORKDIR /app
COPY collector/package*.json ./
RUN npm ci --no-audit
COPY collector/tsconfig.json .
COPY collector/src src
RUN npm run build && npm prune --omit=dev --no-audit
FROM grafana/grafana:13.4.0
USER root
RUN apk add --no-cache nginx nodejs ca-certificates
COPY supabase/ca.crt /usr/local/share/ca-certificates/supabase.crt
RUN update-ca-certificates
COPY --from=build /app /opt/collector
COPY grafana/nginx.conf /etc/nginx/nginx.conf
RUN sed -i 's/collector:8080/127.0.0.1:8080/' /etc/nginx/nginx.conf
COPY grafana/infra/ /usr/share/grafana/public/infra/
COPY grafana/dashboards/ /var/lib/grafana/dashboards/
COPY grafana/provisioning/ /etc/grafana/provisioning/
COPY grafana/start.sh /opt/infra-start.sh
COPY scripts/render-start.sh /opt/render-start.sh
ENV COMBINED_SERVICE=true DB_MANAGED_EXTERNALLY=true GF_SERVER_HTTP_PORT=3001 GF_SERVER_HTTP_ADDR=127.0.0.1 \
    GF_AUTH_ANONYMOUS_ENABLED=false GF_USERS_ALLOW_SIGN_UP=false GF_SECURITY_COOKIE_SECURE=true \
    GF_USERS_DEFAULT_LANGUAGE=pt-BR GF_PLUGINS_PREINSTALL_DISABLED=true SCORECARD_DB=postgres SCORECARD_SSL=verify-full \
    NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/supabase.crt
USER 472
ENTRYPOINT ["/bin/sh","/opt/render-start.sh"]
