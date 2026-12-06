// Partnerportal mit Anmeldung (Entscheidung 06.12.2026, wie bisher das Bauherrenportal): Konto unter Verwaltung → Partner:innen, „Zugang senden …“
// schickt einen Anmeldelink (Postausgang); danach sieht die Partner:in alle Freigaben ihres Kontos. Eine Freigabe mit Konto öffnet sich nur
// angemeldet. Kennwort, zweiter Faktor (Code wie aus der Authenticator-App), Handy koppeln per QR-Link, Rechner mit dem Handy anmelden,
// überall abmelden, sperren. Läuft nach f2.mjs
import { chromium } from 'playwright';
import { createHmac } from 'node:crypto';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const konto = crypto.randomUUID(), fid = crypto.randomUUID(), schluessel = crypto.randomUUID().replace(/-/g, ''), offen = crypto.randomUUID().replace(/-/g, '');
await bef('partner_konto', 'anlegen', konto, { name: 'Bauherrin Weber', email: 'weber@example.org', gesperrt: false });
await bef('freigabe', 'anlegen', fid, { projekt: p.id, name: 'Bauherrin Weber', inhalt: 'dokumente', ziel: '[]', gueltig_bis: '2099-01-01', zurueckgezogen: false, schluessel, konto, erstellt: new Date().toISOString() });
await bef('freigabe', 'anlegen', crypto.randomUUID(), { projekt: p.id, name: 'Jemand', inhalt: 'dokumente', ziel: '[]', gueltig_bis: '2099-01-01', zurueckgezogen: false, schluessel: offen, erstellt: new Date().toISOString() });

// Karte im Bauportal: Zugang senden → Mail mit Anmeldelink im Postausgang
await a.goto(B + '/?app=verwaltung&ansicht=partnerkonten'); await a.waitForTimeout(1500);
await a.locator('.platz-mitte tbody tr:not([aria-hidden])', { hasText: 'Bauherrin Weber' }).click(); await a.waitForTimeout(800);
ok(/kein Kennwort/.test(await a.locator('.partner-konto').innerText()) && /1 Freigabe\b/.test(await a.locator('.partner-konto').innerText()), 'Karte: Stand der Anmeldung, 1 Freigabe');
await a.getByRole('button', { name: 'Zugang senden …' }).click(); await a.waitForTimeout(800);
ok(!(await S()).nachricht.some((x) => x.werte.an === 'weber@example.org'), 'Zugang: ohne Blick aus dem Büro geht keine Mail raus');
await a.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(1200);
const mail = (await S()).nachricht.find((x) => x.werte.an === 'weber@example.org');
const link = /\/partner\/anmelden\/([A-Za-z0-9_-]+)/.exec(mail?.werte.text ?? '')?.[1];
ok(!!link && /Zugang zum Partnerportal/.test(mail.werte.betreff), 'Zugang: Mail mit Anmeldelink an die Adresse');

// ohne Anmeldung: die Freigabe mit Konto führt zur Anmeldung, die ohne Konto geht wie bisher
const g = await (await br.newContext()).newPage(); g.on('pageerror', (e) => fehler.push(e.message));
await g.goto(`${B}/partner/${schluessel}`);
ok(/\/partner\?weiter=/.test(g.url()) && await g.getByRole('button', { name: 'Anmeldelink schicken' }).count() === 1, 'Freigabe mit Konto: erst anmelden');
ok((await g.request.get(`${B}/partner/${schluessel}/pdf`, { maxRedirects: 0 })).status() === 403, 'auch Unterseiten nur angemeldet');
ok((await g.request.get(`${B}/partner/${offen}`)).status() === 200, 'Freigabe ohne Konto: Link wie bisher');
// Anmeldelink: einmal gültig
await g.goto(`${B}/partner/anmelden/${link}`);
ok(/Musterprojekt/.test(await g.locator('main').innerText()) && await g.getByRole('link', { name: 'Dokumente und Fotos' }).count() === 1, 'angemeldet: Übersicht mit der Freigabe');
await g.goto(`${B}/partner/${schluessel}`);
ok(g.url().endsWith(schluessel) && !/Bitte zuerst/.test(await g.locator('body').innerText()), 'Freigabe öffnet sich angemeldet');
await g.goto(`${B}/partner/anmelden/${link}`);
ok(/gilt nicht \(mehr\)/.test(await g.locator('main').innerText()), 'Anmeldelink nur einmal');
ok(!!(await S()).partner_konto.find((x) => x.id === konto)?.werte.angemeldet, 'Zuletzt angemeldet steht im Konto');

