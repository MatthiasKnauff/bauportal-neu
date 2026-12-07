// Browser-Zurück (Entscheidung 07.12.2026): Ein Schritt im Verlauf des Browsers nur für „Ansicht wechseln“ (App, Ansicht) und „Projekt
// oder Eintrag öffnen“ – Filter, Suche und Fenster bekommen keinen. Die Adresse enthält nur Kennungen: App und Ansicht mit ihrer Kennung,
// Projekt und Eintrag als fortlaufende Nummer (p-0427, e-0153; vergibt der Server, server/nummer.ts) – nie Namen oder Inhalte.
// Zurück und Vor stellen den Stand über denselben Weg wieder her wie die Suche (sprung.ts).
import { createSignal } from 'solid-js';
import { ruf } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';

/** Der offene Eintrag einer Ansicht (Objektansicht meldet ihn, null: keiner) */
export const [offenerEintrag, setOffenerEintrag] = createSignal<{ objekt: string; id: string } | null>(null);
/** Zurück zu einem Stand ohne Eintrag: die Ansicht schließt ihre Karte (Zähler – jede Änderung ein Auftrag) */
export const [karteSchliessen, setKarteSchliessen] = createSignal(0);

export interface Ort { app: string; ansicht: string; projekt: string | null; objekt: string | null; id: string | null }
const gleich = (a: Ort | null, b: Ort) => !!a && a.app === b.app && a.ansicht === b.ansicht && a.projekt === b.projekt && a.objekt === b.objekt && a.id === b.id;

// Nummern: einmal je Kennung vom Server, im Gerät gemerkt
const nummern = new Map<string, number>();
async function nummerVon(objekt: string, id: string): Promise<number> {
  const k = `${objekt}:${id}`;
  if (!nummern.has(k)) nummern.set(k, (await ruf<{ nr: number }>('/api/nummer', { objekt, id })).nr);
  return nummern.get(k)!;
}
const text = (praefix: string, nr: number) => `${praefix}-${String(nr).padStart(4, '0')}`;

async function adresseVon(o: Ort): Promise<string> {
  const q = new URLSearchParams();
  if (o.app) q.set('app', o.app);
  if (o.app && o.ansicht) q.set('ansicht', o.ansicht);
  if (o.projekt) q.set('projekt', text('p', await nummerVon('projekt', o.projekt)));
  if (o.objekt && o.id && o.objekt !== 'projekt') q.set('eintrag', text('e', await nummerVon(o.objekt, o.id)));
  else if (o.objekt === 'projekt' && o.id && o.id !== o.projekt) q.set('eintrag', text('p', await nummerVon('projekt', o.id)));
  return location.pathname + (q.toString() ? `?${q}` : '');
}

let zuletzt: Ort | null = null, wiederher = false;
/** Einen Stand melden: ist er neu, ein Schritt im Verlauf (erster Stand: ersetzt). Beim Wiederherstellen aus dem Verlauf nichts. */
export function ortMelden(o: Ort): void {
  if (wiederher || gleich(zuletzt, o)) return;
  const erster = zuletzt === null;
  zuletzt = o;
  if (erster) history.replaceState(o, ''); else history.pushState(o, '');
  // die Adresse kommt nach, sobald die Nummern da sind – nur, solange dieser Stand noch der aktuelle ist
  void adresseVon(o).then((a) => { if (gleich(history.state as Ort | null, o)) history.replaceState(o, '', a + location.hash); }, fehlerMelden);
}

/** Zurück/Vor: den Stand anwenden (ohne neuen Schritt). */
export function verlaufBeobachten(anwenden: (o: Ort) => void): () => void {
  const weiter = (e: PopStateEvent) => {
    const o = e.state as Ort | null;
    if (!o || typeof o.app !== 'string') return;
    wiederher = true; zuletzt = o;
    try { anwenden(o); } finally { setTimeout(() => { wiederher = false; }, 0); }
  };
  addEventListener('popstate', weiter);
  return () => removeEventListener('popstate', weiter);
}

/** Beim Laden: die Nummern der Adresse in Kennungen übersetzen (null: keine Adresse mit Stand). */
export async function adresseLesen(): Promise<Ort | null> {
  const q = new URLSearchParams(location.search), app = q.get('app');
  if (!app) return null;
  const nr = (t: string | null) => (t && /^[pe]-\d+$/.test(t) ? Number(t.slice(2)) : null);
  const aufloesen = async (n: number | null) => (n === null ? null : ruf<{ objekt: string; id: string } | null>(`/api/nummer/${n}`));
  const p = await aufloesen(nr(q.get('projekt'))), e = await aufloesen(nr(q.get('eintrag')));
  return { app, ansicht: q.get('ansicht') ?? '', projekt: p?.objekt === 'projekt' ? p.id : null, objekt: e?.objekt ?? null, id: e?.id ?? null };
}
