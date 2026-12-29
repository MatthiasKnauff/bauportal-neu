// Abgleich: Die Daten liegen im Gerät (IndexedDB) und werden von dort angezeigt – jeder Klick wirkt sofort.
// Änderungen gehen als Befehle an den Server; ohne Netz warten sie in einer Schlange. Alles hier läuft im Hintergrund – ohne
// Warte-Hinweis (rufOhneUhr): was gerade geschieht, zeigt der Stand oben („Wird gespeichert …“, „Ohne Verbindung“).
// Was andere ändern, kommt über den Live-Strom und wird in derselben Reihenfolge angewendet wie auf dem Server.
import { batch, createEffect, createRoot, createSignal, untrack } from 'solid-js';
import { bestandErsetzen, bestandLesen, bestandPacken, standMerken, wart, zeileMerken } from './bestand';
import { ABLAGE_DB } from './speicher';
import { createStore, produce, reconcile } from 'solid-js/store';
import { anwenden, gegenbefehle, type Befehl, type Protokolliert, type Vorlage, type Zeile } from '../../kern/befehl';
import { gesperrt, type Feld, type ObjektModell, type Wert, type Werte } from '../../kern/modell';
import { benennen } from '../../kern/druck';
import { wirksam } from '../../kern/erben';
import { Netzfehler, Serverfehler, merkeZustand, modell, neueKennung, rufOhneUhr, zustand, type Benutzer, type Zustand } from './api';
import { hinweis, fehlerMelden } from './meldungen';

const anzeige = (f: Feld, w: Wert | undefined) => f.optionen?.find((o) => o.wert === w)?.titel ?? String(w ?? '');

export type Lage = 'laden' | 'verbunden' | 'getrennt';

const [sicht, setSicht] = createStore<Record<string, Record<string, Zeile>>>({});
const [lage, setLage] = createSignal<Lage>('laden');
const [wartendAnzahl, setWartendAnzahl] = createSignal(0);
const [verlauf, setVerlauf] = createSignal({ zurueck: 0, vor: 0 });
const [abgelaufen, setAbgelaufen] = createSignal(false);
export { sicht, lage, wartendAnzahl, verlauf, abgelaufen };

// Zähler je Objektart: steigt bei jeder Änderung. Listen mit tausenden Einträgen hängen sich an diesen einen Zähler
// statt an jedes Feld jeder Zeile – so bleibt Suchen und Sortieren schnell. Einzelne Zellen und Karten lesen weiter fein aus „sicht“.
const zaehler = new Map<string, ReturnType<typeof createSignal<number>>>();
const zaehlerFuer = (objekt: string) => { let z = zaehler.get(objekt); if (!z) zaehler.set(objekt, (z = createSignal(0))); return z; };
export const geaendert = (objekt: string): number => zaehlerFuer(objekt)[0]();
/** Die nicht gelöschten Einträge eines Objekts – folgt jeder Änderung daran über den Zähler je Objekt (nicht über jede Zeile). */
/** Baustein „gemerkt“: rechnet etwas aus den Einträgen eines Objekts (z. B. alle Werte eines Felds, die Auswahl eines Verweises) – auch aus mehreren Objekten
 *  einmal und merkt es sich, bis sich an diesem Objekt etwas ändert. So geht eine Karte nicht bei jedem Öffnen alle Einträge durch. */
const merker = new Map<string, { stand: string; wert: unknown }>();
// Während eines Blocks von Änderungen (batch) stehen die Daten schon neu, die Zähler aber noch alt – dann nichts merken (16.12.2026:
// sonst sah eine Liste ein neues LV früher als der Rest der Oberfläche, und ein schneller Klick darauf ging ins Leere)
let imBlock = 0;
// Der Zähler gilt nur für die Änderungen selbst: was Solid am Ende des Blocks neu rechnet, sieht die Zähler schon neu und darf merken
// (18.12.2026 – vorher rechnete z. B. Rollen × Rechte je Zelle das ganze Verzeichnis neu, 15 s nach einem Klick)
const block = (f: () => void) => batch(() => { imBlock++; try { f(); } finally { imBlock--; } });
export function gemerkt<T>(objekte: string | string[], schluessel: string, rechnen: () => T): T {
  const l = typeof objekte === 'string' ? [objekte] : objekte;
  if (imBlock) { for (const o of l) geaendert(o); return untrack(rechnen); }   // trotzdem verfolgen
  const stand = l.map((o) => geaendert(o)).join(':'), k = `${l.join(',')}\u0000${schluessel}`, da = merker.get(k);
  if (da && da.stand === stand) return da.wert as T;
  const wert = untrack(rechnen);
  merker.set(k, { stand, wert });
  return wert;
}
/** Alle verschiedenen Werte eines Felds (z. B. eigene Kontaktarten), sortiert. */
export const feldWerte = (objekt: string, feld: string): string[] => gemerkt(objekt, `werte:${feld}`, () =>
  [...new Set(lebende(objekt).map((z) => String(z.werte[feld] ?? '')))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'de')));
