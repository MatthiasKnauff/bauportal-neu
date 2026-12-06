// Fehlende Angaben der Bieter:innen (wie bisher, Rest der Bietertextergänzungen): fragt der Langtext nach einer Angabe (Fabrikat, Typ …)
// ohne Vorschlag des Büros und hat die Bieter:in zu einer bepreisten Position nichts angegeben, fehlt sie – vor der Vergabe nachfordern.
// Mit Vorschlag des Büros gilt der Vorschlag als angeboten (VHB 213 Nr. 8) und fehlt nichts. Reine Rechnung.
import { ergaenzungen } from '../../kern/textergaenzung';

export interface FehlendeAngabe { id: string; oz: string; fragen: string[] }

/** Je Position die Fragen ohne Vorschlag, auf die keine Angabe kam (nur bepreiste Positionen). */
export function fehlendeAngaben(pos: { id: string; oz: string; langtext: string }[], angaben: (id: string) => string | undefined, bepreist: (id: string) => boolean): FehlendeAngabe[] {
  const aus: FehlendeAngabe[] = [];
  for (const q of pos) {
    if (!bepreist(q.id) || String(angaben(q.id) ?? '').trim()) continue;
    const fragen = ergaenzungen(q.langtext).filter((e) => e.art === 'bieter' && !e.wert.trim()).map((e) => e.frage);
    if (fragen.length) aus.push({ id: q.id, oz: q.oz, fragen });
  }
  return aus;
}

/** Für die Liste (Fuß des Preisspiegels, Nachfordern): „01.0010 Fabrikat, Typ · 01.0020 Hersteller“ */
export const fehlendeText = (l: FehlendeAngabe[]): string => l.map((x) => `${x.oz} ${x.fragen.join(', ')}`).join(' · ');
