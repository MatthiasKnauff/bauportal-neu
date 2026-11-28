#!/bin/sh
# Hilfsdienste für die Abläufe (falls nicht schon da) und der Katalog-Kanal
D="${BP_REPO:-$(cat /tmp/pruef/bp_repo.txt)}/dienste"
for x in "dateidienst 8090" "ifcdienst 8091" "druckdienst 8092" "kidienst 8093"; do
  set -- $x
  curl -s -o /dev/null localhost:$2/health && continue
  (cd $D/$1 && DIENST_SCHLUESSEL=x nohup python3 -m uvicorn dienst:app --host 127.0.0.1 --port $2 > /tmp/pruef/$1.log 2>&1 &)
done
curl -s -o /dev/null localhost:8094/index.json || (cd "${KATALOG_KANAL_DIR:-$(cat /tmp/pruef/kanal.txt)}" && nohup python3 -m http.server 8094 --bind 127.0.0.1 > /tmp/pruef/kanal.log 2>&1 &)
sleep 3
