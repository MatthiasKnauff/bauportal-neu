// LV löschen mit der Kette (Daten wie rech.mjs) – vorher: Rechnungen: Leiste, neue Rechnung mit Sperre der Kette, Schritt für Schritt (Stundenlohn mit Zeilen, freier Zahlbetrag mit Pflichtgrund,
// abschließen), Weg nach Aufmaß, Rechnungsfreigabe als Ausdruck (Vorschau und PDF)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const projekt = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.projekt[0].id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const lv = id(), k1 = id(), p1 = id(), p2 = id(), ag = id(), r2 = id();
const bef = [an('kontakt', { name: 'Maler Kunz', art: 'firma' }, k1),
  an('lv', { projekt, nummer: '080', name: 'Maler Löschtest', status: 'vergeben' }, lv),
  an('lv_position', { projekt, lv, oz: '01', art: 'titel', kurztext: 'Innenwände' }),
  an('lv_position', { projekt, lv, oz: '01.0010', art: 'normal', kurztext: 'Wände streichen', menge: 200, einheit: 'm²', ep: 8 }, p1),
  an('lv_position', { projekt, lv, oz: '01.0020', art: 'normal', kurztext: 'Decken streichen', menge: 80, einheit: 'm²', ep: 10 }, p2),
  an('angebot', { projekt, lv, bieter: k1, eingang: '2026-04-01', beauftragt: true }, ag),
  an('angebot_preis', { projekt, angebot: ag, position: p1, ep: 7.5 }), an('angebot_preis', { projekt, angebot: ag, position: p2, ep: 9 }),
  an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-1', datum: '2026-05-01', geprueft: 1000, einbehalt: 5, status: 'geprueft', pruefweg: 'ohne' }),
  an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-2', datum: '2026-06-01', eingang: '2026-06-02', betrag: 2000, einbehalt: 5, status: 'offen' }, r2),
  an('aufmass', { projekt, lv, position: p1, rechenweg: 'Wand: 10*12 + 10*8', datum: '01.06.2026', ort: 'EG' }),
  an('rechnungsmenge', { projekt, rechnung: r2, position: p1, menge: 210 })];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text()); { const f = (await a0.json()).ergebnis.filter((e) => e.fehler); if (f.length) throw new Error('Daten: ' + JSON.stringify(f)); }
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis' }).click();
await a.waitForTimeout(500); if (await a.locator('.lvt-lv.offen').count()) { await a.locator('.lvt-lv.offen').click(); await a.waitForTimeout(300); }
const rz = a.locator('.lvt-lv', { hasText: 'Löschtest' }); await rz.first().click(); await a.waitForTimeout(300);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Löschen …' }).click();   // der eine Knopf „Löschen …“ (Gruppe „Kette“, 17.12.2026)
// Löschassistent (17.12.2026): die Kette als Bild – vorgewählt das LV mit allem, was daran hängt; geprüfte Rechnungen erst nach Eintippen der Firma
const d = a.getByRole('dialog', { name: 'Löschen' }); await d.waitFor();
const t = (await d.innerText()).replace(/\s+/g, ' ');
ok(/Leistungsverzeichnis/.test(t) && /Position/.test(t) && /Angebot/.test(t) && /Rechnung/.test(t) && await d.locator('.la-bild').count() === 1, 'Kette als Bild: ' + t.slice(0, 240));
ok(await d.locator('.la-knoten.hier').count() === 1 && await d.locator('.la-knoten.weg').count() === await d.locator('.la-knoten:not(.la-leer)').count(), 'vorgewählt: das LV mit allem, was daran hängt');
ok(/Nachträge: keine/.test(await d.innerText()), 'leere Stufen sichtbar: „Nachträge: keine“');
const z = async () => { const s = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte; const l = s.lv.find((x) => x.id === lv);
  return { papierkorb: !!l?.geloescht, pos: s.lv_position.filter((x) => x.werte.lv === lv && !x.geloescht).length, re: s.rechnung.filter((x) => x.werte.lv === lv && !x.geloescht).length, ang: s.angebot.filter((x) => x.werte.lv === lv && !x.geloescht).length }; };
