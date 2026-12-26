// Baum mit Filter in den Bauteilen (Wunsch 21.12.2026): leere Äste fallen weg – „außen“ ohne Innenwände, unter „Decke“ nichts. Läuft nach f2.mjs.
import { chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
import { alsGesagt, pruefbeleg } from './_sagen.mjs';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000'; const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const bef = async (b) => a.request.post(B + '/api/befehle', { data: { befehle: alsGesagt(b, beleg).map((x) => ({ id: randomUUID(), gesehen: 0, ...x })) } });
const pid = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.projekt[0].id, vid = randomUUID(), beleg = await pruefbeleg(a, B, pid);
await bef([{ objekt: 'version', art: 'anlegen', objektId: vid, werte: { projekt: pid, bereich: 'gebaeudemodell', name: 'Start', gueltig: true } }]);
const teil = (art, lage, name) => ({ objekt: 'bauteil', art: 'anlegen', objektId: randomUUID(), werte: { projekt: pid, version: vid, art, lage, name, menge: 10, einheit: 'm2' } });
await bef([teil('aussenwand', 'aussen', 'Außenwand Nord'), teil('aussenwand', 'aussen', 'Außenwand Süd'), teil('innenwand', 'innen', 'Innenwand Flur'), teil('decke', 'innen', 'Decke über EG'), teil('dach', 'aussen', 'Satteldach')]);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).first().click(); await a.waitForTimeout(1000);
if (await a.getByRole('button', { name: 'Projekt wählen …' }).count()) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click(); await a.waitForTimeout(800); }
await a.locator('.platz-links .ansichten-nav').getByRole('tab', { name: /^Bauteile/ }).click(); await a.waitForTimeout(1000);
const baum = a.locator('.platz-links .baum').first(), links = a.locator('.platz-links');
ok(/Innenw/.test(await baum.innerText()) && /\bDecke/.test(await baum.innerText()), 'ohne Filter: Innenwände und Decken im Baum');
await links.getByLabel('Filter hinzufügen').click(); await a.keyboard.type('außen'); await a.waitForTimeout(400);
await links.getByLabel('Filter hinzufügen').press('ArrowDown'); await links.getByLabel('Filter hinzufügen').press('Enter'); await a.waitForTimeout(600);
const t = await baum.innerText();
ok(!/Innenw/.test(t) && /Außenwand/.test(t), 'Filter „außen“: keine Innenwände im Baum, Außenwände bleiben – ' + t.replace(/\s+/g, ' ').slice(0, 160));
ok(!/\bDecke\b/.test(t), 'Filter „außen“: kein leerer Ast „Decke“');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
