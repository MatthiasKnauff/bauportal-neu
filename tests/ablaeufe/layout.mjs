// Layouteditor (29.11.2026): in der Druckvorschau die Art „Layout“ – eigenes Layout anlegen, Textfeld mit Platzhalter, im Blatt
// ziehen (Raster 1 mm), Größe an der Ecke, Inhalt beginnt tiefer, Folgeseiten (Stufe B), Reihenfolge der Blöcke; das Layout steht im PDF; aus
// Verwaltung → Vorlagen „Layout bearbeiten …“ – läuft nach btdruck.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.kacheln').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'PDF', exact: true }).click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const blatt = (f) => a.evaluate(f);
const innen = () => blatt(() => document.querySelector('.druck-blatt-wurzel').shadowRoot.innerHTML);

// Art „Layout“ wählen, Layout anlegen
await d.getByRole('radio', { name: 'Layout', exact: true }).click();
await d.getByRole('button', { name: 'Eigenes Layout anlegen' }).click(); await a.waitForTimeout(600);
let l = (await S()).drucklayout?.filter((x) => !x.geloescht) ?? [];
ok(l.length === 1, 'Layout angelegt');
const lid = l[0]?.id;
ok((await S()).druckeinstellung.some((x) => !x.geloescht && x.werte.stelle === 'seite.vorlage' && x.werte.wert === 'layout:' + lid), 'und für den Ausdruck gewählt');

// Textfeld anlegen, Inhalt mit Platzhalter
await d.getByRole('button', { name: '+ Text' }).click(); await a.waitForTimeout(500);
ok(await blatt(() => !!document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('.lf.gewaehlt')), 'neues Feld steht im Blatt, gewählt');
const inhalt = d.locator('.layout-feld textarea').first();
await inhalt.fill('Bauleitung {buero} am {heute}'); await inhalt.blur(); await a.waitForTimeout(600);
const heute = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
ok((await innen()).includes(heute), 'Platzhalter {heute} ersetzt: ' + heute);

// im Blatt ziehen: 1-mm-Raster
const vorher = JSON.parse((await S()).drucklayout.find((x) => x.id === lid).werte.felder)[0];
const k = await blatt(() => { const r = document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('.lf.gewaehlt').getBoundingClientRect(); return { x: r.x + 20, y: r.y + 5, r: r.right, b: r.bottom }; });
await a.mouse.move(k.x, k.y); await a.mouse.down(); await a.mouse.move(k.x + 60, k.y + 40, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(600);
let nachher = JSON.parse((await S()).drucklayout.find((x) => x.id === lid).werte.felder)[0];
ok(nachher.x > vorher.x && nachher.y > vorher.y, `verschoben: ${vorher.x}/${vorher.y} → ${nachher.x}/${nachher.y}`);
ok(Number.isInteger(nachher.x) && Number.isInteger(nachher.y), 'auf ganze mm');
// an der Ecke: Größe
const e = await blatt(() => { const r = document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('.lf.gewaehlt').getBoundingClientRect(); return { x: r.right - 3, y: r.bottom - 3 }; });
await a.mouse.move(e.x, e.y); await a.mouse.down(); await a.mouse.move(e.x + 50, e.y + 20, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(600);
const groesser = JSON.parse((await S()).drucklayout.find((x) => x.id === lid).werte.felder)[0];
ok(groesser.w > nachher.w && groesser.h > nachher.h && groesser.x === nachher.x, `Größe an der Ecke: ${nachher.w}×${nachher.h} → ${groesser.w}×${groesser.h}`);
// Rückgängig nimmt die Größe zurück
await a.keyboard.press('Control+z'); await a.waitForTimeout(600);
ok(JSON.parse((await S()).drucklayout.find((x) => x.id === lid).werte.felder)[0].w === nachher.w, 'Rückgängig wie überall');

// Inhalt beginnt tiefer: Abstand im Blatt
const oben = d.getByLabel('Inhalt beginnt bei (mm ab oben)');
await oben.fill('80'); await oben.blur(); await a.waitForTimeout(600);
ok((await innen()).includes('layout-abstand'), 'Inhalt beginnt tiefer');
// Übertrag auf Folgeseiten (Stufe B): ein Feld „auf allen Seiten“ – der Inhalt der Folgeseiten beginnt darunter
await d.getByRole('radio', { name: 'auf allen' }).click(); await a.waitForTimeout(600);
const fa = JSON.parse((await S()).drucklayout.find((x) => x.id === lid).werte.felder)[0];
const folge = d.getByLabel('Auf den Folgeseiten beginnt er bei (mm ab oben)');
ok(fa.seiten === 'alle' && Number(await folge.inputValue()) === Math.min(80, fa.y + fa.h + 3), `Folgeseiten ab Werk unter dem Feld: ${await folge.inputValue()} mm`);
ok((await innen()).includes('class="folgeseiten"'), 'Streifen für die Folgeseiten im Blatt');
await folge.fill('60'); await folge.blur(); await a.waitForTimeout(600);
ok((await S()).drucklayout.find((x) => x.id === lid).werte.folge_oben === 60, 'Folgeseiten von Hand: 60 mm');
// Reihenfolge: zweiter Block nach oben
const reihe = d.locator('.layouteditor .spalte-zeile span');
const erste = await reihe.nth(0).textContent(), zweite = await reihe.nth(1).textContent();
const namen = await reihe.allTextContents();
ok(new Set(namen).size === namen.length, 'jeder Block hat in der Liste einen eigenen Namen: ' + namen.slice(0, 4).join(' · '));
await d.locator('.layouteditor .spalte-zeile').nth(1).getByRole('button', { name: /nach oben/ }).click(); await a.waitForTimeout(600);
ok(await reihe.nth(0).textContent() === zweite && await reihe.nth(1).textContent() === erste, `Reihenfolge: ${zweite} vor ${erste}`);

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
}
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
