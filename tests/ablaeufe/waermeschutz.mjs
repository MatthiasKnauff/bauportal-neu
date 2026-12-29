// Wärmeschutz (03.12.2026, wie bisher der Bauteilnachweis): Abfolge Grundlagen → Bauteile → Prüfung → Nachweis, Bauteile auf den
// Aufbauten des Gebäudemodells, Schichten mit Baustoff, U-Wert, Tauwasser, fRsi, Maßnahme nach Anlage 7, PDF. Läuft nach f2.mjs
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
import { alsGesagt, pruefbeleg } from './_sagen.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await belegVorgeben(a, B); await a.locator('.st-raster').waitFor();
const bef = async (b, art = 'anlegen') => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: alsGesagt(b.map((x) => ({ gesehen: 0, art, objektId: crypto.randomUUID(), ...x })), vorbereitet).map((x) => ({ id: crypto.randomUUID(), ...x })) } }); if (!r.ok()) console.log(await r.text()); };
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = (await snap()).projekt.find((p) => /Musterprojekt/.test(p.werte.name));
const vorbereitet = await pruefbeleg(a, B, pr.id, 'Vorbereitung'), gm = crypto.randomUUID(), wv = crypto.randomUUID(), auf = crypto.randomUUID(), mw = crypto.randomUUID(), ks = crypto.randomUUID(), putz = crypto.randomUUID(), nord = crypto.randomUUID(), alt = crypto.randomUUID(), altAuf = crypto.randomUUID(), beleg = crypto.randomUUID();
await bef([{ objekt: 'baustoff', objektId: mw, werte: { name: 'Mineralwolle WLG 035', kategorie: 'Dämmstoffe', lambda: 0.035, rho: 30, mu: 1, c: 1030 } },
  { objekt: 'baustoff', objektId: ks, werte: { name: 'Kalksandstein 1800', kategorie: 'Mauerwerk', lambda: 0.99, rho: 1800, mu: 15, c: 1000 } },
  { objekt: 'baustoff', objektId: putz, werte: { name: 'Kalkgipsputz', kategorie: 'Putze & Mörtel', lambda: 0.7, rho: 1400, mu: 10, c: 1000 } },
  { objekt: 'version', objektId: gm, werte: { projekt: pr.id, bereich: 'gebaeudemodell', name: 'Entwurf', gueltig: true } },
  { objekt: 'version', objektId: wv, werte: { projekt: pr.id, bereich: 'waermeschutz', name: 'Wärmeschutznachweis', gueltig: true } }]);
await bef([{ objekt: 'aufbau', objektId: auf, werte: { projekt: pr.id, version: gm, name: 'AW WDVS 16 cm', art: 'aussenwand' } }]);
await bef([{ objekt: 'aufbau_schicht', werte: { projekt: pr.id, version: gm, aufbau: auf, material: 'Dämmung', dicke: 16, baustoff: mw, reihe: 1 } },
  { objekt: 'aufbau_schicht', werte: { projekt: pr.id, version: gm, aufbau: auf, material: 'Mauerwerk', dicke: 17.5, baustoff: ks, reihe: 2 } },
  { objekt: 'aufbau_schicht', werte: { projekt: pr.id, version: gm, aufbau: auf, material: 'Innenputz', dicke: 1.5, baustoff: putz, reihe: 3 } },
  { objekt: 'bauteil', objektId: nord, werte: { projekt: pr.id, version: gm, name: 'Außenwand Nord', art: 'aussenwand', lage: 'aussen', menge: 80, einheit: 'm2', aufbau: auf } },
  { objekt: 'bauteil', werte: { projekt: pr.id, version: gm, name: 'Außenwand Süd', art: 'aussenwand', lage: 'aussen', menge: 40, einheit: 'm2', aufbau: auf } }]);
// die Wand, wie sie heute ist, steht mit ihrem eigenen Aufbau daneben („wird ersetzt durch“), dazu eine Wand, die abgebrochen wird: beides gehört nicht in den Nachweis
await bef([{ objekt: 'aufbau', objektId: altAuf, werte: { projekt: pr.id, version: gm, name: 'AW ungedämmt', art: 'aussenwand' } }, { objekt: 'beleg', objektId: beleg, werte: { projekt: pr.id, quelle: 'Bestandsplan', methode: 'plan', stufe: 'B' } }]);
await bef([{ objekt: 'bauteil', objektId: alt, werte: { projekt: pr.id, version: gm, name: 'Außenwand Nord heute', art: 'aussenwand', lage: 'aussen', menge: 80, einheit: 'm2', aufbau: altAuf, zustand: 'bestand' } },
  { objekt: 'bauteil', werte: { projekt: pr.id, version: gm, name: 'Anbau', art: 'aussenwand', lage: 'aussen', menge: 20, einheit: 'm2', aufbau: altAuf, zustand: 'abbruch' } }]);
