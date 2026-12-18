// Angebotsbesprechung: „Im Ordner suchen“ (wie bisher) – Treffer im Projektordner, Zuordnen hängt die Datei ans Protokoll – läuft nach ava.mjs (Test-Dateiserver)
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
const lv = S.lv.find((x) => !x.geloescht && x.werte.name === 'Malerarbeiten'), an = S.angebot.find((x) => !x.geloescht && x.werte.lv === lv.id);
const firma = S.kontakt.find((x) => x.id === an.werte.bieter).werte.name;
await bef([{ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } },
  { objekt: 'projekt', art: 'aendern', objektId: lv.werte.projekt, werte: { ordner: '2026-01 Musterprojekt' } }]);
await a.request.post(B + '/api/ablage/kennwort', { data: { kennwort: 'geheim-geheim' } });
const dir = `${SMB}/2026-01 Musterprojekt/04 Ausschreibung/Maler`; fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(`${dir}/Angebotsbesprechung ${firma} unterschrieben.pdf`, '%PDF-1.4\n%%EOF\n');
fs.writeFileSync(`${dir}/Notizen.txt`, 'x');
const id = crypto.randomUUID();
await bef([{ objekt: 'besprechung', art: 'anlegen', objektId: id, werte: { projekt: lv.werte.projekt, lv: lv.id, angebot: an.id, stand: 'entwurf', bieter: firma } }]);
await a.waitForTimeout(600);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click();
await a.locator('.ansicht-kopf .kopf-lv .auswahlliste-knopf').click(); await a.getByRole('listbox', { name: 'Leistungsverzeichnis' }).getByRole('option', { name: /Malerarbeiten/ }).click(); await a.waitForTimeout(300);
await a.locator('.lvt-kopf .ps-kopf-bieter', { hasText: firma.split(' ')[0] }).first().click();
await a.locator('.karte').getByRole('button', { name: 'Angebotsbesprechung öffnen' }).click(); await a.waitForTimeout(800);
const z = a.locator('.bv-rechts');   // ohne Reiter (12.12.2026): „Im Ordner suchen“ steht in der Menüleiste, die Treffer unter dem Protokoll
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Im Ordner suchen' }).click();
await z.locator('.bsp-funde').waitFor({ timeout: 20000 });
ok(/Angebotsbesprechung .* unterschrieben\.pdf/.test(await z.locator('.bsp-funde').innerText()) && !/Notizen/.test(await z.locator('.bsp-funde').innerText()), 'Treffer: das unterschriebene Protokoll');
await z.locator('.bsp-funde').getByRole('button', { name: 'Zuordnen' }).first().click(); await a.waitForTimeout(800);
S = await snap();
const d = S.dokument.find((x) => !x.geloescht && x.werte.bezug === id);
ok(d && d.werte.ort === 'ablage' && /unterschrieben\.pdf$/.test(d.werte.pfad), 'Zuordnen: Datei gehört zum Protokoll, bleibt im Projektordner');

// Digital unterschreiben (wie bisher): erst ich, dann die Bieter:in – je zeichnen und antippen; danach mit Skizze in den Projektordner
const zeichnen = async (u) => { const cb = await u.locator('canvas').boundingBox(); await a.mouse.move(cb.x + 30, cb.y + cb.height * 0.6); await a.mouse.down();
  for (let i = 1; i <= 10; i++) await a.mouse.move(cb.x + 30 + i * 24, cb.y + cb.height * (0.6 - (i % 2) * 0.2)); await a.mouse.up(); };
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken', exact: true }).click();   // ein Knopf statt „Digital“ und „PDF“
const dv = a.getByRole('dialog', { name: /Druckvorschau/ }); await dv.waitFor();
// „Drucken“ bietet ausgefüllt oder blanko (12.12.2026) – eine Fassung in derselben Vorschau
ok(await dv.getByRole('radio', { name: 'ausgefüllt' }).getAttribute('aria-checked') === 'true' && await dv.getByRole('radio', { name: 'blanko' }).count() === 1, 'Fassung: ausgefüllt gewählt, blanko wählbar');
await dv.getByRole('radio', { name: 'blanko' }).click(); await a.waitForTimeout(800);
{ const b2 = a.getByRole('dialog', { name: /blanko/ }); ok(await b2.count() === 1 && await b2.getByRole('radio', { name: 'blanko' }).getAttribute('aria-checked') === 'true', 'blanko: dieselbe Vorschau mit der leeren Fassung');
  await b2.getByRole('radio', { name: 'ausgefüllt' }).click(); await a.waitForTimeout(800); }
