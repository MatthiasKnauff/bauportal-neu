// Fehlende Angaben der Bieter:innen (wie bisher, Rest der Bietertextergänzungen): fragt der Langtext nach einer Angabe (Fabrikat, Typ …)
// ohne Vorschlag des Büros und hat die Bieter:in zu einer bepreisten Position nichts angegeben, fehlt sie – vor der Vergabe nachfordern.
// Freiwillige Felder ([[Bieter?: …]], 08.12.2026) fehlen nie.
// Mit Vorschlag des Büros gilt der Vorschlag als angeboten (VHB 213 Nr. 8) und fehlt nichts. Reine Rechnung.
import { ergaenzungen } from '../../kern/textergaenzung';

export interface FehlendeAngabe { id: string; oz: string; fragen: string[] }

/** Je Position die Fragen ohne Vorschlag, auf die keine Angabe kam (nur bepreiste Positionen). */
export function fehlendeAngaben(pos: { id: string; oz: string; langtext: string }[], angaben: (id: string) => string | undefined, bepreist: (id: string) => boolean): FehlendeAngabe[] {
  const aus: FehlendeAngabe[] = [];
  for (const q of pos) {
    if (!bepreist(q.id) || String(angaben(q.id) ?? '').trim()) continue;
    const fragen = ergaenzungen(q.langtext).filter((e) => e.pflicht).map((e) => e.frage);
    if (fragen.length) aus.push({ id: q.id, oz: q.oz, fragen });
  }
  return aus;
}

/** Für die Liste (Fuß des Preisspiegels, Nachfordern): „01.0010 Fabrikat, Typ · 01.0020 Hersteller“ */
export const fehlendeText = (l: FehlendeAngabe[]): string => l.map((x) => `${x.oz} ${x.fragen.join(', ')}`).join(' · ');

/** Die Antworten der Bieter:in je Bietertextergänzung des Langtexts (in ihrer Reihenfolge) aus „Frage: Antwort; …“ (so liest der X84-Import
 *  sie, „Angeboten“ unter der Frage davor) – für den Auftrag (X86): die beauftragte Firma steht mit ihren Angaben darin. */
export function antwortenAus(langtext: string, angaben: string | undefined): string[] {
  const a = new Map<string, string>();
  for (const teil of String(angaben ?? '').split(/;\s*/)) { const i = teil.indexOf(':'); if (i > 0) a.set(teil.slice(0, i).trim().toLowerCase(), teil.slice(i + 1).trim()); }
  return ergaenzungen(langtext).filter((e) => e.art === 'bieter').map((e) => a.get(e.frage.trim().toLowerCase()) ?? '');
}
