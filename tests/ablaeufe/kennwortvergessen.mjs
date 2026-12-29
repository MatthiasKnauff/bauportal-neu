// „Kennwort vergessen“ (Wunsch 10.12.2026): Link an die hinterlegte Adresse über den Postausgang, eine Stunde gültig; danach neues Kennwort,
// alle Sitzungen enden; die Antwort verrät nicht, ob es das Konto gibt
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext()).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const ich = (await S()).benutzer.find((b) => b.werte.anmeldename === 'mk');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'aendern', objektId: ich.id, werte: { email: 'mk@example.org' } }] } });
// abgemeldet: „Kennwort vergessen?“
const g = await (await br.newContext()).newPage(); g.on('pageerror', (e) => fehler.push(e.message));
await g.goto(B); await g.getByRole('button', { name: 'Kennwort vergessen?' }).click();
await g.getByLabel('Anmeldename oder E-Mail-Adresse').fill('MK@example.org'); await g.getByRole('button', { name: 'Link schicken' }).click();
await g.getByText(/kommt gleich eine Mail/).waitFor();
await a.waitForTimeout(800);
const m = (await S()).nachricht.filter((n) => !n.geloescht && String(n.werte.quelle) === `kennwort|${ich.id}`);
ok(m.length === 1 && m[0].werte.an === 'mk@example.org' && m[0].werte.stand === 'wartet' && !m[0].werte.automatisch, 'Mail mit dem Link im Postausgang, an die hinterlegte Adresse (keine Benachrichtigung)');
ok(!/\?kennwort=/.test(String(m[0]?.werte.text)), 'im Postausgang steht die Mail ohne den Link – ihn sieht nur, wer sie bekommt');
const geheim = execFileSync('psql', ['-h', '/tmp/pg', '-p', '5433', '-U', 'postgres', '-d', 'bp_dev', '-qtAc', `select text from kern_mail_geheim where nachricht = '${m[0]?.id}'`], { encoding: 'utf8' });
const link = /(\/\?kennwort=[\w-]+)/.exec(geheim)?.[1];
ok(!!link, 'Link zum Neusetzen in der Mail');
// gleich noch einmal: keine zweite Mail (höchstens eine je 5 Minuten), Antwort gleich
const r2 = await g.request.post(B + '/api/kennwort/vergessen', { data: { wer: 'mk' } }), r3 = await g.request.post(B + '/api/kennwort/vergessen', { data: { wer: 'gibt-es-nicht' } });
ok(r2.ok() && r3.ok() && JSON.stringify(await r2.json()) === JSON.stringify(await r3.json()), 'Antwort verrät nicht, ob es das Konto gibt');
await a.waitForTimeout(500);
ok((await S()).nachricht.filter((n) => !n.geloescht && String(n.werte.quelle) === `kennwort|${ich.id}`).length === 1, 'höchstens ein Link je 5 Minuten');
// Link öffnen, zu kurzes Kennwort, dann ein gutes
await g.goto(B + link); await g.getByRole('heading', { name: 'Neues Kennwort' }).waitFor();
await g.getByLabel('Neues Kennwort').fill('kurz'); await g.getByRole('button', { name: 'Kennwort speichern' }).click(); await g.waitForTimeout(400);
ok(await g.getByText(/mindestens 10 Zeichen/).count() >= 1, 'zu kurz: Hinweis, nichts gesetzt');
await g.getByLabel('Neues Kennwort').fill('ganz-neues-kennwort'); await g.getByRole('button', { name: 'Kennwort speichern' }).click();
await g.getByText(/neues Kennwort gilt/).waitFor();
ok((await a.request.get(B + '/api/schnappschuss')).status() === 401, 'alle bisherigen Anmeldungen sind beendet');
const n2 = await g.request.post(B + '/api/kennwort/neu', { data: { schluessel: link.split('=')[1], kennwort: 'noch-ein-kennwort' } });
ok(n2.status() === 400, 'der Link gilt nur einmal');
await g.getByRole('button', { name: 'Zur Anmeldung' }).click();
await g.getByLabel('Anmeldename').fill('mk'); await g.getByLabel('Kennwort').fill('ganz-neues-kennwort'); await g.getByRole('button', { name: 'Anmelden' }).click();
await g.locator('.st-raster').waitFor({ timeout: 10000 }).catch(() => undefined);
ok(await g.locator('.st-raster').count() === 1, 'Anmelden mit dem neuen Kennwort');
// zurück aufs alte (andere Abläufe danach)
await g.request.post(B + '/api/kennwort', { data: { altesKennwort: 'ganz-neues-kennwort', kennwort: 'ein-langes-kennwort' } });
ok(!fehler.length, 'keine JavaScript-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
