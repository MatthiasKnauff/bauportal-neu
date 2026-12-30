// Assistent, KI-Schicht (30.12.2026): eine Mail zum Projekt und ihr Anhang werden zu Angaben mit Beleg, die Unterlage wird mit abgelegt; Widersprüche stehen da und
// lassen sich lösen; „Was war üblich?“ sucht im Internet und speichert nichts; das KI-Gespräch bekommt Widersprüche und Lücken gerechnet. Die Antworten der KI
// gibt der Ablauf selbst. Läuft nach f2, positionen und gebaeudewissen (Kataloge eingespielt), mit dem Dateidienst; eigenes Projekt.
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
const B = 'http://localhost:8000', br = await chromium.launch(), ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }, fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1000 } })).newPage(); a.setDefaultTimeout(10000); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (...befehle) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, art: 'anlegen', ...b })) } })).json()).ergebnis;
const [pid, vid, gid, akte, ki, m1, m2] = Array.from({ length: 7 }, () => crypto.randomUUID()), zus = { projekt: pid, version: vid }, mk = (await S()).benutzer.find((x) => x.werte.anmeldename === 'mk');
await bef({ objekt: 'projekt', objektId: pid, werte: { nummer: 'M-1', name: 'Mailprojekt', bundesland: 'NW' } }); await bef({ objekt: 'version', objektId: vid, werte: { projekt: pid, bereich: 'gebaeudemodell', name: 'Start', gueltig: true } });
const angabe = (eigenschaft, wert, beleg) => ({ objekt: 'angabe', objektId: crypto.randomUUID(), werte: { ...zus, gebaeude: gid, eigenschaft, zustand: 'bestand', beleg, ...(typeof wert === 'number' ? { zahl: wert } : { wort: wert }) } });
const r = await bef({ objekt: 'beleg', objektId: akte, werte: { projekt: pid, quelle: 'Bauakte', methode: 'plan', stufe: 'B' } }, { objekt: 'gebaeude', objektId: gid, werte: { ...zus, name: 'Haus', nutzung: 'efh', grundflaeche: 90, geschosszahl: 2, nachbarn: 'frei' } }, angabe('baujahr', 1962, akte), angabe('heizung', 'gaskessel', akte), angabe('unter_eg', 'keller_kalt', akte), angabe('dach_oben', 'kalt', akte), angabe('dachform', 'sattel', akte), { ...angabe('daemmung_cm', 16, akte), werte: { ...angabe('daemmung_cm', 16, akte).werte, zustand: 'ziel' } },
  { objekt: 'eingang', objektId: m1, werte: { benutzer: mk.id, projekt: pid, betreff: 'Unser Haus', von_name: 'Erika Beispiel', von: 'erika@example.org', zeit: '2026-12-12T23:30:00Z', vorschau: 'Die Fenster …' } },
  { objekt: 'eingang', objektId: m2, werte: { benutzer: mk.id, betreff: 'Anderes Projekt', von: 'x@example.org', zeit: '2026-12-13T09:00:00Z' } });
ok(r.every((x) => !x.fehler), 'Haus, Bauakte und zwei Mails ' + (r.find((x) => x.fehler)?.fehler ?? ''));
const TEXT = 'Guten Tag,\ndas Haus wurde 1958 gebaut.\nGeheizt wird mit einem Ölkessel im Keller.\nViele Grüße', ANHANG = 'Baubeschreibung\nFenster 2003 erneuert, Wärmeschutzglas\n';
await a.route('**/api/mail/inhalt**', (x) => x.fulfill({ json: { text: TEXT, an: [], cc: [], nurVorschau: false, anhaenge: [{ id: 'a1', name: 'Baubeschreibung.txt', groesse: 60 }, { id: 'a2', name: 'Film.mov', groesse: 9 }] } }));
await a.route('**/api/mail/anhang**', (x) => x.fulfill({ body: ANHANG, contentType: 'text/plain' }));
await bef({ objekt: 'ki_anbindung', objektId: ki, werte: { name: 'Außen', art: 'openai', modell: 'test', aktiv: true } });
let gefragt = null; const quellen = [{ url: 'https://example.org/typologie', titel: 'Gebäudetypologie', stelle: '' }];
await a.route('**/api/ki/text', (x) => { gefragt = x.request().postDataJSON(); const t = gefragt.text;
  if (gefragt.aufgabe === 'konstruktion_suchen') return x.fulfill({ json: { vorschlag: 'Um 1960 war beides üblich.', extern: true, ersetzt: 0, euro: 0.02, quellen } });
  const l = /Ölkessel im Keller/.test(t) ? [{ kennung: 'baujahr', wert: 1958, stelle: 'das Haus wurde 1958 gebaut' }, { kennung: 'heizung', wert: 'oelkessel', stelle: 'Geheizt wird mit einem Ölkessel im Keller' }] : [{ kennung: 'verglasung', wert: 'waermeschutz', stelle: 'Fenster 2003 erneuert, Wärmeschutzglas' }];
  return x.fulfill({ json: { vorschlag: JSON.stringify({ angaben: l }), extern: true, ersetzt: 0, euro: 0.01 } }); });
