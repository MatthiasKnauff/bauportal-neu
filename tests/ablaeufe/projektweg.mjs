// Projekt löschen und aus dem Papierkorb zurückholen (29.12.2026): „Das ganze Projekt“ nimmt auch das Gebäudemodell mit, wenn das Projekt auf diesem
// Gerät nie geöffnet war; im Papierkorb ist es ein Schritt mit dem Namen des Projekts, und „Wiederherstellen“ bringt alles zurück. Danach dasselbe mit
// „Rückgängig“. Läuft mit jedem Musterprojekt, das Daten hat (nach ava.mjs, bautagebuch.mjs oder gebaeudewissen.mjs).
import { chromium } from 'playwright';
const B = 'http://localhost:8000', br = await chromium.launch(), fehler = [], ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte, start = await S(), P = start.projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id;
const zahl = (s) => JSON.stringify(Object.fromEntries(Object.entries(s).map(([o, l]) => [o, l.filter((z) => !z.geloescht && (z.werte.projekt === P || z.id === P)).length]).filter(([o, n]) => n && o !== 'projekt_mitglied')));
const warten = async (soll) => { let t = ''; for (let i = 0; i < 40; i++) { t = zahl(await S()); if (t === soll) return t; await a.waitForTimeout(400); } return t; }, vorher = zahl(start);
const loeschen = async () => { await a.goto(B + '/?app=verwaltung&ansicht=projekte'); await a.locator('tr', { hasText: 'Musterprojekt' }).first().click(); await a.getByRole('button', { name: /^(Projekt löschen|Löschen)/ }).first().click();
  const d = a.getByRole('dialog', { name: 'Was soll gelöscht werden?' }); await d.locator('.loesch-teil.ganz input').check(); await d.getByRole('button', { name: 'In den Papierkorb' }).click(); };
await loeschen();
const weg = await warten('{}'); ok(weg === '{}', `vom Projekt bleibt nichts übrig (vorher ${vorher}, danach ${weg})`);
await a.goto(B + '/?app=verwaltung&ansicht=papierkorb'); const e = a.locator('.pk-eintrag').first(); await e.waitFor();
ok(/Musterprojekt/.test(await e.locator('b').innerText()), 'im Papierkorb ein Schritt mit dem Namen des Projekts: ' + (await e.innerText()).replace(/\s+/g, ' '));
await e.getByRole('button', { name: 'Wiederherstellen' }).click();
const da = await warten(vorher); ok(da === vorher, `aus dem Papierkorb kommt alles zurück (${da})`);
await loeschen(); ok(await warten('{}') === '{}', 'noch einmal gelöscht'); await a.getByRole('button', { name: 'Rückgängig' }).last().click();
const zurueck = await warten(vorher); ok(zurueck === vorher, `„Rückgängig“ bringt alles zurück (${zurueck})`);
ok(await a.getByText('Nicht gespeichert').count() === 0 && !fehler.length, 'keine Meldung „Nicht gespeichert“, keine Fehler ' + fehler.join(' | '));
await br.close();
