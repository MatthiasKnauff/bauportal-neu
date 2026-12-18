// Baustein „Zahl aufnehmen“ (18.12.2026, wie bisher im Aufmaß): Eingabefelder mit data-rechenweg nehmen eine angetippte Zahl auf –
// z. B. aus der Rechnung der Firma im Dokument. Das Feld behält den Fokus, die Zahl kommt mit „ + “ hinten an.
import { createSignal } from 'solid-js';

const [ziel, setZiel] = createSignal<HTMLInputElement | HTMLTextAreaElement | null>(null);
const passt = (e: EventTarget | null): e is HTMLInputElement | HTMLTextAreaElement => e instanceof HTMLElement && e.matches('input[data-rechenweg], textarea[data-rechenweg]');
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (e) => setZiel(passt(e.target) ? e.target : null));
  document.addEventListener('focusout', (e) => { if (e.target === ziel()) setZiel(null); });
}
/** Das Feld, das gerade eine Zahl aufnehmen kann (oder null). */
export const zahlZiel = ziel;
/** Die Zahl ins Feld: hinten mit „ + “ angehängt, wie getippt (Komma). */
export function zahlAufnehmen(w: number): void {
  const el = ziel(); if (!el) return;
  const t = String(Math.round(w * 10000) / 10000).replace('.', ',');
  el.value = el.value.trim() ? `${el.value.trim()} + ${t}` : t;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.setSelectionRange(el.value.length, el.value.length);
}
