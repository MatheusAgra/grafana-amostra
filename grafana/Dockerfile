FROM grafana/grafana:13.4.0
USER root
RUN apk add --no-cache nginx
COPY nginx.conf /etc/nginx/nginx.conf
USER 472
COPY infra/ /usr/share/grafana/public/infra/
COPY dashboards/ /var/lib/grafana/dashboards/
COPY provisioning/ /etc/grafana/provisioning/
COPY start.sh /opt/infra-start.sh
ENV SCORECARD_USER=grafana_reader SCORECARD_HOST=postgres:5432 SCORECARD_DB=scorecard SCORECARD_SSL=disable
ENTRYPOINT ["/bin/sh", "/opt/infra-start.sh"]
