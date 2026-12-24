// Geführte Zeilen des Gebäudemodells: Was aus anderen Daten folgt, schreibt nur das Programm – erkennbar an der Kennung. Wer eine Zeile von Hand
// ändern, als Plan lesen oder als Wert von früher übernehmen will, fragt hier.
import { RAUMBUCH } from '../gebaeudemodell/raumbuch';

/** … aus den Angaben zum Gebäude (generator.ts) */
export const GW = 'gw:';
/** … aus einem Bauteil, das abgebrochen wird: sein Rückbau (abbruch.ts) */
export const ABBRUCH = 'abbruch:';
export const istGefuehrt = (kennung: unknown): boolean => { const k = String(kennung ?? ''); return k.startsWith(GW) || k.startsWith(RAUMBUCH) || k.startsWith(ABBRUCH); };
