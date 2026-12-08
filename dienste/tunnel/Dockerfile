# Tunnel zum Büronetz (08.12.2026): WireGuard-Gegenstelle zur FRITZ!Box des Büros, wenn das Bauportal außer Haus läuft (Cloud).
# Teilt das Netz des Dateidienstes (network_mode: service:dateidienst) – nur der Dateidienst erreicht den Dateiserver, sonst nichts.
FROM alpine:3.20
RUN apk add --no-cache wireguard-tools iproute2 netcat-openbsd
COPY konfig.sh start.sh /
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
CMD ["sh", "/start.sh"]
