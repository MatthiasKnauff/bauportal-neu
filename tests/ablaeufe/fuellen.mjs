const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const gewerke = ['Rohbau', 'Dachdecker', 'Elektro', 'Sanitär', 'Heizung', 'Maler', 'Estrich', 'Fliesen', 'Tischler', 'Gerüst'];
const orte = ['Essen', 'Bochum', 'Mülheim', 'Duisburg', 'Dortmund', 'Gelsenkirchen', 'Oberhausen'];
const t0 = Date.now();
for (let p = 0; p < 10; p++) {
  const befehle = Array.from({ length: 500 }, (_, i) => { const n = p * 500 + i; return { id: crypto.randomUUID(), objekt: 'kontakt', art: 'anlegen', objektId: crypto.randomUUID(), gesehen: 0,
    werte: { name: `${gewerke[n % 10]} Firma ${String(n).padStart(4, '0')} GmbH`, art: 'firma', gewerk: gewerke[n % 10], ort: orte[n % 7], telefon: `0201 ${100000 + n}`, email: `info${n}@firma.example` } }; });
  const a = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle }) });
  if (!a.ok) throw new Error(await a.text());
}
console.log('5000 Kontakte in', Date.now() - t0, 'ms');
