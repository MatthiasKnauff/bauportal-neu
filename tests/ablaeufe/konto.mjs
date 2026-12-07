// Benutzer & Personal wie bisher (05.12.2026): ein Mensch = ein Konto – Anlegen legt den Eintrag unter Personal mit an, „gehört nicht zum
// Personal“ nicht; Angemeldet (Sitzungen, Beenden, Überall abmelden); Vorgesetzte:r entscheidet Urlaub; Datenschutzhinweise offen bis zurück.
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const json = { 'content-type': 'application/json' };
const anmelden = async (an, kw) => (await fetch(B + '/api/anmelden', { method: 'POST', headers: json, body: JSON.stringify({ anmeldename: an, kennwort: kw }) })).headers.get('set-cookie').split(';')[0];
const cookie = await anmelden('mk', 'ein-langes-kennwort');
const ruf = async (pfad, body, ck = cookie) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie: ck } } : { method: 'POST', headers: { ...json, cookie: ck }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => ({})) }; };
const S = async () => (await ruf('/api/schnappschuss')).d.objekte;
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
const rolle = (t) => S().then((s) => s.rolle.find((r) => r.werte.titel === t).id);

// Anlegen: Personal kommt mit, „gehört nicht zum Personal“ nicht
const carla = randomUUID(), extern = randomUUID();
await bef({ objekt: 'benutzer', art: 'anlegen', objektId: carla, werte: { name: 'Carla', anmeldename: 'carla', rolle: await rolle('Mitarbeiter:in') } });
await bef({ objekt: 'benutzer', art: 'anlegen', objektId: extern, werte: { name: 'Extern', anmeldename: 'extern', rolle: await rolle('Gast (extern)'), kein_personal: true } });
let s = await S();
const pp = (id) => s.personal_person.filter((p) => !p.geloescht && p.werte.benutzer === id).length;
ok(pp(carla) === 1 && pp(extern) === 0, 'Benutzer anlegen legt Personal mit an – nicht bei „gehört nicht zum Personal“');
ok(s.benutzer.filter((b) => !b.geloescht && !b.werte.kein_personal).every((b) => pp(b.id) === 1), 'jede:r im Personal hat genau einen Eintrag (auch die schon da waren)');

// Startkennwort und Angemeldet
const st = await ruf('/api/kennwort/start', { benutzerId: carla });
const ck = await anmelden('carla', st.d.kennwort);
ok((await ruf('/api/schnappschuss', undefined, ck)).status === 403 && (await ruf('/api/kennwort', { altesKennwort: st.d.kennwort, kennwort: 'carla-kennwort-1' }, ck)).status === 200
  && (await ruf('/api/schnappschuss', undefined, ck)).status === 200, 'Startkennwort: erst ein eigenes vergeben, dann geht alles');
const sz = (await ruf(`/api/sitzungen?benutzer=${carla}`)).d.sitzungen;
ok(sz.length === 1 && sz[0].geraet !== undefined && !JSON.stringify(sz).includes(ck.split('=')[1]), `Angemeldet: Carla auf ${sz.length} Gerät, ohne Sitzungsschlüssel`);
ok((await ruf('/api/sitzungen/beenden', { benutzer: carla })).status === 200 && (await ruf('/api/schnappschuss', undefined, ck)).status === 401, 'Überall abmelden: Carla ist abgemeldet');
ok((await ruf('/api/sitzungen', undefined, await anmelden('carla', 'carla-kennwort-1'))).d.sitzungen.every((x) => x.benutzer === carla), 'jede:r sieht nur die eigenen Anmeldungen');

