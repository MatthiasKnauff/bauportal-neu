// Geführte Zeilen des Gebäudemodells: Was aus anderen Daten folgt, schreibt nur das Programm – erkennbar an der Kennung. Wer eine Zeile von Hand
// ändern, als Plan lesen oder als Wert von früher übernehmen will, fragt hier.
import { RAUMBUCH } from '../gebaeudemodell/raumbuch';

/** … aus den Angaben zum Gebäude (generator.ts) */
export const GW = 'gw:';
/** … aus einem Bauteil, das abgebrochen wird: sein Rückbau (abbruch.ts) */
export const ABBRUCH = 'abbruch:';
export const istGefuehrt = (kennung: unknown): boolean => { const k = String(kennung ?? ''); return k.startsWith(GW) || k.startsWith(RAUMBUCH) || k.startsWith(ABBRUCH); };

/** Folgt etwas dem Gebäudemodell (LV vor dem Versand, Terminplan)? Leer (ab Werk): von selbst. */
export const FOLGT_MODELL = [{ wert: 'selbst', titel: 'von selbst' }, { wert: 'knopf', titel: 'auf Knopfdruck' }];
/** Herkunft der Felder, die der Generator aus den Angaben zum Gebäude schreibt. */
export const GENERATOR = 'gebaeudewissen';
type Marken = { herkunft?: Record<string, string>; beleg?: Record<string, string> };
/** Ist der Wert nur geschätzt oder angenommen – vom Programm geschrieben, ohne einen Beleg der Stufe A oder B? Wo nur belegte Maße zählen (Berechnungen zum
 *  Bauantrag), bleibt er weg. `stufe`: die Stufe eines Belegs. */
export const nurGeschaetzt = (z: Marken, feld: string, stufe: (beleg: string) => unknown): boolean => [GENERATOR, 'geschaetzt'].includes(z.herkunft?.[feld] ?? '') && !['A', 'B'].includes(String(stufe(z.beleg?.[feld] ?? '') ?? ''));
/** So heißt im Namen eines geführten Aufbaus, was niemand gesagt hat und wofür es keine Quelle gibt. */
export const ANGENOMMEN = '(angenommen)';
/** Ein Maß, das das Programm nach eigenen Richtwerten geschätzt hat: Es hat keine Quelle, also auch keinen Beleg – das ist Stufe D (Entscheidung von Matthias,
 *  24.12.2026). Angezeigt wird sie an Flächen und Höhen, gespeichert ist sie nicht (Punkt 45). */
export const ohneQuelle = (z: Marken & { werte: Record<string, unknown> }, feld: string): boolean => z.herkunft?.[feld] === GENERATOR && !z.beleg?.[feld] && z.werte[feld] != null && z.werte[feld] !== ''
  && (['flaeche', 'hoehe'].includes(feld) || (feld === 'menge' && z.werte.einheit === 'm2'));
