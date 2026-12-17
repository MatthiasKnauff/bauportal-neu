// Bemerkungen je Position und Bieter:in im Preisspiegel (Wunsch 17.12.2026, Mock „Preisspiegel – Bemerkungen je Position“):
// am Angebotspreis – Text, „kritisch“, „macht Angebot unbrauchbar“. Nummeriert fortlaufend nach der OZ, je Position in der Reihenfolge
// der Bieter:innen; dieselben Nummern stehen am Bildschirm an der Zelle und im Ausdruck als Fußnote.
import type { Werte } from '../../kern/modell';
import { nachOz } from './rechnung';

type E = { id: string; werte: Werte };
export interface Bemerkung { nr: number; angebot: string; position: string; oz: string; text: string; kritisch: boolean; unbrauchbar: boolean }

/** Hochgestellte Ziffern (¹ ² ³ …) für die Nummer an der Zelle. */
export const hoch = (n: number): string => [...String(n)].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)]).join('');

/** Hat der Angebotspreis eine Bemerkung (Text oder Haken)? */
export const hatBemerkung = (w: Werte | undefined): boolean => !!w && (!!String(w.bemerkung ?? '').trim() || w.kritisch === true || w.unbrauchbar === true);

/** Alle Bemerkungen in Fußnoten-Reihenfolge; angebote in der Reihenfolge der Spalten. */
export function bemerkungen(positionen: E[], angebote: E[], preise: E[]): Bemerkung[] {
  const je = new Map(preise.map((x) => [`${x.werte.angebot}:${x.werte.position}`, x.werte]));
  const l: Bemerkung[] = [];
  for (const q of nachOz(positionen)) for (const a of angebote) {
    const w = je.get(`${a.id}:${q.id}`); if (!hatBemerkung(w)) continue;
    l.push({ nr: l.length + 1, angebot: a.id, position: q.id, oz: String(q.werte.oz ?? ''), text: String(w!.bemerkung ?? '').trim(), kritisch: w!.kritisch === true, unbrauchbar: w!.unbrauchbar === true });
  }
  return l;
}

/** Text der Fußnote: „Firma, Pos. 01.0030: … – kritisch – macht das Angebot unbrauchbar“. */
export const fussnote = (b: Bemerkung, firma: string): string =>
  `${hoch(b.nr)} ${firma}, Pos. ${b.oz}: ${[b.text, b.kritisch ? 'kritisch' : '', b.unbrauchbar ? 'macht das Angebot unbrauchbar' : ''].filter(Boolean).join(' – ')}`;
