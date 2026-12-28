// Mehrere Geräte gegen einen nachgestellten Server: Verzögerungen, Netz weg und wieder da, schneller Projektwechsel, neue Rechte, Rückgängig.
// Geprüft wird nur eines: Am Ende zeigt jedes Gerät, was der Server hat, und nichts bleibt „unterwegs“ (28.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { anwenden, type Befehl, type Protokolliert, type Vorlage, type Zeile } from '../src/kern/befehl';

const WURZEL = fileURLToPath(new URL('..', import.meta.url));
const schlaf = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
interface Abgleich {
  sicht: Record<string, Record<string, Zeile>>; wartendAnzahl: () => number; starte: (z: unknown) => Promise<void>; merkeZustand: (z: unknown) => void;
  zustand: () => { sichtKennung: string }; projektOeffnen: (p: string) => Promise<void>; ausfuehren: (v: Vorlage, titel: string) => void; rueckgaengig: () => void; wiederholen: () => void;
}
const PROJEKTE = ['p1', 'p2', 'p3'];
const MODULE = [{ objekte: [{ name: 'projekt', titel: 'Projekt', felder: [{ name: 'name', titel: 'Name' }] },
  { name: 'raum', titel: 'Raum', jeProjekt: true, projektFeld: 'projekt', felder: [{ name: 'a', titel: 'A' }, { name: 'b', titel: 'B' }] }] }];

