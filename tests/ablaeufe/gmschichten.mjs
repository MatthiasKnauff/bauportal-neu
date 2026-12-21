// Gebäudemodell-Assistent und Schichten (Fehler 21.12.2026): (1) Schichten aus dem Baukasten bekommen Dicke und Baustoff aus dem
// Optionstext („Sauberkeitsschicht C12/15, 5 cm“ → 5 cm, Beton unbewehrt); (2) wurde ein Aufbau geändert (Aus dem Baukasten …, KI),
// legt der nächste Durchlauf des Assistenten keine geschätzten Schichten dazu – vorher wurden aus 3 Schichten 6 oder 7. Läuft nach f2.mjs.
import { chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000'; const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const zu = async (n) => { await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).first().click(); await a.waitForTimeout(800); };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
await zu('Verwaltung'); await a.getByRole('tab', { name: 'Updates', exact: true }).click(); await a.waitForTimeout(1000);
for (const titel of ['Positionsdatenbank', 'Bauteil-Baukasten', 'Baustoffe (Wärmeschutz)']) {
  const kasten = a.locator('.update-kasten').filter({ has: a.getByRole('heading', { name: titel, exact: true }) });
  await kasten.getByRole('button', { name: /Einspielen/ }).click();
  const d = a.getByRole('dialog'); await d.getByRole('button', { name: 'Übernehmen' }).and(a.locator(':not([disabled])')).waitFor({ timeout: 120000 }); await d.getByRole('button', { name: 'Übernehmen' }).click(); await d.waitFor({ state: 'detached', timeout: 120000 });
}
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (b) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: (Array.isArray(b) ? b : [b]).map((x) => ({ id: randomUUID(), gesehen: 0, ...x })) } })).json());
const pid = (await S()).projekt[0].id, vid = randomUUID();
await bef({ objekt: 'version', art: 'anlegen', objektId: vid, werte: { projekt: pid, bereich: 'gebaeudemodell', name: 'Start', gueltig: true } });
const lauf = async (antworten, gebaeude) => {
  const v = await (await a.request.post(B + '/api/gebaeudemodell/assistent/vorschau', { data: { projekt: pid, version: vid, gebaeude, antworten } })).json();
  await a.request.post(B + '/api/uebernehmen', { data: { token: v.token } });
};
const platte = async () => { const o = await S(); const A = o.aufbau.find((x) => !x.geloescht && x.werte.version === vid && /^322\.05/.test(x.werte.name));
  return { a: A, s: o.aufbau_schicht.filter((y) => !y.geloescht && y.werte.aufbau === A?.id).sort((p, q) => p.werte.reihe - q.werte.reihe), bs: Object.fromEntries(o.baustoff.map((b) => [b.id, b.werte.name])) }; };
await lauf({ nutzung: 'mfh', wohnflaeche: 800, geschosszahl: 2, keller: 'wu' }, null);
let p = await platte();
ok(!!p.a && p.s.length === 3, `Bodenplatte WU mit 3 Schichten (${p.s.length})`);
const sks = p.s.find((x) => /Sauberkeitsschicht/.test(x.werte.material)), wu = p.s.find((x) => /WU-Bodenplatte/.test(x.werte.material)), fuge = p.s.find((x) => /Fugen/.test(x.werte.material));
ok(sks?.werte.dicke === 5 && /Beton unbewehrt/.test(p.bs[sks?.werte.baustoff] ?? ''), `Sauberkeitsschicht: 5 cm, ${p.bs[sks?.werte.baustoff] ?? 'kein Baustoff'}`);
ok(wu?.werte.dicke === 30 && /Stahlbeton/.test(p.bs[wu?.werte.baustoff] ?? ''), `WU-Platte: 30 cm, ${p.bs[wu?.werte.baustoff] ?? 'kein Baustoff'}`);
ok(fuge && fuge.werte.dicke == null && !fuge.werte.baustoff, 'Fugen: keine Dicke, kein Baustoff');
// wie „Aus dem Baukasten …“: die Schichten werden ersetzt (neue ohne Kennung des Assistenten)
await bef([...p.s.map((x) => ({ objekt: 'aufbau_schicht', art: 'loeschen', objektId: x.id })),
  ...['Unterlage: Sauberkeitsschicht C12/15, 8 cm', 'WU-Platte: WU-Bodenplatte C30/37, d = 40 cm, komplett', 'Fugen: Fugenblech'].map((m, i) => ({ objekt: 'aufbau_schicht', art: 'anlegen', objektId: randomUUID(), werte: { projekt: pid, version: vid, aufbau: p.a.id, material: m, reihe: i + 1 } }))]);