// Kennwort festlegen, abmelden, mit Kennwort anmelden
await g.goto(`${B}/partner/konto`);
await g.getByLabel('Neues Kennwort (mindestens 10 Zeichen)').fill('weber-geheim-123'); await g.getByLabel('Noch einmal').fill('weber-geheim-123');
await g.getByRole('button', { name: 'Kennwort speichern' }).click();
ok(/Kennwort gespeichert/.test(await g.locator('main').innerText()), 'Kennwort gespeichert');
await g.goto(`${B}/partner`); await g.getByRole('button', { name: 'Abmelden' }).click();
ok(/abgemeldet/.test(await g.locator('main').innerText()), 'abgemeldet');
const mitKennwort = async (kw, code = '') => { await g.goto(`${B}/partner`); await g.locator('summary', { hasText: 'Mit Kennwort anmelden' }).click();
  await g.locator('#pk-mail').fill('weber@example.org'); await g.locator('#pk-kw').fill(kw); if (code) await g.locator('#pk-code').fill(code);
  await g.getByRole('button', { name: 'Anmelden', exact: true }).click(); return g.locator('main').innerText(); };
ok(/stimmen nicht/.test(await mitKennwort('falsch-falsch-1')), 'falsches Kennwort: abgelehnt');
ok(/Mein Zugang/.test(await mitKennwort('weber-geheim-123')), 'mit Kennwort angemeldet');

// zweiter Faktor: einrichten (Code wie aus der App), dann gilt er auch beim Kennwort
const totp = (geheim, t = Date.now()) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of geheim.replace(/\s/g, '')) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const k = Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))), z = Buffer.alloc(8); z.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = createHmac('sha1', k).update(z).digest(), o = h[h.length - 1] & 0xf; return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0'); };
await g.goto(`${B}/partner/konto/zf`);
const geheim = (await g.locator('code').innerText()).replace(/\s/g, '');
ok(await g.locator('img[alt="QR-Code für die Authenticator-App"]').count() === 1 && geheim.length >= 16, 'QR-Code und Schlüssel für die App');
await g.getByLabel('2. Den Code aus der App eintragen').fill('000000'); await g.getByRole('button', { name: 'Einrichten' }).click();
ok(/Code stimmt nicht/.test(await g.locator('main').innerText()), 'falscher Code: nicht eingerichtet');
await g.getByLabel('2. Den Code aus der App eintragen').fill(totp(geheim)); await g.getByRole('button', { name: 'Einrichten' }).click();
ok(/Zweiter Faktor eingerichtet/.test(await g.locator('main').innerText()) && (await S()).partner_konto.find((x) => x.id === konto)?.werte.zweiter_faktor === true, 'zweiter Faktor eingerichtet (steht im Konto)');
await g.goto(`${B}/partner`); await g.getByRole('button', { name: 'Abmelden' }).click();
ok(/stimmen nicht/.test(await mitKennwort('weber-geheim-123')), 'Kennwort allein reicht nicht mehr');
ok(/Mein Zugang/.test(await mitKennwort('weber-geheim-123', totp(geheim))), 'Kennwort und Code: angemeldet');