async function lauf(code: string, saat: number): Promise<string[]> {
  let s = saat * 7919;
  const zufall = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, eins = <T>(l: T[]): T => l[Math.floor(zufall() * l.length)]!;
  const weg = () => schlaf(1 + zufall() * 30);   // so lange ist etwas unterwegs
  // ---------- der Server: Bestand, Protokoll, Live-Ströme (wie server.ts und protokoll.ts, nur im Speicher) ----------
  type Eintrag = Protokolliert & { projekt?: string };
  const bestand: Record<string, Map<string, Zeile>> = { projekt: new Map(), raum: new Map() }, protokoll: Eintrag[] = [], erledigt = new Map<string, { id: string; seq: number }>();
  const stroeme = new Set<{ liefere: (b: Eintrag) => void; sage: (name: string) => void }>();
  let rechte = 'k0';
  const annehmen = (b: Befehl, wer: string) => {
    const da = erledigt.get(b.id); if (da) return da;   // doppelt gesendet wirkt nur einmal
    const m = bestand[b.objekt]!, e: Eintrag = { ...b, seq: protokoll.length + 1, zeit: '', benutzerId: wer, benutzerName: wer, ...(b.objekt === 'raum' ? { projekt: String(m.get(b.objektId)?.werte.projekt ?? b.werte?.projekt) } : {}) };
    protokoll.push(e); m.set(b.objektId, anwenden(m.get(b.objektId), e)!);
    const r = { id: b.id, seq: e.seq }; erledigt.set(b.id, r);
    for (const st of stroeme) st.liefere(e);
    return r;
  };
  for (const p of PROJEKTE) annehmen({ id: `i${p}`, objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: p } }, 'start');
  for (let i = 0; i < 6; i++) annehmen({ id: `r${i}`, objekt: 'raum', art: 'anlegen', objektId: `r${i}`, werte: { projekt: PROJEKTE[i % 3]!, a: 0, b: 0 } }, 'start');
  const holeBestand = (projekt?: string) => ({ stand: protokoll.length, objekte: projekt ? { raum: [...bestand.raum!.values()].filter((z) => z.werte.projekt === projekt) } : { projekt: [...bestand.projekt!.values()] } });

  // ---------- die Geräte ----------
  const geraete = [0, 1, 2].map((n) => {
    const ereignis: Record<string, () => void> = {}, g = { netz: true, strom: null as Strom | null, ereignis, A: null as unknown as Abgleich, start: Promise.resolve() };
    const zustand = () => ({ version: '1', umgebung: '', kennung: 'db', eingerichtet: true, benutzer: { id: `u${n}`, name: `u${n}` }, module: MODULE, sichtKennung: rechte });
    const netz = () => { if (!g.netz) throw new Error('kein Netz'); };
    const fetch = async (pfad: string, o: { body?: string } = {}) => {
      await weg(); netz();
      const antwort = JSON.stringify(pfad === '/api/zustand' ? zustand() : pfad.startsWith('/api/schnappschuss') ? holeBestand(/projekt=(\w+)/.exec(pfad)?.[1])
        : { ergebnis: (JSON.parse(o.body!) as { befehle: Befehl[] }).befehle.map((b) => annehmen(b, `u${n}`)) });
      await weg(); netz();   // angenommen, aber die Antwort kommt nicht an: auch das gibt es
      return { ok: true, status: 200, json: async () => JSON.parse(antwort) as unknown };
    };
    class Strom {
      static OPEN = 1; static CLOSED = 2;
      readyState = 0; onmessage?: (e: { data: string }) => void; onerror?: () => void;
      private hoerer: Record<string, (e: { data: string }) => void> = {}; private kette: Promise<unknown> = Promise.resolve(); private versuch = 0; private seit: number; private projekte: Record<string, number>;
      constructor(url: string) {
        const q = new URL(url, 'http://x').searchParams; g.strom = this; this.seit = Number(q.get('seit'));
        this.projekte = Object.fromEntries((q.get('projekte') ?? '').split(',').filter(Boolean).map((t) => t.split(':')).map(([p, st]) => [p, Number(st)]));
        void this.oeffnen();
      }
      private async oeffnen(): Promise<void> {
        const v = ++this.versuch, gilt = () => this.readyState !== 2 && v === this.versuch;
        await weg(); if (!gilt()) return;
        while (!g.netz) { this.onerror?.(); await schlaf(40); if (!gilt()) return; }
        for (const b of protokoll) if (b.seq > this.seit) this.liefere(b);
        this.dann(() => { this.readyState = 1; this.hoerer.aktuell?.({ data: JSON.stringify({ kennung: 'db' }) }); });
        const jetzt = rechte; this.dann(() => this.hoerer.sicht?.({ data: JSON.stringify({ sicht: jetzt }) }));
        stroeme.add(this);
      }
      private dann(f: () => void): void { const v = this.versuch, ms = zufall() * 15; this.kette = this.kette.then(() => schlaf(ms)).then(() => { if (this.readyState !== 2 && g.netz && v === this.versuch) f(); }); }
      liefere(b: Eintrag): void { if (b.projekt && !(b.seq > (this.projekte[b.projekt] ?? Infinity))) return; const data = JSON.stringify(b); this.dann(() => { this.seit = Math.max(this.seit, b.seq); this.onmessage?.({ data }); }); }
      sage(name: string): void { this.dann(() => this.hoerer[name]?.({ data: '{}' })); }
      reisst(): void { stroeme.delete(this); if (this.readyState === 2) return; this.readyState = 0; this.onerror?.(); void this.oeffnen(); }
      addEventListener(name: string, f: (e: { data: string }) => void): void { this.hoerer[name] = f; }
      close(): void { this.readyState = 2; stroeme.delete(this); }
    }
    const fenster = { addEventListener: (k: string, f: () => void) => { ereignis[k] = f; } }, ablage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
    // jedes Gerät bekommt seine eigene Fassung des Abgleichs – mit seinem Netz und seinem Strom, ohne Gerätespeicher (wie im privaten Fenster)
    g.A = new Function('fetch', 'EventSource', 'window', 'document', 'localStorage', 'location', 'indexedDB', `${code};return Abgleich`)(fetch, Strom, fenster, { ...fenster, visibilityState: 'visible' }, ablage, {}, undefined) as Abgleich;
    g.A.merkeZustand(zustand()); g.start = g.A.starte(zustand());
    return g;
  });
  await Promise.all(geraete.map((g) => g.start));

  for (let i = 1; i <= 60; i++) {
    await schlaf(zufall() * 12);
    const g = eins(geraete), { A } = g, x = zufall();
    if (x < 0.25) void A.projektOeffnen(eins(PROJEKTE));
    else if (x < 0.7) { const l = Object.keys(A.sicht.raum ?? {}); if (l.length) A.ausfuehren({ objekt: 'raum', art: 'aendern', objektId: eins(l), werte: { [eins(['a', 'b'])]: i } }, 'Raum'); }
    else if (x < 0.76) A.ausfuehren({ objekt: 'projekt', art: 'aendern', objektId: eins(PROJEKTE), werte: { name: `n${i}` } }, 'Projekt');
    else if (x < 0.82) A.rueckgaengig();
    else if (x < 0.85) A.wiederholen();
    else if (x < 0.9) { rechte = `k${i}`; for (const st of stroeme) st.sage('rechte'); }
    else if (x < 0.95) { if (g.netz) { g.netz = false; g.strom?.reisst(); setTimeout(() => { g.netz = true; g.ereignis.online?.(); }, zufall() * 120); } }
    else g.ereignis.visibilitychange?.();
  }
  const abweichend = () => geraete.flatMap((g, n) => {
    const fehler: string[] = [];
    if (g.A.wartendAnzahl()) fehler.push(`Saat ${saat}, Gerät ${n}: ${g.A.wartendAnzahl()} Änderungen bleiben unterwegs`);
    for (const [objekt, m] of Object.entries(bestand)) for (const z of Object.values(g.A.sicht[objekt] ?? {})) for (const [k, wert] of Object.entries(m.get(z.id)!.werte))
      if (z.werte[k] !== wert) fehler.push(`Saat ${saat}, Gerät ${n}: ${objekt} ${z.id}.${k} zeigt ${String(z.werte[k])}, am Server steht ${String(wert)}`);
    if (g.A.zustand().sichtKennung !== rechte) fehler.push(`Saat ${saat}, Gerät ${n}: kennt die geänderten Rechte nicht`);
    return fehler;
  });
  // Zeit zum Ankommen (was am Netz scheiterte, geht nach fünf Sekunden noch einmal auf den Weg) – was dann noch abweicht, bleibt so
  await schlaf(200);
  for (let i = 0; i < 200 && abweichend().length; i++) await schlaf(100);
  const fehler = abweichend();
  for (const g of geraete) g.strom?.close();
  return fehler;
}

test('Mehrere Geräte: Verzögerung, Netz weg, Projektwechsel, neue Rechte, Rückgängig – am Ende zeigt jedes, was der Server hat', async () => {
  const b = await build({ stdin: { contents: "export * from './src/ui/unterbau/abgleich'; export { merkeZustand, zustand } from './src/ui/unterbau/api';", resolveDir: WURZEL, loader: 'ts' },
    bundle: true, write: false, format: 'iife', globalName: 'Abgleich', platform: 'browser', conditions: ['browser'], logLevel: 'error' });
  const code = b.outputFiles[0]!.text;
  assert.deepEqual((await Promise.all(Array.from({ length: 120 }, (_, i) => lauf(code, i + 1)))).flat(), []);
});
