cd /tmp/pruef
lauf() { bash frisch.sh >/dev/null 2>&1; node f2.mjs >/dev/null 2>&1; }
bash teil5.sh 2>&1 | tail -33 | tr '\n' ' '; echo
lauf; echo "ava: $(timeout 300 node ava.mjs 2>&1 | grep -cE '^FEHLT|Error')"
lauf; for s in bzpleer bzp ph gewerke bzp2 bzpspalten kopf start zieh band vorschlagsliste umkreis; do echo -n "$s: $(timeout 300 node $s.mjs 2>&1 | grep -cE '^FEHLT|Error') "; done; echo
lauf; timeout 250 node bzp.mjs >/dev/null 2>&1; for s in bzpteil bzpwahl bzpgrp bzpansicht; do echo -n "$s: $(timeout 300 node $s.mjs 2>&1 | grep -cE '^FEHLT|Error') "; done; echo
for s in bzpkarte bzpstand bzpneu kataus; do lauf; timeout 250 node bzp.mjs >/dev/null 2>&1; echo -n "$s: $(timeout 300 node $s.mjs 2>&1 | grep -cE '^FEHLT|Error') "; done; echo
for s in einlesen adressen wahl werte tueren ifc briefbogen druckbearb; do lauf; echo -n "$s: $(timeout 300 node $s.mjs 2>&1 | grep -cE '^FEHLT|Error') "; done; echo
lauf; timeout 300 node ifc.mjs >/dev/null 2>&1; timeout 300 node gmwahl.mjs >/dev/null 2>&1; echo "tueren2: $(timeout 300 node tueren2.mjs 2>&1 | grep -cE '^FEHLT|Error')"
lauf; timeout 300 node tueren.mjs >/dev/null 2>&1; echo "tuerexcel: $(timeout 300 node tuerexcel.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node tueren.mjs >/dev/null 2>&1; echo "fensterneu: $(timeout 300 node fensterneu.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node bautagebuch.mjs >/dev/null 2>&1; echo "btfoto: $(timeout 300 node btfoto.mjs 2>&1 | grep -cE '^FEHLT|Error')"
lauf; timeout 250 node bautagebuch.mjs >/dev/null 2>&1; timeout 250 node bzp.mjs >/dev/null 2>&1; echo "rollen: $(timeout 300 node rollen.mjs 2>&1 | grep -cE '^FEHLT|Error') rollen2: $(timeout 300 node rollen2.mjs 2>&1 | grep -cE '^FEHLT|Error')"
lauf; echo "ablrollen: $(timeout 300 node ablrollen.mjs 2>&1 | grep -cE '^FEHLT|Error')"
bash frisch.sh >/dev/null 2>&1; (cd "${BP_REPO:-$(cat /tmp/pruef/bp_repo.txt)}"; timeout 500 npm run test:klick 2>&1 | tail -1)   # in einer eigenen Shell: die Abläufe danach laufen weiter in /tmp/pruef
echo TEIL6-FERTIG
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "psspalten: $(timeout 300 node psspalten.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "spaltenbreite: $(timeout 300 node spaltenbreite.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "projektdaten: $(timeout 300 node projektdaten.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; for s in knrollen warten; do echo -n "$s: $(timeout 300 node $s.mjs 2>&1 | grep -cE "^FEHLT|Error") "; lauf; done; echo
lauf; for s in fenster navspring; do echo -n "$s: $(timeout 300 node $s.mjs 2>&1 | grep -cE "^FEHLT|Error") "; lauf; done; echo