// Vorgesetzt steht in der Personalakte (07.12.2026): dann entscheidet nur diese Person über Carlas Urlaub, nicht mehr jede:r mit dem Recht
{ const ck2 = await anmelden('carla', 'carla-kennwort-1');
  const dora = randomUUID(); await bef({ objekt: 'benutzer', art: 'anlegen', objektId: dora, werte: { name: 'Dora', anmeldename: 'dora', rolle: await rolle('Büroleitung') } });
  const akteC = (await S()).personal_person.find((p) => p.werte.benutzer === carla);
  ok((await ruf('/api/schnappschuss')).d.objekte.benutzer.find((b) => b.id === carla).werte.vorgesetzt === undefined, 'am Konto kein „Vorgesetzt“ mehr');
  const r0 = await ruf('/api/zeiten/abwesenheit/eintragen', { von: '2027-03-01', bis: '2027-03-02', art: 'urlaub', vertretung: 'Dora' }, ck2);
  const liste0 = (await ruf('/api/zeiten/antraege')).d.antraege, vorher = liste0.some((x) => x.benutzer === carla);
  ok(liste0.some((x) => x.benutzer === carla && x.vertretung === 'Dora'), 'Vertretung steht am Antrag');
  await bef({ objekt: 'personal_person', art: 'aendern', objektId: akteC.id, werte: { vorgesetzt: dora } });
  const nachher = (await ruf('/api/zeiten/antraege')).d.antraege.some((x) => x.benutzer === carla);
  ok(r0.status === 200 && r0.d.beantragt && vorher && !nachher, `Vorgesetzt in der Personalakte: vorher entscheidet mk mit, danach nur noch Dora (${vorher}/${nachher})`);  }

// Datenschutzhinweise: gedruckt → „Einwilligung offen“ in Alles offen; zurück → weg
const pc = s.personal_person.find((p) => p.werte.benutzer === carla);
await bef({ objekt: 'personal_person', art: 'aendern', objektId: pc.id, werte: { einw_gedruckt: 'Datenschutzhinweise.pdf · 01.12.2026, 10:00' } });
const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B + '/?app=post&ansicht=offen'); await a.waitForTimeout(1500);
ok(await a.locator('.ao-zeile', { hasText: 'Einwilligung offen: Carla' }).count() === 1, 'Einwilligung offen steht in Alles offen');
await a.locator('.ao-zeile', { hasText: 'Einwilligung offen: Carla' }).locator('.ao-haken').click(); await a.waitForTimeout(600);
s = await S();
ok(!!s.personal_person.find((p) => p.id === pc.id).werte.einw_zurueck && await a.locator('.ao-zeile', { hasText: 'Einwilligung offen: Carla' }).count() === 0, 'abhaken: unterschrieben zurück vermerkt');
ok(s.druckvariable.some((v) => v.werte.name === 'datenschutzhinweise' && /Wer verantwortlich ist/.test(v.werte.text)), 'Text der Datenschutzhinweise ab Werk als eigene Variable');
// Verwaltung → System → Angemeldet
await a.goto(B + '/?app=verwaltung&ansicht=angemeldet'); await a.waitForTimeout(1200);
ok(await a.locator('table.sitzungen tbody tr').count() >= 2, 'Verwaltung → Angemeldet zeigt die Anmeldungen');
// Mein Konto → E-Mail-Signatur (07.12.2026, wie bisher): Funktion eintragen, Vorschau; HTML aus der Zwischenablage einfügen – bereinigt
await a.goto(B + '/?app=verwaltung&ansicht=konto'); await a.waitForTimeout(1200);
{ const k = a.getByRole('complementary', { name: 'E-Mail-Signatur' }); await k.scrollIntoViewIfNeeded();
  const f = k.locator('.feld', { has: a.locator('label', { hasText: /^Funktion/ }) }).locator('input'); await f.fill('Bauleitung'); await f.press('Tab'); await a.waitForTimeout(800);
  ok(/Bauleitung/.test(await k.locator('.signatur-vorschau').innerText()), 'Vorschau der Signatur mit der Funktion: ' + (await k.locator('.signatur-vorschau').innerText()).replace(/\n/g, ' | '));
  await k.locator('.signatur-html').evaluate((el) => { const d = new DataTransfer(); d.setData('text/html', '<p style="color: red">{name}</p><script>x()</script>'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
  await a.waitForTimeout(800);
  const h = await k.locator('.signatur-html').innerHTML();
  ok(/color: red/.test(h) && !/script/.test(h) && await k.getByRole('button', { name: 'HTML-Signatur entfernen' }).count() === 1, 'HTML-Signatur eingefügt, bereinigt: ' + h); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
