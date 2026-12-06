// Personal (wie bisher, Entscheidung 03.12.2026): Person anlegen, Steuer-ID/SV-Nr./IBAN verdeckt, Aufdecken und Ändern stehen im
// Einsichtsprotokoll (nie der Wert), Frist erinnert in „Alles offen“, erledigt mit Wiederholung legt die nächste an. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const mk = (await S()).benutzer.find((x) => x.werte.anmeldename === 'mk');
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
// den Eintrag unter Personal gibt es mit dem Konto (ein Mensch = ein Konto, 05.12.2026)
const pid = (await S()).personal_person.find((x) => !x.geloescht && x.werte.benutzer === mk.id).id, fid = crypto.randomUUID();
const heute = new Date(), bis = new Date(heute.getTime() + 10 * 864e5).toISOString().slice(0, 10);
await bef([{ objekt: 'personal_person', art: 'aendern', objektId: pid, werte: { taetigkeit: 'Architekt', vertragsart: 'unbefristet' } },
  { objekt: 'personal_frist', art: 'anlegen', objektId: fid, werte: { benutzer: mk.id, titel: 'Ersthelfer', bis, intervall: 24, vorab: 30, erledigt: false } }]);
// Geheimes über den Server: verdeckt zurück, Klartext nur mit zeigen=1
let r = await a.request.post(B + '/api/personal/geheim', { data: { benutzer: mk.id, feld: 'iban', wert: 'DE89 3704 0044 0532 0130 00' } });
const rj = await r.text(); ok(r.ok() && /•+3000"/.test(rj), 'IBAN gespeichert, verdeckt zurück ' + rj.slice(0, 150));
ok(!JSON.stringify(await S()).includes('0532 0130'), 'IBAN steht in keinem Eintrag');
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Personal$/ }) }).click(); await a.waitForTimeout(900);
await a.locator('.platz-mitte tbody tr:not([aria-hidden])', { hasText: 'Architekt' }).first().click(); await a.waitForTimeout(500);
const k = a.locator('.platz-rechts .pe-zusatz');
ok(/•+3000/.test(await k.getByLabel('IBAN').inputValue()), 'Karte: IBAN verdeckt');
await k.getByRole('button', { name: /Aufdecken/ }).click(); await a.waitForTimeout(500);
ok((await k.getByLabel('IBAN').inputValue()) === 'DE89 3704 0044 0532 0130 00', 'Aufdecken zeigt den Klartext');
await k.getByLabel('Steuer-ID').fill('12345678901'); await k.getByLabel('Steuer-ID').press('Tab'); await a.waitForTimeout(600);
const e = (await (await a.request.get(B + '/api/personal/einsicht?benutzer=' + mk.id)).json()).eintraege;
ok(e.some((x) => x.was === 'aufgedeckt') && e.some((x) => x.was === 'geändert' && x.feld === 'steuer_id') && !JSON.stringify(e).includes('12345678901'), 'Einsichtsprotokoll: aufgedeckt, geändert – ohne Wert');
ok(/Ersthelfer · fällig/.test(await k.innerText()), 'Karte: offene Frist');
// Alles offen
{ const c = await a.context().newPage(); await c.goto(B); await c.locator('.st-raster').waitFor();
  await c.locator('.kachel').filter({ has: c.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await c.waitForTimeout(500);
  await c.getByRole('tab', { name: /Alles offen/ }).or(c.getByRole('button', { name: /Alles offen/ })).first().click(); await c.waitForTimeout(800);
  ok(await c.locator('.alles-offen').getByText(/Ersthelfer: /).count() >= 1, 'Alles offen: Frist erinnert vorab'); await c.close(); }
// erledigt mit Wiederholung → nächste Frist
await bef([{ objekt: 'personal_frist', art: 'aendern', objektId: fid, werte: { erledigt: true } }]); await a.waitForTimeout(500);
const F = (await S()).personal_frist.filter((x) => !x.geloescht && x.werte.titel === 'Ersthelfer');
const n = new Date(`${bis}T12:00:00Z`); n.setUTCMonth(n.getUTCMonth() + 24);
ok(F.length === 2 && F.some((x) => x.werte.erledigt === false && x.werte.bis === n.toISOString().slice(0, 10)), 'erledigt: nächste Frist in 24 Monaten angelegt');
// Überblick → Abwesenheiten (wie bisher): in der eigenen Zeile von Tag zu Tag ziehen → Abwesenheit eintragen; Rückgängig
await a.goto(B + '/?app=personal&ansicht=abwesenheiten'); const M = a.locator('.platz-mitte'); await M.locator('.zt-team').waitFor(); await a.waitForTimeout(500);
{ const zeile = M.locator('.zt-team tbody tr').first(), z14 = zeile.locator('td').nth(14), z16 = zeile.locator('td').nth(16);
  await z14.hover(); await a.mouse.down(); await z16.hover(); await a.mouse.up(); await a.waitForTimeout(400);
  const d = a.getByRole('dialog', { name: /Abwesend|Abwesenheit eintragen/ });
  ok(await d.count() === 1, 'Ziehen über drei Tage öffnet „Abwesenheit eintragen“');
  await d.getByRole('button', { name: /Art/ }).first().click().catch(() => {}); await a.getByRole('option', { name: 'Krank', exact: true }).click();
  await d.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(1200);
  const monat = new Date().toISOString().slice(0, 7), krank = async () => (await S()).zeit_tag.filter((x) => !x.geloescht && x.werte.benutzer === mk.id && x.werte.abw === 'krank' && x.werte.tag >= `${monat}-14` && x.werte.tag <= `${monat}-16`).length;
  const n = await krank(); ok(n >= 1 && /krank|Krank|K/.test(await z14.innerText() + await zeile.locator('td').nth(15).innerText() + await z16.innerText()), `eingetragen: ${n} Arbeitstag(e) krank, im Kalender sichtbar`);
  await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(1200);
  ok(await krank() === 0, 'Rückgängig: wieder ausgetragen'); }
await a.goto(B + '/?app=personal&ansicht=antraege'); await a.waitForTimeout(1200);
ok(/Offen/.test(await a.locator('.platz-mitte').innerText()), 'Überblick → Urlaubsanträge');
// Kostensatz aus dem Gehalt (wie bisher): Gehalt oder Arbeitszeit geändert → Stundensatz im Arbeitszeitmodell nachgezogen
{ let zp = (await S()).zeit_person.find((x) => !x.geloescht && x.werte.benutzer === mk.id);
  if (!zp) { await bef([{ objekt: 'zeit_person', art: 'anlegen', objektId: crypto.randomUUID(), werte: { benutzer: mk.id, soll_woche: 40, tage: '0,1,2,3,4', urlaub: 30 } }]); }
  else await bef([{ objekt: 'zeit_person', art: 'aendern', objektId: zp.id, werte: { soll_woche: 40, tage: '0,1,2,3,4', urlaub: 30 } }]);
  ok(/Gehalt als Feld/.test((await (await bef([{ objekt: 'personal_person', art: 'aendern', objektId: pid, werte: { gehalt: 3800 } }])).json()).ergebnis?.[0]?.fehler ?? ''), 'ohne „Gehalt als Feld“: kein Gehalt (wie bisher, Dokument in der Akte)');
  await a.goto(B + '/?app=personal&ansicht=personen'); await a.waitForTimeout(1200); await a.locator('.platz-mitte tbody tr:not([aria-hidden])').first().click(); await a.waitForTimeout(600);
  ok(!(await a.locator('.platz-rechts').getByLabel('Gehalt (brutto/Monat, €)').count()), 'ohne Schalter kein Feld Gehalt in der Karte');
  await bef([{ objekt: 'personal_einstellung', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000a5e11', werte: { gehalt_feld: true } }]); await a.waitForTimeout(1200);
  ok(await a.locator('.platz-rechts').getByLabel('Gehalt (brutto/Monat, €)').count() === 1, 'mit Schalter: Feld Gehalt in der Karte');
  await bef([{ objekt: 'personal_person', art: 'aendern', objektId: pid, werte: { gehalt: 3800 } }]);
  zp = (await S()).zeit_person.find((x) => !x.geloescht && x.werte.benutzer === mk.id);
  ok(Number(zp?.werte.satz) === 33, `Gehalt 3800 €, 40 h, 30 Tage Urlaub → Stundensatz 33,00 € (${zp?.werte.satz})`);
  await bef([{ objekt: 'personal_einstellung', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000a5e11', werte: { ag_pct: 0, ausfall_pct: 0, feiertage: 0 } }]);
  zp = (await S()).zeit_person.find((x) => !x.geloescht && x.werte.benutzer === mk.id);
  ok(Number(zp?.werte.satz) === Math.round(45600 / 1840 * 100) / 100, `Einstellungen Personal geändert → neu gerechnet (${zp?.werte.satz})`); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
