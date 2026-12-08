#!/bin/sh
# WG_KONFIG: WireGuard-Datei der FRITZ!Box (base64), DATEISERVER_IP: einzige Adresse, die durch den Tunnel darf. Ohne WG_KONFIG: aus.
if [ -z "${WG_KONFIG:-}" ]; then echo "Tunnel: aus (Dateiserver im selben Netz)"; exec sleep infinity; fi
if [ -z "${DATEISERVER_IP:-}" ]; then echo "Tunnel: DATEISERVER_IP fehlt – Tunnel bleibt aus"; exec sleep infinity; fi
mkdir -p /etc/wireguard
echo "$WG_KONFIG" | base64 -d | sh /konfig.sh "$DATEISERVER_IP" > /etc/wireguard/wg0.conf
chmod 600 /etc/wireguard/wg0.conf
trap 'wg-quick down wg0; exit 0' TERM INT
until wg-quick up wg0; do echo "Tunnel: Aufbau fehlgeschlagen – neuer Versuch in 60 s"; sleep 60; done
echo "Tunnel: aufgebaut, Dateiserver $DATEISERVER_IP über $(wg show wg0 endpoints | awk '{print $2}')"
while true; do
  sleep 300 & wait $!
  t=$(wg show wg0 latest-handshakes | awk '{print $2}')
  [ -n "$t" ] && [ "$t" -gt 0 ] && [ $(( $(date +%s) - t )) -gt 600 ] && echo "Tunnel: seit über 10 Minuten keine Verbindung zur FRITZ!Box"
done
