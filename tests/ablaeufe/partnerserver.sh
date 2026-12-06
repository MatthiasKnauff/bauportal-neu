#!/bin/bash
# Bauportal + eigener Server des Partnerportals (Port 8100, eigene Datenbank), dann f2 und der Ablauf partnerserver
export PARTNERPORTAL_SCHLUESSEL=test-schluessel-fuer-den-abgleich-0123456789
bash /tmp/pruef/frisch.sh >/dev/null 2>&1; sleep 2
cd /home/claude/bauportal-neu
psql -h /tmp/pg -p 5433 -U postgres -q -c "drop database if exists bp_partner" -c "create database bp_partner"
rm -rf /tmp/bp-partner-daten; mkdir -p /tmp/bp-partner-daten
DRUCKDIENST_URL=http://127.0.0.1:8092 DIENST_SCHLUESSEL=x BAUPORTAL_ROLLE=partnerportal DATABASE_URL=postgres://postgres@127.0.0.1:5433/bp_partner PORT=8100 DATEN_PFAD=/tmp/bp-partner-daten UI_DIR=$PWD/dist/ui nohup node dist/server.mjs > /tmp/pruef/partner.log 2>&1 &
sleep 5
cd tests/ablaeufe && timeout 300 node f2.mjs >/dev/null 2>&1
timeout 400 node partnerserver.mjs 2>&1 | grep -v "^\s*at "