await bef([{ objekt: 'beziehung', werte: { projekt: pr.id, version: gm, von: alt, von_art: 'bauteil', art: 'ersetzt', nach: nord, nach_art: 'bauteil', zustand: 'ziel', beleg } }]);

await a.goto(B + '/?app=waermeschutz&ansicht=grundlagen'); await a.waitForTimeout(1200);
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(800);
ok(await a.locator('.abfolge li').count() === 4 && /Grundlagen[\s\S]*Bauteile[\s\S]*Prüfung[\s\S]*Nachweis/.test(await a.locator('.abfolge').innerText()), 'Abfolge Grundlagen → Bauteile → Prüfung → Nachweis');
for (const [ansicht, titel] of [['bauteile', 'Bauteile'], ['pruefung', 'Prüfung'], ['nachweis', 'Nachweis'], ['grundlagen', 'Grundlagen']]) { await a.locator('.abfolge').getByRole('button', { name: new RegExp(titel) }).click(); await a.waitForTimeout(500); ok((await a.locator('.abfolge [aria-current=step]').innerText()).includes(titel), `die Leiste zeigt, wo man ist: ${titel} (${ansicht})`); }
ok(/GModG \(seit 29\.07\.2026\) – maßgeblich: heute/.test(await a.locator('.platz-mitte').innerText()), 'Fassung: GModG, ohne Antrag „heute“');
ok(/GModG § 36 mit Anlage 7/.test(await a.locator('.platz-mitte').innerText()), 'Anforderung ab Werk: Anlage 7 mit Quelle');
await a.screenshot({ path: '/tmp/pruef/ws-1.png' });

