// LV-Block 28.11.: Details Projekt/Gliederungspunkt, Kürzel, Drucken/Export, Aufträge (Vertrag, Nachtragsangebot, Prüfablauf), Aufmaß, Kostenkontrolle Läuft nach ava.mjs.
import { chromium } from 'playwright';
const br = await chromium.launch();
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
const pruef = (ok, t) => console.log(ok ? 'ok  ' : 'FEHLT', t);
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
const zeilen = a.locator('.lvt-zeilen .lvt-zeile'); await zeilen.first().waitFor(); await a.waitForTimeout(600);
const rechts = () => a.locator('.platz-rechts').innerText();
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
await a.locator('.lvt-projekt').click(); await a.waitForTimeout(500);
pruef(/LVs in Ausschreibung/.test(await rechts()) && /Rechnungen zu prüfen/.test(await rechts()) && /Neues LV/.test(await rechts()), 'Projektzeile: Überblick des Projekts rechts, „＋ Neues LV“');
pruef(await a.locator('.ansichten-nav').first().getByRole('button', { name: /^Kostenberechnung/ }).count() === 1, 'oben links wie bisher „Kostenberechnung ↗“');
{ const k = a.locator('.platz-rechts').getByRole('button', { name: 'Kostenermittlung ↗' }); pruef(await k.count() === 1, 'Projektzeile wie bisher: „Kostenermittlung ↗“ in die App Baukosten');
  await k.click(); await a.waitForTimeout(600); pruef(/Baukosten/.test(await a.locator('.kopf').innerText()), 'führt in die App Baukosten');
  await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
  await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await zeilen.first().waitFor(); await a.waitForTimeout(600); }
await zeilen.filter({ hasText: 'Maler aus GAEB' }).first().locator('.lvt-zelle').first().click(); await a.locator('.platz-rechts').getByRole('button', { name: 'Eigenschaften …' }).waitFor({ timeout: 5000 }).catch(() => {});
pruef(await a.locator('.platz-rechts').getByRole('button', { name: 'Eigenschaften …' }).count() === 1 && await a.locator('.platz-rechts input').count() === 0, 'LV-Zeile wie bisher: nur der Überblick, „Eigenschaften …“');
await zeilen.filter({ hasText: 'Innenwände' }).first().click(); await a.waitForTimeout(500);
let r = await rechts();
pruef(/Anteil am LV/.test(r), 'Gliederungspunkt: Summe und Anteil am LV');
pruef(/\d+\s+Innenwände/.test(r) && /Position hier/.test(r) && !/Position löschen/.test(r), 'Karte des Gliederungspunkts wie bisher: „OZ Bezeichnung“, „＋ Position hier“ – ' + r.replace(/\s+/g, ' ').slice(0, 300));
await zeilen.filter({ hasText: 'Wände streichen' }).first().click({ button: 'right' }); await a.waitForTimeout(300);
const km = await a.locator('.kontextmenue').innerText(); pruef(/Strg\+C/.test(km) && /Entf/.test(km), 'Kontextmenü mit Tastenkürzeln'); await a.keyboard.press('Escape');
await leiste.getByRole('button', { name: 'Drucken' }).click(); await a.waitForTimeout(300);
pruef(/Preisspiegel/.test(await a.locator('.kontextmenue').innerText()) && /Massenermittlung/.test(await a.locator('.kontextmenue').innerText()), 'Drucken: LV, Preisspiegel, Massenermittlung'); await a.keyboard.press('Escape');
await leiste.getByRole('button', { name: 'Export' }).click(); await a.waitForTimeout(300);
pruef(await a.locator('.kontextmenue button', { hasText: 'GAEB X86' }).isDisabled(), 'Export X86 erst nach der Vergabe'); await a.keyboard.press('Escape');
// vergebenes LV
await zeilen.filter({ hasText: '034' }).first().click(); await a.waitForTimeout(700);
// Position eines beauftragten LV rechts: Sperre mit „Freischalten“, Felder nur zum Ansehen (wie in der Tabelle)
{ const t = zeilen.filter({ hasText: '034' }).first(), pos = a.locator('.lvt-zeilen .lvt-zeile[data-id]:not(.titel)', { hasText: 'Wände streichen' });
  if (!(await pos.count())) { await t.locator('.klappe').click(); await a.waitForTimeout(400); }
  await pos.last().locator('.lvt-zelle').nth(2).click(); await a.waitForTimeout(400);
  const r = a.locator('.platz-rechts'), kt = r.locator('.feld', { hasText: 'Kurztext' }).locator('input');
  pruef(/Positionen gesperrt/.test(await r.locator('.lv-sperre').textContent()) && !(await kt.isEditable()), 'beauftragt: Sperre rechts, Kurztext nicht änderbar');
  await r.locator('.lv-sperre').getByRole('button', { name: 'Freischalten' }).click(); await a.waitForTimeout(200);
  pruef(await kt.isEditable() && /freigeschaltet/.test(await r.locator('.lv-sperre').textContent()), 'Freischalten: Kurztext änderbar');
  await r.locator('.lv-sperre').getByRole('button', { name: 'Wieder sperren' }).click(); await a.waitForTimeout(200);
  await t.locator('.lvt-zelle').first().click(); await a.waitForTimeout(400); }
