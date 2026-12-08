#!/bin/sh
# Macht aus der WireGuard-Datei der FRITZ!Box (Einzelgerät) die Datei für den Tunnel: nur der Dateiserver geht durch den Tunnel.
#   AllowedIPs → nur <Dateiserver>/32 · Address → nur die erste IPv4-Adresse als /32 · DNS weg (die Namen löst Docker auf)
# Aufruf: konfig.sh <Dateiserver-IP> < fritzbox.conf > wg0.conf
ZIEL="$1"
awk -v ziel="$ZIEL" '
  /^[[:space:]]*DNS[[:space:]]*=/ { next }
  /^[[:space:]]*Address[[:space:]]*=/ {
    n = split(substr($0, index($0, "=") + 1), a, ",")
    for (i = 1; i <= n; i++) { gsub(/[[:space:]]/, "", a[i]); if (a[i] ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/) { sub(/\/.*/, "", a[i]); print "Address = " a[i] "/32"; break } }
    next
  }
  /^[[:space:]]*AllowedIPs[[:space:]]*=/ { print "AllowedIPs = " ziel "/32"; next }
  { sub(/\r$/, ""); print }
'
