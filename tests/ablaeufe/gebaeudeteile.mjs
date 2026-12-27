// Gebäude und Gebäudeteile (27.12.2026, Matthias: „konsequenter ausarbeiten“): zwei Gebäude und ein von Hand eingetragener Anbau. Jedes trägt sein Zeichen in Listen, Karten, Vergleich, 3D,
// Kosten und Assistent; über den Listen wählt das Register, was zu sehen ist; Geschoss, Raum und Bauteil lassen sich einem Teil zuordnen – mit Beleg.
// Läuft nach gebaeudewissen.mjs (das spielt die Kataloge ein).
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
import { alsGesagt, pruefbeleg } from './_sagen.mjs';
mkdirSync('/tmp/pruef', { recursive: true });
let rot = 0; const ok = (gut, was) => { console.log(`${gut ? 'ok   ' : 'FEHLT'} ${was}`); if (!gut) rot++; };
const B = 'http://localhost:8000', browser = await chromium.launch(), fehler = [];
const a = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
a.setDefaultTimeout(15000); process.on('uncaughtException', async (e) => { console.log('Error', e.message); await a.screenshot({ path: '/tmp/pruef/teile-halt.png' }).catch(() => {}); process.exit(1); });
const befehle = async (liste) => { const r = await (await a.request.post(B + '/api/befehle', { data: { befehle: liste.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } })).json(), f = r.ergebnis.filter((x) => x.fehler); if (f.length) throw new Error(JSON.stringify(f)); };
const [projekt, version, vorn, hinten, eg, og, egH, bad, kueche, w1, w2, w3, platte] = Array.from({ length: 13 }, () => crypto.randomUUID());
const an = (objekt, objektId, werte) => ({ objekt, art: 'anlegen', objektId, werte });
await befehle([an('projekt', projekt, { nummer: 'GT-1', name: 'Hofprobe' })]);
await befehle([an('version', version, { projekt, bereich: 'gebaeudemodell', name: 'Start', gueltig: true })]);
const beleg = await pruefbeleg(a, B, projekt), z = { projekt, version }, wand = (name, geschoss, menge) => ({ ...z, name, art: 'aussenwand', lage: 'aussen', geschoss, menge, einheit: 'm2' });
await befehle([an('gebaeude', vorn, { ...z, name: 'Vorderhaus' })]); await befehle([an('gebaeude', hinten, { ...z, name: 'Hinterhaus' })]);
await befehle(alsGesagt([an('geschoss', eg, { ...z, name: 'EG', ebene: 0, hoehe: 3, flaeche: 90, gebaeude: vorn }), an('geschoss', og, { ...z, name: '1. OG', ebene: 1, hoehe: 3, flaeche: 90, gebaeude: vorn }), an('geschoss', egH, { ...z, name: 'EG hinten', ebene: 0, hoehe: 3, flaeche: 60, gebaeude: hinten }),
  an('raum', bad, { ...z, name: 'Bad', geschoss: eg, flaeche: 8 }), an('raum', kueche, { ...z, name: 'Küche hinten', geschoss: egH, flaeche: 12 }),
  an('bauteil', w1, wand('Wand Straße', eg, 40)), an('bauteil', w2, wand('Wand Garten', eg, 30)), an('bauteil', w3, wand('Wand Hof', egH, 20))], beleg));
const stand = async () => { const o = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte; return (k) => (o[k] ?? []).filter((x) => !x.geloescht && x.werte.version === version); };
const bis = async (gilt) => { for (let i = 0; i < 60; i++) { const s = await stand(), w = gilt(s); if (w) return w; await a.waitForTimeout(250); } return null; };
{ const s = await stand(), r = Object.fromEntries(s('gebaeude').map((g) => [g.werte.name, g.werte.reihe])); ok(r.Vorderhaus === 1 && r.Hinterhaus === 2, 'der Server vergibt beim Anlegen die Reihenfolge der Gebäude'); }

