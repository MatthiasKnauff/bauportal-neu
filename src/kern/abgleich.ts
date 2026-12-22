// Geführte Zeilen nachführen. Was aus anderen Daten folgt (Bauteile aus dem Raumbuch, Bauteile und Aufbauten aus dem Gebäudewissen), steht
// als Zeilen mit einer Kennung da. Der Abgleich sagt, was sich ändern muss, damit dort steht, was stehen soll – reine Rechnung; die Befehle
// daraus schreibt der Server (Herkunft je Feld).
import type { Werte } from './modell';

export interface SollZeile { kennung: string; werte: Werte }
/** Eine vorhandene Zeile. `gefuehrt`: Steht das Feld noch so da, wie das Programm es geschrieben hat? Ohne: Alles wird geführt. */
export interface Vorhanden { id: string; werte: Werte; gefuehrt?: (feld: string) => boolean }

/** Was sich ändern muss – nach Kennung: anlegen, was fehlt; ändern, was abweicht (nur die abweichenden Felder, und nur geführte: Was jemand
 *  von Hand geändert hat, bleibt); löschen, was es nicht mehr geben soll (die Handänderung schützt einen Wert, nicht das Dasein der Zeile).
 *  `ids`: Kennung → Zeile, soweit schon da. */
export function abgleich<S extends SollZeile>(soll: S[], vorhanden: Vorhanden[]): { anlegen: S[]; aendern: { id: string; werte: Werte }[]; loeschen: string[]; ids: Map<string, string> } {
  const da = new Map(vorhanden.map((z) => [String(z.werte.kennung ?? ''), z])), ids = new Map<string, string>();
  const gleich = (a: unknown, b: unknown) => (typeof b === 'number' ? Number(a) === b : (a ?? '') === (b ?? ''));
  const anlegen: S[] = [], aendern: { id: string; werte: Werte }[] = [];
  for (const s of soll) {
    const z = da.get(s.kennung);
    da.delete(s.kennung);
    if (!z) { anlegen.push(s); continue; }
    ids.set(s.kennung, z.id);
    const w = Object.fromEntries(Object.entries(s.werte).filter(([feld, wert]) => !gleich(z.werte[feld], wert) && (!z.gefuehrt || z.gefuehrt(feld))));
    if (Object.keys(w).length) aendern.push({ id: z.id, werte: w });
  }
  return { anlegen, aendern, loeschen: [...da.values()].map((z) => z.id), ids };
}
