// To-do-Listen einlesen (Wunsch 18.12.2026): aus Word, Excel oder Text – die Überschrift bzw. Spalte „Projekt“ ordnet das Projekt zu,
// an der Projektnummer am Anfang („A480 Knauf“, „A450.22 Auf dem Holte“), sonst am Namen. Rein, im Browser und in Tests gleich.
import type { Werte } from '../../kern/modell';

export interface ProjektKurz { id: string; nummer: string; name: string }
const zeichen = /[\p{L}\p{N}]/u;

/** Das Projekt zu einem Text: die längste Projektnummer, mit der der Text beginnt (danach kein weiteres Zeichen der Nummer), sonst ein
 *  Projektname (ab 4 Zeichen), der im Text steht. */
export function projektZuText(text: string, projekte: ProjektKurz[]): string | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const nr = projekte.filter((p) => { const n = p.nummer.trim().toLowerCase(); return n && t.startsWith(n) && !zeichen.test(t.charAt(n.length)) && t.charAt(n.length) !== '.'; })
    .sort((a, b) => b.nummer.length - a.nummer.length)[0];
  if (nr) return nr.id;
  return projekte.find((p) => p.name.trim().length >= 4 && t.includes(p.name.trim().toLowerCase()))?.id ?? null;
}

/** Eine eingelesene Zeile → Werte der To-do: Projekt aus dem Text der Gruppe; ohne passendes Projekt steht die Gruppe in der Notiz. */
export function todoAusZeile(w: Werte, projekte: ProjektKurz[], vorgabe: string | null): Werte {
  const { projekt_text: gruppe, ...rest } = w, text = String(gruppe ?? '').trim();
  const projekt = (text ? projektZuText(text, projekte) : null) ?? vorgabe;
  const notiz = [text && !projektZuText(text, projekte) ? text : '', String(rest.notiz ?? '')].filter(Boolean).join('\n');
  return { ...rest, projekt, notiz: notiz || null };
}
