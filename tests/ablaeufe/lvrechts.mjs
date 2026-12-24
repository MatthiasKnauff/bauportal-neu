// LV bearbeiten, rechte Spalte (wie bisher): Gliederungspunkt NT · ⇥ · ⇤; Position Eigenschaften · ¶ – läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name)), pr = lv.werte.projekt;
// zwei Gliederungspunkte 02 und 03 mit je einer Position dazu (frei, ohne Vergabe-Sperre: eigenes LV)
const lv2 = crypto.randomUUID(), id = () => crypto.randomUUID();
const B1 = [{ objekt: 'lv', art: 'anlegen', objektId: lv2, werte: { projekt: pr, nummer: '090', name: 'Prüf-LV' } },
  ...[['01', 'titel', 'Erdarbeiten'], ['01.0010', 'normal', 'Aushub'], ['02', 'titel', 'Mauerwerk'], ['02.0010', 'normal', 'Wand 24']].map(([oz, art, k]) => ({ objekt: 'lv_position', art: 'anlegen', objektId: id(), werte: { projekt: pr, lv: lv2, oz, art, kurztext: k, menge: art === 'titel' ? null : 1, einheit: art === 'titel' ? '' : 'm' } }))];
await a.request.post(B + '/api/befehle', { data: { befehle: B1.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } });
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.locator('.lvt-lv', { hasText: 'Prüf-LV' }).first().click(); await a.waitForTimeout(600);
const zeile = (t) => a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: t }).first();
await zeile('Mauerwerk').hover();
ok(await zeile('Mauerwerk').getByRole('button', { name: '⇤' }).isDisabled(), '⇤ gesperrt auf oberster Ebene');
await zeile('Mauerwerk').getByRole('button', { name: '⇥' }).click(); await a.waitForTimeout(600);
S = await snap();
const oz = (k) => S.lv_position.find((x) => x.werte.lv === lv2 && x.werte.kurztext === k && !x.geloescht)?.werte.oz;
ok(oz('Mauerwerk') === '01.01' && oz('Wand 24') === '01.01.0010', `⇥: Mauerwerk wird Unterpunkt von 01 (${oz('Mauerwerk')}, ${oz('Wand 24')})`);
await zeile('Mauerwerk').hover(); await zeile('Mauerwerk').getByRole('button', { name: '⇤' }).click(); await a.waitForTimeout(600);
S = await snap();
ok(oz('Mauerwerk') === '02' && oz('Wand 24') === '02.0010' && oz('Aushub') === '01.0010', `⇤: wieder oben (${oz('Mauerwerk')})`);
// vor dem Versand weder Ergänzung noch Nachtrag, nach dem Versand Ergänzung, nach der Vergabe Nachtrag (Entscheidung 14.12.2026)
// der Stand folgt aus dem, was geschehen ist (24.12.2026): eine Firma ist angeschrieben – oder beauftragt
const firma = crypto.randomUUID(), angebot = crypto.randomUUID(), sende = (...L) => a.request.post(B + '/api/befehle', { data: { befehle: L.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, art: 'aendern', ...x })) } });
await sende({ objekt: 'kontakt', art: 'anlegen', objektId: firma, werte: { name: 'Muster Rohbau', art: 'firma' } }, { objekt: 'angebot', art: 'anlegen', objektId: angebot, werte: { projekt: S.lv.find((x) => x.id === lv2).werte.projekt, lv: lv2, bieter: firma } });
const stand = async (status) => { await sende({ objekt: 'angebot', objektId: angebot, werte: { angeschrieben: status === 'bearbeitung' ? null : '2026-12-20', beauftragt: status === 'vergeben' } }, { objekt: 'lv', objektId: lv2, werte: { status: status === 'vergeben' ? 'vergeben' : 'bearbeitung' } }); await a.waitForTimeout(900); };
await zeile('Mauerwerk').hover();
ok(await zeile('Mauerwerk').getByRole('button', { name: 'NT' }).count() === 0 && await zeile('Mauerwerk').getByRole('button', { name: 'Erg.' }).count() === 0, 'Entwurf: weder NT noch Erg.');
await stand('versendet'); await zeile('Mauerwerk').hover();
ok(await zeile('Mauerwerk').getByRole('button', { name: 'NT' }).count() === 0, 'versandt: kein NT');
await zeile('Mauerwerk').getByRole('button', { name: 'Erg.' }).click(); await a.waitForTimeout(600);
S = await snap();
{ const q = (k) => S.lv_position.find((x) => x.werte.lv === lv2 && x.werte.kurztext === k && !x.geloescht);
  ok(q('Mauerwerk').werte.ergaenzung === true && q('Wand 24').werte.ergaenzung === true && !q('Aushub').werte.ergaenzung, 'Erg.: der Punkt und alles darunter sind Ergänzung'); }
