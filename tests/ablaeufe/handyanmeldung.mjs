// Handy-Anmeldung: Rolle verlangt sie, Handy unter „Mein Konto“ einrichten (Passkey, virtueller Authenticator), außerhalb des
// Büronetzes nach dem Kennwort QR-Code → Handy bestätigt → PC angemeldet und 30 Tage gemerkt; Büronetz nur Kennwort; gesperrtes Handy
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const ctx = async () => { const c = await br.newContext({ viewport: { width: 1300, height: 900 } }); const p = await c.newPage(); p.on('pageerror', (e) => fehler.push(e.message)); return { c, p }; };
// über die Seite (wie am PC); die Antwort des Servers wird gelesen, bevor die Seite neu lädt
const anmelden = async (p) => { await p.goto(B); await p.getByLabel('Anmeldename').fill('mk'); await p.getByLabel('Kennwort').fill('ein-langes-kennwort');
  let antwort; await p.route('**/api/anmelden', async (r) => { const x = await r.fetch(); antwort = await x.json(); await r.fulfill({ response: x }); });
  await p.getByRole('button', { name: 'Anmelden' }).click(); for (let i = 0; i < 50 && !antwort; i++) await p.waitForTimeout(100); await p.unroute('**/api/anmelden'); return antwort; };
const befehl = (p, objekt, objektId, werte) => p.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art: 'aendern', objektId, werte }] } });
// PC 1: angemeldet (noch ohne Pflicht), Rolle Admin verlangt ab jetzt die Handy-Anmeldung
const pc = await ctx(); await anmelden(pc.p); await pc.p.locator('.st-raster').waitFor();
const s = await (await pc.p.request.get(B + '/api/schnappschuss')).json();
const admin = s.objekte.rolle.find((r) => r.werte.kennung === 'admin'), buero = s.objekte.buero[0];
await befehl(pc.p, 'rolle', admin.id, { handy_anmeldung: true }); await befehl(pc.p, 'buero', buero.id, { buero_netze: '' });
// Handy einrichten
await pc.p.goto(B + '/'); await pc.p.locator('.st-raster').waitFor();
const wn = pc.p.getByRole('dialog', { name: 'Was ist neu' }); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click();
await pc.p.getByRole('button', { name: /Matthias|mk/ }).last().click(); await pc.p.getByText('Mein Konto · Kennwort …').click();
const [er] = await Promise.all([pc.p.waitForResponse((x) => x.url().endsWith('/api/handy/einrichten')), pc.p.getByRole('button', { name: /Handy einrichten/ }).click()]);
const einrichten = (await er.json()).adresse; ok(/\?handy-einrichten=/.test(einrichten), 'QR-Code zum Einrichten');
ok(await pc.p.locator('.handy-qr-bild svg').count() === 1, 'QR-Code als Bild');
// das Handy: virtueller Authenticator mit Face ID
const handy = await ctx(); const cdp = await handy.c.newCDPSession(handy.p); await cdp.send('WebAuthn.enable');
await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true } });
await handy.p.goto(einrichten); await handy.p.getByRole('button', { name: 'Einrichten' }).click();
await handy.p.getByText('Eingerichtet.').waitFor(); ok(true, 'Handy richtet den Passkey ein');
await pc.p.getByRole('dialog', { name: 'Handy einrichten' }).waitFor({ state: 'detached', timeout: 6000 }); ok(true, 'PC: Dialog schließt von selbst');
ok(await pc.p.locator('.handy-liste li').count() === 1, 'Mein Konto: ein Gerät in der Liste');
// neuer PC: Kennwort, dann QR-Code, Handy bestätigt
const pc2 = await ctx(); const a = await anmelden(pc2.p);
ok(!!a.handy && !a.benutzer, 'außerhalb des Büronetzes: erst das Handy');
await pc2.p.getByText('Mit dem Handy bestätigen').waitFor(); await pc2.p.screenshot({ path: '/tmp/pruef/handy-qr.png' }); ok(await pc2.p.locator('.handy-qr-bild svg').count() === 1, 'PC zeigt den QR-Code');
ok((await (await pc2.p.request.get(B + '/api/zustand')).json()).benutzer == null, 'noch nicht angemeldet');
await handy.p.goto(a.handy.adresse); await handy.p.getByText(/meldet sich gerade an/).waitFor(); await handy.p.setViewportSize({ width: 390, height: 760 }); await handy.p.screenshot({ path: '/tmp/pruef/handy-bestaetigen.png' });
await handy.p.getByRole('button', { name: 'Ja, das bin ich' }).click(); await handy.p.getByText(/der PC ist angemeldet/).waitFor();
await pc2.p.locator('.st-raster').waitFor({ timeout: 8000 }); ok(true, 'PC ist nach der Bestätigung angemeldet');
// derselbe PC: abmelden und wieder an – gemerkt, kein QR-Code
await pc2.p.request.post(B + '/api/abmelden', { data: {} }); const a2 = await anmelden(pc2.p); ok(!!a2.benutzer && !a2.handy, 'gemerkter PC: nur Kennwort');
// Büronetz: nur Kennwort
await befehl(pc.p, 'buero', buero.id, { buero_netze: '127.0.0.1, ::1' }); const pc3 = await ctx(); const a3 = await anmelden(pc3.p); ok(!!a3.benutzer && !a3.handy, 'im Büronetz: nur Kennwort');
await befehl(pc.p, 'buero', buero.id, { buero_netze: '' });
// Handy sperren: neuer PC kommt nicht mehr hinein
await pc.p.locator('.handy-liste').getByRole('button', { name: 'Sperren' }).click(); await pc.p.locator('.handy-liste li.aus').waitFor();
const pc4 = await ctx(); await anmelden(pc4.p); await pc4.p.getByText(/noch keins eingerichtet/).waitFor({ timeout: 5000 }); ok(true, 'gesperrtes Handy: Anmeldung außerhalb des Büros geht nicht');
await pc.p.locator('.handy-liste').getByRole('button', { name: 'Freigeben' }).click();
await befehl(pc.p, 'rolle', admin.id, { handy_anmeldung: false });
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
