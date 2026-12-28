cd /tmp/pruef
lauf() { bash frisch.sh >/dev/null 2>&1; node f2.mjs >/dev/null 2>&1; }
for s in versionen geraetbestand sammel bautagebuch aufbau design kkarte oben fotos handy schritt griff tabelle positionen; do lauf; r=$(timeout 300 node $s.mjs 2>&1); n=$(echo "$r" | grep -cE '^FEHLT|Error'); echo -n "$s: $n "; [ $n != 0 ] && echo "$r" | grep -v "^\s*at " | grep -E '^FEHLT|Error|waiting for' | head -3; done; echo
echo TEIL9-FERTIG
