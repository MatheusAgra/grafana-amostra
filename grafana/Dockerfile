FROM grafana/grafana:13.4.0
USER root
RUN apk add --no-cache nginx
COPY nginx.conf /etc/nginx/nginx.conf
USER 472
