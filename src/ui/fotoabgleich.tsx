// Rückfrage beim Hochladen von Fotos ins Bautagebuch (Wunsch 10.12.2026): Passen Datum, Uhrzeit oder Ort der Fotos (EXIF) nicht zum
// Bericht, fragt ein kleines Fenster, ob Datum und Uhrzeit der Fotos übernommen werden – der Ort wird genannt (mehr als 300 m von der
// Baustelle). Ein Fenster für alle Wege, auf denen Fotos in einen Bericht kommen; es hängt einmal in der App (App.tsx).
import { zahlBis } from '../kern/werttext';
import { Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { exifLesen, zeitWeicht, type FotoDaten } from '../kern/exif';
import { utm32 } from '../kern/kataster';
import { datumText } from '../kern/datum';
import { Dialog } from './baukasten/dialog';
import { ausfuehren, sicht } from './unterbau/abgleich';
import { ruf } from './unterbau/api';

const ENTFERNT = 300;   // m – weiter weg gilt als anderer Ort
const EINE_STUNDE = 60; // min – mehr Abstand zur Uhrzeit des Berichts gilt als andere Zeit

interface Frage { text: string[]; zeit?: { datum: string; uhrzeit: string }; fertig: (weiter: boolean) => void; bericht: string }
const [frage, setFrage] = createSignal<Frage | null>(null);
const orte = new Map<string, Promise<{ e: number; n: number } | null>>();
/** Lage der Baustelle; eine Störung des Kartendienstes wird nicht gemerkt – die nächsten Fotos fragen neu */
const baustelle = (projekt: string) => {
  if (!orte.has(projekt)) orte.set(projekt, ruf<{ e: number; n: number }>('/api/grundstueck/ort', { projekt }).catch(() => { orte.delete(projekt); return null; }));
  return orte.get(projekt)!;
};
const viertelstunde = (hm: string) => { const [h, m] = hm.split(':').map(Number); const t = Math.round(((h ?? 0) * 60 + (m ?? 0)) / 15) * 15; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

/** Vor dem Hochladen: true = hochladen (unverändert oder nach Übernahme), false = abgebrochen. */
export async function fotosAbgleichen(bericht: Zeile, dateien: File[]): Promise<boolean> {
  const daten: FotoDaten[] = await Promise.all(dateien.map(async (d) => { try { return exifLesen(await d.slice(0, 256 * 1024).arrayBuffer()); } catch { return {}; } }));
  const w = sicht.tagesbericht?.[bericht.id]?.werte ?? bericht.werte, datum = String(w.datum ?? ''), uhrzeit = String(w.uhrzeit ?? '');
  const zeiten = daten.map((x) => x.zeit).filter((x): x is string => !!x).sort(), erste = zeiten[0];
  const text: string[] = [];
  let zeit: Frage['zeit'];
  if (erste) {
    const a = zeitWeicht(erste, datum, uhrzeit, EINE_STUNDE);
    if (a.datum || a.uhrzeit) {
      zeit = { datum: erste.slice(0, 10), uhrzeit: viertelstunde(erste.slice(11, 16)) };
      text.push(`Aufgenommen am ${datumText(zeit.datum)} um ${erste.slice(11, 16)} Uhr – der Bericht steht auf ${datumText(datum)}${uhrzeit ? `, ${uhrzeit} Uhr` : ''}.`);
    }
  }
  const mitOrt = daten.filter((x) => x.lat != null && x.lon != null);
  const projekt = String(w.projekt ?? '');
  if (mitOrt.length && projekt) {
    const b = await baustelle(projekt);
    if (b) {
      const weit = Math.max(...mitOrt.map((x) => { const p = utm32(x.lat!, x.lon!); return Math.hypot(p.e - b.e, p.n - b.n); }));
      if (weit > ENTFERNT) text.push(`Aufgenommen etwa ${weit >= 1000 ? `${zahlBis(weit / 1000, 1)} km` : `${Math.round(weit)} m`} von der Baustelle „${String(sicht.projekt?.[projekt]?.werte.name ?? '')}“ entfernt – gehören die Fotos zu diesem Bericht?`);
    }
  }
  if (!text.length) return true;
  return new Promise<boolean>((fertig) => setFrage({ text, zeit, fertig, bericht: bericht.id }));
}

export function FotoAbgleichFenster(): JSX.Element {
  const zu = (weiter: boolean, uebernehmen = false) => {
    const f = frage(); if (!f) return;
    if (uebernehmen && f.zeit) ausfuehren({ objekt: 'tagesbericht', art: 'aendern', objektId: f.bericht, werte: { datum: f.zeit.datum, uhrzeit: f.zeit.uhrzeit } }, 'Datum und Uhrzeit der Fotos übernommen');
    setFrage(null); f.fertig(weiter);
  };
  return <Show when={frage()}>{(f) => <Dialog titel="Fotos passen nicht zum Bericht" breite={560} onAbbrechen={() => zu(false)} knoepfe={<>
    <button type="button" class="knopf" onClick={() => zu(false)}>Abbrechen</button>
    <span class="knopf-paar"><button type="button" class="knopf" classList={{ haupt: !f().zeit }} onClick={() => zu(true)}>{f().zeit ? 'Bericht so lassen' : 'Trotzdem ablegen'}</button>
      <Show when={f().zeit}><button type="button" class="knopf haupt" onClick={() => zu(true, true)}>Datum und Uhrzeit der Fotos übernehmen</button></Show></span></>}>
    {f().text.map((t) => <p>{t}</p>)}
  </Dialog>}</Show>;
}
