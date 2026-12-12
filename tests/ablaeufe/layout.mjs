// Layouteditor (29.11.2026): in der Druckvorschau die Art „Layout“ – eigenes Layout anlegen, Textfeld mit Platzhalter, im Blatt
// ziehen (Raster 1 mm), Größe an der Ecke, Inhalt beginnt tiefer, Folgeseiten (Stufe B), Reihenfolge der Blöcke; das Layout steht im PDF; aus
// Verwaltung → Vorlagen „Layout bearbeiten …“ – läuft nach btdruck.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
// In der gewöhnlichen Vorschau gibt es die Art „Layout“ nicht mehr (Entscheidung 11.12.2026) und auch kein „Vorlagen verwalten“ (12.12.2026)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'PDF', exact: true }).click();
{ const v = a.getByRole('dialog', { name: /Druckvorschau/ }); await v.waitFor();
  console.log((await v.getByRole('radio', { name: 'Layout', exact: true }).count() === 0 ? 'ok   ' : 'FEHLT ') + 'Vorschau ohne die Art „Layout“');
  console.log((await v.getByRole('button', { name: 'Vorlagen verwalten …' }).count() === 0 ? 'ok   ' : 'FEHLT ') + 'kein „Vorlagen verwalten“');
  await v.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300); }
await a.goto(B + '/?app=verwaltung&ansicht=vorlagen'); await a.waitForTimeout(1500);
// Verwaltung → Vorlagen: „Neues Layout für …“ öffnet den Layouteditor mit dem jüngsten Eintrag
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Neues Layout für/ }).click();
await a.getByRole('option', { name: /Tagesbericht/ }).first().click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const blatt = (f) => a.evaluate(f);
const innen = () => blatt(() => document.querySelector('.druck-blatt-wurzel').shadowRoot.innerHTML);

// Art „Layout“ wählen, Layout anlegen
await d.getByRole('button', { name: 'Neu', exact: true }).click(); await a.waitForTimeout(600);
let l = (await S()).drucklayout?.filter((x) => !x.geloescht) ?? [];
ok(l.length === 1, 'Layout angelegt');
const lid = l[0]?.id;
// ab Werk (Entwurf L2): jede Angabe des Kopfs ein eigenes Feld, der Kopf fließt nicht mehr im Inhalt
const ab = JSON.parse(l[0].werte.felder);
ok(ab.length >= 2 && ab.some((f) => f.art === 'logo') && ab.some((f) => f.art === 'text') && String(l[0].werte.ohne ?? '').length > 0 && l[0].werte.inhalt_oben > 0, `ab Werk ${ab.length} Felder (${ab.map((f) => f.art).join(', ')}), Kopf als Felder, Inhalt ab ${l[0].werte.inhalt_oben} mm`);
ok(await blatt(() => document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelectorAll('.lf').length) === ab.length, 'die Felder stehen im Blatt');
ok(await blatt(() => !!document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('.folgeseiten')), 'grüner Inhaltsbereich im Blatt');
ok(!(await S()).druckeinstellung.some((x) => !x.geloescht && x.werte.stelle === 'seite.vorlage' && x.werte.wert === 'layout:' + lid), 'noch nicht Standard – gezeigt und bearbeitet');
await d.getByRole('button', { name: /Als Standard für/ }).click(); await a.waitForTimeout(500);
ok((await S()).druckeinstellung.some((x) => !x.geloescht && x.werte.stelle === 'seite.vorlage' && x.werte.wert === 'layout:' + lid), '„Als Standard“: für den Ausdruck gewählt');

// Textfeld anlegen, Inhalt mit Platzhalter
await d.getByRole('button', { name: '+ Text' }).click(); await a.waitForTimeout(500);
ok(await blatt(() => !!document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('.lf.gewaehlt')), 'neues Feld steht im Blatt, gewählt');
const inhalt = d.locator('.layout-feld textarea').first();
await inhalt.fill('Bauleitung {buero} am {heute}'); await inhalt.blur(); await a.waitForTimeout(600);
const heute = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
ok((await innen()).includes(heute), 'Platzhalter {heute} ersetzt: ' + heute);