await belegVorgeben(a, B); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Mailprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.locator('.gw').waitFor();
await a.locator('.gw').getByRole('list', { name: 'Abfolge' }).getByRole('button', { name: /Rückfragen/ }).click(); await a.locator('.gw .as-stand').waitFor({ timeout: 20000 });
const kasten = a.getByRole('region', { name: 'Unterlagen' }), wider = a.getByRole('region', { name: 'Widersprüche' }), text = async (l) => (await l.innerText()).replace(/\s+/g, ' ');
const meine = async () => { const o = await S(), da = (l) => (l ?? []).filter((x) => !x.geloescht && x.werte.projekt === pid); return { belege: da(o.beleg).filter((x) => String(x.werte.kennung ?? '').startsWith('unterlage:')), angaben: da(o.angabe).filter((x) => !(da(o.beleg).find((b) => b.id === x.werte.beleg)?.werte.kennung ?? '').startsWith('bibliothek:')), dokumente: da(o.dokument) }; };
const wahl = a.locator('.fenster').filter({ hasText: 'Mail lesen' }), fund = a.locator('.fenster').filter({ has: a.locator('.unterlage-funde li input') });
ok(await wider.count() === 0, 'ohne Widerspruch gibt es den Kasten nicht');

await kasten.getByRole('button', { name: /Mail lesen/ }).click(); await wahl.waitFor();
ok(/Unser Haus/.test(await text(wahl)) && !/Anderes Projekt/.test(await text(wahl)) && /13\.12\.2026/.test(await text(wahl)), 'zur Wahl stehen nur die Mails des Projekts, mit dem Tag in Ortszeit');
await wahl.getByRole('button', { name: /Unser Haus/ }).click(); await wahl.getByRole('button', { name: /Text der Mail lesen/ }).waitFor();
ok(/Nicht lesbar: Film\.mov/.test(await text(wahl)) && await wahl.getByRole('button', { name: /Baubeschreibung\.txt lesen/ }).count() === 1, 'Text und lesbare Anhänge sind einzeln wählbar'); await a.screenshot({ path: '/tmp/pruef/mailwahl.png' });
await wahl.getByRole('button', { name: /Text der Mail lesen/ }).click(); await fund.waitFor({ timeout: 15000 });
ok(gefragt.aufgabe === 'unterlage_lesen' && /1958 gebaut/.test(gefragt.text) && !/erika@/.test(gefragt.text), 'an die KI geht der Text der Mail, nicht der Absender');
ok(await fund.locator('li input:checked').count() === 0 && !await fund.getByLabel(/Text der Mail im Projekt ablegen/).isChecked(), 'nichts ist vorgewählt, der Text der Mail wird nur auf Wunsch abgelegt');
for (const n of [/Baujahr/, /Heizung/]) await fund.locator('li').filter({ hasText: n }).locator('input').check(); await fund.getByLabel(/Text der Mail im Projekt ablegen/).check(); await fund.getByRole('button', { name: '2 Angaben übernehmen' }).click(); await a.waitForTimeout(3000);
{ const { belege, angaben, dokumente } = await meine(), b = belege[0]; ok(belege.length === 1 && b.werte.quelle === 'Mail „Unser Haus“, 13.12.2026' && b.werte.methode === 'angabe' && b.werte.stufe === 'B' && b.werte.von_ki === true && angaben.filter((x) => x.werte.beleg === b.id && x.werte.bestaetigt).length === 2, 'die Mail ist ein Beleg der Stufe B, ihre Angaben sind bestätigt · ' + JSON.stringify(b?.werte.quelle));
  ok(dokumente.length === 1 && dokumente[0].werte.bezug === b.id && dokumente[0].werte.bezug_objekt === 'beleg' && /^Mail Unser Haus, 13\.12\.2026.*\.txt$/.test(dokumente[0].werte.name), 'der Text liegt im Projekt und hängt am Beleg · ' + dokumente[0]?.werte.name);
  await kasten.getByRole('button', { name: 'Ansehen' }).waitFor({ timeout: 8000 }); ok(true, 'von dort lässt er sich ansehen'); }

await wider.waitFor({ timeout: 8000 }); { const t = await text(wider); ok(/Baujahr/.test(t) && /1958 Mail „Unser Haus“, 13\.12\.2026 – damit wird gerechnet/.test(t) && /1962 Bauakte/.test(t) && /Heizung/.test(t), 'beide Quellen stehen da, und womit gerechnet wird · ' + t.slice(0, 300)); }
await wider.scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/widerspruch.png' });