await dv.waitFor();
await dv.getByRole('button', { name: 'Unterschreiben' }).click();
let u = a.getByRole('dialog', { name: 'Unterschreiben' }); await u.waitFor();
ok((await u.getByRole('radio', { name: /^Ich/ }).getAttribute('aria-checked')) === 'true', 'zuerst unterschreibe ich');
if (await u.getByRole('radio', { name: 'Hier zeichnen' }).count()) await u.getByRole('radio', { name: 'Hier zeichnen' }).click();
await zeichnen(u); await u.getByRole('button', { name: 'Weiter: Stelle antippen' }).click(); await u.waitFor({ state: 'detached' });
const bl = await a.locator('.druck-blatt').boundingBox();
await a.mouse.click(bl.x + bl.width * 0.3, bl.y + 300); await a.waitForTimeout(800);
u = a.getByRole('dialog', { name: 'Unterschreiben' }); await u.waitFor();
ok((await u.getByLabel(/^Name/).inputValue()) === firma, 'dann die Bieter:in, mit Namen: ' + firma);
await zeichnen(u); await u.getByRole('button', { name: 'Weiter: Stelle antippen' }).click(); await u.waitFor({ state: 'detached' });
await a.mouse.click(bl.x + bl.width * 0.6, bl.y + 300); await a.waitForTimeout(800);
S = await snap();
const sig = (S.skizzenstrich ?? []).filter((x) => !x.geloescht && x.werte.form === 'bild' && x.werte.ziel === `druck:ava.besprechung:${id}`);
ok(sig.length === 2 && sig.some((x) => x.werte.text.startsWith(firma)), 'zwei Unterschriften als Ebene, eine mit dem Namen der Bieter:in');
const seit = Date.now() - 1000;   // der Test-Dateiserver bleibt zwischen den Läufen stehen: neu ist, was jetzt geschrieben wird
await dv.getByRole('button', { name: 'Im Projektordner ablegen' }).click();
const ms = a.getByRole('dialog', { name: 'Mit Skizze?' }); await ms.waitFor(); await ms.getByRole('button', { name: 'Mit Skizze' }).click();
{ const f = a.getByRole('dialog', { name: /^Ablegen – / }); await f.waitFor(); ok(/Wird abgelegt in/.test(await f.innerText()), 'Ordner vor dem Speichern gezeigt (Regel 10.12.2026)');
  // ＋ Neuer Ordner im Ablegen-Fenster (Wunsch 15.12.2026): im gewählten Ordner angelegt und gleich gewählt
  const neuName = `Neu ${Date.now() % 100000}`;
  await f.getByRole('button', { name: /Neuer Ordner/ }).click(); const nd = a.getByRole('dialog', { name: 'Neuer Ordner' }); await nd.waitFor();
  await nd.getByLabel('Name').fill(neuName); await nd.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(1500);
  const feld = await f.getByLabel('Ordner im Projektordner').inputValue();
  ok(feld.endsWith(`/${neuName}`) && fs.readdirSync(SMB, { recursive: true }).map(String).some((x) => x.endsWith(neuName)), `neuer Ordner angelegt und gewählt: ${feld}`);
  // noch einmal fast derselbe Name im Ordner darüber: Hinweis mit „… nehmen“ statt eines zweiten Ordners (Wunsch 15.12.2026)
  await f.locator('.ordner-baum').getByText(feld.split('/').slice(-2, -1)[0], { exact: true }).click(); await a.waitForTimeout(800);
  await f.getByRole('button', { name: /Neuer Ordner/ }).click(); await nd.waitFor();
  await nd.getByLabel('Name').fill(neuName.toLowerCase()); await nd.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
  ok(await nd.getByRole('button', { name: `„${neuName}“ nehmen` }).count() === 1 && await nd.getByRole('button', { name: 'Trotzdem anlegen' }).count() === 1, 'ähnlicher Name: Hinweis mit „… nehmen“ und „Trotzdem anlegen“');
  await nd.getByRole('button', { name: `„${neuName}“ nehmen` }).click(); await a.waitForTimeout(500);
  ok((await f.getByLabel('Ordner im Projektordner').inputValue()) === feld, 'vorhandener Ordner genommen, kein zweiter angelegt'); await f.getByRole('button', { name: 'Ablegen', exact: true }).click(); }
let neuDatei;
for (let i = 0; i < 40 && !neuDatei; i++) { await a.waitForTimeout(500); neuDatei = fs.readdirSync(SMB, { recursive: true }).map(String).find((f) => /Angebotsbesprechung.*\.pdf$/.test(f) && !/unterschrieben|kommentiert/.test(f) && fs.statSync(`${SMB}/${f}`).mtimeMs > seit); }
ok(!!neuDatei && fs.statSync(`${SMB}/${neuDatei}`).size > 5000, 'unterschriebenes Protokoll im Projektordner: ' + neuDatei);
await dv.getByRole('button', { name: 'Schließen' }).click();

// „In den Plan übernehmen“ mit echtem Projektordner: neben den Plan, „… kommentiert am …“, der Plan bleibt
const plan = '04 Ausschreibung/Maler/Angebotsbesprechung ' + firma + ' unterschrieben.pdf';
const kr = await a.request.post(B + '/api/ablage/kommentiert', { data: { projekt: lv.werte.projekt, pfad: plan, inhalt: Buffer.from('%PDF-1.4\n% kommentiert\n%%EOF\n').toString('base64') } });
const kj = await kr.json();
let da = false; for (let i = 0; i < 20 && !da; i++) { da = !!kj.pfad && fs.existsSync(`${dir}/${kj.pfad.split('/').pop()}`); if (!da) await a.waitForTimeout(250); }   // der Test-Dateiserver schreibt beim Schließen
ok(kr.ok() && /kommentiert am \d\d\.\d\d\.\d{4}( \(\d+\))?\.pdf$/.test(kj.pfad ?? '') && da, 'kommentiertes PDF neben dem Plan: ' + kj.pfad);
ok(fs.readFileSync(`${dir}/Angebotsbesprechung ${firma} unterschrieben.pdf`, 'utf8').startsWith('%PDF-1.4\n%%EOF'), 'der Plan selbst bleibt unverändert');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
