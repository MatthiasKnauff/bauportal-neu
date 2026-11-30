// Eigene Aufgaben und die zentrale Versandstelle (wie bisher „To-do“ mit Mail): Wer eine Aufgabe bekommt, erfährt es mit einer
// Mitteilung; ist sie fällig und nicht erledigt, wartet für alle, für die sie ist, eine Erinnerung am Tag der Fälligkeit.
// Reine Rechnung; der Server führt aus (server/erinnerung.ts).
import type { Werte } from '../../kern/modell';

const tag = (iso: unknown) => { const s = String(iso ?? ''); return /^\d{4}-\d\d-\d\d/.test(s) ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : ''; };
const titel = (e: Werte) => String(e.titel ?? '').trim().split('\n')[0]!.slice(0, 160) || 'Aufgabe';

/** Für wen die Aufgabe ist: die gewählten Personen, ohne Wahl wer sie angelegt hat. */
export const aufgabeFuer = (e: Werte): string[] => { const p = String(e.personen ?? '').split(',').filter(Boolean); return p.length ? p : e.von ? [String(e.von)] : []; };

/** Soll eine Erinnerung warten? null: keine (ohne Fälligkeit oder erledigt). */
export function aufgabeErinnerung(e: Werte, projekt: string): { betreff: string; text: string; faellig: string } | null {
  if (!e.faellig || e.erledigt === true) return null;
  return { faellig: String(e.faellig), betreff: `Aufgabe fällig: ${titel(e).slice(0, 80)}`,
    text: [`${projekt ? `${projekt} – ` : ''}${titel(e)}`, `Fällig am ${tag(e.faellig)}`, String(e.notiz ?? '').trim()].filter(Boolean).join('\n') };
}

/** Mitteilung an jemanden, der die Aufgabe gerade bekommen hat. */
export function aufgabeMitteilung(e: Werte, projekt: string, von: string): { betreff: string; text: string } {
  return { betreff: `Neue Aufgabe: ${titel(e).slice(0, 80)}`,
    text: [`${von ? `${von} hat dir eine Aufgabe gegeben` : 'Du hast eine Aufgabe bekommen'}${projekt ? ` (${projekt})` : ''}:`, titel(e),
      e.faellig ? `Fällig am ${tag(e.faellig)}` : '', String(e.notiz ?? '').trim(), 'Zu sehen im Bauportal unter Post & Vorgänge → Alles offen.'].filter(Boolean).join('\n') };
}