// eine neue Position im Ergänzungs-Punkt ist auch Ergänzung (17.12.2026) – Einfg unter „Wand 24“
await zeile('Wand 24').click(); await a.keyboard.press('Insert'); await a.waitForTimeout(400);
await a.keyboard.press('Control+a'); await a.keyboard.type('Wand 11,5'); await a.keyboard.press('Enter'); await a.waitForTimeout(600);
S = await snap();
ok(S.lv_position.find((x) => x.werte.lv === lv2 && x.werte.kurztext === 'Wand 11,5' && !x.geloescht)?.werte.ergaenzung === true, 'neue Position im Ergänzungs-Punkt ist Ergänzung');
await a.keyboard.press('Escape'); await zeile('Wand 11,5').click(); await a.keyboard.press('Delete'); await a.waitForTimeout(600);
await zeile('Mauerwerk').getByRole('button', { name: 'Erg.' }).click(); await a.waitForTimeout(600);
S = await snap(); ok(!S.lv_position.find((x) => x.werte.lv === lv2 && x.werte.kurztext === 'Wand 24').werte.ergaenzung, 'Erg. noch einmal: aufgehoben');
await stand('vergeben'); await a.locator('.lvt-sperre').first().click(); await a.waitForTimeout(300);
await zeile('Mauerwerk').hover(); ok(await zeile('Mauerwerk').getByRole('button', { name: 'Erg.' }).count() === 0, 'vergeben: kein Erg.');
await zeile('Mauerwerk').getByRole('button', { name: 'NT' }).click(); await a.waitForTimeout(600);
S = await snap();
const nt = S.nachtrag.find((n) => n.werte.lv === lv2 && !n.geloescht);
const p = (k) => S.lv_position.find((x) => x.werte.lv === lv2 && x.werte.kurztext === k && !x.geloescht);
ok(nt && nt.werte.name === 'Mauerwerk' && p('Mauerwerk').werte.nachtrag === nt.id && p('Wand 24').werte.nachtrag === nt.id && !p('Aushub').werte.nachtrag, `NT: Nachtrag ${nt?.werte.nummer} für den Punkt und alles darunter`);
await zeile('Mauerwerk').getByRole('button', { name: 'NT' }).click(); await a.waitForTimeout(600);
S = await snap();
ok(!S.nachtrag.some((n) => n.werte.lv === lv2 && !n.geloescht) && !p('Wand 24').werte.nachtrag, 'NT noch einmal: Nachtrag aufgehoben');
await stand('bearbeitung');   // weiter im Entwurf
await zeile('Aushub').hover(); await zeile('Aushub').locator('.lvt-aktionen').getByRole('button', { name: '¶' }).click(); await a.waitForTimeout(200);
ok(await a.locator('.lvt-lang textarea').count() === 1, '¶: Langtext auf');
await zeile('Aushub').getByRole('button', { name: 'Eigenschaften' }).click(); await a.waitForTimeout(400);
{ const k = a.locator('.karte').first(); ok(/Aushub/.test(await k.innerText() + await k.getByLabel(/Kurztext/).first().inputValue().catch(() => '')), 'Eigenschaften: Karte der Position'); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