// Handy koppeln: der QR-Code am Rechner enthält einen Link, der ein anderes Gerät einmal anmeldet
const handy = await (await br.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })).newPage();
await g.goto(`${B}/partner/konto`);
const kopplung = await g.locator('img[alt="QR-Code zum Koppeln"]').count() === 1;
ok(kopplung, 'Mein Zugang: QR-Code zum Koppeln');
{ const kl = await g.locator('a.koppeln').getAttribute('href'), tablet = await (await br.newContext()).newPage();
  await tablet.goto(kl); ok(/Mein Zugang/.test(await tablet.locator('main').innerText()), 'Link aus dem QR-Code: das andere Gerät ist angemeldet');
  await tablet.goto(kl); const t2 = await (await br.newContext()).newPage(); await t2.goto(kl);
  ok(/gilt nicht \(mehr\)/.test(await t2.locator('main').innerText()), 'Kopplungslink nur einmal'); }
// Rechner mit dem Handy anmelden: Handy zuerst per Anmeldelink anmelden (zweiter Faktor gilt auch hier)
await a.getByRole('button', { name: 'Zugang senden …' }).click(); await a.waitForTimeout(800);
await a.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(1200);
const mail2 = (await S()).nachricht.filter((x) => x.werte.an === 'weber@example.org').map((x) => /\/partner\/anmelden\/([A-Za-z0-9_-]+)/.exec(x.werte.text)?.[1]).filter((x) => x && x !== link);
await handy.goto(`${B}/partner/anmelden/${mail2[0]}`);
ok(await handy.getByLabel('Code (6 Ziffern)').count() === 1, 'Anmeldelink mit zweitem Faktor: fragt nach dem Code');
await handy.getByLabel('Code (6 Ziffern)').fill(totp(geheim)); await handy.getByRole('button', { name: 'Anmelden' }).click();
ok(/Mein Zugang/.test(await handy.locator('main').innerText()), 'Handy angemeldet');
const rechner = await (await br.newContext()).newPage();
await rechner.goto(`${B}/partner/qr`);
const qrUrl = rechner.url(), qrT = qrUrl.split('/').pop();
ok(/\/partner\/qr\/[A-Za-z0-9_-]+$/.test(qrUrl) && await rechner.locator('img[alt="QR-Code zum Anmelden"]').count() === 1, 'Rechner zeigt QR-Code und wartet');
await handy.goto(`${B}/partner/q/${qrT}`); await handy.getByRole('button', { name: 'Anmelden' }).click();
ok(/jetzt angemeldet/.test(await handy.locator('main').innerText()), 'Handy erlaubt den Rechner');
await rechner.goto(qrUrl);
ok(/Mein Zugang/.test(await rechner.locator('main').innerText()), 'Rechner ist angemeldet');
const fremd = await (await br.newContext()).newPage(); await fremd.goto(qrUrl);
ok(!/Mein Zugang/.test(await fremd.locator('main').innerText()), 'derselbe QR-Link in einem anderen Browser meldet nicht an');

// Büro: überall abmelden, sperren
await a.goto(B + '/?app=verwaltung&ansicht=partnerkonten'); await a.waitForTimeout(1200);
await a.locator('.platz-mitte tbody tr:not([aria-hidden])', { hasText: 'Bauherrin Weber' }).click(); await a.waitForTimeout(800);
ok(/mit zweitem Faktor/.test(await a.locator('.partner-konto').innerText()) && /[3-9] angemeldete Geräte/.test(await a.locator('.partner-konto').innerText()), 'Karte: zweiter Faktor, angemeldete Geräte');
await a.getByRole('button', { name: 'Überall abmelden' }).click(); await a.waitForTimeout(800);
await rechner.goto(`${B}/partner`);
ok(await rechner.getByRole('button', { name: 'Anmeldelink schicken' }).count() === 1, 'überall abgemeldet');
await bef('partner_konto', 'aendern', konto, { gesperrt: true });
ok(/stimmen nicht/.test(await mitKennwort('weber-geheim-123', totp(geheim))), 'gesperrt: keine Anmeldung mehr');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