// gemerkt (16.12.2026): vorher bei jedem Aufruf über alle Einträge – z. B. „Positionen eines LV“ je LV und je Zeichnen über tausende Positionen.
// Die Liste gehört allen: nicht verändern (sortieren nur als Kopie).
export const lebende = (objekt: string): Zeile[] => gemerkt(objekt, 'lebende', () => Object.values(sicht[objekt] ?? {}).filter((z) => !z.geloescht));
/** Die nicht gelöschten Einträge mit diesem Wert in einem Feld (z. B. die Positionen eines LV) – einmal je Änderung gruppiert, dann nachgeschlagen. */
const gruppiert = (objekt: string, feld: string) => gemerkt(objekt, `nach:${feld}`, () => {
  const m = new Map<string, Zeile[]>();
  for (const z of lebende(objekt)) { const k = String(z.werte[feld] ?? ''), l = m.get(k); if (l) l.push(z); else m.set(k, [z]); }
  return m;
});
// Jede Gruppe hat ihr eigenes Signal (16.12.2026, Tempo großer LVs): es meldet sich nur, wenn sich die Mitglieder der Gruppe ändern
// (dazu, weg, in eine andere Gruppe). Vorher hing jede Liste am Zähler des ganzen Objekts – eine geänderte OZ in einem LV rechnete die
// Positionen und Summen aller LVs neu. Geänderte Werte einzelner Zeilen folgen weiter fein über „sicht“ (Zeilen bleiben dieselben, reconcile).
const gruppen = new Map<string, Map<string, { zeichen: string; signal: ReturnType<typeof createSignal<number>> }>>();
const zeichen = (l: Zeile[] | undefined) => (l ?? []).map((z) => z.id).join(',');
const zuPruefen = new Set<string>();
function gruppenPruefen(objekt: string): void {
  for (const [k, je] of gruppen) {
    const [o, feld] = k.split('\u0000') as [string, string]; if (o !== objekt) continue;
    const m = gruppiert(o, feld);
    for (const [wert, g] of je) { const z = zeichen(m.get(wert)); if (z !== g.zeichen) { g.zeichen = z; g.signal[1]((n) => n + 1); } }
  }
}
export const lebendeMit = (objekt: string, feld: string, wert: unknown): Zeile[] => {
  const k = `${objekt}\u0000${feld}`, w = String(wert ?? '');
  let je = gruppen.get(k); if (!je) gruppen.set(k, (je = new Map()));
  let g = je.get(w);
  if (!g) { g = { zeichen: '', signal: createRoot(() => createSignal(0)) }; je.set(w, g); g.zeichen = zeichen(untrack(() => gruppiert(objekt, feld)).get(w)); }
  g.signal[0]();
  return untrack(() => gruppiert(objekt, feld)).get(w) ?? [];
};
/** Werte der Ebenen, von denen ein Modell erbt (kern/erben.ts) – aus der Sicht, fein verfolgt. */
export function ebenenWerte(m: ObjektModell, werte: Werte): (Werte | undefined)[] {
  return (m.erben?.ebenen ?? []).map((e) => {
    const id = e.ueber ? String(werte[e.ueber] ?? '') : modell(e.objekt).einzeln ?? '';
    return id ? sicht[e.objekt]?.[id]?.werte : undefined;
  });
}
/** Die wirksamen Werte eines Eintrags: eigene, leere erbende Felder mit dem Wert der Ebene darüber (LV ← Projekt ← Büro). */
export const wirksameWerte = (m: ObjektModell, werte: Werte | undefined): Werte => (werte && m.erben ? wirksam(m, werte, ebenenWerte(m, werte)).werte : werte ?? {});
const melde = (objekt: string) => {
  zaehlerFuer(objekt)[1]((n) => n + 1);
  // die Gruppen danach einmal prüfen (nach dem ganzen Block von Änderungen, vor dem nächsten Zeichnen)
  if (gruppen.size && !zuPruefen.has(objekt)) { zuPruefen.add(objekt); queueMicrotask(() => { zuPruefen.delete(objekt); batch(() => gruppenPruefen(objekt)); }); }
};

interface Schritt { gegen: Vorlage[]; wieder: Vorlage[]; titel: string;
  /** Stellschraube: ein Schritt außerhalb der Befehle (z. B. Dateien auf dem Dateiserver) – Rückgängig und Wiederholen rufen diese auf */
  extern?: { zurueck: () => Promise<void>; wieder: () => Promise<void> } }

let idb: IDBDatabase | null = null;
let ich: Benutzer;
let sichtKennung = '';
let modelle = new Map<string, ObjektModell>();
const bestaetigt = new Map<string, Map<string, Zeile>>();   // Stand des Servers
let wartend: Befehl[] = [];                                  // eigene Befehle, die der Server noch nicht bestätigt hat
// dieselben je Objekt und ihre Nummer im Gerätespeicher (16.12.2026: vorher wurde für jeden Befehl die ganze Reihe durchsucht – beim Anlegen
// vieler tausend Positionen, z. B. aus ORCA, wuchs die Arbeit im Quadrat und die Seite antwortete minutenlang nicht)
const wartendJe = new Map<string, Befehl[]>();
const nrVon = new Map<string, number>(), wegNachAdd = new Set<string>();
const schl = (objekt: string, id: string) => `${objekt}\u0000${id}`;
/** Stellschraube „Eingabe“ (Gebäudemodell, Entscheidung 37): Was von Hand eingegeben wird, kann ein Modul vor dem Senden übersetzen – aus „Feld
 *  ändern“ werden Aussagen mit Beleg. `null`: Die Eingabe wartet (z. B. bis ein Beleg gewählt ist) – das Modul führt sie dann selbst aus. */
let uebersetzer: ((vs: Vorlage[], titel: string) => Vorlage[] | null) | null = null;
export const eingabeUebersetzen = (f: typeof uebersetzer): void => { uebersetzer = f; };
/** Stellschraube „Ableiten“: Einträge, deren Anzeige aus anderen folgt (die Felder eines Bausteins aus seinen Aussagen). Solange eigene
 *  Änderungen an den Quellen unterwegs sind, rechnet das Gerät die Anzeige selbst – danach gilt, was der Server errechnet hat.
 *  ziel: welcher Eintrag aus dieser Quelle folgt · rechnen: der Eintrag, wie er mit dem jetzigen Stand der Quellen aussieht. */
