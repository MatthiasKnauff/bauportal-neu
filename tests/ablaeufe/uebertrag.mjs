// Übertrag auf Folgeseiten (Layouteditor L3): ein langes LV mit Preisen – unten auf jeder Seite „Übertrag“ mit der laufenden Summe des
// Titels, oben auf der nächsten noch einmal; Layout „Jeder Titel auf neuer Seite“: Titel 02 beginnt oben, ohne Übertrag. Läuft nach f2.mjs
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const lv = crypto.randomUUID(), b = (objekt, werte) => ({ id: crypto.randomUUID(), gesehen: 0, objekt, art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr.id, ...werte } });
const lang = 'Ausführung nach DIN 18350, einschließlich aller Nebenleistungen, Vorhalten der Gerüste und Schutzabdeckungen, Reinigen der Arbeitsstellen. '.repeat(2);
const pos = [b('lv_position', { lv, oz: '01', art: 'titel', kurztext: 'Putzarbeiten' })];
for (let i = 1; i <= 40; i++) { if (i === 30) pos.push(b('lv_position', { lv, oz: '02', art: 'titel', kurztext: 'Außenputz' }));
  const t = i < 30 ? '01' : '02'; pos.push(b('lv_position', { lv, oz: `${t}.${String(i * 10).padStart(4, '0')}`, art: 'normal', kurztext: `Innenputz Position ${i}`, langtext: lang, menge: 10, einheit: 'm2', ep: 10 })); }
const r = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: pr.id, nummer: '77', name: 'Putz lang' } }, ...pos] } });
ok(r.ok(), 'langes LV angelegt (40 Positionen à 100 €)');
// Preise im Ausdruck an
for (const stelle of ['positionen.preise', 'positionen.titelseite']) {   // Preise an; jeder Titel auf neuer Seite
  const ein = (await S()).druckeinstellung?.find((x) => !x.geloescht && x.werte.ausdruck === 'ava.lv' && x.werte.stelle === stelle);
  await a.request.post(B + '/api/befehle', { data: { befehle: [ein ? { id: crypto.randomUUID(), gesehen: 0, objekt: 'druckeinstellung', art: 'aendern', objektId: ein.id, werte: { wert: 'ja' } }
    : { id: crypto.randomUUID(), gesehen: 0, objekt: 'druckeinstellung', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ausdruck: 'ava.lv', stelle, wert: 'ja' } }] } }); }
const pdf = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.lv', objekt: lv } });
ok(pdf.ok(), 'PDF entsteht');
writeFileSync('/tmp/pruef/uebertrag.pdf', await pdf.body());
const seiten = execFileSync('pdftotext', ['-layout', '/tmp/pruef/uebertrag.pdf', '-']).toString().split('\f').filter((x) => x.trim());
const mit = seiten.map((t, i) => ({ i, unten: /Übertrag\s+[\d.]+,\d\d\s*$/m.test(t.split('\n').filter((z) => z.trim()).slice(-4).join('\n')), oben: /Übertrag/.test(t.split('\n').filter((z) => z.trim()).slice(0, 6).join('\n')) }));
console.log('     Seiten:', seiten.length, mit.map((x) => `${x.i + 1}:${x.oben ? 'o' : ''}${x.unten ? 'u' : ''}`).join(' '));
ok(seiten.length >= 3, `mehrere Seiten (${seiten.length})`);
ok(mit.slice(0, -1).filter((x, i) => i < seiten.length - 2).every((x) => x.unten) || mit.filter((x) => x.unten).length >= 2, 'unten auf den Seiten: Übertrag mit Summe');
ok(mit.slice(1).filter((x) => x.oben).length >= 2, 'oben auf den Folgeseiten: Übertrag');
const u = [...seiten.join('\n').matchAll(/Übertrag\s+([\d.]+,\d\d)/g)].map((m) => Number(m[1].replace(/\./g, '').replace(',', '.')));
ok(u.length >= 4 && u.every((n) => n > 0 && n < 4000 && Math.round(n) % 100 === 0), `Beträge stimmen (laufende Summe, je 100 €): ${u.slice(0, 6).join(' · ')}`);
const s30 = seiten.findIndex((t) => /Innenputz Position 30\b/.test(t));
{ const kopf = seiten[s30]?.split('\n').filter((z) => z.trim()).slice(0, 6).join('\n') ?? '';
  ok(s30 > 0 && /02\s+Außenputz/.test(kopf) && !/Übertrag/.test(kopf) && !/Innenputz Position 29\b/.test(seiten[s30]), 'Titel 02 beginnt oben auf einer neuen Seite – ohne Übertrag');
  const davor = seiten[s30 - 1]?.split('\n').filter((z) => z.trim()).slice(-4).join('\n') ?? '';
  ok(!/Übertrag/.test(davor), 'unten davor kein Übertrag – Titel 01 ist zu Ende'); }
// Ungewöhnliches (28.12.2026): ein Langtext über mehrere Seiten läuft einfach weiter (vorher stand der Titel allein auf einer Seite), ein sehr
// langes Wort im Titel schiebt Menge und Preis nicht aus dem Blatt, ein langer Name des LVs nicht die Seitenzahl
{ const lv2 = crypto.randomUUID(), p2 = (werte) => b('lv_position', { lv: lv2, ...werte });
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'anlegen', objektId: lv2, werte: { projekt: pr.id, nummer: '78', name: 'Putz- und Stuckarbeiten, Wärmedämmverbundsystem an der Straßen- und Hoffassade einschließlich Gerüst und Baustelleneinrichtung für das Vorderhaus' } },
    p2({ oz: '01', art: 'titel', kurztext: 'Lang' + 'wort'.repeat(35) }), p2({ oz: '01.0010', art: 'normal', kurztext: 'Vielzeilig', langtext: 'Absatz des Langtextes\n'.repeat(130), menge: 4, einheit: 'm2', ep: 25 }),
    p2({ oz: '01.0020', art: 'normal', kurztext: 'Danach', menge: 3, einheit: 'm2', ep: 10 })] } });
  const f = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.lv', objekt: lv2 } }); writeFileSync('/tmp/pruef/uebertrag2.pdf', await f.body());
  const s2 = execFileSync('pdftotext', ['-layout', '/tmp/pruef/uebertrag2.pdf', '-']).toString().split('\f').filter((x) => x.trim());
  const erste = s2.find((t) => /Vielzeilig/.test(t)) ?? '';
  ok(/Langwort/.test(erste) && /Absatz des Langtextes/.test(erste), 'langer Langtext beginnt gleich unter seinem Titel');
  ok(/Vielzeilig\s+4\s+m²?2?\s+25,00\s+100,00/.test(erste), 'Menge, EP und GP stehen da, auch bei einem sehr langen Wort im Titel');
  ok(s2.every((t, i) => new RegExp(`Seite ${i + 1} von ${s2.length}(\\D|$)`).test(t)), `Seitenzahl auf jeder der ${s2.length} Seiten in einer Zeile, auch bei langem Namen`); }
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
