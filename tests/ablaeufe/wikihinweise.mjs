// Wiki in den Apps (wie bisher): beim Eintippen einer LV-Position warnt eine kleine Karte mit passenden geprüften Einträgen; ungeprüfte
// bleiben stumm; „Nicht mehr zeigen“ merkt sich das. Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const fassung = (w) => { const t = `${String(w.titel ?? '').trim()}\n${String(w.text ?? '').replace(/\s+/g, ' ').trim()}`; let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
const befehle = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
const g = { titel: 'Anstrich auf frischem Putz', text: 'Putz erst vier Wochen trocknen lassen, sonst blüht der Anstrich aus.', stichworte: 'Anstrich, Malerarbeiten, Wandflächen', kapitel: 'Ausführung' };
const u = { titel: 'Anstrich ungeprüft', text: 'noch nicht geprüft', stichworte: 'Anstrich, streichen' };
const ig = crypto.randomUUID(), iu = crypto.randomUUID();
await befehle([{ objekt: 'wiki_eintrag', art: 'anlegen', objektId: ig, werte: g }, { objekt: 'wiki_eintrag', art: 'anlegen', objektId: iu, werte: u },
  { objekt: 'wiki_pruefung', art: 'anlegen', objektId: crypto.randomUUID(), werte: { eintrag: ig, fassung: fassung(g), am: '2026-11-30' } }]);
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
const zeilen = a.locator('.lvt-zeilen .lvt-zeile[data-id]'); await zeilen.first().waitFor();
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
// in ein LV im Entwurf (das LV des Vorlaufs ist vergeben und gesperrt – dort legt Einfg nichts an)
await a.locator('.lvt-zeilen').getByText(/Maler aus G/).first().click(); await a.waitForTimeout(400); await zeilen.last().click(); await a.waitForTimeout(200); await a.keyboard.press('Insert'); await a.waitForTimeout(400);
await a.keyboard.press('Control+a'); await a.keyboard.type('Wandflächen zweimal mit Anstrich versehen'); await a.keyboard.press('Enter'); await a.waitForTimeout(600);
const w = a.locator('.wiki-warnung');
ok(await w.count() === 1 && /Aufpassen bei/.test(await w.innerText()), 'Warnung beim Eintippen der Position');
ok(await w.getByRole('button', { name: 'Anstrich auf frischem Putz' }).count() === 1 && !/ungeprüft/.test(await w.innerText()), 'nur der geprüfte Eintrag');
// der Eintrag öffnet sich als schwebende Karte im Bauportal (kein eigenes Browserfenster mehr)
await w.getByRole('button', { name: 'Anstrich auf frischem Putz' }).click(); await a.waitForTimeout(800);
const fe = a.getByRole('dialog').filter({ hasText: /Anstrich auf frischem Putz/ }).last();
const inh = (await fe.innerText()) + (await fe.locator('textarea, input').evaluateAll((l) => l.map((x) => x.value).join(' ')));
ok(/vier Wochen trocknen/.test(inh), 'Klick zeigt den Eintrag als Karte');
await fe.getByRole('button', { name: /Schließen|Abbrechen|OK/ }).first().click().catch(() => a.keyboard.press('Escape')); await a.waitForTimeout(300);
await w.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(200);
ok(await w.count() === 0, 'Warnung lässt sich schließen');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
