#!/bin/sh
# frische Datenbank und frisch gestartetes Programm für die Abläufe
BP_REPO=${BP_REPO:-$(cat /tmp/pruef/bp_repo.txt)}; cd "$BP_REPO"
pg_isready -h /tmp/pg -p 5433 >/dev/null || { su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pg/data -o '-p 5433 -k /tmp/pg' -l /tmp/pg/log start" >/dev/null 2>&1; sleep 2; }
/tmp/pruef/dienste.sh
pkill -f "dist/server.mjs"; sleep 1
rm -rf /tmp/bp-ablauf-daten; mkdir -p /tmp/bp-ablauf-daten
psql -h /tmp/pg -p 5433 -U postgres -q -c "drop database if exists bp_dev" -c "create database bp_dev"
BUERO_PROJEKTNUMMER=1 WETTER_URL=http://127.0.0.1:8096/wetter WETTER_GEO_URL=http://127.0.0.1:8096 ALKIS_URL=http://127.0.0.1:8096/alkis DGM_URL=http://127.0.0.1:8096/dgm WMS_NRW_URL=http://127.0.0.1:8096 WMTS_NRW_URL=http://127.0.0.1:8096 BKG_URL=http://127.0.0.1:8096 LOD2_URL=http://127.0.0.1:8096/3dg DATEN_PFAD=/tmp/bp-ablauf-daten DIENST_SCHLUESSEL=x DATEIDIENST_URL=http://127.0.0.1:8090 IFCDIENST_URL=http://127.0.0.1:8091 DRUCKDIENST_URL=http://127.0.0.1:8092 KIDIENST_URL=http://127.0.0.1:8093 KATALOG_KANAL=http://127.0.0.1:8094 OFFICE_INTERN_URL=http://127.0.0.1:9980 OFFICE_WOPI_URL=http://127.0.0.1:8000 UI_DIR=$PWD/dist/ui nohup node dist/server.mjs > /tmp/pruef/app.log 2>&1 &
# warten, bis das Programm antwortet (statt fester 4 s: auf einer langsamen Maschine war es manchmal noch nicht da)
for i in $(seq 1 60); do curl -s -o /dev/null localhost:8000/health && break; sleep 0.5; done
