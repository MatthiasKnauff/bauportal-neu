// Baustein „Eintippen zum Bestätigen“ (20.12.2026): vor einem folgenreichen Schritt (Vergabe aufheben trotz Rechnungen, LVs samt Kette
// löschen, geprüfte Rechnung im Lösch-Assistenten) tippt man ein Wort oder eine Zahl ein. Passt es (ohne Leerzeichen am Rand, ohne
// Groß/Klein), meldet der Baustein das dem Fenster – das Fenster gibt dann seinen Knopf frei. Vorher stand dieselbe Prüfung dreimal einzeln.
import { createEffect, createSignal, onCleanup } from 'solid-js';
import { FeldEingabe } from './feld';

export const passtGetippt = (getippt: string, soll: string): boolean => getippt.trim().toLowerCase() === soll.trim().toLowerCase();

export function Eintippen(p: { titel: string; soll: string; onPasst: (passt: boolean) => void }) {
  const [getippt, setGetippt] = createSignal('');
  createEffect(() => p.onPasst(passtGetippt(getippt(), p.soll)));   // auch, wenn sich das Soll ändert
  onCleanup(() => p.onPasst(false));   // ausgeblendet: nichts mehr bestätigt
  return <FeldEingabe sofort feld={{ name: 'bestaetigen', titel: p.titel, art: 'text' }} wert={getippt()}
    onWert={(w) => setGetippt(String(w ?? ''))} />;
}