// Ausdrucke auf dem Server (wie fürs Ablegen): Preisspiegel mit Firmennamen, Massenermittlung, Nachtragsempfehlung
const S = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
const lv034 = S.lv.find((x) => !x.geloescht && x.werte.nummer === '034'), nt = S.nachtrag.find((x) => !x.geloescht);
const fs = await import('node:fs'), { execFileSync } = await import('node:child_process');
const pdf = async (aus, id, datei) => { const r = await a.request.post('http://localhost:8000/api/druck/pdf', { data: { ausdruck: aus, objekt: id } }); fs.writeFileSync(`/tmp/pruef/${datei}.pdf`, await r.body());
  execFileSync('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', '1', `/tmp/pruef/${datei}.pdf`, `/tmp/vergleich/${datei}`]); return execFileSync('pdftotext', ['-layout', `/tmp/pruef/${datei}.pdf`, '-']).toString(); };
let t = await pdf('ava.preisspiegel', lv034.id, 'neu-preisspiegel');
pruef(/Preisspiegel/.test(t) && /Rang/.test(t) && /Maler Kunz/.test(t) && /Pinsel/.test(t), 'Preisspiegel-Ausdruck mit Rang und Firmennamen');
{ const an = S.angebot.find((x) => !x.geloescht && x.werte.lv === lv034.id);   // Angebots-LV einer Bieter:in (07.12.2026)
  const r = await a.request.post('http://localhost:8000/api/druck/pdf', { data: { ausdruck: 'ava.angebot_lv', objekt: an.id } }); fs.writeFileSync('/tmp/pruef/neu-angebotlv.pdf', await r.body());
  const ta = execFileSync('pdftotext', ['-layout', '/tmp/pruef/neu-angebotlv.pdf', '-']).toString();
  pruef(/Angebots-LV/.test(ta) && /Summe netto/.test(ta) && /Wände streichen/.test(ta), 'Angebots-LV mit Preisen der Bieter:in'); }
t = await pdf('ava.massenermittlung', lv034.id, 'neu-massen');
pruef(/Massenermittlung/.test(t) && /Summe 01\.0010/.test(t), 'Massenermittlung des LV');
t = await pdf('ava.nachtragsempfehlung', nt.id, 'neu-ntempf');
pruef(/Nachtragsempfehlung/.test(t) && /Entscheidung/.test(t), 'Nachtragsempfehlung');
await a.getByRole('tab', { name: 'Aufträge', exact: true }).click(); await a.waitForTimeout(900);
// die Leiste klappt bei wenig Platz Gruppen zu Menüs zusammen – die Befehle stehen dann unter ihrem Gruppentitel (Knöpfe mit Namen)
const da = async (n) => (await leiste.getByRole('button', { name: n }).count()) > 0 || (await leiste.locator(`[title*="${n}"], [aria-label*="${n}"]`).count()) > 0;
const lt = (await Promise.all(['Protokoll', 'Auftragsschreiben', 'Vergabe aufheben', 'Nachtragsangebot', 'mit Prüfablauf', 'Export'].map(async (n) => [n, await da(n)]))).filter(([, d]) => !d).map(([n]) => n);
pruef(!lt.slice(0, 4).some((n) => ['Protokoll', 'Auftragsschreiben', 'Vergabe aufheben', 'Nachtragsangebot'].includes(n)), 'Aufträge: Protokoll, Auftragsschreiben, Vergabe aufheben, Nachtragsangebot' + (lt.length ? ` – fehlt: ${lt.join(', ')}` : ''));
pruef(!lt.includes('mit Prüfablauf') && !lt.includes('Export'), 'Aufträge: einfach/mit Prüfablauf, Export');
await leiste.getByRole('button', { name: 'einfach' }).click(); await a.waitForTimeout(500);
await a.locator('.lvt-zeilen .lvt-zeile').filter({ hasText: 'Neuer Nachtrag' }).first().click(); await a.waitForTimeout(600);
r = await rechts(); pruef(!/Frist Prüfung/.test(r) && /Stand/.test(r), 'einfach: Akte ohne Prüfablauf-Felder');
await leiste.getByRole('button', { name: 'mit Prüfablauf' }).click(); await a.waitForTimeout(800);
r = await rechts(); pruef(/Frist Prüfung/.test(r) && /Nachtragsempfehlung drucken/.test(r) && /angeboten \(Firma\)/.test(r), 'mit Prüfablauf: Akte mit Beträgen, Fristen, Empfehlung');
await a.getByRole('tab', { name: 'Aufmaßprüfung', exact: true }).click(); await a.waitForTimeout(900);
// die volle Leiste zeigt hier nur Symbole – deshalb nach den Namen der Knöpfe fragen, nicht nach dem Text der Leiste
const la = (await leiste.getByRole('button').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label') || x.textContent || ''))).join(' | ');
pruef(/(^| )Rechnung( |$)/.test(la) && /Position \(Nachtrag\)/.test(la) && /nur in /.test(la), 'Aufmaß: Neu Rechnung/Nachtrag, Zeigen „nur in …“ – ' + la.slice(0, 260));
const vorher = await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count();
await leiste.getByRole('button', { name: /^nur in / }).click(); await a.waitForTimeout(500);
const nachher = await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count();
pruef(nachher > 0 && nachher < vorher, `Aufmaß: nur Positionen mit Aufmaß (${vorher} → ${nachher})`);
await a.getByRole('tab', { name: 'Kostenkontrolle', exact: true }).click(); await a.waitForTimeout(700);
const dl = a.waitForEvent('download', { timeout: 5000 }).catch(() => null);
await leiste.getByRole('button', { name: 'Export' }).click();
pruef(/Kostenkontrolle.*\.xlsx/.test((await dl)?.suggestedFilename() ?? ''), 'Kostenkontrolle: Export als Excel');
pruef(!fehler.length, `keine JS-Fehler ${fehler.join(' | ')}`);
await br.close();
