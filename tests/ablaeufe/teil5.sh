cd /tmp/pruef
lauf() { bash frisch.sh >/dev/null 2>&1; node f2.mjs >/dev/null 2>&1; }
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; for s in bsp aml rein dok lvbearb avakopf bieterneu; do r=$(timeout 300 node $s.mjs 2>&1); n=$(echo "$r" | grep -cE '^FEHLT|Error'); echo "$s: $n"; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E '^FEHLT|Error|waiting for' | head -3; done
lauf; r=$(timeout 300 node rech.mjs 2>&1); n=$(echo "$r" | grep -cE '^FEHLT|Error'); echo "rech: $n"; [ $n != 0 ] && echo "$r" | grep -E '^FEHLT|Error' | head -3
lauf; r=$(timeout 300 node avahandy.mjs 2>&1); n=$(echo "$r" | grep -cE '^FEHLT|Error'); echo "avahandy: $n"; [ $n != 0 ] && echo "$r" | grep -E '^FEHLT|Error' | head -3
lauf; r=$(timeout 300 node lvexcel.mjs 2>&1); n=$(echo "$r" | grep -cE '^FEHLT|Error'); echo "lvexcel: $n"; [ $n != 0 ] && echo "$r" | grep -E '^FEHLT|Error' | head -3
lauf; r=$(timeout 300 node lvloeschen.mjs 2>&1); n=$(echo "$r" | grep -cE '^FEHLT|Error'); echo "lvloeschen: $n"; [ $n != 0 ] && echo "$r" | grep -E '^FEHLT|Error' | head -3
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 300 node bliste.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "bliste: $n"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 300 node xlang.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "xlang: $n"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; r=$(timeout 300 node zuschlag.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "zuschlag: $n"
lauf; r=$(timeout 300 node versand.mjs 2>&1); n=$(echo "$r" | grep -cE "^FEHLT|Error"); echo "versand: $n"
lauf; timeout 300 node versand.mjs >/dev/null 2>&1; echo "postfach: $(timeout 300 node postfach.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "bversand: $(timeout 300 node bversand.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "avasuche: $(timeout 300 node avasuche.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "lvrechts: $(timeout 300 node lvrechts.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "lvspalten: $(timeout 300 node lvspalten.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "lvzieh: $(timeout 300 node lvzieh.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "erben: $(timeout 300 node erben.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "kopierquelle: $(timeout 300 node kopierquelle.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "bieterwahl: $(timeout 300 node bieterwahl.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "posweiteres: $(timeout 300 node posweiteres.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "lvmenue: $(timeout 300 node lvmenue.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "psnv: $(timeout 300 node psnv.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "bversand2: $(timeout 300 node bversand2.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "bspblanko: $(timeout 300 node bspblanko.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "lvdatei: $(timeout 300 node lvdatei.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "unterlagen: $(timeout 300 node unterlagen.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "mehrlv: $(timeout 300 node mehrlv.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "lvarchiv: $(timeout 300 node lvarchiv.mjs 2>&1 | grep -cE "^FEHLT|Error")"
pgrep -f smbserver.py >/dev/null || { mkdir -p "$(cat smb.txt)"; (nohup python3 smbserver.py "$(cat smb.txt)" > smb.log 2>&1 &); sleep 3; }
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "bspsuche: $(timeout 300 node bspsuche.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; echo "ablbaum: $(timeout 300 node ablbaum.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "projektordner: $(timeout 300 node projektordner.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "office: $(timeout 300 node office.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 250 node bzp.mjs >/dev/null 2>&1; echo "bzpklapp: $(timeout 120 node bzpklapp.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "adrprojekt: $(timeout 300 node adrprojekt.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "uebertrag: $(timeout 300 node uebertrag.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; timeout 400 node positionen.mjs >/dev/null 2>&1; echo "korb: $(timeout 300 node korb.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "eigene: $(timeout 300 node eigene.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "katalogimport: $( (cd "$(cat /tmp/pruef/bp_repo.txt)" && timeout 300 node tests/ablaeufe/katalogimport.mjs) 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "bauantrag: $(timeout 300 node "$(cat /tmp/pruef/bp_repo.txt)/tests/ablaeufe/bauantrag.mjs" 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "kontext: $(timeout 300 node kontext.mjs 2>&1 | grep -cE "^FEHLT|Error")"
lauf; echo "dubletten: $(timeout 300 node "$(cat /tmp/pruef/bp_repo.txt)/tests/ablaeufe/dubletten.mjs" 2>&1 | grep -cE "^FEHLT|Error")"
lauf; timeout 300 node ava.mjs >/dev/null 2>&1; timeout 400 node positionen.mjs >/dev/null 2>&1; echo "baudatenfav: $(timeout 300 node baudatenfav.mjs 2>&1 | grep -cE "^FEHLT|Error")"
