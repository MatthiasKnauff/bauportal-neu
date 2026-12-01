// Protokoll Angebotsbesprechung wie die Vorlage (Tischlerei Blank): Angebotssumme, Schlusssatz, drei Unterschriften – läuft nach bsp.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext()).newPage();
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const b = S.besprechung.find((x) => !x.geloescht);
const fs = await import('node:fs'), { execFileSync } = await import('node:child_process');
for (const [aus, datei] of [['ava.besprechung', 'bsp-protokoll'], ['ava.besprechung_blanko', 'bsp-blanko2']]) {
  const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: aus, objekt: b.id } });
  fs.writeFileSync(`/tmp/pruef/${datei}.pdf`, await r.body());
  const t = execFileSync('pdftotext', ['-layout', `/tmp/pruef/${datei}.pdf`, '-']).toString();
  execFileSync('pdftoppm', ['-png', '-r', '60', `/tmp/pruef/${datei}.pdf`, `/tmp/vergleich/${datei}`]);
  ok(/Angebotsbesprechung/.test(t) && /Bestandteil des Vertrages!/.test(t) && /Bauherr:in/.test(t) && /Architekt:in/.test(t) && /Bieter:in/.test(t), `${aus}: Schlusssatz und drei Unterschriften`);
  ok(aus.endsWith('blanko') || (/Angebotssumme/.test(t) && /nach Prüfung/.test(t)), `${aus}: Angebotssumme nach Prüfung`);
}
await br.close();
