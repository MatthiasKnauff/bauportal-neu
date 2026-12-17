// Regeln für „Alles offen“ (17.12.2026): ohne Regeln leer bis auf eigene Aufgaben, Bürovorlage per Assistent freigeben, dann die eigenen
// Regeln einrichten – danach füllt sich die Liste; Bausteine unter Mein Konto → Meldungen, eigene Regel zusammenstecken, Pflicht. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const o = await S();
const ich = o.benutzer.find((x) => x.werte.anmeldename === 'mk'), pr = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const tag = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv');
const befehl = (objekt, art, objektId, werte) => ({ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte });
const b = crypto.randomUUID(), auf = crypto.randomUUID();
// Ausgangslage: noch nichts eingerichtet; ein Mangel (Regel „Mängel …“) und eine eigene Aufgabe
const r = await a.request.post(B + '/api/befehle', { data: { befehle: [
  befehl('post_einstellung', 'aendern', '00000000-0000-4000-8000-0000000e1e57', { regeln_freigabe: null }),
  befehl('benutzer', 'aendern', ich.id, { regeln_eingerichtet: null }),
  befehl('tagesbericht', 'anlegen', b, { projekt: pr.id, datum: tag(-3) }),
  befehl('bericht_eintrag', 'anlegen', crypto.randomUUID(), { projekt: pr.id, bericht: b, art: 'mangel', text: 'Riss Treppenhaus Regeltest', frist: tag(-1) }),
  befehl('aufgabe', 'anlegen', auf, { titel: 'Eigene Aufgabe Regeltest', faellig: tag(1), personen: ich.id, von: ich.id })] } });
{ const f = (await r.json()).ergebnis.filter((e) => e.fehler); ok(r.ok() && !f.length, 'Ausgangslage angelegt ' + JSON.stringify(f)); }
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(500);
await a.getByRole('tab', { name: /Alles offen/ }).or(a.getByRole('button', { name: /Alles offen/ })).first().click(); await a.waitForTimeout(800);
const liste = a.locator('.alles-offen');
await liste.getByRole('radio', { name: 'Alle Projekte' }).click(); await a.waitForTimeout(400);   // auch Projekte, an denen ich nicht mitarbeite
ok(await liste.locator('.ra-hinweis').count() === 1 && /Bürovorlage einrichten/.test(await liste.locator('.ra-hinweis').innerText()), 'ohne Vorlage: Hinweis „Bürovorlage einrichten …“');
ok(!/Riss Treppenhaus Regeltest/.test(await liste.innerText()) && /Eigene Aufgabe Regeltest/.test(await liste.innerText()), 'leer bis auf die eigene Aufgabe: ' + (await liste.innerText()).replace(/\s+/g, ' ').slice(0, 400));

// Bürovorlage: Assistent bis zum Ende, eine Regel zur Pflicht machen, freigeben
await liste.getByRole('button', { name: 'Bürovorlage einrichten …' }).click();
const d = a.getByRole('dialog').last(); await d.waitFor();
ok(/Bürovorlage/.test(await d.innerText()) && /Auf Grundlage der aktuellen Einstellungen/.test(await d.innerText()), 'Assistent: Start mit „aktuell“ oder „neu beginnen“');
await d.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200);   // Wie melden
await d.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200);   // Rechnungen & Nachträge
ok(await d.locator('.rb-block').count() >= 3 && /Wenn/.test(await d.innerText()), 'Regeln als Bausteine im Schritt');
const rp = d.locator('.rb-block', { hasText: 'Rechnungsprüfung' }).first();
await rp.locator('.rb-pflicht-wahl input').check(); await a.waitForTimeout(400);
let guard = 0; while (!/Freigeben/.test(await d.getByRole('button', { name: /Weiter|Freigeben/ }).innerText()) && guard++ < 10) { await d.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200); }
ok(/Regeln an/.test(await d.innerText()), 'letzter Schritt: Zusammenfassung je Bereich');
await d.getByRole('button', { name: 'Freigeben', exact: true }).last().click(); await a.waitForTimeout(900);
let s = await S();
ok(!!s.post_einstellung[0]?.werte.regeln_freigabe && s.zutun_regel.find((x) => x.werte.regel === 'rechnungen')?.werte.pflicht === true, 'freigegeben, Rechnungsprüfung ist Pflicht');
ok(/Regeln einrichten/.test(await liste.locator('.ra-hinweis').innerText()), 'danach: Hinweis „Regeln einrichten …“ für mich');

// meine Regeln: Assistent, Pflicht lässt sich nicht abschalten, übernehmen
await liste.getByRole('button', { name: 'Regeln einrichten …' }).click(); await d.waitFor();
await d.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200);
await d.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200);
ok(await d.locator('.rb-block', { hasText: 'Rechnungsprüfung' }).first().locator('.rb-schalter input').isDisabled(), 'Pflicht: für mich nicht abschaltbar');
guard = 0; while (!/Übernehmen/.test(await d.getByRole('button', { name: /Weiter|Übernehmen/ }).innerText()) && guard++ < 10) { await d.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200); }
await d.getByRole('button', { name: 'Übernehmen', exact: true }).last().click(); await a.waitForTimeout(1200);
s = await S();
ok(!!s.benutzer.find((x) => x.id === ich.id)?.werte.regeln_eingerichtet, 'eingerichtet am Konto');
ok(await liste.locator('.ra-hinweis').count() === 0 && /Riss Treppenhaus Regeltest/.test(await liste.innerText()), 'danach füllt sich „Alles offen“: ' + (await liste.innerText()).replace(/\s+/g, ' ').slice(0, 400));

// eine eigene Regel zusammenstecken und entfernen – im Assistenten (nur dort, 17.12.2026)
await a.goto(B + '/?app=verwaltung&ansicht=konto'); await a.waitForTimeout(1200);
const karte = a.getByRole('complementary', { name: 'Meine Regeln für „Alles offen“' }); await karte.scrollIntoViewIfNeeded().catch(() => {});
ok(await karte.locator('.rb-block').count() === 0, 'Mein Konto: keine lange Seite, nur der Assistent');
await karte.getByRole('button', { name: /Assistent neu starten/ }).click();
const d2 = a.getByRole('dialog').last(); await d2.waitFor();
await d2.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200); await d2.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(300);   // Rechnungen & Nachträge
await d2.getByRole('button', { name: '＋ Regel zusammenstecken' }).click();
await d2.locator('.rb-eigen').getByRole('button').first().click(); await a.getByRole('option', { name: 'Skontofrist läuft ab' }).click(); await a.waitForTimeout(600);
s = await S();
ok(s.zutun_zusatz.some((x) => x.werte.benutzer === ich.id && x.werte.regel === 'skonto'), 'eigene Regel zusammengesteckt');
await d2.getByRole('button', { name: /entfernen/ }).first().click(); await a.waitForTimeout(600);
s = await S(); ok(!s.zutun_zusatz.some((x) => !x.geloescht && x.werte.benutzer === ich.id), 'eigene Regel entfernt');
await d2.getByRole('button', { name: 'Schließen' }).click();
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