// Bauteile aus dem Gebäudemodell
await a.goto(B + '/?app=waermeschutz&ansicht=bauteile'); await a.waitForTimeout(1500);
// der Nachweis folgt der Hülle des Gebäudemodells (Entscheidung vom 25.12.2026): Die Bauteile stehen da, ohne dass jemand etwas anklickt, eigene gibt es nicht
ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Aus dem Gebäudemodell|^Bauteil/ }).count() === 0 && /Hülle des Gebäudemodells, geplanter Zustand/.test(await a.locator('.ws-huelle').innerText()), 'kein „Aus dem Gebäudemodell“ und kein eigenes Bauteil mehr – das Band nennt den Zustand');
let S = await snap();
const wb = S.ws_bauteil.filter((b) => !b.geloescht && b.werte.version === wv);
ok(wb.length === 1 && wb[0].werte.aufbau === auf && wb[0].werte.typ === 'wand' && wb[0].werte.kurz === 'AW 1' && wb[0].werte.massnahme === '1a', `ein Bauteil je Aufbau dessen, was nachher dasteht: AW 1, Außenwand, Nr. 1a (${JSON.stringify(wb[0]?.werte)})`);
await a.locator('.platz-mitte tbody tr', { hasText: 'AW WDVS' }).click(); await a.waitForTimeout(800);
const rechts = async () => (await a.locator('.platz-rechts').innerText()).replace(/\s+/g, ' ');
let R = await rechts();
ok(/U = 0,202 W\/\(m²K\)/.test(R) && /Soll ≤ 0,24/.test(R), 'Karte: U-Wert 0,202 gegen 0,24');
ok(/120,0 m² \(aus dem Gebäudemodell\)/.test(R), 'Fläche aus dem Gebäudemodell (80 + 40 m²)');
ok(/Tauwasser: keins/.test(R) && /fRsi 0,95/.test(R) && /Phasenverschiebung/.test(R), 'Tauwasser, fRsi und sommerlicher Wärmeschutz');
ok(await a.locator('.platz-rechts .ws-grafik').count() === 3, 'Querschnitt mit Temperaturverlauf, Glaser-Diagramm und Hitzeschutz (Temperaturwelle über zwei Tage)');
ok(/Schichten \(wie im Plan/i.test(R) && await a.locator('.platz-rechts .unterliste > ul > li').count() === 3, `Schichten des Aufbaus in der Karte (${await a.locator('.platz-rechts .unterliste > ul > li').count()})`);
// Maßnahme: nur die der Art stehen zur Wahl
await a.locator('.platz-rechts').getByRole('button', { name: /Maßnahme/ }).first().click(); await a.waitForTimeout(300);
const opt = await a.getByRole('option').allInnerTexts();
ok(opt.some((t) => /^1b /.test(t)) && !opt.some((t) => /^5a /.test(t)), `Maßnahmen nur der Außenwand (${opt.length})`);
await a.keyboard.press('Escape');
// Dämmung dünner: U steigt über den Höchstwert
const s1 = S.aufbau_schicht.find((s) => s.werte.aufbau === auf && s.werte.reihe === 1);
await bef([{ objekt: 'aufbau_schicht', objektId: s1.id, werte: { dicke: 10 } }], 'aendern'); await a.waitForTimeout(1200);
R = await rechts();
ok(/U = 0,310/.test(R) && /nicht erfüllt/.test(R), `Schicht geändert: U 0,310 – nicht erfüllt (${R.match(/U = [^·]*/)?.[0]})`);
// Gefach in der Dämmung (Ständer 6/62,5): Draufsicht der Gefache mit den Teilflächen (wie bisher neben dem Querschnitt), danach wieder ohne
await bef([{ objekt: 'aufbau_schicht', objektId: s1.id, werte: { gefach_baustoff: ks, gefach_breite: 6, gefach_abstand: 62.5 } }], 'aendern'); await a.waitForTimeout(1200);
ok(await a.locator('.platz-rechts .ws-drauf').isVisible() && /Dämmung\s*90,4 %/.test(await a.locator('.platz-rechts .ws-drauf').innerText()), 'Gefach: Draufsicht mit Teilflächen – ' + (await a.locator('.platz-rechts .ws-drauf').innerText().catch(() => '')).replace(/\s+/g, ' '));
await bef([{ objekt: 'aufbau_schicht', objektId: s1.id, werte: { gefach_baustoff: null, gefach_breite: null, gefach_abstand: null } }], 'aendern'); await a.waitForTimeout(800);
// Art wechseln: passende Maßnahme folgt (Server-Regel)
await bef([{ objekt: 'ws_bauteil', objektId: wb[0].id, werte: { typ: 'steildach' } }], 'aendern'); await a.waitForTimeout(600);
S = await snap();
ok(S.ws_bauteil.find((b) => b.id === wb[0].id).werte.massnahme === '5a', 'Art Steildach: Maßnahme wird 5a');
await bef([{ objekt: 'ws_bauteil', objektId: wb[0].id, werte: { typ: 'wand', massnahme: '1b' } }], 'aendern');
await bef([{ objekt: 'aufbau_schicht', objektId: s1.id, werte: { dicke: 16 } }], 'aendern'); await a.waitForTimeout(800);
// Ausprobieren (Entscheidung vom 25.12.2026): gerechnet wird sofort, gespeichert erst mit „Übernehmen“ – ohne Kopie
ok(await a.locator('.platz-rechts .unterliste input[readonly]').count() >= 3, 'Schichten des Gebäudemodells: im Wärmeschutz nur zum Ansehen');
{ const vs = a.locator('.platz-rechts .ws-versuch'), feld = vs.getByLabel('Dämmung'), dicke = async () => (await snap()).aufbau_schicht.find((x) => x.id === s1.id).werte.dicke;
  await feld.fill('10'); await a.waitForTimeout(500);
  ok(/U = 0,310/.test(await rechts()) && /Dämmung 16,0 → 10,0 cm: U = 0,202 → 0,310/.test((await vs.innerText()).replace(/\s+/g, ' ')) && await dicke() === 16, 'ausprobiert: U 0,310, im Gebäudemodell bleiben 16 cm · ' + (await vs.innerText()).replace(/\s+/g, ' ').slice(0, 160)); await a.screenshot({ path: '/tmp/pruef/ws-versuch.png' });
  await vs.getByRole('button', { name: 'Verwerfen' }).click(); await a.waitForTimeout(400); ok(/U = 0,202/.test(await rechts()) && await vs.getByLabel('Dämmung').inputValue() === '16', 'Verwerfen: wieder 16 cm');
  await vs.getByLabel('Dämmung').fill('12,5'); await vs.getByRole('button', { name: 'Ins Gebäudemodell übernehmen' }).click(); await a.waitForTimeout(1200);
  const T = await snap(), an = T.angabe.find((x) => !x.geloescht && x.werte.traeger === s1.id && x.werte.eigenschaft === 'dicke');
  ok(await dicke() === 12.5 && an?.werte.beleg && !T.aufbau.some((x) => !x.geloescht && x.werte.ursprung), `übernommen: 12,5 cm im Gebäudemodell, als Aussage mit Beleg, keine Kopie (${await dicke()})`); }
await bef([{ objekt: 'aufbau_schicht', objektId: s1.id, werte: { dicke: 16 } }], 'aendern'); await a.waitForTimeout(800);
// Schichtaufbau (Vergleich mit dem alten Bauportal 17.12.2026): Ergebnisleiste mit „fehlt: x cm“, ＋ an der Fuge, innen ↔ außen – nur im Arbeitsstand
ok(await a.locator('.platz-rechts .ws-leiste').count() === 1 && await a.locator('.platz-rechts .ws-plus').count() === 0, 'Ergebnisleiste da, Querschnitt ohne ＋ (Schichten des Modells)');
// … ein Arbeitsstand von früher (Kopie) lässt sich weiter bearbeiten und verwerfen
{ const k = crypto.randomUUID(), L = (await snap()).aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === auf);
  await bef([{ objekt: 'aufbau', objektId: k, werte: { projekt: pr.id, version: gm, name: 'AW WDVS 16 cm', art: 'aussenwand', ursprung: auf } }]); await bef(L.map((x) => ({ objekt: 'aufbau_schicht', werte: { projekt: pr.id, version: gm, aufbau: k, ...Object.fromEntries(['material', 'dicke', 'baustoff', 'reihe'].map((f) => [f, x.werte[f]])) } })));
  await bef([{ objekt: 'ws_bauteil', objektId: wb[0].id, werte: { aufbau: k } }], 'aendern'); await a.waitForTimeout(1200); }
{ const zahl = async () => { const S = await snap(), k = S.aufbau.find((x) => !x.geloescht && x.werte.ursprung === auf); return { k, n: S.aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === k?.id).length }; };
  const vorher = await zahl();
  ok(await a.locator('.platz-rechts .ws-plus').count() === vorher.n + 1 && await a.locator('.platz-rechts .ws-fuge').count() === vorher.n, `Arbeitsstand: ${vorher.n + 1}× ＋ an den Fugen, ${vorher.n} Fugen zum Ziehen`);
  await a.locator('.platz-rechts .ws-plus').first().click(); await a.waitForTimeout(800);
  ok((await zahl()).n === vorher.n + 1, '＋ an der Fuge: neue Schicht');
  await a.keyboard.press('Control+z'); await a.waitForTimeout(800);
  ok((await zahl()).n === vorher.n, 'Rückgängig: wieder weg');
  { const k1 = (await snap()).aufbau_schicht.find((x) => !x.geloescht && x.werte.aufbau === vorher.k.id && x.werte.reihe === 1);
    await bef([{ objekt: 'aufbau_schicht', objektId: k1.id, werte: { dicke: 10 } }], 'aendern'); await a.waitForTimeout(1000); }   // wie oben: U 0,310
  const leiste = await a.locator('.platz-rechts .ws-leiste').innerText();
  ok(/fehlt: [\d,]+ cm/.test(leiste) && /Soll ≤/.test(leiste), 'U über dem Soll: „fehlt: x cm“ – ' + leiste.replace(/\s+/g, ' '));
  await a.locator('.platz-rechts .ws-leiste').getByRole('button', { name: /Dämmung .* dicker/ }).click(); await a.waitForTimeout(1000);
  const nach = await a.locator('.platz-rechts .ws-leiste').innerText();
  ok(!/fehlt:/.test(nach) && /erfüllt/.test(nach), 'Dämmung dicker: Soll erreicht – ' + nach.replace(/\s+/g, ' '));
  const reihe = async () => (await snap()).aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === vorher.k.id).sort((x, y) => x.werte.reihe - y.werte.reihe).map((x) => x.werte.material).join('|');
  const r0 = await reihe(); await a.locator('.platz-rechts').getByRole('button', { name: 'innen ↔ außen tauschen' }).click(); await a.waitForTimeout(800);
  ok(await reihe() === r0.split('|').reverse().join('|'), 'innen ↔ außen tauschen: Reihenfolge umgekehrt');
  await a.locator('.platz-rechts').getByRole('button', { name: 'Verwerfen' }).click(); await a.waitForTimeout(800); }