await belegVorgeben(a, B); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Hofprobe/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
const reiter = (name) => a.getByRole('tab', { name, exact: true }).click(), reg = a.locator('.teilregister.teillegende'), zeile = (name) => a.locator('tbody tr').filter({ hasText: name });
await reiter('Gebäude'); await zeile('Vorderhaus').first().waitFor();
ok(await zeile('Vorderhaus').locator('.teilzeichen.tz-0.gebaeude').count() === 1 && await zeile('Hinterhaus').locator('.teilzeichen.tz-1.gebaeude').count() === 1, 'Liste der Gebäude: jedes hat sein Zeichen');

// ein Anbau, von Hand eingetragen
await zeile('Vorderhaus').first().click(); await a.getByLabel('Weitere Gebäudeteile: neuer Eintrag').fill('Anbau'); await a.keyboard.press('Enter');
const beiBeleg = a.getByRole('dialog').filter({ hasText: 'Woher weißt du das?' }); if (await beiBeleg.waitFor({ timeout: 2500 }).then(() => true, () => false)) { await beiBeleg.getByRole('radio').first().click(); await beiBeleg.getByRole('button', { name: 'OK' }).click(); }
const teil = await bis((s) => s('gebaeudeteil')[0]); ok(teil?.werte.gebaeude === vorn, 'der Anbau steht am Vorderhaus');
ok(await a.locator('.unterliste-zeile .teilzeichen.tz-2').count() === 1, 'in der Gebäudekarte trägt er sein Zeichen'); await a.screenshot({ path: '/tmp/pruef/teile-1.png' });

// eine Wand gehört zum Anbau
await reiter('Bauteile'); await zeile('Wand Garten').first().waitFor();
ok(/Vorderhaus Vorderhaus · Anbau Hinterhaus/.test((await reg.innerText()).replace(/\s+/g, ' ')), 'über der Liste: die Gebäude mit ihren Teilen');
await befehle([an('beziehung', crypto.randomUUID(), { ...z, von: w2, von_art: 'bauteil', art: 'gehoert_zu', nach: teil.id, nach_art: 'gebaeudeteil', zustand: 'ziel', beleg })]);
ok(await bis((s) => s('bauteil').find((b) => b.id === w2)?.werte.gebaeudeteil === teil.id && s('bauteil').find((b) => b.id === w2)?.werte.geschoss === eg), 'die Zuordnung ist eine Beziehung mit Beleg, das Geschoss bleibt daneben stehen');
await zeile('Wand Garten').locator('.tz-2').first().waitFor(); ok(await zeile('Wand Straße').locator('.tz-0').count() === 1 && await zeile('Wand Hof').locator('.tz-1').count() === 1, 'jede Wand trägt das Zeichen ihres Gebäudes oder Teils');
await zeile('Wand Garten').first().click(); await a.locator('.gehoert-zu').waitFor(); ok(/Gehört zu:\s*Vorderhaus · Anbau/.test(await a.locator('.gehoert-zu').innerText()), 'die Karte sagt es in Worten'); await a.screenshot({ path: '/tmp/pruef/teile-2.png' });

// das Register wählt aus, in allen Listen
await reg.getByRole('button', { name: 'Hinterhaus' }).click(); await zeile('Wand Straße').first().waitFor({ state: 'detached' }); ok(await zeile('Wand Hof').count() === 1 && await zeile('Wand Garten').count() === 0, 'ein Klick auf den Namen zeigt nur dieses Gebäude');
await reiter('Räume'); await zeile('Küche hinten').first().waitFor(); ok(await zeile('Bad').count() === 0, 'dieselbe Wahl gilt in den Räumen');
await reiter('Nach Raum'); await a.locator('.nr-raum').first().waitFor(); ok(await a.locator('.nr-raum').count() === 1 && await a.locator('.nr-raumname .teilzeichen.tz-1').count() === 1, '… und in „Nach Raum“');
await reg.getByRole('button', { name: 'alle zeigen' }).click(); ok(await a.locator('.nr-raum').count() === 2, '„alle zeigen“ zeigt wieder alles');
await reg.getByLabel('Hinterhaus anzeigen').uncheck(); ok(await a.locator('.nr-raum').count() === 1, 'der Haken nimmt ein Gebäude heraus'); await reg.getByRole('button', { name: 'alle zeigen' }).click();
await reiter('Vergleich'); await a.locator('.nr-zeile').first().waitFor(); ok(await a.locator('.nr-zeile .teilzeichen').count() === await a.locator('.nr-zeile').count(), 'im Vergleich trägt jede Zeile ihr Zeichen'); await a.screenshot({ path: '/tmp/pruef/teile-3.png' });
await reiter('3D'); const farbe = a.getByRole('radio', { name: 'Gebäudeteil', exact: true }); await farbe.waitFor({ timeout: 15000 }); await farbe.click(); await a.waitForTimeout(800); ok(/Vorderhaus · Anbau/.test(await a.locator('.mitte-3d').innerText()), '3D färbt nach Gebäudeteil'); await a.screenshot({ path: '/tmp/pruef/teile-4.png' });

