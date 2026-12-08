#!/bin/sh
# WG_KONFIG: WireGuard-Datei der FRITZ!Box (base64), DATEISERVER_IP: einzige Adresse, die durch den Tunnel darf. Ohne WG_KONFIG: aus.
# Stand für den Dateidienst (Verwaltung → Ablage & Server): /tunnel/stand.json
mkdir -p /tunnel
stand() { printf '{"an": %s, "endpunkt": "%s", "handshake": %s}\n' "$1" "$2" "${3:-0}" > /tunnel/stand.json.neu && mv /tunnel/stand.json.neu /tunnel/stand.json; chmod 644 /tunnel/stand.json; }
if [ -z "${WG_KONFIG:-}" ]; then stand false ""; echo "Tunnel: aus (Dateiserver im selben Netz)"; exec sleep infinity; fi
if [ -z "${DATEISERVER_IP:-}" ]; then stand false ""; echo "Tunnel: DATEISERVER_IP fehlt – Tunnel bleibt aus"; exec sleep infinity; fi
mkdir -p /etc/wireguard
echo "$WG_KONFIG" | base64 -d | sh /konfig.sh "$DATEISERVER_IP" > /etc/wireguard/wg0.conf
chmod 600 /etc/wireguard/wg0.conf
trap 'wg-quick down wg0; exit 0' TERM INT
until wg-quick up wg0; do stand true "" 0; echo "Tunnel: Aufbau fehlgeschlagen – neuer Versuch in 60 s"; sleep 60; done
ep=$(awk -F'= *' '/^Endpoint/{print $2}' /etc/wireguard/wg0.conf)   # wie in der Datei (z. B. MyFRITZ-Adresse)
echo "Tunnel: aufgebaut, Dateiserver $DATEISERVER_IP über $ep"
while true; do
  t=$(wg show wg0 latest-handshakes | awk '{print $2}')
  stand true "$ep" "${t:-0}"
  [ -n "$t" ] && [ "$t" -gt 0 ] && [ $(( $(date +%s) - t )) -gt 600 ] && echo "Tunnel: seit über 10 Minuten keine Verbindung zur Gegenstelle"
  sleep 60 & wait $!
done
