// Geführte Zeilen des Gebäudemodells: Was aus anderen Daten folgt, schreibt nur das Programm – erkennbar an der Kennung. Wer eine Zeile von Hand
// ändern, als Plan lesen oder als Wert von früher übernehmen will, fragt hier.
import { RAUMBUCH } from '../gebaeudemodell/raumbuch';
import { schwaechster, type Stufe } from './aussagen';

/** … aus den Angaben zum Gebäude (generator.ts) */
export const GW = 'gw:';
/** … aus einem Bauteil, das abgebrochen wird: sein Rückbau (abbruch.ts) */
export const ABBRUCH = 'abbruch:';
/** … aus einem Bauteil, das bleibt und sich ändert: seine Leistungen (bauteilwechsel.ts) */
export const WECHSEL = 'bauteil:';
const GEFUEHRT = [GW, RAUMBUCH, ABBRUCH, WECHSEL];
export const istGefuehrt = (kennung: unknown): boolean => { const k = String(kennung ?? ''); return GEFUEHRT.some((x) => k.startsWith(x)); };
/** Stellschraube `festWenn` für die errechneten Felder: an einer geführten Zeile nicht einzugeben. */
export const FEST_GEFUEHRT = { feld: 'kennung', beginnt: GEFUEHRT, karteSagt: true };

/** Der geplante Aufbau einer Wand, die im Plan ihre eigenen Schichten hat, heißt wie der für das ganze Haus und nennt dahinter den Aufbau, an den er kommt:
 *  Verschieden ist die Wand dahinter, die Arbeit ist dieselbe – im LV stehen solche Aufbauten zusammen. */
export const anAufbau = (kennung: string, aufbau: string) => `${kennung}>${aufbau}`;
export const arbeitVon = (kennung: unknown): string | null => { const k = String(kennung ?? ''); return k.startsWith(GW) ? k.split('>')[0]! : null; };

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
/** Ein Maß oder eine Anzahl, die das Programm nach eigenen Richtwerten geschätzt hat (auch „eine Innentür je Raum“, Meter Dachrinne): ohne Quelle, also ohne Beleg –
 *  das ist Stufe D (Entscheidung von Matthias, 24.12.2026). Angezeigt wird sie an Mengen, Flächen und Höhen, gespeichert ist sie nicht (Punkt 45). */
export const ohneQuelle = (z: Marken & { werte: Record<string, unknown> }, feld: string): boolean => z.herkunft?.[feld] === GENERATOR && !z.beleg?.[feld] && z.werte[feld] != null && z.werte[feld] !== ''
  && ['flaeche', 'hoehe', 'menge'].includes(feld);
/** Die Belegstufe eines Werts am Gebäudemodell: die seines Belegs, D bei eigenen Richtwerten ohne Quelle, null: nichts dazu gesagt. `stufe`: die eines Belegs. */
export const belegstufe = (z: Marken & { werte: Record<string, unknown> }, feld: string, stufe: (beleg: string) => unknown): string | null => { const id = z.beleg?.[feld]; return (id ? String(stufe(id) ?? '') : ohneQuelle(z, feld) ? 'D' : '') || null; };
/** Die schwächste von mehreren Stufen – null, wenn einem Eingang die Stufe fehlt (wie `schwaechster`). */
export const schwaechsteStufe = (stufen: (string | null | undefined)[]): string | null => schwaechster(stufen, (s) => s as Stufe);
