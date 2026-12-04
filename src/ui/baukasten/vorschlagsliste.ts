// Baustein „Vorschlagsliste“: ein Eingabefeld mit Vorschlägen darunter – offen beim Tippen, ↑↓ markieren, Enter nimmt den markierten, Escape
// schließt, ein Klick auf einen Vorschlag nimmt ihn, ohne dass das Feld den Fokus verliert (die Liste hält ihn – auch beim Rollbalken und bei
// Zwischenüberschriften), Verlassen des Felds schließt sofort. Stellschrauben: welche Einträge (in der Reihenfolge der Tasten) und was
// beim Nehmen geschieht; alles Weitere (Enter ohne Markierung, Escape bei geschlossener Liste …) behält das Feld selbst.
// Genutzt von Textvorschlägen (feld.tsx), Spaltenfiltern (tabelle.tsx) und dem Suchfeld mit Filtern (filterkaesten.tsx).
import { createSignal } from 'solid-js';

export function vorschlagsliste<T>(o: { eintraege: () => T[]; nehmen: (x: T) => void }) {
  const [offen, setOffen] = createSignal(false);
  const [markiert, setMarkiert] = createSignal(-1);
  const waehlen = (x: T | undefined) => { setOffen(false); setMarkiert(-1); if (x !== undefined) o.nehmen(x); };
  /** Tasten der Liste – true, wenn die Taste hier verbraucht wurde (sonst entscheidet das Feld). */
  const taste = (e: KeyboardEvent): boolean => {
    const l = offen() ? o.eintraege() : [];
    if (e.key === 'ArrowDown' && l.length && markiert() < l.length - 1) setMarkiert(markiert() + 1);
    else if (e.key === 'ArrowUp' && l.length && markiert() >= 0) setMarkiert(markiert() - 1);
    else if (e.key === 'Enter' && markiert() >= 0 && l[markiert()] !== undefined) waehlen(l[markiert()]);
    else if (e.key === 'Escape' && l.length) { setOffen(false); e.stopPropagation(); }
    else return false;
    e.preventDefault();
    return true;
  };
  return {
    offen, setOffen, markiert, taste, waehlen,
    /** am Feld: öffnen beim Betreten und Tippen, schließen beim Verlassen */
    oeffnen: () => setOffen(true), schliessen: () => setOffen(false), getippt: () => { setOffen(true); setMarkiert(-1); },
    /** an der Liste: hält den Fokus im Feld */
    kasten: { role: 'listbox' as const, onMouseDown: (e: MouseEvent) => e.preventDefault() },
    /** an jedem Vorschlag (i: Stelle in eintraege) */
    eintrag: (i: number) => ({ role: 'option' as const, 'aria-selected': markiert() === i, class: markiert() === i ? 'markiert' : undefined,
      onMouseDown: (e: MouseEvent) => { e.preventDefault(); waehlen(o.eintraege()[i]); } }),
  };
}