export interface Ableiter { ziel: (objekt: string, werte: Werte) => [string, string] | null; rechnen: (objekt: string, z: Zeile) => Zeile }
let ableiter: Ableiter | null = null;
export const ableitenMit = (a: Ableiter): void => { ableiter = a; };
const zielVon = new Map<string, string>(), offenJe = new Map<string, Set<string>>();   // Befehl → Ziel („objekt\0id“) · Ziel → wartende Befehle an seinen Quellen
function zielMerken(b: Befehl): void {
  if (!ableiter) return;
  const z = ableiter.ziel(b.objekt, { ...(sicht[b.objekt]?.[b.objektId]?.werte ?? bestaetigt.get(b.objekt)?.get(b.objektId)?.werte ?? {}), ...(b.werte ?? {}) });
  if (!z) return;
  const k = schl(z[0], z[1]); zielVon.set(b.id, k); (offenJe.get(k) ?? offenJe.set(k, new Set()).get(k)!).add(b.id);
}
function zielFertig(id: string): [string, string] | null {
  const k = zielVon.get(id); if (!k) return null;
  zielVon.delete(id); const s = offenJe.get(k)!; s.delete(id); if (!s.size) offenJe.delete(k);
  return k.split('\u0000') as [string, string];
}
function wartendDazu(b: Befehl): void { wartend.push(b); zielMerken(b); const k = schl(b.objekt, b.objektId), l = wartendJe.get(k); if (l) l.push(b); else wartendJe.set(k, [b]); }
function wartendWeg(id: string): Befehl | undefined {
  const i = wartend.findIndex((w) => w.id === id); if (i < 0) return undefined;
  const [b] = wartend.splice(i, 1), k = schl(b!.objekt, b!.objektId), l = wartendJe.get(k)!.filter((w) => w.id !== id);
  if (l.length) wartendJe.set(k, l); else wartendJe.delete(k);
  return b;
}
const gesendet = new Set<string>();
let stand = 0;
let grundStand = 0;   // Stand, mit dem der Bestand geladen wurde – was bis dahin im Protokoll steht, bringt der Live-Strom nicht mehr
// Was erst mit seinem Projekt aufs Gerät kommt (das Gebäudemodell, Entscheidung 41 vom 23.12.2026): die hier geöffneten Projekte, je mit dem
// Stand des Protokolls, mit dem sie geladen wurden – der Server schickt dafür nur, was danach kam.
const geoeffnet = new Map<string, number>();
let gewuenscht = '';
const unterwegs = new Map<string, Promise<void>>();
const merkeGeoeffnet = (t: IDBTransaction) => t.objectStore('meta').put(Object.fromEntries(geoeffnet), 'projekte');
let strom: EventSource | null = null;
let sendet = false;
const zurueck: Schritt[] = [];
const vor: Schritt[] = [];

