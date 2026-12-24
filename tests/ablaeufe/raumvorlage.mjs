// Gebäudemodell, „Nach Raum“: Hinzufügen einer Vorlage aus dem Baukasten mit gewählten Optionen (24.12.2026). Je Schicht ist die übliche Option
// vorgewählt, der Preis steht dabei; was abweicht, steht im Namen des Aufbaus. Dieselbe Wahl in einem zweiten Raum nimmt denselben Aufbau, eine
// andere bekommt ihren eigenen. Dazu „Folgt aus“ an der Sammelzeile: die beiden Räume. Läuft nach f2, positionen, gebaeudewissen (Baukasten eingespielt).
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (befehle, vorgang) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...(vorgang ? { vorgang } : {}), ...b })) } })).json()).ergebnis;
const S = await snap(), p = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), beleg = S.beleg.find((x) => !x.geloescht && x.werte.projekt === p.id && x.werte.quelle === 'Prüfablauf').id;
const v = crypto.randomUUID(), z = { projekt: p.id, version: v }, haus = crypto.randomUUID(), og = crypto.randomUUID();
const neu = (objekt, id, werte) => ({ objekt, art: 'anlegen', objektId: id, werte: { ...z, ...werte } });
const gehoert = (von, von_art, nach, nach_art) => neu('beziehung', crypto.randomUUID(), { von, von_art, art: 'gehoert_zu', nach, nach_art, zustand: 'bestand', beleg });
let r = await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Raum aus Vorlage', gueltig: false } }]);
r = r.concat(await bef([neu('gebaeude', haus, { name: 'Vorlagenhaus' })]), await bef([neu('geschoss', og, { name: 'EG', ebene: 0 }), gehoert(og, 'geschoss', haus, 'gebaeude')], crypto.randomUUID()));
for (const [name, flaeche] of [['Dusche A', 4], ['Dusche B', 5], ['Dusche C', 6]]) { const id = crypto.randomUUID();
  r = r.concat(await bef([neu('raum', id, { name }), gehoert(id, 'raum', og, 'geschoss'), neu('angabe', crypto.randomUUID(), { traeger: id, traeger_art: 'raum', eigenschaft: 'flaeche', zahl: flaeche, zustand: 'bestand', beleg })], crypto.randomUUID())); }
ok(r.every((e) => !e.fehler), 'drei Räume angelegt ' + (r.find((e) => e.fehler)?.fehler ?? ''));
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Raum aus Vorlage/ }).click();
await a.getByRole('tab', { name: 'Nach Raum', exact: true }).click();
const boden = async (name, belag) => {
  await a.getByRole('region', { name: `Raum ${name}` }).getByRole('button', { name, exact: true }).click();
  await a.locator('.menueleiste').getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  const f = a.getByRole('dialog', { name: `Hinzufügen · ${name}` });
  await f.getByLabel('Was kommt dazu?').fill('Bodenbelag Nassraum'); await f.getByRole('button', { name: /353\.09 ?Bodenbelag Nassraum/ }).click(); await a.waitForTimeout(700);
  const vorher = (await f.innerText()).replace(/\s+/g, ' ');
  if (belag) { await f.getByRole('button', { name: /^Belag: / }).click(); await a.getByRole('option', { name: belag }).click(); }
  await a.waitForTimeout(400); const t = (await f.innerText()).replace(/\s+/g, ' ');
  if (belag) { await a.screenshot({ path: '/tmp/pruef/raumvorlage.png' }); ok(await f.evaluate((d) => [...d.querySelectorAll('*')].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).overflowX !== 'auto')), 'das Fenster läuft nicht seitlich über'); }
  await f.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(1300); return [vorher, t]; };
const [vorher, danach] = await boden('Dusche A', /Feinsteinzeug 60 × 60 cm/), preis = (t) => /Preis je m²: ([\d.,]+) €/.exec(t)?.[1];
ok(/Aufbau Estrich .*Abdichtung .*Belag Bodenfliesen 30 × 30/i.test(vorher) && preis(vorher), 'die Schichten der Vorlage mit der üblichen Option und dem Preis je m² · ' + preis(vorher));
ok(preis(danach) && preis(danach) !== preis(vorher), 'eine andere Fliese ändert den Preis · ' + preis(danach));
await boden('Dusche B', /Feinsteinzeug 60 × 60 cm/); await boden('Dusche C', null);
{ const o = await snap(), hier = (l) => l.filter((x) => !x.geloescht && x.werte.version === v), auf = hier(o.aufbau).filter((x) => x.werte.vorlage === '353.09'), raum = Object.fromEntries(hier(o.raum).map((x) => [x.werte.name, x.werte.boden]));
  ok(auf.length === 2 && raum['Dusche A'] === raum['Dusche B'] && raum['Dusche A'] !== raum['Dusche C'], 'gleiche Wahl, gleicher Aufbau; andere Wahl, eigener Aufbau');
  ok(auf.map((x) => x.werte.name).sort().join(' | ') === 'Bodenbelag Nassraum | Bodenbelag Nassraum · Feinsteinzeug 60 × 60 cm, Sockel 10 cm', 'was abweicht, steht im Namen · ' + auf.map((x) => x.werte.name).join(' | '));
  const s = hier(o.aufbau_schicht).filter((x) => x.werte.aufbau === raum['Dusche A']);
  ok(s.length === 3 && s.some((x) => /^Belag: Feinsteinzeug 60 × 60 cm/.test(x.werte.material)), 'die Schichten kommen aus der Wahl'); }
// an der Sammelzeile des Raumbuchs: Menge 9 m² folgt aus den beiden Räumen, ein Klick führt hin
await a.getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.waitForTimeout(600);
{ const zeile = a.locator('.platz-mitte tbody tr').filter({ hasText: /Böden: Bodenbelag Nassraum · Feinsteinzeug/ }).first(); await zeile.locator('.belegstufe').first().click();
  const karte = a.locator('.eigenschaftskarte'), t = (await karte.innerText()).replace(/\s+/g, ' ');
  ok(/Folgt aus/.test(t) && /Dusche A · 4 m²/.test(t) && /Dusche B · 5 m²/.test(t) && !/Dusche C/.test(t), 'Folgt aus: die beiden Räume mit ihrer Fläche · ' + t.slice(0, 260));
  await karte.locator('.ek-hin').filter({ hasText: 'Dusche A' }).click(); await a.waitForTimeout(900);
  const t2 = (await a.locator('.eigenschaftskarte').innerText()).replace(/\s+/g, ' ');
  ok(/^Dusche A · /.test(t2) && /Wirkt auf Raumbuch: Böden: Bodenbelag Nassraum · Feinsteinzeug/.test(t2), 'ein Klick führt zum Raum; dort steht, worauf seine Fläche wirkt · ' + t2.slice(0, 260)); }
ok(!(await a.getByText(/Nicht gespeichert/).count()) && fehler.length === 0, 'nichts abgelehnt, keine Fehler in der Seite' + (fehler.length ? ': ' + fehler[0] : ''));
await br.close();
