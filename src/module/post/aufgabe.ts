// Eigene Aufgaben und die zentrale Versandstelle (wie bisher „To-do“ mit Mail): Wer eine Aufgabe bekommt, erfährt es mit einer
// Mitteilung; ist sie fällig und nicht erledigt, wartet für alle, für die sie ist, eine Erinnerung am Tag der Fälligkeit.
// Reine Rechnung; der Server führt aus (server/erinnerung.ts).
import { personenVon, personenTeile } from '../../kern/personen';
import type { Werte } from '../../kern/modell';
import { datumText as tag } from '../../kern/datum';

const titel = (e: Werte) => String(e.titel ?? '').trim().split('\n')[0]!.slice(0, 160) || 'Aufgabe';

/** Für wen die Aufgabe ist: die gewählten Personen, ohne Wahl wer sie angelegt hat. */
// nur „sieht es“ (s:…) heißt: niemand ausdrücklich zuständig – dann wer es angelegt hat (18.12.2026)
export const aufgabeFuer = (e: Werte, team?: (id: string) => Werte | undefined): string[] => { const p = personenVon(e.personen, team), t = personenTeile(e.personen); return t.personen.length || t.teams.length ? p : e.von ? [String(e.von)] : []; };

/** Wann die Erinnerung an eine Aufgabe kommt (wie bisher: keine, am Tag, 1 oder 2 Tage, 1 Woche vorher) – leer heißt am Fälligkeitstag. */
export const ERINNERUNG_VORLAUF: { wert: string; titel: string; tage: number | null }[] = [
  { wert: 'tag', titel: 'am Fälligkeitstag', tage: 0 }, { wert: '1t', titel: '1 Tag vorher', tage: 1 }, { wert: '2t', titel: '2 Tage vorher', tage: 2 },
  { wert: '1w', titel: '1 Woche vorher', tage: 7 }, { wert: 'keine', titel: 'keine', tage: null }];

/** Soll eine Erinnerung warten? null: keine (ohne Fälligkeit, erledigt oder zurück bei den Vorschlägen – dort steht der Vorschlag selbst). */
export function aufgabeErinnerung(e: Werte, projekt: string): { betreff: string; text: string; faellig: string } | null {
  if (!e.faellig || e.erledigt === true || e.zurueckgelegt === true) return null;
  const vorlauf = ERINNERUNG_VORLAUF.find((x) => x.wert === (e.erinnerung || 'tag'))?.tage ?? 0;
  if (e.erinnerung === 'keine') return null;
  const d = new Date(`${String(e.faellig)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - vorlauf);
  return { faellig: d.toISOString().slice(0, 10), betreff: `Aufgabe fällig: ${titel(e).slice(0, 80)}`,
    text: [`${projekt ? `${projekt} – ` : ''}${titel(e)}`, `Fällig am ${tag(e.faellig)}`, String(e.notiz ?? '').trim()].filter(Boolean).join('\n') };
}

/** Mitteilung an jemanden, der die Aufgabe gerade bekommen hat. */
export function aufgabeMitteilung(e: Werte, projekt: string, von: string): { betreff: string; text: string } {
  return { betreff: `Neue Aufgabe: ${titel(e).slice(0, 80)}`,
    text: [`${von ? `${von} hat dir eine Aufgabe gegeben` : 'Du hast eine Aufgabe bekommen'}${projekt ? ` (${projekt})` : ''}:`, titel(e),
      e.faellig ? `Fällig am ${tag(e.faellig)}` : '', String(e.notiz ?? '').trim(), 'Zu sehen im Bauportal unter Post & Vorgänge → Alles offen.'].filter(Boolean).join('\n') };
}