// ---------- Speicher im Gerät ----------
function oeffneIdb(): Promise<IDBDatabase | null> {
  return new Promise((ok) => {
    try {
      const r = indexedDB.open('bauportal', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('zeilen', { keyPath: ['objekt', 'id'] });
        r.result.createObjectStore('meta');
        r.result.createObjectStore('wartend', { keyPath: 'nr', autoIncrement: true });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch { ok(null); }   // z. B. privates Fenster: dann läuft alles nur im Arbeitsspeicher
  });
}
function schreibe(tun: (t: IDBTransaction) => void): void {
  if (!idb) return;
  try { tun(idb.transaction(['zeilen', 'meta', 'wartend'], 'readwrite')); } catch (e) { console.error(e); }
}
const karte = (objekt: string) => {
  let k = bestaetigt.get(objekt);
  if (!k) bestaetigt.set(objekt, (k = new Map()));
  return k;
};

// ---------- Sicht = Stand des Servers + eigene wartende Befehle ----------
// Die Sicht bekommt eigene Kopien: Was die Oberfläche vorläufig zeigt, darf den bestätigten Stand nie verändern.
const kopie = (z: Zeile): Zeile => ({ id: z.id, geloescht: z.geloescht, werte: { ...z.werte }, ...(z.herkunft ? { herkunft: { ...z.herkunft } } : {}), ...(z.beleg ? { beleg: { ...z.beleg } } : {}), ...(z.seq != null ? { seq: z.seq } : {}) });
function neuRechnen(objekt: string, id: string): void {
  let z = karte(objekt).get(id);
  const eigene = wartendJe.get(schl(objekt, id));
  for (const w of eigene ?? []) z = anwenden(z, w);
  if (z && ableiter && offenJe.has(schl(objekt, id))) z = ableiter.rechnen(objekt, z);
  // eine Quelle mit eigenen wartenden Änderungen: danach folgt ihr Ziel neu (unten, wenn sie selbst in der Sicht steht)
  const ziel = ableiter && eigene?.length ? zielVon.get(eigene[eigene.length - 1]!.id) : undefined;
  if (ziel) queueMicrotask(() => { const [o, i] = ziel.split('\u0000') as [string, string]; neuRechnen(o, i); });
  if (z && sicht[objekt]?.[id]) setSicht(objekt, id, reconcile(z));
  else if (z && sicht[objekt]) setSicht(objekt, id, kopie(z));   // neu: nur diese eine Zeile setzen (produce lief über das ganze Objekt – bei tausenden neuen Zeilen spürbar)
  else setSicht(objekt, produce((o) => { if (z) o[id] = kopie(z); else delete o[id]; }));
  melde(objekt);
}
function allesRechnen(): void {
  const neu: Record<string, Record<string, Zeile>> = {};
  for (const name of modelle.keys()) {
    const o: Record<string, Zeile> = {};
    for (const z of karte(name).values()) o[z.id] = kopie(z);
    neu[name] = o;
  }
  setSicht(reconcile(neu));
  for (const name of modelle.keys()) melde(name);
  for (const l of [...wartendJe.values()]) neuRechnen(l[0]!.objekt, l[0]!.objektId);
}

// ---------- Start ----------
export async function starte(z: Zustand): Promise<void> {
  ich = z.benutzer!;
  modelle = new Map(z.module.flatMap((m) => m.objekte).map((m) => [m.name, m]));
  idb = await oeffneIdb();
  if (idb) {
    const t = idb.transaction(['zeilen', 'meta', 'wartend'], 'readonly');
    const [kennung, benutzer, sk, pj, bestand, schlange] = await Promise.all([
      wart(t.objectStore('meta').get('kennung')), wart(t.objectStore('meta').get('benutzer')), wart(t.objectStore('meta').get('sicht')), wart(t.objectStore('meta').get('projekte')),
      bestandLesen(t), wart(t.objectStore('wartend').getAll()),
    ]);
    if (kennung === z.kennung && benutzer === ich.id) {
      // Sieht der Benutzer inzwischen anderes (Rolle, Rechte, Projekte), wird der Bestand neu geholt.
      stand = sk === z.sichtKennung ? bestand.stand : 0;
      if (stand) for (const [p, s] of Object.entries((pj ?? {}) as Record<string, number>)) geoeffnet.set(p, s);
      if (stand) for (const l of [...bestand.pakete, bestand.einzelne]) for (const { objekt, ...e } of l) karte(objekt).set(e.id, e);
      for (const e of schlange as { nr: number; befehl: Befehl }[]) { wartendDazu(e.befehl); nrVon.set(e.befehl.id, e.nr); }
    } else {
      // anderes Bauportal oder anderer Benutzer: nichts Altes zeigen
      schreibe((t2) => { t2.objectStore('zeilen').clear(); t2.objectStore('wartend').clear(); t2.objectStore('meta').clear();
        t2.objectStore('meta').put(z.kennung, 'kennung'); t2.objectStore('meta').put(ich.id, 'benutzer'); });
    }
  }
  kennungJetzt = z.kennung;
  allesRechnen();
  setWartendAnzahl(wartend.length);
  grundStand = stand;
  if (stand === 0) await ohneStrom(() => ladeSchnappschuss(z.sichtKennung ?? '')); else { sichtKennung = z.sichtKennung ?? ''; verbinde(); }
  // was sich seit dem letzten Mal einzeln angesammelt hat, kommt in die Pakete – erst, wenn die Seite steht
  if (idb) setTimeout(() => { if (idb) bestandPacken(idb).catch((e) => console.error(e)); }, 5000);
  window.addEventListener('online', () => verbinde());
  // Handy: im Hintergrund schläft der Live-Strom – zurück im Vordergrund gleich neu verbinden (nicht erst nach der Wartezeit des Browsers)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && strom?.readyState !== EventSource.OPEN) { strom?.close(); strom = null; verbinde(); } });
}

/** Rechte, Rollen oder Mitgliedschaften haben sich geändert: nachsehen, ob dieser Benutzer jetzt anderes sieht. */
async function sichtPruefen(): Promise<void> {
  try {
    const z = await rufOhneUhr<Zustand>('/api/zustand');
    if (!z.benutzer) { setAbgelaufen(true); return; }
    merkeZustand(z);
    if (z.sichtKennung === sichtKennung) return;
    await ohneStrom(() => ladeSchnappschuss(z.sichtKennung ?? ''));
  } catch (e) { if (!(e instanceof Netzfehler)) console.error(e); }
}

/** Das Gebäudemodell eines Projekts aufs Gerät holen – beim Öffnen des Projekts. Einmal geholt, bleibt es (auch ohne Netz) und folgt dem
 *  Live-Strom. Ohne Verbindung und noch nie geöffnet: Es ist nicht da; sobald die Verbindung steht, wird es geholt. */
export function projektOeffnen(projekt: string): Promise<void> {
  gewuenscht = projekt;
  if (geoeffnet.has(projekt)) return Promise.resolve();
  let p = unterwegs.get(projekt);
  if (!p) { p = ohneStrom(() => holeProjekt(projekt)).finally(() => unterwegs.delete(projekt)); unterwegs.set(projekt, p); }
  return p;
}
/** Ist das Gebäudemodell dieses Projekts auf dem Gerät? */
export const projektDa = (projekt: string): boolean => geoeffnet.has(projekt);
// Der Strom ruht, solange geholt wird: So liegt der Stand des Geholten nie hinter dem, was das Gerät schon gesehen hat – nichts geht verloren,
// und was der Strom danach noch einmal brächte, lässt der Server über den Stand des Projekts weg. Geholt wird eins nach dem anderen, verbunden
// erst nach dem letzten (28.12.2026: Beim schnellen Wechsel zwischen zwei Projekten verband sich das Gerät schon nach dem ersten – das zweite
// bekam keine Änderungen der anderen mehr; und was während des neuen Holens nach geänderten Rechten ankam, ging verloren).
let holt = 0, reihe: Promise<unknown> = Promise.resolve();
async function ohneStrom(holen: () => Promise<void>): Promise<void> {
  holt++; strom?.close(); strom = null;
  const p = reihe.then(holen); reihe = p.catch(() => undefined);
  try { await p; } finally { holt--; verbinde(); }
}
async function holeProjekt(projekt: string): Promise<void> {
  try {
    const s = await rufOhneUhr<{ stand: number; objekte: Record<string, Zeile[]> }>(`/api/schnappschuss?projekt=${projekt}`);
    for (const [objekt, zeilen] of Object.entries(s.objekte)) for (const z of zeilen) karte(objekt).set(z.id, z);
    geoeffnet.set(projekt, s.stand);
    schreibe((t) => { for (const [objekt, zeilen] of Object.entries(s.objekte)) for (const z of zeilen) zeileMerken(t, objekt, z); merkeGeoeffnet(t); });
    block(() => { for (const [objekt, zeilen] of Object.entries(s.objekte)) for (const z of zeilen) neuRechnen(objekt, z.id); });
    schonDrin();
  } catch (e) {
    if (e instanceof Serverfehler && e.status === 401) setAbgelaufen(true);
    else if (!(e instanceof Netzfehler)) throw e;
  }
}

/** neu: die Rechte, für die geholt wird – sie gelten erst als bekannt, wenn der Bestand dazu da ist (reißt das Netz ab, wird beim nächsten Verbinden noch einmal geholt). */
async function ladeSchnappschuss(neu: string): Promise<void> {
  try {
    const s = await rufOhneUhr<{ stand: number; objekte: Record<string, Zeile[]> }>('/api/schnappschuss?teil=grund');
    // die geöffneten Projekte dazu – mit demselben Weg wie beim Öffnen; was sich nicht holen lässt, gilt als nicht mehr geöffnet
    const offen = [...geoeffnet.keys()], dazu: { projekt: string; s: { stand: number; objekte: Record<string, Zeile[]> } }[] = [];
    for (const projekt of offen) { try { dazu.push({ projekt, s: await rufOhneUhr(`/api/schnappschuss?projekt=${projekt}`) }); } catch (e) { if (e instanceof Netzfehler) throw e; } }
    geoeffnet.clear();
    for (const d of dazu) { geoeffnet.set(d.projekt, d.s.stand); for (const [objekt, zeilen] of Object.entries(d.s.objekte)) (s.objekte[objekt] ??= []).push(...zeilen); }
    bestaetigt.clear();
    schreibe((t) => {
      merkeGeoeffnet(t);
      bestandErsetzen(t, s.stand, s.objekte);
      t.objectStore('meta').put(neu, 'sicht');
    });
    for (const [objekt, zeilen] of Object.entries(s.objekte)) for (const z of zeilen) karte(objekt).set(z.id, z);
    stand = grundStand = s.stand; sichtKennung = neu;
    allesRechnen();
    schonDrin();
  } catch (e) {
    if (e instanceof Serverfehler && e.status === 401) setAbgelaufen(true);
    else if (!(e instanceof Netzfehler)) throw e;
  }
}

// ---------- Live-Strom ----------
/** Kennung der Datenbank beim Start dieser Seite */
let kennungJetzt = '';
function verbinde(): void {
  if (holt || strom && strom.readyState !== EventSource.CLOSED) return;
  strom?.close();
  const s = (strom = new EventSource(`/api/strom?seit=${stand}&projekte=${[...geoeffnet].map(([p, st]) => `${p}:${st}`).join(',')}`));
  s.onmessage = (e) => vomServerSammeln(JSON.parse(e.data) as Protokolliert);
  s.addEventListener('aktuell', (e) => {
    // eine andere Datenbank (z. B. eine Sicherung zurückgespielt): nichts Altes zeigen und nichts Wartendes senden – neu starten
    const { kennung: k } = JSON.parse((e as MessageEvent<string>).data || '{}') as { kennung?: string };
    if (k && k !== kennungJetzt) { s.close(); location.reload(); return; }
    setLage('verbunden'); void senden();
    if (gewuenscht && !geoeffnet.has(gewuenscht)) void projektOeffnen(gewuenscht);   // ohne Netz geöffnet: jetzt holen
  });
  s.addEventListener('rechte', () => void sichtPruefen());
  s.addEventListener('sicht', (e) => { if ((JSON.parse((e as MessageEvent<string>).data) as { sicht: string }).sicht !== sichtKennung) void sichtPruefen(); });   // die Rechte haben sich geändert, während das Gerät nicht zuhörte
  s.onerror = () => {
    setLage('getrennt');
    if (s.readyState === EventSource.CLOSED) {
      // endgültig geschlossen (z. B. Sitzung abgelaufen): prüfen und neu versuchen
      setTimeout(async () => {
        try {
          const z = await rufOhneUhr<Zustand>('/api/zustand');
          if (!z.benutzer) setAbgelaufen(true); else { merkeZustand(z); verbinde(); }
        } catch { verbinde(); }
      }, 3000);
    }
  };
}

// Was der Server meldet, kommt gesammelt an die Oberfläche (16.12.2026): je Meldung neu gerechnet, zählte z. B. die Liste aller Positionen bei
// jedem der tausenden Befehle eines großen ORCA-Imports neu – die Seite antwortete minutenlang nicht. Jetzt ein Block je kurzer Pause, ein Schreibvorgang.
let eingang: Protokolliert[] = [], eingangUhr: ReturnType<typeof setTimeout> | null = null;
function vomServerSammeln(b: Protokolliert): void {
  eingang.push(b);
  eingangUhr ??= setTimeout(() => {
    const l = eingang; eingang = []; eingangUhr = null;
    const schreiben: ((t: IDBTransaction) => void)[] = [];
    block(() => { for (const x of l) vomServer(x, schreiben); });
    if (schreiben.length) schreibe((t) => { for (const f of schreiben) f(t); });
  }, 16);
}
function vomServer(b: Protokolliert, schreiben?: ((t: IDBTransaction) => void)[]): void {
  if (b.seq <= stand) return;
  const k = karte(b.objekt);
  const z = anwenden(k.get(b.objektId), b);
  if (z) k.set(z.id, z);
  stand = b.seq;
  const eigen = wartendWeg(b.id);
  if (eigen) { gesendet.delete(b.id); angenommen.delete(b.id); setWartendAnzahl(wartend.length); }
  const abgeleitet = eigen ? zielFertig(b.id) : null;
  const sq = stand;
  const f = (t: IDBTransaction) => {
    if (z) zeileMerken(t, b.objekt, z);
    standMerken(t, sq);
    if (eigen) loescheWartend(t, b.id);
  };
  if (schreiben) schreiben.push(f); else schreibe(f);
  neuRechnen(b.objekt, b.objektId);
  if (abgeleitet) neuRechnen(abgeleitet[0], abgeleitet[1]);
  if (b.ueberschrieben) meldeGleichzeitig(b);
}

/** Direkt über die Nummer – ist das Speichern des Befehls noch unterwegs, löscht es ihn gleich danach. */
function loescheWartend(t: IDBTransaction, id: string): void {
  const nr = nrVon.get(id);
  if (nr === undefined) { wegNachAdd.add(id); return; }
  t.objectStore('wartend').delete(nr); nrVon.delete(id);
}

function meldeGleichzeitig(b: Protokolliert): void {
  const m = modelle.get(b.objekt);
  if (!m) return;
  const w = sicht[b.objekt]?.[b.objektId]?.werte; const name = (w && objektname(m, w)) || m.titel;
  for (const [k, u] of Object.entries(b.ueberschrieben!)) {
    const f = m.felder.find((x) => x.name === k);
    if (!f) continue;
    const alt = { objekt: b.objekt, art: 'aendern' as const, objektId: b.objektId, werte: { [k]: u.wert } };
    if (b.benutzerId === ich.id) {
      hinweis(`${name}: „${f.titel}“ hat ${u.von} gleichzeitig geändert (auf „${anzeige(f, u.wert)}“). Deine Eingabe gilt.`,
        { aktion: { titel: `Wert von ${u.von} nehmen`, tun: () => ausfuehren(alt, `${f.titel} ändern`) } });
    } else if (u.vonId === ich.id) {
      hinweis(`${name}: ${b.benutzerName} hat deine Eingabe bei „${f.titel}“ gleichzeitig überschrieben (jetzt „${anzeige(f, b.werte?.[k] ?? null)}“).`,
        { aktion: { titel: 'Meinen Wert zurückholen', tun: () => ausfuehren(alt, `${f.titel} ändern`) } });
    }
  }
}

// ---------- Eigene Änderungen ----------
/** Führt einen Befehl aus: wirkt sofort im Gerät, geht dann an den Server. */
/** „Ansicht als …“ ist nur zum Ansehen (17.12.2026): eine Änderung nimmt das Gerät gar nicht erst an – vorher sendete es sie, der Server
 *  lehnte ab, und das Senden wiederholte sich mit „Senden fehlgeschlagen“. */
function nurAnsehen(): boolean {
  const als = zustand()?.benutzer?.als; if (!als) return false;
  hinweis(`Ansicht als ${als.titel} – nur ansehen. Zum Ändern die Ansicht beenden.`, { art: 'fehler' });
  return true;
}
export function ausfuehren(v: Vorlage, titel: string, ohneVerlauf = false): void {
  if (ohneVerlauf) { if (nurAnsehen() || modellFehlt([v])) return; const vs = uebersetzer ? uebersetzer([v], titel) : [v], neu: Befehl[] = []; block(() => { for (const x of vs ?? []) eigenAnwenden(x, neu); }); schrittFertig(neu); return; }
  ausfuehrenMehrere([v], titel);
}
/** Wer auf eigene Schritte reagieren will (z. B. der Bauzeitenplan: „Änderung am Master in die Kopien übernehmen?“) – nicht bei Rückgängig/Wiederholen. */
export const nachEigenemSchritt = new Set<(schritt: { wieder: Vorlage[]; gegen: Vorlage[] }) => void>();
/** Mehrere Befehle als ein Schritt: Rückgängig nimmt sie zusammen zurück (z. B. Vorgang löschen und die Kette überbrücken). */
/** Am Gebäudemodell eines Projekts, das (noch) nicht auf dem Gerät ist, wird nichts angelegt: Das Gerät kennt nicht, was es dort schon gibt
 *  – es entstünde doppelt (ein zweites Gebäude neben dem vorhandenen). */
function modellFehlt(vs: Vorlage[]): boolean {
  const p = vs.map((v) => (v.art === 'anlegen' && modelle.get(v.objekt)?.jeProjekt ? String(v.werte?.projekt ?? '') : '')).find((x) => x && !geoeffnet.has(x));
  if (!p) return false;
  hinweis(unterwegs.has(p) ? 'Das Gebäudemodell dieses Projekts wird gerade geladen – bitte gleich noch einmal.' : 'Ohne Verbindung: Das Gebäudemodell dieses Projekts war auf diesem Gerät noch nicht geöffnet.', { art: 'fehler' });
  return true;
}
/** wieEingetragen: die Befehle gehen, wie sie sind (kein Übersetzen der Eingabe) – für Abläufe des Programms, die Einträge mit ihren Werten
 *  kopieren oder zurückschreiben und noch nicht auf Aussagen umgestellt sind. */
export function ausfuehrenMehrere(vs: Vorlage[], titel: string, wieEingetragen = false): void {
  if (!vs.length || nurAnsehen() || modellFehlt(vs)) return;
  if (uebersetzer && !wieEingetragen) { const u = uebersetzer(vs, titel); if (!u?.length) return; vs = u; }
  const gegen: Vorlage[] = [];
  // als ein Block: wer zusieht (z. B. der Balkenplan), sieht erst den fertigen Stand, keine halben Zwischenstände
  const neu: Befehl[] = [];
  block(() => { for (const v of vs) { gegen.push(...gegenbefehle(sicht[v.objekt]?.[v.objektId], v, modelle.get(v.objekt)?.felder)); eigenAnwenden(v, neu); } });
  gegen.reverse();   // zurück in umgekehrter Folge (vorher unshift je Befehl – bei tausenden Befehlen ebenfalls quadratisch)
  schrittFertig(neu);
  zurueck.push({ gegen, wieder: vs, titel });
  if (zurueck.length > 200) zurueck.shift();
  vor.length = 0;
  setVerlauf({ zurueck: zurueck.length, vor: 0 });
  for (const f of nachEigenemSchritt) f({ wieder: vs, gegen });
}
/** sammeln: im Gerät erst gemeinsam merken (merkeWartend) – ein Schritt mit vielen Befehlen ist ein Schreibvorgang, nicht einer je Befehl. */
function eigenAnwenden(v: Vorlage, sammeln?: Befehl[]): void {
  const b: Befehl = { ...v, werte: v.werte && { ...v.werte }, id: neueKennung(), gesehen: stand };
  wartendDazu(b);
  setWartendAnzahl(wartend.length);
  if (sammeln) sammeln.push(b); else merkeWartend([b]);
  neuRechnen(b.objekt, b.objektId);
  // wer sammelt, sendet am Ende des Schritts selbst (`schrittFertig`): Sonst ginge der erste Befehl eines Vorgangs allein auf den Weg
  if (!sammeln) void senden();
}
/** Ein Schritt aus mehreren Befehlen ist vollständig vermerkt: merken und senden. */
function schrittFertig(neu: Befehl[]): void { merkeWartend(neu); void senden(); }
function merkeWartend(bs: Befehl[]): void {
  if (!bs.length) return;
  schreibe((t) => { const st = t.objectStore('wartend');
    for (const b of bs) { const q = st.add({ befehl: b }); q.onsuccess = () => { const nr = q.result as number;
      if (wegNachAdd.delete(b.id)) idb?.transaction(['wartend'], 'readwrite').objectStore('wartend').delete(nr); else nrVon.set(b.id, nr); }; } });
}

/** Einen Schritt außerhalb der Befehle in die Reihe von Rückgängig stellen (z. B. eine Datei verschoben) – dieselbe Reihe, dasselbe ↶. */
export function schrittExtern(titel: string, extern: NonNullable<Schritt['extern']>): void {
  zurueck.push({ gegen: [], wieder: [], titel, extern });
  if (zurueck.length > 200) zurueck.shift();
  vor.length = 0;
  setVerlauf({ zurueck: zurueck.length, vor: 0 });
}
// Wiederholen hebt das Rückgängig wieder auf – es schickt nicht den ursprünglichen Befehl noch einmal: Ein angelegtes Objekt liegt nach dem
// Rückgängig gelöscht vor, ein zweites „anlegen“ derselben Kennung lehnt der Server ab („Version gibt es schon“, Fehler 21.12.2026 im
// Bauzeitenplan) – richtig ist „wiederherstellen“. Deshalb entsteht der Befehl fürs Wiederholen beim Zurücknehmen aus dem Stand davor.
const zuruecknehmen = (s: Schritt) => {
  if (s.extern) { void s.extern.zurueck().catch(fehlerMelden); return; }
  const neu: Befehl[] = [], wieder: Vorlage[] = [];
  block(() => { for (const g of s.gegen) { wieder.push(...gegenbefehle(sicht[g.objekt]?.[g.objektId], g, modelle.get(g.objekt)?.felder)); eigenAnwenden(g, neu); } });
  s.wieder = wieder.reverse();
  schrittFertig(neu);
};
export function rueckgaengig(): void {
  const s = zurueck.pop();
  if (!s) return;
  vor.push(s);
  setVerlauf({ zurueck: zurueck.length, vor: vor.length });
  zuruecknehmen(s);
  hinweis(`Rückgängig: ${s.titel}`);
}
/** Die letzten Schritte zum Zurücknehmen, neuester zuerst (Rückgängig ▾ wie bisher). */
export const letzteSchritte = (n: number): string[] => zurueck.slice(-n).reverse().map((s) => s.titel);
/** Bis einschließlich zum n-ten Schritt zurück (1 = nur der letzte) – jeder bleibt einzeln wiederholbar. */
export function rueckgaengigBis(n: number): void {
  const k = Math.min(n, zurueck.length);
  for (let i = 0; i < k; i++) { const s = zurueck.pop()!; vor.push(s); zuruecknehmen(s); }
  setVerlauf({ zurueck: zurueck.length, vor: vor.length });
  if (k) hinweis(k === 1 ? `Rückgängig: ${vor[vor.length - 1]!.titel}` : `${k} Schritte rückgängig`);
}
export function wiederholen(): void {
  const s = vor.pop();
  if (!s) return;
  zurueck.push(s);
  setVerlauf({ zurueck: zurueck.length, vor: vor.length });
  if (s.extern) void s.extern.wieder().catch(fehlerMelden);
  else { const neu: Befehl[] = []; block(() => { for (const w of s.wieder) eigenAnwenden(w, neu); }); schrittFertig(neu); }
  hinweis(`Wiederholt: ${s.titel}`);
}

/** Erfüllt sich, sobald keine eigene Änderung an diesem Objekt mehr unterwegs ist – z. B. bevor Fotos an einen eben angelegten Eintrag gehen
 *  (der Server muss ihn kennen). Ohne Verbindung wartet es, bis wieder gesendet ist. Antwort: warum er ablehnt, sonst null. */
const ablehnungen = new Map<string, string>();   // Kennung des Eintrags → Grund, zuletzt
export function beimServer(objektId: string): Promise<string | null> {
  ablehnungen.delete(objektId);
  return new Promise((fertig) => createRoot((weg) => createEffect(() => {
    wartendAnzahl();
    if (!wartend.some((w) => w.objektId === objektId)) { queueMicrotask(weg); fertig(ablehnungen.get(objektId) ?? null); }
  })));
}

/** Eigene Befehle, die der Server angenommen hat und die im geladenen Bestand schon stecken: Der Strom bringt sie nicht mehr, also sind sie hier
 *  erledigt – sonst blieben sie „unterwegs“ und verdeckten, was andere danach ändern (28.12.2026). */
const angenommen = new Map<string, number>();   // Kennung → Nummer im Protokoll
function schonDrin(): void {
  for (const w of [...wartend]) {
    const seq = angenommen.get(w.id), m = modelle.get(w.objekt); if (seq === undefined) continue;
    const projekt = m?.jeProjekt ? String(karte(w.objekt).get(w.objektId)?.werte[m.projektFeld!] ?? w.werte?.[m.projektFeld!] ?? '') : '';
    if (seq <= Math.max(grundStand, geoeffnet.get(projekt) ?? 0)) ausDerReihe(w.id);
  }
  setWartendAnzahl(wartend.length);
}
/** Ein Befehl wartet nicht mehr – abgelehnt oder schon im Bestand: Das Gerät zeigt, was ohne ihn gilt. */
function ausDerReihe(id: string): void {
  gesendet.delete(id); angenommen.delete(id);
  const w = wartendWeg(id);
  if (!w) return;
  const abgeleitet = zielFertig(id);
  schreibe((t) => loescheWartend(t, id));
  neuRechnen(w.objekt, w.objektId);
  if (abgeleitet) neuRechnen(abgeleitet[0], abgeleitet[1]);
}
async function senden(): Promise<void> {
  if (sendet) return;
  sendet = true;
  try {
    for (;;) {
      const offen = wartend.filter((w) => !gesendet.has(w.id));
      // ein Vorgang (Befehle mit derselben Kennung hintereinander) geht ganz in eine Sendung – passt er nicht mehr dazu, in die nächste
      let n = Math.min(200, offen.length), anfang = n;
      while (n < offen.length && offen[n]!.vorgang && offen[n]!.vorgang === offen[n - 1]!.vorgang) n++;
      while (anfang > 0 && offen[anfang - 1]!.vorgang && offen[anfang - 1]!.vorgang === offen[n - 1]!.vorgang) anfang--;
      if (n > 500 && anfang > 0) n = anfang;
      const paket = offen.slice(0, n);
      if (!paket.length) break;
      const r = await rufOhneUhr<{ ergebnis: { id: string; seq?: number; fehler?: string }[] }>('/api/befehle', { befehle: paket });
      if (strom?.readyState === EventSource.OPEN) setLage('verbunden');
      const gemeldet = new Set<string>(), da = new Set(wartend.map((w) => w.id));   // da: der Strom kann schneller gewesen sein als die Antwort
      for (const e of r.ergebnis) {
        if (!e.fehler) { if (da.has(e.id)) { gesendet.add(e.id); if (e.seq) angenommen.set(e.id, e.seq); } continue; }
        const w = paket.find((x) => x.id === e.id), v = w?.vorgang ?? e.id;
        if (w) ablehnungen.set(w.objektId, e.fehler);
        ausDerReihe(e.id);
        if (!gemeldet.has(v)) { gemeldet.add(v); hinweis(`Nicht gespeichert: ${e.fehler}`, { art: 'fehler' }); }
      }
      schonDrin();
    }
  } catch (e) {
    if (e instanceof Serverfehler && e.status === 401) setAbgelaufen(true);
    // lehnt der Server das ganze Paket grundsätzlich ab (4xx, z. B. „nur ansehen“), hilft Wiederholen nicht: zurücknehmen, einmal Bescheid sagen
    else if (e instanceof Serverfehler && e.status >= 400 && e.status < 500) {
      for (const w of wartend.filter((x) => !gesendet.has(x.id))) { ablehnungen.set(w.objektId, e.message); ausDerReihe(w.id); }
      setWartendAnzahl(wartend.length); hinweis(`Nicht gespeichert: ${e.message}`, { art: 'fehler' });
      return;
    }
    else if (e instanceof Netzfehler) setLage('getrennt');   // der Live-Strom merkt einen Abriss manchmal erst später
    else { console.error(e); hinweis('Senden fehlgeschlagen – ich versuche es erneut.', { art: 'fehler' }); }
    setTimeout(() => void senden(), 5000);
  } finally {
    sendet = false;
  }
}

/** Beim Abmelden bleibt nichts im Gerät zurück. */
export async function geraetLeeren(): Promise<void> {
  strom?.close();
  idb?.close();
  await new Promise<void>((ok) => { const r = indexedDB.deleteDatabase('bauportal'); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  await new Promise<void>((ok) => { const r = indexedDB.deleteDatabase(ABLAGE_DB); r.onsuccess = r.onerror = r.onblocked = () => ok(); });   // eingelesene Dateien (ORCA)
}

/** Name eines Eintrags, wie er überall dasteht – Anzeigefeld, sonst Ersatzname (kern/druck benennen). */
export const objektname = (m: ObjektModell, w: Werte): string => benennen(m, w, verweisname);
export const verweisname = (ziel: string, id: string): string => { const z = sicht[ziel]?.[id]; return z ? objektname(modell(ziel), z.werte) : ''; };

/** Gesperrt (Stellschraube „sperre“ im Modell, z. B. unterschriebene Abnahme)? Dann ist in der Oberfläche nichts mehr änderbar –
 *  außer dem freien Feld feld; die Datenbank entscheidet dasselbe. */
export const fest = (objekt: string, werte: Werte | undefined, feld?: string): boolean =>
  gesperrt(modell(objekt), werte, (o, id) => { const z = sicht[o]?.[id]; return z ? { m: modell(o), w: z.werte } : undefined; }, feld);
