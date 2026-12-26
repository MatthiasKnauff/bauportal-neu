cd /tmp/pruef
bash teil6.sh 2>&1
bash teil9.sh 2>&1 | head -1
lauf() { bash frisch.sh >/dev/null 2>&1; node f2.mjs >/dev/null 2>&1; }
for s in btrechts btfirma btheute verweisneu btplus btdruck skizze layout stempel btwetter stufe1; do lauf; timeout 300 node bautagebuch.mjs >/dev/null 2>&1; [ $s = stufe1 ] && timeout 250 node bzp.mjs >/dev/null 2>&1; r=$(timeout 300 node $s.mjs 2>&1); n=$(echo "$r" | grep -cE '^FEHLT|Error'); echo -n "$s: $n "; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E '^FEHLT|Error|waiting for' | head -3; done; echo
lauf; timeout 300 node fuellen.mjs >/dev/null 2>&1; for s in f3 rahmen; do r=$(timeout 400 node $s.mjs 2>&1); n=$(echo "$r" | grep -cE '^FEHLT|Error'); echo -n "$s: $n "; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E '^FEHLT|Error|waiting for' | head -3; done; echo
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; for s in bsp bspdruck; do r=$(timeout 300 node $s.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo -n "$s: $n "; [ $n != 0 ] && echo "$r" | grep -E "^FEHLT|Error" | head -3; done; echo
lauf; r=$(timeout 300 node rechte.mjs 2>&1); n=$(echo "$r" | grep -cE '^FEHLT|Error'); echo "rechte: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E '^FEHLT|Error|waiting for' | head -3
lauf; r=$(timeout 300 node wasneu.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "wasneu: $n"
lauf; r=$(timeout 300 node hilfemenue.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "hilfemenue: $n"
lauf; r=$(timeout 300 node livehilfe.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "livehilfe: $n"
lauf; r=$(timeout 300 node handyanmeldung.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "handyanmeldung: $n"
lauf; timeout 300 node bautagebuch.mjs >/dev/null 2>&1; r=$(timeout 300 node post.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "post: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; timeout 300 node bautagebuch.mjs >/dev/null 2>&1; r=$(timeout 300 node handyleiste.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "handyleiste: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; r=$(timeout 300 node bthandywechsel.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "bthandywechsel: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; r=$(timeout 300 node handystart.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "handystart: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; r=$(timeout 400 node handyansicht.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "handyansicht: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; timeout 300 node bautagebuch.mjs >/dev/null 2>&1; r=$(timeout 300 node abnahme.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "abnahme: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 300 node dateiversand.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "dateiversand: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; r=$(timeout 300 node planerinnerung.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "planerinnerung: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; r=$(timeout 300 node bzpland.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "bzpland: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; r=$(timeout 300 node partner.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "partner: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; r=$(timeout 300 node erinnerung.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "erinnerung: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; r=$(timeout 300 node adrneu.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "adrneu: $n"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 400 node lvneu.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "lvneu: $n"; [ $n != 0 ] && echo "$r" | grep -E "^FEHLT|Error" | head -3
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 400 node lvfuss.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "lvfuss: $n"; [ $n != 0 ] && echo "$r" | grep -E "^FEHLT|Error" | head -3
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 400 node preisdruck.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "preisdruck: $n"; [ $n != 0 ] && echo "$r" | grep -E "^FEHLT|Error" | head -3
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 400 node projektpaket.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "projektpaket: $n"; [ $n != 0 ] && echo "$r" | grep -E "^FEHLT|Error" | head -3
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 300 node vorbem.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "vorbem: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; timeout 250 node bzp.mjs >/dev/null 2>&1; r=$(timeout 300 node bzppfeil.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "bzppfeil: $n"
lauf; timeout 300 node positionen.mjs >/dev/null 2>&1; r=$(timeout 300 node terminplan.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "terminplan: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; r=$(timeout 300 node f2ende.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "f2ende: $n"
lauf; echo "waermeschutz: $(timeout 300 node waermeschutz.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "grundstueck: $(timeout 300 node grundstueck.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "zeiten: $(timeout 300 node zeiten.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "vorort: $(timeout 300 node vorort.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "honorar: $(timeout 300 node honorar.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "akquise: $(timeout 300 node akquise.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "personal: $(timeout 300 node personal.mjs 2>&1 | grep -cE "^FEHLT|Error")"
echo TEIL14-FERTIG
lauf; timeout 500 node baukasten.mjs >/dev/null 2>&1; r=$(timeout 300 node "$(cat /tmp/pruef/bp_repo.txt)/tests/ablaeufe/kosten.mjs" 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "kosten: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; timeout 300 node bautagebuch.mjs >/dev/null 2>&1; echo "druckhandy: $(timeout 300 node druckhandy.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node bautagebuch.mjs >/dev/null 2>&1; echo "einladen: $(timeout 300 node einladen.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; r=$(timeout 300 node bildschirmkontakt.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "bildschirmkontakt: $n"; [ $n != 0 ] && echo "$r" | grep -E "^FEHLT|Error" | head -3
lauf; r=$(timeout 300 node aehnlich.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "aehnlich: $n"; [ $n != 0 ] && echo "$r" | grep -E "^FEHLT|Error" | head -3
lauf; r=$(timeout 400 node altdb.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "altdb: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
R="$(cat /tmp/pruef/bp_repo.txt)/tests/ablaeufe"   # aus dem Repo: diese Abläufe holen ihre Dateien neben sich (../daten)
for s in vergabefrei partnerangebot sammelangebot ansichtals appeinst gmhand plz konto; do lauf; [ $s = plz ] && timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 400 node "$R/$s.mjs" 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo -n "$s: $n "; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3; done; echo
# was bisher in keinem Lauf war (08.12.2026) – name=Vorläufe; Abläufe mit eigener Einrichtung (/api/einrichtung) ohne f2
for x in neueablaeufe akte alledateien pdfblaettern gmbaum projektarchiv baumspringt appsmenue aufraeumen btsuche bzpsuche=bzp eingang fensterbau=ava+tueren fensterebene fensterkarte=ava karte katlernen kiprojekt leistungsfenster=bzp lvziehen=ava m365benutzer meinordner offen onedrive papierkorb partnerversand=ava pdfkennwort planversand handyplaene lvtextziehen=ava ausschreibenquelle=ava rechnungpdf=ava ruegesignieren=bautagebuch ruegesuche=bautagebuch sicherungaussen teams widget wiki wikidateien wikihinweise=ava wikilesefassung zurueck zurueckspielen ausserhalb ablumbenennen aufraeumensmb; do
  s=${x%%=*}; vor=""; [ "$x" != "$s" ] && vor=${x#*=}
  bash frisch.sh >/dev/null 2>&1; grep -q "/api/einrichtung" "$R/$s.mjs" || node f2.mjs >/dev/null 2>&1
  for v in $(echo "$vor" | tr '+' ' '); do timeout 300 node $v.mjs >/dev/null 2>&1; done
  r=$(timeout 400 node "$R/$s.mjs" 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "$s: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
done
lauf; echo "todosandere: $(timeout 300 node todosandere.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node positionen.mjs >/dev/null 2>&1; r=$(timeout 300 node lvfolge.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "lvfolge: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E "^FEHLT|Error|waiting for" | head -3
lauf; echo "todoimport: $(timeout 300 node todoimport.mjs 2>&1 | grep -cE "^FEHLT|Error")"
