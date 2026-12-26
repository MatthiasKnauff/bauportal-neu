#!/bin/sh
# Klickabläufe (Walkthroughs) – der volle Durchlauf vor jedem Push (etwa drei Stunden), Ergebnis „name: Anzahl Fehler“ je Ablauf.
# Die Abläufe arbeiten in /tmp/pruef (Bilder, Downloads, Protokolle landen dort); dieses Skript legt sie dorthin und startet sie.
#   bash tests/ablaeufe/lauf.sh            – alles (teil14.sh)
#   bash tests/ablaeufe/lauf.sh bzp.mjs    – ein einzelner Ablauf auf frischer Datenbank
# Voraussetzungen: npm run build; PostgreSQL auf Port 5433 (Socket /tmp/pg); Playwright mit Chromium;
# Python für die Hilfsdienste (dienste/); Katalog-Kanal als Ordner in KATALOG_KANAL_DIR (oder /tmp/pruef/kanal.txt);
# für IFC und ORCA die Pfade in /tmp/pruef/ifc.txt bzw. /tmp/pruef/orca.txt (Projektdatei .ava).
set -e
HIER=$(cd "$(dirname "$0")" && pwd)
export BP_REPO=$(cd "$HIER/../.." && pwd)
mkdir -p /tmp/pruef
cp "$HIER"/*.mjs "$HIER"/*.sh "$HIER"/*.py "$HIER"/dateien/* /tmp/pruef/; [ -f /tmp/pruef/smb.txt ] || echo /tmp/pruef-ablage > /tmp/pruef/smb.txt; echo "$BP_REPO" > /tmp/pruef/bp_repo.txt
cd /tmp/pruef
if [ -n "$1" ]; then bash frisch.sh >/dev/null 2>&1; node f2.mjs >/dev/null 2>&1; node "$1"; exit; fi
timeout 14000 bash teil14.sh
