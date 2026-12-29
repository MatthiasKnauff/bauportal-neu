// In die Zwischenablage kopieren – eine Stelle für alle „Kopieren“-Knöpfe (29.12.2026): sagt, dass es geklappt hat, und wenn der Browser es nicht
// erlaubt, zeigt der Hinweis den Text selbst zum Markieren. Vorher hatte jede Seite ihre eigene Fassung, fünf davon schwiegen, wenn es nicht ging.
import { hinweis } from '../unterbau/meldungen';

/** Kopiert den Text; true, wenn er in der Zwischenablage steht. */
export async function kopiere(text: string, meldung = 'Kopiert.'): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); } catch {
    hinweis(text.length > 300 ? 'Der Browser erlaubt das Kopieren nicht – bitte markieren und mit Strg+C kopieren.' : `Der Browser erlaubt das Kopieren nicht – hier zum Markieren: ${text}`, { art: 'fehler' }); return false;
  }
  hinweis(meldung); return true;
}