// Musteraufbau (wie bisher „＋ Bauteil … als Musteraufbau“): Aufbau im Gebäudemodell mit den Schichten in dessen Reihenfolge (außen → innen)
{ const K = { putz_kalkgips: 0.7, ks_1800: 0.99, eps_035: 0.035, putz_wdvs: 0.7 };
  await bef(Object.entries(K).map(([k, l]) => ({ objekt: 'baustoff', werte: { name: `Muster ${k}`, kategorie: 'Dämmstoffe', lambda: l, rho: 1000, mu: 10, c: 1000, kennung: `bs-${k}` } })));
  const nb = crypto.randomUUID();
  await bef([{ objekt: 'ws_bauteil', objektId: nb, werte: { projekt: pr.id, version: wv, typ: 'wand', name: 'AW Muster', kurz: 'AW 9', massnahme: '1a' } }]); await a.waitForTimeout(1200);
  await a.locator('.platz-mitte tbody tr', { hasText: 'AW Muster' }).click(); await a.waitForTimeout(800);
  await a.locator('.platz-rechts .ws-muster button').first().click(); await a.waitForTimeout(300);
  await a.getByRole('option', { name: /WDVS – KS 17,5 \+ WDVS EPS 035 16 cm/ }).click(); await a.waitForTimeout(1500);
  const T = await snap(), wbm = T.ws_bauteil.find((b) => b.id === nb), am = T.aufbau.find((x) => x.id === wbm.werte.aufbau);
  const sch = T.aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === am?.id).sort((x, y) => x.werte.reihe - y.werte.reihe);
  ok(am && am.werte.name === 'KS 17,5 + WDVS EPS 035 16 cm' && am.werte.version === gm && am.werte.art === 'aussenwand', `Musteraufbau als Aufbau im Gebäudemodell (${am?.werte.name})`);
  ok(sch.map((x) => `${x.werte.material} ${x.werte.dicke}`).join(' | ') === 'Muster putz_wdvs 0.8 | Muster eps_035 16 | Muster ks_1800 17.5 | Muster putz_kalkgips 1', `Schichten außen → innen mit Baustoff (${sch.map((x) => x.werte.material).join(', ')})`);
  ok(/U = 0,20\d W/.test(await rechts()), `gerechnet: ${(await rechts()).match(/U = [^·]*/)?.[0]}`);
  // Bauteilkatalog des Büros (wie bisher): Aufbau übernehmen, an einem anderen Bauteil wieder anlegen
  await a.locator('.platz-rechts').getByRole('button', { name: 'In den Bauteilkatalog …' }).click(); await a.waitForTimeout(1000);
  const T2 = await snap(), kat = (T2.ws_katalog ?? []).find((k) => !k.geloescht && k.werte.name === 'KS 17,5 + WDVS EPS 035 16 cm');
  ok(kat && JSON.parse(kat.werte.schichten).length === 4 && kat.werte.typ === 'wand' && /Musterprojekt/.test(kat.werte.herkunft), 'Aufbau im Bauteilkatalog des Büros (4 Schichten, Art, Herkunft)');
  ok(/Muster eps_035/.test(await a.locator('.dialog, [role="dialog"]').last().innerText().catch(() => '')), 'Karte des Katalog-Aufbaus zeigt die Schichten');
  await a.locator('[role="dialog"]').last().getByRole('button', { name: /^(OK|Schließen)$/ }).first().click().catch(() => {}); await a.waitForTimeout(400);
  const nb2 = crypto.randomUUID();
  await bef([{ objekt: 'ws_bauteil', objektId: nb2, werte: { projekt: pr.id, version: wv, typ: 'wand', name: 'AW Katalog', kurz: 'AW 8', massnahme: '1a' } }]); await a.waitForTimeout(1200);
  await a.locator('.platz-mitte tbody tr', { hasText: 'AW Katalog' }).click(); await a.waitForTimeout(800);
  await a.locator('.platz-rechts .ws-muster button').first().click(); await a.waitForTimeout(300);
  await a.getByRole('option', { name: /^Bauteilkatalog des Büros – KS 17,5/ }).click(); await a.waitForTimeout(1500);
  const T3 = await snap(), b2 = T3.ws_bauteil.find((b) => b.id === nb2), a2 = T3.aufbau.find((x) => x.id === b2.werte.aufbau);
  ok(a2 && a2.id !== am.id && T3.aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === a2.id).length === 4 && /U = 0,20\d W/.test(await rechts()), 'aus dem Katalog: neuer Aufbau mit denselben Schichten, gleicher U-Wert');
  await bef([{ objekt: 'ws_bauteil', objektId: nb2 }], 'loeschen');
  await bef([{ objekt: 'ws_bauteil', objektId: nb }], 'loeschen'); await a.waitForTimeout(800); }
