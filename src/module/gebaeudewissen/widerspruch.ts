// Gebäudewissen – wo sich belegte Aussagen am Gebäude widersprechen (Konzept, Ebene 2: „Das System darf nicht einfach Werte speichern. Es muss speichern, warum
// ein Wert angenommen wurde“; Plan zur KI-Schicht, Schritt 3: „nennt fehlende Angaben und Widersprüche“). Gerechnet, nicht von der KI: Es ist dieselbe
// Geltung, nach der das Haus gerechnet wird. Die jüngere gilt, bis jemand eine herausnimmt oder besser belegt. Reine Rechnung.
import { ZUSTAENDE, aussagenAusZeilen, geltung, type Aussage, type BelegDaten, type Zustand } from './aussagen';
import { eigeneZeilen } from './haus';

export interface Widerspruch { eigenschaft: string; zustand: Zustand; /** die geltende vorn */ aussagen: Aussage[] }
/** `zeilen`: die Aussagen am Gebäude ohne Träger. Was nur schwächer belegt ist, ist überholt, kein Widerspruch. */
export function widersprueche(zeilen: { id: string; werte: Record<string, unknown>; seq?: number }[], belege: Map<string, BelegDaten>): Widerspruch[] {
  const alle = aussagenAusZeilen(eigeneZeilen(zeilen as Parameters<typeof eigeneZeilen>[0], belege), belege), aus: Widerspruch[] = [];
  for (const zustand of Object.keys(ZUSTAENDE) as Zustand[]) for (const eigenschaft of new Set(alle.filter((a) => a.zustand === zustand).map((a) => a.eigenschaft))) {
    const hier = alle.find((a) => a.eigenschaft === eigenschaft && a.zustand === zustand)!, g = geltung(alle, hier.element, eigenschaft, zustand);
    if (g.gilt && g.widerspruch.length > 1) aus.push({ eigenschaft, zustand, aussagen: [g.gilt, ...g.widerspruch.filter((a) => a !== g.gilt)] });
  }
  return aus;
}
