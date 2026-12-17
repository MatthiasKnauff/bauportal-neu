// Bieter:innen aus dem Netz (16.12.2026): in der Bieterwahl „Im Netz suchen …“ – Treffer anhaken, übernehmen: Firma in den Adressen
// (E-Mail aus dem Impressum, wo sie fehlt), gleich Bieter:in; schon vorhandene Firmen werden nicht doppelt angelegt. Antworten erfunden. Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
let gefragt = null;
await a.route('**/api/bieter/netz', async (r) => { gefragt = r.request().postDataJSON(); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ vorschlaege: [
  { name: 'Malerbetrieb Netzfund GmbH', strasse: 'Hauptstr. 1', plz: '45127', ort: 'Essen', telefon: '0201 111', email: '', web: 'https://netzfund.example' },
  { name: 'Farben Ohnemail', strasse: '', plz: '', ort: 'Essen', telefon: '', email: 'info@ohnemail.example', web: '' },
  { name: 'Maler Kunz', strasse: '', plz: '', ort: 'Essen', telefon: '', email: '', web: '' }] }) }); });
await a.route('**/api/kontakt/impressum', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ email: 'buero@netzfund.example', telefon: '0201 222', quelle: 'x' }) }));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Maler aus GAEB/ }).first().click(); await a.waitForTimeout(300);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Bieter:in' }).click();
const w = a.locator('.wahltabelle'); await w.waitFor();
await w.getByRole('button', { name: 'Im Netz suchen …' }).click();
const d = a.getByRole('dialog', { name: 'Bieter:innen im Netz suchen' }); await d.waitFor();
await d.getByLabel('Gewerk').fill('Maler'); await d.getByRole('button', { name: 'Suchen' }).click(); await d.locator('.nb-treffer').first().waitFor();
ok(gefragt && gefragt.ort !== undefined && Object.keys(gefragt).sort().join() === 'gewerk,ort' && gefragt.gewerk === 'Maler', 'hinaus gehen nur Gewerk und Ort: ' + JSON.stringify(gefragt));
ok(await d.locator('.nb-treffer').count() === 3, 'drei Treffer');
ok(/schon in den Adressen/.test(await d.locator('.nb-treffer', { hasText: 'Maler Kunz' }).innerText()), 'vorhandene Firma erkannt');
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const vorK = (await S()).kontakt.filter((k) => !k.geloescht).length;
for (const n of ['Malerbetrieb Netzfund', 'Farben Ohnemail', 'Maler Kunz']) await d.locator('.nb-treffer', { hasText: n }).getByRole('checkbox').check();
await d.getByRole('button', { name: '3 übernehmen' }).click(); await d.waitFor({ state: 'detached' }); await a.waitForTimeout(800);
const s = await S(), neu = s.kontakt.filter((k) => !k.geloescht);
ok(neu.length === vorK + 2, `zwei neue Adressen (vorhandene nicht doppelt): ${neu.length - vorK}`);
const nf = neu.find((k) => k.werte.name === 'Malerbetrieb Netzfund GmbH');
ok(nf && nf.werte.email === 'buero@netzfund.example' && nf.werte.telefon === '0201 111' && nf.werte.art === 'firma' && /aus dem Netz/.test(nf.werte.notiz ?? ''), 'E-Mail aus dem Impressum, Telefon aus der Karte, Notiz: ' + JSON.stringify(nf?.werte));
const lv = s.lv.find((l) => !l.geloescht && l.werte.name === 'Maler aus GAEB');
const bieter = new Set(s.angebot.filter((x) => !x.geloescht && x.werte.lv === lv.id).map((x) => s.kontakt.find((k) => k.id === x.werte.bieter)?.werte.name));
ok(['Malerbetrieb Netzfund GmbH', 'Farben Ohnemail', 'Maler Kunz'].every((n) => bieter.has(n)), 'alle drei sind Bieter:innen des LV');
// nach der Vergabe: Firmen aus der Netzsuche ohne Angebot – fragen, ob entfernen (16.12.2026); Farben Ohnemail hat angeboten
{ const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
  const ang = s.angebot.find((x) => !x.geloescht && x.werte.lv === lv.id && s.kontakt.find((k) => k.id === x.werte.bieter)?.werte.name === 'Farben Ohnemail');
  await bef([{ objekt: 'angebot', art: 'aendern', objektId: ang.id, werte: { eingang: '2026-12-16' } }, { objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { status: 'vergeben' } }]);
  await a.waitForTimeout(1200);
  const k = a.locator('.vr-jetzt', { hasText: 'aus der Netzsuche' }); await k.waitFor({ timeout: 5000 });
  const t = await k.innerText();
  ok(/1 Firma/.test(t) && /Malerbetrieb Netzfund/.test(t) && !/Ohnemail|Kunz/.test(t), 'gefragt wird nur nach der Netz-Firma ohne Angebot: ' + t.replace(/\s+/g, ' '));
  await k.getByRole('button', { name: 'Entfernen' }).click(); await a.waitForTimeout(600);
  const s2 = await S();
  ok(s2.kontakt.find((x) => x.werte.name === 'Malerbetrieb Netzfund GmbH')?.geloescht === true && await a.locator('.vr-jetzt', { hasText: 'aus der Netzsuche' }).count() === 0, 'entfernt, Frage weg');
  ok(/Malerbetrieb Netzfund/.test(await a.locator('.vr-tabelle, .bieter-tabelle, main').first().innerText()), 'im Versand bleibt der Name stehen'); }
// Mülleimer an der Bieter:in (18.12.2026): nimmt sie nur aus der Liste – kein Löschassistent, Rückgängig im Hinweis
{ const z = a.locator('tr', { hasText: 'Maler Kunz' }).first();
  await z.getByRole('button', { name: 'Maler Kunz entfernen' }).click(); await a.waitForTimeout(600);
  const s3 = await (await a.request.get(B + '/api/schnappschuss')).json();
  const kunz = s3.objekte.kontakt.find((k) => k.werte.name === 'Maler Kunz');
  const ang = s3.objekte.angebot.filter((x) => x.werte.bieter === kunz.id && x.werte.lv === lv.id);
  ok(ang.length && ang.every((x) => x.geloescht) && await a.getByRole('dialog').count() === 0 && !kunz.geloescht, 'Bieter:in aus der Liste genommen, ohne Löschassistent, Firma bleibt in den Adressen'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