await a.screenshot({ path: '/tmp/pruef/ws-2.png' });

// Prüfung
await a.goto(B + '/?app=waermeschutz&ansicht=pruefung'); await a.waitForTimeout(1500);
const P = (await a.locator('.platz-mitte').innerText()).replace(/\s+/g, ' ');
ok(/AW 1 AW WDVS 16 cm Nr\. 1b 120,0 0,202 0,24/.test(P) && /erfüllt/.test(P), 'Prüfung: Zeile mit Maßnahme, Fläche, U, Höchstwert, Bewertung');
await a.screenshot({ path: '/tmp/pruef/ws-3.png' });

// Nachweis als PDF
const nw = (await snap()).ws_nachweis?.find((n) => n.werte.version === wv);
await a.goto(B + '/?app=waermeschutz&ansicht=nachweis'); await a.waitForTimeout(1200);
await a.getByRole('button', { name: 'Nachweis drucken …' }).click(); await a.waitForTimeout(1500);
const n2 = (await snap()).ws_nachweis.find((n) => n.werte.version === wv);
ok(!nw && n2, 'Drucken legt den Nachweis an, wenn es ihn noch nicht gibt');
const pdf = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'waermeschutz.nachweis', objekt: n2.id } });
ok(pdf.ok() && (await pdf.body()).length > 5000, `PDF des Nachweises (${pdf.status()})`);
const seite = await a.request.post(B + '/api/druck/seite', { data: { ausdruck: 'waermeschutz.nachweis', objekt: n2.id } }).catch(() => null);
if (seite?.ok()) { const t = await seite.text(); ok(/AW WDVS 16 cm/.test(t) && /Kalksandstein/.test(t) && /0,202/.test(t), 'Ausdruck: Übersicht und Schichten mit Baustoff'); }
// Kontextmenü im Baum (03.12.2026, wie bisher): rechte Maustaste auf einem Knoten der Gliederung
await a.goto(B + '/?app=waermeschutz&ansicht=bauteile'); await a.waitForTimeout(1500);
await a.locator('.platz-links [role="treeitem"]', { hasText: 'Außenwand' }).click({ button: 'right' }); await a.waitForTimeout(300);
const km = await a.locator('.kontextmenue').innerText();
ok(/Anzeigen/.test(km) && !/Neu hier/.test(km) && /Alle hier wählen \(1\)/.test(km) && /Excel/.test(km), `Baum-Menü: Anzeigen, Alle hier wählen, Excel (${km.replace(/\s+/g, ' ')})`);
await a.locator('.kontextmenue').getByText('Alle hier wählen (1)').click(); await a.waitForTimeout(300);
ok(await a.locator('.platz-mitte tbody tr:not([aria-hidden]) input[type=checkbox]:checked').count() === 1, 'Alle hier wählen: die Zeile ist gewählt');
await a.locator('.platz-links [role="treeitem"]').first().click({ button: 'right' }); await a.waitForTimeout(300);
ok(/Zuklappen/.test(await a.locator('.kontextmenue').innerText()), 'Knoten mit Kindern: Zuklappen im Menü');
await a.keyboard.press('Escape');
// Fenster (24.12.2026): kein Schichtaufbau – der U-Wert steht am Aufbau im Gebäudemodell und kommt von dort in den Nachweis
{ const fa = crypto.randomUUID();
  await bef([{ objekt: 'aufbau', objektId: fa, werte: { projekt: pr.id, version: gm, name: 'Kunststofffenster Uw 0,95', art: 'fenster', u_wert: 0.95 } },
    { objekt: 'bauteil', werte: { projekt: pr.id, version: gm, name: 'Fenster Küche', art: 'fenster', lage: 'aussen', menge: 2, einheit: 'm2', aufbau: fa } }]);
  await a.goto(B + '/?app=waermeschutz&ansicht=bauteile'); await a.waitForTimeout(1500);
  const f = (await snap()).ws_bauteil.find((b) => !b.geloescht && b.werte.aufbau === fa), zeile = a.locator('.platz-mitte tbody tr').filter({ hasText: 'Kunststofffenster Uw 0,95' });
  ok(f?.werte.typ === 'fenster' && f.werte.uw == null && /0,95/.test((await zeile.locator('td').allInnerTexts()).slice(2).join(' ')), 'Fenster kommt mit dem U-Wert seines Aufbaus in den Nachweis · ' + (await zeile.innerText().catch(() => 'keine Zeile')).replace(/\s+/g, ' '));
  await zeile.click(); await a.waitForTimeout(500);
  const blatt = a.locator('.platz-rechts .ws-datenblatt'), ein = blatt.locator('input'); ok(await ein.inputValue() === '0,95' && /Aus dem Gebäudemodell: „Kunststofffenster Uw 0,95“/.test(await blatt.innerText()), 'die Karte sagt, woher der U-Wert kommt');
  // laut Datenblatt 0,80 (26.12.2026): gespeichert wird am Aufbau im Gebäudemodell, mit Beleg – nicht im Nachweis
  await ein.fill('0,8'); await ein.press('Tab'); await a.waitForTimeout(1500); const T = await snap(), aw = T.angabe.find((x) => !x.geloescht && x.werte.traeger === fa && x.werte.eigenschaft === 'u_wert');
  ok(T.aufbau.find((x) => x.id === fa).werte.u_wert === 0.8 && T.ws_bauteil.find((x) => x.id === f.id).werte.uw == null && aw?.werte.beleg && await ein.inputValue() === '0,80', 'U-Wert laut Datenblatt steht im Gebäudemodell, mit Beleg · ' + await ein.inputValue()); }