// im Blatt ziehen: 1-mm-Raster
const letztes = (x) => JSON.parse(x).at(-1);
const vorher = letztes((await S()).drucklayout.find((x) => x.id === lid).werte.felder);
const k = await blatt(() => { const r = document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('.lf.gewaehlt').getBoundingClientRect(); return { x: r.x + 20, y: r.y + 5, r: r.right, b: r.bottom }; });
await a.mouse.move(k.x, k.y); await a.mouse.down(); await a.mouse.move(k.x + 60, k.y + 40, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(600);
let nachher = letztes((await S()).drucklayout.find((x) => x.id === lid).werte.felder);
ok(nachher.x > vorher.x && nachher.y > vorher.y, `verschoben: ${vorher.x}/${vorher.y} → ${nachher.x}/${nachher.y}`);
ok(Number.isInteger(nachher.x) && Number.isInteger(nachher.y), 'auf ganze mm');
// an der Ecke: Größe
const e = await blatt(() => { const r = document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('.lf.gewaehlt').getBoundingClientRect(); return { x: r.right - 3, y: r.bottom - 3 }; });
await a.mouse.move(e.x, e.y); await a.mouse.down(); await a.mouse.move(e.x + 50, e.y + 20, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(600);
const groesser = letztes((await S()).drucklayout.find((x) => x.id === lid).werte.felder);
ok(groesser.w > nachher.w && groesser.h > nachher.h && groesser.x === nachher.x, `Größe an der Ecke: ${nachher.w}×${nachher.h} → ${groesser.w}×${groesser.h}`);
// Rückgängig nimmt die Größe zurück
await a.keyboard.press('Control+z'); await a.waitForTimeout(600);
ok(letztes((await S()).drucklayout.find((x) => x.id === lid).werte.felder).w === nachher.w, 'Rückgängig wie überall');

// Inhalt beginnt tiefer: Abstand im Blatt
const oben = d.getByLabel('Inhalt beginnt bei (mm ab oben)');
await oben.fill('80'); await oben.blur(); await a.waitForTimeout(600);
ok((await innen()).includes('layout-abstand'), 'Inhalt beginnt tiefer');
// Übertrag auf Folgeseiten (Stufe B): ein Feld „auf allen Seiten“ – der Inhalt der Folgeseiten beginnt darunter
await d.getByRole('radio', { name: 'auf allen' }).click(); await a.waitForTimeout(600);
const fa = letztes((await S()).drucklayout.find((x) => x.id === lid).werte.felder);
const folge = d.getByLabel('Auf den Folgeseiten beginnt er bei (mm ab oben)');
ok(fa.seiten === 'alle' && Number(await folge.inputValue()) === Math.min(80, fa.y + fa.h + 3), `Folgeseiten ab Werk unter dem Feld: ${await folge.inputValue()} mm`);
ok((await innen()).includes('class="folgeseiten"'), 'Streifen für die Folgeseiten im Blatt');
await folge.fill('60'); await folge.blur(); await a.waitForTimeout(600);
ok((await S()).drucklayout.find((x) => x.id === lid).werte.folge_oben === 60, 'Folgeseiten von Hand: 60 mm');
// Reihenfolge: im grünen Inhaltsbereich den zweiten Teil am ⠿ über den ersten ziehen
const teile = () => blatt(() => [...document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('.folgeseiten > tbody > tr > td').children].filter((c) => c.hasAttribute('data-stelle')).map((c) => { const r = c.getBoundingClientRect(); return { id: c.getAttribute('data-stelle'), x: r.x + 4, y: r.y + 4, h: r.height }; }));
const t0 = await teile();
ok(t0.length >= 2, `Teile im Inhalt: ${t0.map((t) => t.id).slice(0, 4).join(' · ')}`);
await a.mouse.move(t0[1].x, t0[1].y); await a.mouse.down(); await a.mouse.move(t0[0].x, t0[0].y - 2, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(700);
const t1 = await teile();
ok(t1[0].id === t0[1].id && t1[1].id === t0[0].id, `Reihenfolge durch Ziehen: ${t1[0].id} vor ${t1[1].id}`);
ok(String((await S()).drucklayout.find((x) => x.id === lid).werte.reihenfolge).startsWith(`${t0[1].id},${t0[0].id}`), 'als Befehl gespeichert');
// im PDF: das Feld steht drin
const pdf = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'bautagebuch.tagesbericht', objekt: (await S()).tagesbericht.filter((x) => !x.geloescht).sort((x, y) => y.id.localeCompare(x.id))[0]?.id } });
ok(pdf.ok(), 'PDF entsteht mit dem Layout');
await d.getByRole('button', { name: 'Schließen' }).click();

// Verwaltung → Vorlagen: Layout bearbeiten …
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click();
await a.getByRole('tab', { name: 'Vorlagen', exact: true }).click(); await a.waitForTimeout(800);
await a.getByRole('row').filter({ hasText: l[0].werte.name }).first().click(); await a.waitForTimeout(500);
const knopf = a.getByRole('button', { name: 'Layout bearbeiten …' });
ok(await knopf.count() > 0, 'Vorlagen: „Layout bearbeiten …“ an der Karte');
if (await knopf.count()) {
  await knopf.first().click(); await a.waitForTimeout(800);
  ok(await a.getByRole('dialog', { name: /Druckvorschau/ }).getByRole('button', { name: '+ Text' }).count() > 0, 'öffnet die Druckvorschau gleich im Layout');
  await a.getByRole('dialog', { name: /Druckvorschau/ }).getByRole('button', { name: 'Fertig' }).click(); await a.waitForTimeout(400);
  ok(await a.getByRole('dialog', { name: /Druckvorschau/ }).getByRole('button', { name: '+ Text' }).count() === 0, 'Fertig: zurück zum Ansehen');
}
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
