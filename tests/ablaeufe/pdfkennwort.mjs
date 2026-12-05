// Honorar → Einstellungen: Kennwort der PDFs im Projektordner (wie bisher) – Verträge und Rechnungen, die abgelegt werden, sind damit
// verschlüsselt (AES-256); das Kennwort geht nie an die Oberfläche zurück. Der Vertrag vermerkt, wann er abgelegt wurde.
// Läuft auf frischem Stand mit SMB-Testserver.
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
const B = 'http://localhost:8000', SMB = readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
const S = async () => (await ruf('/api/schnappschuss')).d.objekte;
const projekt = (await S()).projekt[0].id;
await bef({ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } });
await ruf('/api/ablage/kennwort', { kennwort: 'geheim-geheim' });
const PO = `${SMB}/PK Kennwort`; rmSync(PO, { recursive: true, force: true }); mkdirSync(PO, { recursive: true });
await bef({ objekt: 'projekt', art: 'aendern', objektId: projekt, werte: { ordner: 'PK Kennwort' } });
const auftrag = randomUUID();
await bef({ objekt: 'honorar_auftrag', art: 'anlegen', objektId: auftrag, werte: { projekt, name: 'Vertrag PK', status: 'beauftragt', art: 'pauschal', pauschal: 10000 } });

ok((await ruf('/api/druck/kennwort?objekt=honorar_einstellung')).d?.gesetzt === false, 'ohne Kennwort: nicht gesetzt');
ok((await ruf('/api/druck/kennwort?objekt=kontakt')).status >= 400, 'nur für Einstellungen mit Kennwort-Ausdrucken');
ok((await ruf('/api/druck/kennwort', { objekt: 'honorar_einstellung', kennwort: 'kurz' })).status === 400, 'zu kurzes Kennwort abgelehnt');
// offen abgelegt, solange kein Kennwort gesetzt ist
const ab1 = await ruf('/api/druck/ablegen', { ausdruck: 'honorar.vertrag', objekt: auftrag });
const pdfIn = () => readdirSync(PO, { recursive: true }).map(String).filter((x) => x.endsWith('.pdf'));
ok(ab1.status === 200 && !ab1.d.kennwort && pdfIn().length === 1, 'ohne Kennwort offen abgelegt: ' + JSON.stringify(ab1.d));
ok(!readFileSync(`${PO}/${pdfIn()[0]}`).includes('/Encrypt'), 'offenes PDF ohne /Encrypt');
ok(/Architektenvertrag .* · im Projektordner · \d\d\.\d\d\.\d{4}/.test(String((await S()).honorar_auftrag.find((x) => x.id === auftrag).werte.vertrag_ablage)), 'Vermerk am Auftrag: abgelegt mit Zeit');

const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B + '/?app=verwaltung&ansicht=app_honorar'); await a.waitForTimeout(1500);
while (await a.locator('.fenster-hinter').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); const x = a.getByRole('button', { name: /Schließen|Später|Verstanden|Gesehen/ }).first(); if (await x.count()) await x.click().catch(() => {}); }
const f = a.locator('fieldset.ho-kennwort');
ok(await f.getByText('kein Kennwort – PDFs offen').count() === 1, 'Einstellungen: kein Kennwort');
await f.getByRole('button', { name: 'Kennwort setzen …' }).click();
const d = a.getByRole('dialog', { name: 'Kennwort der PDFs' }); await d.waitFor();
const kn = await d.locator('.fenster-knoepfe button').allInnerTexts();
ok(kn.join('|') === 'Abbrechen|Speichern', 'Dialog: Abbrechen links, Speichern rechts, kein ×: ' + kn.join('|'));
await d.getByLabel(/Kennwort/).fill('pdf-kennwort-1'); await d.getByRole('button', { name: 'Speichern' }).click(); await a.waitForTimeout(800);
ok(await f.getByText('●●●●●●●● gesetzt').count() === 1 && !(await a.content()).includes('pdf-kennwort-1'), 'gesetzt – das Kennwort steht nirgends auf der Seite');
await a.screenshot({ path: '/tmp/pruef/pdfkennwort.png' });

const vorher = pdfIn();
const ab2 = await ruf('/api/druck/ablegen', { ausdruck: 'honorar.vertrag', objekt: auftrag });
const neu = pdfIn().filter((x) => !vorher.includes(x));
ok(ab2.status === 200 && ab2.d.kennwort === true && pdfIn().length === 2, 'mit Kennwort abgelegt: ' + JSON.stringify(ab2.d));
{ const roh = readFileSync(`${PO}/${neu[0]}`);
  ok(roh.includes('/Encrypt') && roh.includes('/AESV3'), 'PDF im Projektordner verschlüsselt (AES-256)'); }
await f.getByRole('button', { name: 'Entfernen …' }).click();
const e2 = a.getByRole('dialog', { name: 'Kennwort entfernen' }); await e2.waitFor(); await e2.getByRole('button', { name: 'Entfernen' }).click(); await a.waitForTimeout(800);
ok(await f.getByText('kein Kennwort – PDFs offen').count() === 1 && (await ruf('/api/druck/kennwort?objekt=honorar_einstellung')).d?.gesetzt === false, 'Entfernen: wieder offen');
// beim Erzeugen ablegen (Entscheidung 04.12.2026, je Ausdruck wie bisher: Vertrag, Rechnung, Tagesbericht) – nur wirklich erzeugt, nur geändert
{ const pdfAbruf = async (body) => (await fetch(B + '/api/druck/pdf', { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) })).status;
  const n0 = pdfIn().length;
  await pdfAbruf({ ausdruck: 'honorar.vertrag', objekt: auftrag });
  ok(pdfIn().length === n0, 'Vorschau (ohne „erzeugen“): nichts abgelegt');
  ok(await pdfAbruf({ ausdruck: 'honorar.vertrag', objekt: auftrag, erzeugen: true }) === 200 && pdfIn().length === n0, 'eben erst abgelegt und unverändert: nicht noch einmal');
  await bef({ objekt: 'honorar_auftrag', art: 'aendern', objektId: auftrag, werte: { pauschal: 11000 } });
  ok(await pdfAbruf({ ausdruck: 'honorar.vertrag', objekt: auftrag, erzeugen: true }) === 200 && pdfIn().length === n0 + 1, 'geändert, PDF erzeugt: gleich im Projektordner');
  await pdfAbruf({ ausdruck: 'honorar.vertrag', objekt: auftrag, erzeugen: true });
  ok(pdfIn().length === n0 + 1, 'unverändert noch einmal erzeugt: kein zweites PDF');
  await bef({ objekt: 'honorar_auftrag', art: 'aendern', objektId: auftrag, werte: { pauschal: 12000 } });
  await pdfAbruf({ ausdruck: 'honorar.vertrag', objekt: auftrag, erzeugen: true });
  ok(pdfIn().length === n0 + 2, 'geändert und erzeugt: neue Fassung abgelegt');
  const doks = (await S()).dokument.filter((d) => d.werte.bezug === auftrag && !d.geloescht);
  ok(doks.length === pdfIn().length && doks.every((d) => d.werte.bezug_objekt === 'honorar_auftrag' && d.werte.ort === 'ablage' && /\.pdf$/.test(d.werte.pfad) && d.werte.art === 'Architektenvertrag'),
    `jedes abgelegte PDF als Dokument am Auftrag (${doks.length} Dokumente, ${pdfIn().length} PDFs)`); }
ok(!fehler.length, 'keine Fehler auf der Seite ' + fehler.join(' | '));
rmSync(PO, { recursive: true, force: true });
await br.close();