// eine Decke: Niemand hat gesagt, was darüber liegt – gefragt wird hier, die Antwort steht im Gebäudemodell
{ const da = crypto.randomUUID(), db = crypto.randomUUID();
  await bef([{ objekt: 'aufbau', objektId: da, werte: { projekt: pr.id, version: gm, name: 'StB-Decke gedämmt', art: 'decke' } }]); await bef([{ objekt: 'aufbau_schicht', werte: { projekt: pr.id, version: gm, aufbau: da, material: 'Dämmung', dicke: 20, baustoff: mw, reihe: 1 } }, { objekt: 'bauteil', objektId: db, werte: { projekt: pr.id, version: gm, name: 'Decke über OG', art: 'decke', menge: 90, einheit: 'm2', aufbau: da } }]);
  await a.waitForTimeout(1500); const frage = a.locator('.ws-huelle').getByText(/Decke über OG.*andere/); ok(await frage.count() === 1 && !(await snap()).ws_bauteil.some((x) => !x.geloescht && x.werte.aufbau === da), 'Decke ohne Angabe: Das Band fragt, im Nachweis steht sie noch nicht');
  await a.locator('.ws-huelle').getByRole('button', { name: 'unbeheizter Dachraum' }).click(); await a.waitForTimeout(2000);
  const T = await snap(), w = T.ws_bauteil.find((x) => !x.geloescht && x.werte.aufbau === da), z = T.beziehung.find((x) => !x.geloescht && x.werte.von === db && x.werte.art === 'grenzt_an');
  ok(w?.werte.typ === 'ogd' && w.werte.massnahme === '5a' && z?.werte.gegen === 'dachraum' && z.werte.beleg && await a.locator('.ws-huelle .kos-hinweis').count() === 0, `beantwortet: oberste Geschossdecke im Nachweis, „grenzt an“ mit Beleg im Gebäudemodell (${w?.werte.typ}, ${w?.werte.massnahme})`);
  await a.screenshot({ path: '/tmp/pruef/ws-huelle.png' });
  await bef([{ objekt: 'bauteil', objektId: db }], 'loeschen'); await a.waitForTimeout(1500); ok(!(await snap()).ws_bauteil.some((x) => !x.geloescht && x.werte.aufbau === da), 'das Bauteil ist weg: seine Zeile im Nachweis auch'); }
