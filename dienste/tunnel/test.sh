#!/bin/sh
# Prüft konfig.sh mit einer Datei wie aus der FRITZ!Box (erfundene Schlüssel).
set -e
cd "$(dirname "$0")"
aus=$(printf '[Interface]\r\nPrivateKey = aaaa\r\nAddress = 192.168.178.201/24,fd00::201/64\r\nDNS = 192.168.178.1,fritz.box\r\n\r\n[Peer]\r\nPublicKey = bbbb\r\nPresharedKey = cccc\r\nAllowedIPs = 192.168.178.0/24,0.0.0.0/0,::/0\r\nEndpoint = beispiel.myfritz.net:51820\r\nPersistentKeepalive = 25\r\n' | sh konfig.sh 192.168.178.20)
fehler=0
pruef() { if echo "$aus" | grep -qx "$1"; then echo "ok   $1"; else echo "FEHLT $1"; fehler=1; fi; }
pruef 'Address = 192.168.178.201/32'
pruef 'AllowedIPs = 192.168.178.20/32'
pruef 'Endpoint = beispiel.myfritz.net:51820'
pruef 'PresharedKey = cccc'
if echo "$aus" | grep -q 'DNS\|0.0.0.0\|::/0'; then echo "FEHLT DNS/0.0.0.0 entfernt"; fehler=1; else echo "ok   DNS und Standardroute entfernt"; fi
exit $fehler
