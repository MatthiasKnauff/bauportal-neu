// Der Bestand im Gerät (28.12.2026): Zeilen liegen in Paketen, Änderungen einzeln daneben – nach jedem Start steht am Gerät genau, was der Server hat.
// Geprüft: erster Start, viele Änderungen bei offener Seite, Ablage aus der Zeit vor den Paketen, eine alte Seite, die daneben weiterschreibt.
// Vorher: f2
import { chromium } from 'playwright';
const B = 'http://localhost:8000', br = await chromium.launch(), fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1400, height: 880 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(1500);
/** Was im Gerät liegt – und ob es Zeile für Zeile dem Stand des Servers entspricht. */
const blick = () => a.evaluate(async () => {
  const wart = (r) => new Promise((o) => { r.onsuccess = () => o(r.result); }), db = await wart(indexedDB.open('bauportal')), t = db.transaction(['zeilen', 'meta']), meta = t.objectStore('meta');
  const [einzeln, pakete, stand, frueher] = await Promise.all([wart(t.objectStore('zeilen').getAll()), wart(meta.getAll(IDBKeyRange.bound('paket:', 'paket:\uffff'))), wart(meta.get('stand_pakete')), wart(meta.get('stand'))]); db.close();
  const da = new Map(), nimm = (z) => da.set(`${z.objekt}:${z.id}`, z); for (const p of pakete) JSON.parse(p).forEach(nimm); const inPaketen = da.size; einzeln.forEach(nimm);
  const s = await (await fetch('/api/schnappschuss?teil=grund')).json(), sort = (w) => JSON.stringify(Object.entries(w).filter(([, x]) => x != null && x !== '' && x !== false).sort(([x], [y]) => (x < y ? -1 : 1)));
  let anders = 0, soll = 0; for (const [objekt, l] of Object.entries(s.objekte)) for (const z of l) { if (z.geloescht) continue; soll++; const x = da.get(`${objekt}:${z.id}`); if (!x || x.geloescht || sort(x.werte) !== sort(z.werte) || x.seq !== z.seq) anders++; }
  return { einzeln: einzeln.length, inPaketen, soll, anders, stand, frueher };
});
let b = await blick(); ok(b.einzeln === 0 && b.inPaketen >= b.soll && !b.anders, `erster Start: ${b.soll} Zeilen, alle in Paketen, gleich dem Server`);
// 2.400 Änderungen von außen, während die Seite offen ist
const ids = Array.from({ length: 1200 }, () => crypto.randomUUID()), sende = (l) => a.evaluate(async (befehle) => { for (let i = 0; i < befehle.length; i += 400) await fetch('/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ befehle: befehle.slice(i, i + 400).map((x) => ({ id: crypto.randomUUID(), ...x })) }) }); }, l);
await sende(ids.map((id, i) => ({ objekt: 'kontakt', art: 'anlegen', objektId: id, werte: { name: `Bestand ${i}`, art: 'firma', ist_firma: true } })));
await sende(ids.map((id, i) => ({ objekt: 'kontakt', art: 'aendern', objektId: id, werte: { ort: i % 2 ? 'Essen' : 'Bochum' } })));
await sende(ids.slice(0, 50).map((id) => ({ objekt: 'kontakt', art: 'loeschen', objektId: id }))); await a.waitForTimeout(2500);
b = await blick(); ok(b.einzeln >= 1200 && !b.anders, `bei offener Seite: ${b.einzeln} Zeilen einzeln daneben, gleich dem Server`);
const neuStarten = async (pause) => { await a.reload(); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(pause); return blick(); };
await sende(ids.map((id) => ({ objekt: 'aufgabe', art: 'anlegen', objektId: id.replace(/^./, (x) => (x === 'a' ? 'b' : 'a')), werte: { titel: 'Bestand prüfen' } }))); await a.waitForTimeout(1500);
b = await neuStarten(8000); ok(b.einzeln < 200 && !b.anders, `nach dem nächsten Start stehen sie in den Paketen (${b.einzeln} einzeln), gleich dem Server`);
// die Ablage, wie sie vor den Paketen aussah: alle Zeilen einzeln, „stand“ ohne Pakete
await a.evaluate(async () => { const wart = (r) => new Promise((o) => { r.onsuccess = () => o(r.result); }), db = await wart(indexedDB.open('bauportal')), t = db.transaction(['zeilen', 'meta'], 'readwrite'), meta = t.objectStore('meta'), alle = IDBKeyRange.bound('paket:', 'paket:\uffff');
  const einzeln = await wart(t.objectStore('zeilen').getAll()); for (const p of await wart(meta.getAll(alle))) for (const z of JSON.parse(p)) t.objectStore('zeilen').put(z); for (const z of einzeln) t.objectStore('zeilen').put(z);
  meta.put(await wart(meta.get('stand_pakete')), 'stand'); meta.delete('stand_pakete'); meta.delete(alle); await new Promise((o) => { t.oncomplete = o; }); db.close(); });
b = await neuStarten(8000); ok(b.frueher === undefined && b.inPaketen > 2000 && b.einzeln < 400 && !b.anders, `Ablage von früher: übernommen und verpackt (${b.einzeln} einzeln), gleich dem Server`);
// eine noch offene Seite von davor schreibt ihren Stand daneben: Der Bestand wird neu geholt
await a.evaluate(async () => { const wart = (r) => new Promise((o) => { r.onsuccess = () => o(r.result); }), db = await wart(indexedDB.open('bauportal')), t = db.transaction(['meta'], 'readwrite'); t.objectStore('meta').put(await wart(t.objectStore('meta').get('stand_pakete')), 'stand'); await new Promise((o) => { t.oncomplete = o; }); db.close(); });
b = await neuStarten(3000); ok(b.frueher === undefined && b.einzeln === 0 && !b.anders, 'alte Seite daneben: neu geholt, gleich dem Server');
ok(!fehler.length, 'keine Skriptfehler' + (fehler.length ? ': ' + fehler.join(' | ') : '')); await br.close();