// Bauteile eines früheren Nachweises (aus dem alten Bauportal): Der Hinweis fragt nach Zustand und Beleg, dann stehen sie im Gebäudemodell (Entscheidung 26.12.2026)
{ const ka = crypto.randomUUID(), kz = crypto.randomUUID(), fz = crypto.randomUUID();
  await bef([{ objekt: 'aufbau', objektId: ka, herkunft: 'uebernahme', werte: { projekt: pr.id, version: gm, name: 'Kellerdecke alt', art: 'decke', kennung: 'altdb:wsaufbau:9:1' } }]);
  await bef([{ objekt: 'aufbau_schicht', herkunft: 'uebernahme', werte: { projekt: pr.id, version: gm, aufbau: ka, material: 'Dämmung unter der Decke', dicke: 10, baustoff: mw, reihe: 1 } },
    { objekt: 'ws_bauteil', objektId: kz, herkunft: 'uebernahme', werte: { projekt: pr.id, version: wv, kurz: 'KD 1', name: 'Kellerdecke alt', typ: 'kellerdecke', flaeche: 75, aufbau: ka, kennung: 'altdb:wsbauteil:9:1' } },
    { objekt: 'ws_bauteil', objektId: fz, herkunft: 'uebernahme', werte: { projekt: pr.id, version: wv, kurz: 'T 9', name: 'Haustür alt', typ: 'tuer', flaeche: 2.2, uw: 1.8, kennung: 'altdb:wsbauteil:9:2' } }]);
  await a.waitForTimeout(1500); await a.locator('.ws-huelle').getByRole('button', { name: 'Ins Gebäudemodell übernehmen …' }).click();
  const d = a.getByRole('dialog', { name: 'Bauteile des Nachweises ins Gebäudemodell' }), t = (await d.innerText()).replace(/\s+/g, ' ');
  ok(/KD 1 Kellerdecke alt.*75,00 m²/.test(t) && /T 9 Haustür alt/.test(t), 'früherer Nachweis: das Fenster nennt seine Bauteile · ' + t.slice(0, 330));
  await d.getByRole('button', { name: 'OK' }).click(); ok(await d.isVisible(), 'ohne Zustand geht es nicht weiter');
  for (const c of await d.locator('tbody input[type=checkbox]').all()) if (/KD 1|T 9/.test(await c.locator('xpath=..').innerText()) !== await c.isChecked()) await c.click();
  await d.getByRole('radio', { name: /Bestand/ }).first().click(); await a.screenshot({ path: '/tmp/pruef/ws-alt.png' }); await d.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(2500);
  const T = await snap(), k = T.bauteil.find((x) => !x.geloescht && x.werte.aufbau === ka), h = T.bauteil.find((x) => !x.geloescht && x.werte.name === 'Haustür alt'), hz = T.ws_bauteil.find((x) => x.id === fz), kzn = T.ws_bauteil.find((x) => x.id === kz), schicht = T.aufbau_schicht.find((x) => x.werte.aufbau === ka);
  ok(k?.werte.menge === 75 && k.werte.grenzt_an === 'keller' && k.werte.zustand === 'bestand' && k.beleg?.menge && schicht.beleg?.dicke && kzn.werte.flaeche == null, `Kellerdecke im Gebäudemodell: 75 m², grenzt an den Keller, Bestand, mit Beleg – auch an der Schicht (${k?.werte.menge}, ${k?.werte.grenzt_an}, ${k?.werte.zustand}, ${!!schicht.beleg?.dicke}, ${kzn.werte.flaeche})`);
  ok(h?.werte.menge === 2.2 && T.aufbau.find((x) => x.id === h.werte.aufbau)?.werte.u_wert === 1.8 && hz.werte.aufbau === h.werte.aufbau && hz.werte.uw == null, 'Haustür: U-Wert steht am Aufbau im Gebäudemodell, der Nachweis zeigt darauf');
  ok(T.ws_bauteil.filter((x) => !x.geloescht && x.werte.version === wv && [ka, h?.werte.aufbau].includes(x.werte.aufbau)).length === 2 && !/KD 1|Kellerdecke alt.*noch nicht/.test(await a.locator('.ws-huelle').innerText()), 'im Nachweis steht jedes Bauteil einmal'); }
ok(!fehler.length, `keine Fehler im Browser ${fehler.join(' | ')}`);
await br.close();
