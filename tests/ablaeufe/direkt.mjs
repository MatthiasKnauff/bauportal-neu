// Direkt im Ausdruck bearbeiten (29.11.2026): in der Druckvorschau (Ansehen, keine eigene Art) einen Wert aus den Daten anklicken, ändern,
// Enter – er steht in den Daten (Befehl, Rückgängig) und im Ausdruck; Esc verwirft; Zahlen wie getippt – läuft nach btdruck.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.kacheln').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'PDF', exact: true }).click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const feldwerte = () => a.evaluate(() => [...document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelectorAll('[data-feld]')].map((e) => e.getAttribute('data-feld')));
const f = await feldwerte();
ok(f.length > 3, 'Werte aus den Daten sind bearbeitbar gekennzeichnet: ' + f.length);
// ein Mangel (Eintrag im Kasten): Text ändern
const ziel = f.find((x) => /^bericht_eintrag:.*:text$/.test(x));
ok(!!ziel, 'Text eines Eintrags im Kasten: ' + ziel);
const id = ziel.split(':')[1];
const klick = async (z) => { await a.evaluate((z) => document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector(`[data-feld="${z}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })), z); await a.waitForTimeout(400); };
const tippen = async (text, taste) => { await a.keyboard.press('Control+a'); await a.keyboard.type(text); await a.keyboard.press(taste); await a.waitForTimeout(600); };
await klick(ziel);
ok(await a.evaluate((z) => document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector(`[data-feld="${z}"]`)?.getAttribute('contenteditable'), ziel) === 'plaintext-only', 'Klick macht ihn zum Eingabefeld');
await tippen('Riss geändert im PDF', 'Control+Enter');   // Langtext: Enter macht eine neue Zeile, Strg+Enter übernimmt
let e = (await S()).bericht_eintrag.find((x) => x.id === id);
ok(e.werte.text === 'Riss geändert im PDF', 'Strg+Enter: steht in den Daten');
ok((await a.evaluate(() => document.querySelector('.druck-blatt-wurzel').shadowRoot.innerHTML)).includes('Riss geändert im PDF'), 'und im Ausdruck');
// Esc verwirft
await klick(ziel); await tippen('Soll nicht bleiben', 'Escape');
e = (await S()).bericht_eintrag.find((x) => x.id === id);
ok(e.werte.text === 'Riss geändert im PDF', 'Esc verwirft');
// Zahl wie getippt (Temperatur im Kopf des Tagesberichts)
const temp = f.find((x) => /^tagesbericht:.*:temperatur$/.test(x));
if (temp) {
  await klick(temp); await tippen('21,5', 'Enter');
  ok((await S()).tagesbericht.find((x) => x.id === temp.split(':')[1]).werte.temperatur === 21.5, 'Zahl mit Komma: 21,5');
}
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