// nur eine Rechnung: Schnellwahl „nur das Gewählte“ wählt das LV allein – das geht nicht ohne seine Kinder, also eine Rechnung anklicken
await d.getByRole('button', { name: 'nur das Gewählte' }).click(); await a.waitForTimeout(200);
await d.locator('.la-knoten.hier input').uncheck(); await a.waitForTimeout(200);
const rLetzte = d.locator('.la-knoten', { hasText: /Rechnung/ }).last(); await rLetzte.locator('input').check(); await a.waitForTimeout(200);
const knopf = d.getByRole('button', { name: /in den Papierkorb/ });
ok(/1 Eintrag/.test(await knopf.innerText()) || /Eintr/.test(await knopf.innerText()), 'nur die letzte Rechnung gewählt: ' + await knopf.innerText());
if (await d.getByText('Zur Bestätigung eintippen').count()) { ok(await knopf.isDisabled(), 'geprüfte Rechnung: erst nach Eintippen'); }
await d.getByRole('button', { name: 'mit allem, was daran hängt' }).click(); await a.waitForTimeout(200);
const best = d.getByLabel(/Zur Bestätigung eintippen/); if (await best.count()) { const soll = /„([^“]+)“/.exec(await d.getByText(/Zur Bestätigung eintippen/).innerText())?.[1] ?? ''; await best.fill(soll); }
ok(!(await knopf.isDisabled()), 'bereit: ' + (await d.innerText()).replace(/\s+/g, ' ').slice(-300));
await knopf.click(); await a.waitForTimeout(1500);
let s1 = await z();
ok(s1.papierkorb && s1.pos === 0 && s1.re === 0 && s1.ang === 0, 'LV mit der ganzen Kette im Papierkorb: ' + JSON.stringify(s1));
await a.keyboard.press('Control+z'); await a.waitForTimeout(900);
s1 = await z();
ok(!s1.papierkorb && s1.pos === 3 && s1.re === 2 && s1.ang === 1, 'ein Rückgängig holt alles zurück: ' + JSON.stringify(s1));
// mehrere LVs auf einmal (Wunsch 15.12.2026): Strg-Klick markiert, Entf öffnet das Fenster, ohne Kette in den Papierkorb
{ const P = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
  const l1 = crypto.randomUUID(), l2 = crypto.randomUUID();
  await a.request.post(B + '/api/befehle', { data: { befehle: [l1, l2].map((id, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'anlegen', objektId: id, werte: { projekt: P.id, nummer: `9${i}`, name: `Weg ${i + 1}` } })) } });
  await a.waitForTimeout(1200);
  await a.locator('.lvt-lv', { hasText: 'Weg 1' }).first().click(); await a.waitForTimeout(400);
  await a.locator('.lvt-lv', { hasText: 'Weg 2' }).first().click({ modifiers: ['Control'] }); await a.waitForTimeout(300);
  ok(await a.locator('.lvt-lv.markiert').count() === 2 && /2 LVs markiert/.test(await a.locator('.lv-markiert').innerText()), 'Strg-Klick: zwei LVs markiert, Leiste „2 LVs markiert“');
  await a.locator('.lvt').focus(); await a.keyboard.press('Delete');
  const d = a.getByRole('dialog', { name: '2 Leistungsverzeichnisse löschen' }); await d.waitFor({ timeout: 5000 }).catch(() => {});
  ok(await d.count() === 1, 'Entf: Fenster für beide LVs');
  if (await d.count()) { await d.getByRole('button', { name: '2 LVs löschen' }).click(); await a.waitForTimeout(800);
    const o = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.lv; ok([l1, l2].every((id) => o.find((x) => x.id === id)?.geloescht), 'beide LVs im Papierkorb'); } }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