const geb = (await S()).gebaeude.find((g) => g.werte.version === vid && !g.geloescht).id;
await lauf({ nutzung: 'mfh', wohnflaeche: 800, geschosszahl: 2, keller: 'wu' }, geb);
p = await platte();
ok(p.s.length === 3 && p.s.every((x) => !/5 cm|30 cm/.test(x.werte.material)), `zweiter Durchlauf: weiter 3 Schichten, die geänderten (${p.s.map((x) => x.werte.material.slice(0, 30)).join(' · ')})`);

// Dach als ein Aufbau (21.12.2026): Flachdach = Stahlbetondecke + Dampfsperre + Dämmung …; Steildach = Sparren mit Zwischensparrendämmung (Gefach) + Deckung
const dachVon = async () => { const o = await S(); const d = o.bauteil.find((x) => !x.geloescht && x.werte.version === vid && x.werte.art === 'dach' && x.werte.kennung?.startsWith('assistent:'));
  const A = o.aufbau.find((x) => x.id === d?.werte.aufbau); return { d, A, s: o.aufbau_schicht.filter((y) => !y.geloescht && y.werte.aufbau === A?.id).sort((p, q) => p.werte.reihe - q.werte.reihe), o }; };
await lauf({ nutzung: 'mfh', wohnflaeche: 800, geschosszahl: 2, keller: 'wu', dachform: 'flach' }, geb);
let dd = await dachVon();
ok(/Stahlbeton/.test(dd.s[0]?.werte.material ?? '') && dd.s.some((x) => /Dämmung|EPS/.test(x.werte.material)) && dd.s.some((x) => /Dampfsperre/.test(x.werte.material)), 'Flachdach: ein Aufbau aus Stahlbetondecke, Dampfsperre und Dämmung – ' + dd.s.map((x) => x.werte.material.split(':')[0]).join(' · '));
ok(!dd.s.some((x) => /Entwässerung/.test(x.werte.material)), 'Flachdach: Entwässerung bleibt beim eigenen Bauteil');
ok(dd.s.filter((x) => x.werte.teile).length === 1 && !!dd.s[0].werte.teile, 'Flachdach: nur das Tragwerk trägt Positionen (Kosten der Dämmung bleiben bei KG 363)');
ok(dd.o.bauteil.some((x) => !x.geloescht && x.werte.version === vid && /Dämmung und Abdichtung/.test(x.werte.name)), 'Bauteil „Flachdach: Dämmung und Abdichtung“ bleibt für die Kosten');
await lauf({ nutzung: 'mfh', wohnflaeche: 800, geschosszahl: 2, keller: 'wu', dachform: 'sattel', dach_oben: 'ausgebaut' }, geb);
dd = await dachVon();
const sp = dd.s.find((x) => /Sparren/.test(x.werte.material));
ok(!!sp && !!sp.werte.gefach_baustoff && sp.werte.gefach_breite === 8 && sp.werte.gefach_abstand === 75 && /Mineralwolle/.test(dd.o.baustoff.find((b) => b.id === sp.werte.baustoff)?.werte.name ?? ''),
  'Steildach: Sparren mit Zwischensparrendämmung als Gefach (MW, Holz 8 cm, e = 75 cm)');
ok(dd.s.some((x) => /Deckung|Ziegel/.test(x.werte.material)) && dd.s.findIndex((x) => /Bekleidung/.test(x.werte.material)) === 0, 'Steildach: Bekleidung innen zuerst, Deckung außen – ' + dd.s.map((x) => x.werte.material.split(':')[0]).join(' · '));

// Baum mit Filter (Wunsch 21.12.2026): leere Äste fallen weg – „außen“ ohne Innenwände, unter „Decke“ nichts
await zu('Gebäudemodell'); if (await a.getByRole('button', { name: 'Projekt wählen …' }).count()) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click(); await a.waitForTimeout(800); }
await a.locator('.platz-links .ansichten-nav').getByRole('tab', { name: /^Bauteile/ }).click(); await a.waitForTimeout(1000);
const baum = a.locator('.platz-links .baum').first(), links = a.locator('.platz-links');
ok(/Innenw/.test(await baum.innerText()), 'ohne Filter: Innenwände im Baum');
await links.getByLabel('Filter hinzufügen').click(); await a.keyboard.type('außen'); await a.waitForTimeout(400);
await links.getByLabel('Filter hinzufügen').press('ArrowDown'); await links.getByLabel('Filter hinzufügen').press('Enter'); await a.waitForTimeout(600);
const t = await baum.innerText();
ok(!/Innenw/.test(t) && /Außenwand/.test(t), 'Filter „außen“: keine Innenwände im Baum, Außenwände bleiben – ' + t.replace(/\s+/g, ' ').slice(0, 160));
ok(!/\bDecke\b/.test(t.replace(/Decke[n]? über.*$/gm, '')), 'Filter „außen“: kein leerer Ast „Decke“');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