// das KI-Gespräch fragt nach dem Haus: gerechnet, mit Widersprüchen und Lücken
{ let runde = 0, ergebnis = ''; await a.route('**/api/ki/text', (x) => { const g = x.request().postDataJSON(); if (g.aufgabe !== 'gespraech') return x.fallback(); ergebnis = g.text; return x.fulfill({ json: { vorschlag: JSON.stringify(runde++ ? { antwort: 'Das Baujahr ist strittig.' } : { antwort: '', nachsehen: [{ art: 'haus' }] }), extern: true, ersetzt: 0, euro: 0.01 } }); });
  await a.getByRole('button', { name: 'KI-Gespräch' }).click(); const d = a.getByRole('dialog', { name: 'KI-Gespräch' }), feld = d.getByLabel('Was soll die KI tun?'); await feld.fill('Was fehlt noch zum Haus?'); await feld.press('Enter'); await a.getByText('Das Baujahr ist strittig.').waitFor({ timeout: 15000 });
  ok(/Widersprüche: Baujahr.*1958 laut Mail.*damit wird gerechnet.*gegen 1962 laut Bauakte/.test(ergebnis) && /Dazu hat noch niemand etwas gesagt: .*Verglasung/.test(ergebnis) && !/niemand etwas gesagt: .*Baujahr/.test(ergebnis) && /Heizung: .*B, Bauakte/.test(ergebnis), 'die KI bekommt Belegstufen, Widersprüche und Lücken · ' + (/Widersprüche:.*/.exec(ergebnis)?.[0] ?? 'nichts').slice(0, 300));
  await d.getByRole('button', { name: /schließen/i }).first().click(); }

await wider.getByRole('button', { name: /1962 aus „Bauakte“ stimmt nicht/ }).click(); await wider.locator('b').filter({ hasText: /^Baujahr$/ }).waitFor({ state: 'detached' }); await a.waitForTimeout(1500);
ok((await meine()).angaben.filter((x) => x.werte.eigenschaft === 'baujahr').map((x) => x.werte.zahl).join() === '1958', '„stimmt nicht“ nimmt die eine Angabe heraus');

// der Anhang: eine Datei, wird von selbst mit abgelegt
await kasten.getByRole('button', { name: /Mail lesen/ }).click(); await wahl.getByRole('button', { name: /Unser Haus/ }).click(); await wahl.getByRole('button', { name: /Baubeschreibung\.txt lesen/ }).click(); await fund.waitFor({ timeout: 15000 });
ok(await fund.getByLabel('Unterlage im Projekt ablegen').isChecked(), 'eine Datei wird mit abgelegt, wenn niemand widerspricht'); await fund.locator('li').filter({ hasText: /Verglasung/ }).locator('input').check(); await fund.getByRole('button', { name: '1 Angabe übernehmen' }).click(); await a.waitForTimeout(3000);
{ const { belege, dokumente } = await meine(), b = belege.find((x) => /Baubeschreibung/.test(x.werte.quelle)); ok(b?.werte.methode === 'plan' && b.werte.quelle === 'Baubeschreibung.txt (Anhang zu Mail „Unser Haus“, 13.12.2026)' && dokumente.some((d) => d.werte.bezug === b.id), 'der Anhang ist ein eigener Beleg mit seiner Datei'); }

// „Was war üblich?“: Orientierung mit Quelle, gespeichert wird nichts
{ const vorher = (await meine()).angaben.length, frage = a.getByRole('region', { name: 'Rückfrage' }); await frage.getByRole('button', { name: /Was war üblich/ }).click(); await frage.getByText('Um 1960 war beides üblich.').waitFor({ timeout: 8000 });
  ok(gefragt.aufgabe === 'konstruktion_suchen' && /Bauzeit: 1958/.test(gefragt.text) && /Bundesland: Nordrhein-Westfalen/.test(gefragt.text) && !/Mailprojekt|M-1|Haus\b.*Beispiel/.test(gefragt.text), 'hinaus gehen Frage, Gebäudeart, Bauzeit, Bundesland · ' + gefragt.text.replace(/\n/g, ' | '));
  const t = await text(frage); ok(/Gebäudetypologie/.test(t) && /nicht, wie dieses Haus gebaut ist/.test(t) && await frage.locator('.vorgeschlagen').count() === 0 && (await meine()).angaben.length === vorher, 'mit Quelle und Hinweis, keine Antwort hervorgehoben, nichts gespeichert'); await a.screenshot({ path: '/tmp/pruef/ueblich.png' }); }
await bef({ objekt: 'ki_anbindung', art: 'loeschen', objektId: ki }); ok(fehler.length === 0, 'keine Fehler in der Seite ' + fehler.join(' | ')); await br.close();