// Assistent: Gebäude mit Zeichen, der Teil von Hand steht da
await reiter('Assistent'); const gw = a.locator('.gw'); await gw.waitFor(); ok(await gw.locator('.wahl-chips .teilzeichen').count() === 2, 'Assistent: die Gebäude tragen ihr Zeichen');
await gw.getByRole('radio', { name: 'Vorderhaus' }).click(); await gw.getByRole('radio', { name: /^Einfamilienhaus|^Ein-/ }).first().click(); await gw.getByLabel('Baujahr').fill('1965'); await gw.getByLabel(/^Volle Geschosse/).fill('2'); await gw.getByLabel(/^Grundfläche/).fill('90'); await gw.getByRole('button', { name: /Haus erzeugen|und weiter/ }).click();
await gw.getByRole('button', { name: /Weiter: Wofür/ }).click(); const hand = gw.locator(`[data-teil="${teil.id}"]`); await hand.waitFor(); ok(/Anbau: von Hand eingetragen – Räume fehlen noch/.test((await hand.innerText()).replace(/\s+/g, ' ')) && await hand.locator('.tz-2').count() === 1, 'der von Hand eingetragene Anbau steht da und sagt, was ihm fehlt'); await a.screenshot({ path: '/tmp/pruef/teile-5.png' });
await hand.getByRole('button', { name: 'ergänzen …' }).click(); const dlg = a.getByRole('dialog').last(); await dlg.getByLabel('m², Zeile 1').fill('28'); await dlg.getByRole('button', { name: 'OK' }).click();
ok(await bis((s) => { const t = s('gebaeudeteil'); return t.length === 1 && t[0].werte.lage === 'anbau' && Number(t[0].werte.wohnflaeche) === 28 && s('bauteil').some((b) => String(b.werte.kennung).includes(`@${teil.id}`)); }), 'mit einem Raum rechnet der Assistent ihn mit – derselbe Teil, kein zweiter');

// Kosten nach Gebäudeteil
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Baukosten$/ }) }).click(); await a.getByRole('button', { name: 'Kostenermittlung anlegen …' }).click(); await a.getByRole('dialog').last().getByLabel('Name der Version').fill('Hof'); await a.getByRole('dialog').last().getByRole('button', { name: 'Anlegen' }).click(); await a.locator('.kos-summen').first().waitFor();
await a.getByRole('tab', { name: 'Bauteile', exact: true }).first().click(); await a.getByRole('radio', { name: 'nach Gebäudeteil' }).or(a.getByRole('button', { name: 'nach Gebäudeteil' })).first().click(); await a.waitForTimeout(500);
{ const g = (await a.locator('.kos-gruppe td:first-child').allInnerTexts()).join(' | '); ok(/^Vorderhaus \| Vorderhaus · Anbau \| Hinterhaus/.test(g), `Kosten: je Gebäude und Teil eine Gruppe mit Summe (${g})`); } await a.screenshot({ path: '/tmp/pruef/teile-6.png' });
ok(!fehler.length, `keine Fehler im Browser ${fehler.join(' | ')}`); await browser.close(); process.exit(rot ? 1 : 0);
