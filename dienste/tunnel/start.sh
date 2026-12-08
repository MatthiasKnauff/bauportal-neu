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
# Meldungen für die Deploy-Automatik (liest das Protokoll): „verbunden“ beim ersten Kontakt, „keine Antwort“ nach 2 Minuten ohne,
# „Dateiserver … erreichbar / nicht erreichbar“ bei jedem Wechsel
seit=$(date +%s); kontakt=""; ds=""
while true; do
  t=$(wg show wg0 latest-handshakes | awk '{print $2}'); t=${t:-0}
  stand true "$ep" "$t"
  jetzt=$(date +%s)
  if [ "$t" -gt 0 ] && [ $(( jetzt - t )) -le 600 ]; then k=ja
  elif [ "$t" -gt 0 ] || [ $(( jetzt - seit )) -ge 120 ]; then k=nein
  else k=""; fi
  # Die MyFRITZ-Adresse löst WireGuard nur beim Start auf – bekommt der Router (z. B. nach einem Neustart) eine neue öffentliche
  # Adresse, klopft der Tunnel sonst ewig an der alten an. Ohne Antwort seit über 135 s: Gegenstelle neu auflösen.
  if [ "$t" -eq 0 ] || [ $(( jetzt - t )) -gt 135 ]; then
    for pk in $(wg show wg0 peers); do wg set wg0 peer "$pk" endpoint "$ep" 2>/dev/null; done
  fi
  if [ -n "$k" ] && [ "$k" != "$kontakt" ]; then
    kontakt=$k
    [ "$k" = ja ] && echo "Tunnel: verbunden mit der Gegenstelle $ep" \
                  || echo "Tunnel: keine Antwort der Gegenstelle $ep – VPN-Verbindung im Router prüfen"
  fi
  if nc -z -w 3 "$DATEISERVER_IP" 445 2>/dev/null; then neu=ja; else neu=nein; fi
  if [ "$neu" != "$ds" ]; then
    ds=$neu
    [ "$ds" = ja ] && echo "Tunnel: Dateiserver $DATEISERVER_IP erreichbar" || echo "Tunnel: Dateiserver $DATEISERVER_IP nicht erreichbar"
  fi
  sleep 20 & wait $!
done
