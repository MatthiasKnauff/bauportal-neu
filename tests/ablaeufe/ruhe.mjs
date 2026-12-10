// Ruhe in jeder Ansicht (Fehler 10.12.2026 in „Pläne“: eine Ansicht schrieb ohne Zutun ständig Befehle und zeichnete sich dauernd neu –
// Klicks gingen verloren): jede Ansicht jeder App mit dem Musterprojekt öffnen, kurz warten, dann darf ohne Zutun nichts geschrieben
// werden und die Seite muss still stehen. Läuft nach ava.mjs (Musterprojekt mit LV, Angeboten, Rechnungen).
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
const B = 'http://localhost:8000';
const ansichten = JSON.parse(execFileSync('npx', ['tsx', '-e', "import { register } from './src/module/index'; const r: any = register; const l = (r.module ?? Object.values(r).find((x: any) => Array.isArray(x))) as any[]; console.log(JSON.stringify(l.flatMap((b: any) => (b.ansichten ?? []).map((a: any) => [b.id, a.id]))))"], { cwd: new URL('../..', import.meta.url).pathname }).toString());
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(`${a.url()}: ${e.message}`));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = S.projekt.find((p) => /Musterprojekt/.test(p.werte.name));
let posts = 0; a.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/befehle')) posts++; });
const laut = [], breit = [];
for (const [app, ansicht] of ansichten) {
  await a.goto(`${B}/?app=${app}&ansicht=${ansicht}&projekt=${pr.id}`).catch(() => {});
  await a.waitForTimeout(1500);
  const vor = posts;
  const n = await a.evaluate(async () => { let n = 0; const mo = new MutationObserver((l) => { n += l.length; }); mo.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    await new Promise((f) => setTimeout(f, 1500)); mo.disconnect(); return n; }).catch(() => -1);
  const p = posts - vor;
  if (p > 0 || n > 40) laut.push(`${app}.${ansicht}: ${p} Befehle, ${n} Änderungen`);
  // Bedienregel: kein waagerechter Rollbalken in der Standardbreite (Ausnahme: Tabellen mit einer Spalte je Bieter:in, z. B. Preisspiegel)
  const ueber = await a.evaluate(() => [...document.querySelectorAll('.platz-mitte, .platz-mitte *')].filter((el) => { const c = getComputedStyle(el);
    return (c.overflowX === 'auto' || c.overflowX === 'scroll' || el.classList.contains('platz-mitte')) && el.scrollWidth - el.clientWidth > 2 && el.clientWidth > 200 && !el.closest('.ps-rollen, .preisspiegel-flaeche .ps-rollen'); })
    .map((el) => `${el.className.toString().split(' ')[0] || el.nodeName} +${el.scrollWidth - el.clientWidth}`)).catch(() => []);
  if (ueber.length && !/preisspiegel/.test(ansicht)) breit.push(`${app}.${ansicht}: ${ueber.slice(0, 2).join(', ')}`);
}
ok(!laut.length, `${ansichten.length} Ansichten: ohne Zutun keine Befehle, die Seite steht still${laut.length ? ' – ' + laut.join(' · ') : ''}`);
ok(!breit.length, `kein waagerechter Rollbalken in der Standardbreite${breit.length ? ' – ' + breit.join(' · ') : ''}`);
ok(!fehler.length, 'keine Skriptfehler ' + fehler.slice(0, 5).join(' | '));
await br.close();
