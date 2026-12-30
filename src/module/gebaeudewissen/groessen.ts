// Gebäudewissen – die Namen der gemessenen Größen, die Wand, Fenster, Dach und Decken gemeinsam haben, und die Fläche einer Decke daraus.
// Bindet keine Rechnung ein: So können die Teile (fenster.ts, dachbau.ts, unten.ts) sie nehmen, ohne den Rechenkern (wand.ts) zu kennen.
import type { Regel } from './netz';

/** Eine Wand oder ein Dach aus dem Plan: Die Nettofläche steht fest (`flaeche_m2`, aus den Bauteilen des Gebäudemodells) – dann fragt die
 *  Rechnung nicht nach Länge, Höhe, Hausmaßen oder Drempel. Die geschätzte Fläche steht als `flaeche_m2` der Stufe C daneben (überholt). */
export const FLAECHE = 'flaeche_m2';
/** Dachfläche mit Überstand, wenn der Plan ihn zeigt: So viel wird gedeckt – gedämmt wird nur, was über dem Haus liegt. */
export const GEDECKT = 'gedeckt_m2';
/** Eine Wand, deren Fläche mit Öffnungen feststeht (Fassade und Giebel aus dem 3D-Gebäudemodell des Landes) – was davon Fenster ist, bleibt geschätzt. */
export const BRUTTO = 'brutto_m2';
/** Der Rest eines Geschosses, von dem ein Plan nur einen Teil zeigt: was dessen Wände mit ihren Öffnungen schon ausmachen. */
export const IM_PLAN = 'im_plan_m2';

/** Der Name einer Größe, die es je Zielort gibt – ohne Ort die des übrigen Hauses. */
export const beiOrt = (name: string, ort?: string): string => (ort ? `${name}@${ort}` : name);

/** Die Fläche einer Decke oder des Bodens: wie sie belegt ist (`gemessen`: die Aussage `flaeche_m2`), sonst aus den Hausmaßen. */
export const flaecheRegel = (d: string, gemessen: boolean): Regel<unknown> => (gemessen ? { ziel: `${d}.flaeche`, aus: [`${d}.${FLAECHE}`], rechne: (v) => Number(v[`${d}.${FLAECHE}`]), text: 'Grundfläche des Hauses' }
  : { ziel: `${d}.flaeche`, aus: [`${d}.haus_laenge`, `${d}.haus_breite`], rechne: (v) => Number(v[`${d}.haus_laenge`]) * Number(v[`${d}.haus_breite`]), text: 'Hauslänge × Hausbreite' });
