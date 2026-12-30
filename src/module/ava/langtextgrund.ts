// Langtext aus den Schichten des Gebäudemodells (Plan zur KI-Schicht, Schritt 4: „Langtexte entstehen aus den Schichten des Gebäudemodells statt nur aus dem
// Kurztext“): was das Modell zu einer Position weiß – je Aufbau die Schichten in ihrer Reihenfolge, welche davon diese Position ist, was schon da ist und
// bleibt. Das geht als Grundlage mit an die KI. Namen von Bauteilen und Räumen stehen nicht darin. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import { zahlBis } from '../../kern/werttext';
import { BAUTEILARTEN } from '../gebaeudemodell/beipackzettel';
import { teileLesen } from '../gebaeudemodell/baukasten';
import { schichtText } from './modellplan';

type E = { id: string; werte: Werte };
/** So viele verschiedene Aufbauten stehen da – mehr sagen über eine Leistung nichts Neues. */
const AUFBAUTEN = 4;
/** `posten`: die Bauteile und Leistungen, aus denen die Menge kommt. `position`: Nummer der Positionsdatenbank und Kurztext. Leer, wenn das Modell keine Schichten kennt. */
export function schichtenGrundlage(posten: E[], aufbauten: Record<string, E | undefined>, schichten: E[], position: { katalog: string; kurztext: string }): string {
  const je = new Map<string, E[]>(); for (const b of posten) { const a = String(b.werte.aufbau ?? ''); if (aufbauten[a]) (je.get(a) ?? je.set(a, []).get(a)!).push(b); }
  const bloecke = [...je].flatMap(([id, bts]) => {
    const S = schichten.filter((s) => s.werte.aufbau === id).sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0)); if (!S.length) return [];
    // eine Leistung nennt ihre Positionen selbst: Eine Schicht ohne Position ist da und bleibt
    const bleibt = bts.every((b) => b.werte.nur_positionen === true), arten = [...new Set(bts.map((b) => BAUTEILARTEN.find((a) => a.wert === b.werte.art)?.titel).filter((x) => x && x !== 'Sonstiges'))];
    return [[`Aufbau „${String(aufbauten[id]!.werte.name ?? '')}“${arten.length ? ` (${arten.join(', ')})` : ''}:`,
      ...S.map((s, i) => { const teile = teileLesen(s.werte.teile), hier = teile.length ? teile.some(([code]) => code === position.katalog) : !position.katalog && schichtText(s) === position.kurztext, lambda = Number(s.werte.lambda);
        return `${i + 1}. ${schichtText(s)}${lambda > 0 ? `, λ ${zahlBis(lambda, 3)} W/(m·K)` : ''}${hier ? ' ← gehört zu dieser Position' : bleibt && !teile.length ? ' (vorhanden, bleibt)' : ''}`; })].join('\n')];
  });
  // Wände und Dächer stehen von außen nach innen, Flächen eines Raums aus dem Baukasten enden an der Raumseite: Die Richtung sagt deshalb der Aufbau selbst nicht
  return bloecke.length ? ['Aus dem Gebäudemodell (Schichten der Reihe nach, an Wänden und Dächern meist von außen nach innen, an Fußböden meist von unten nach oben):', ...bloecke.slice(0, AUFBAUTEN), ...(bloecke.length > AUFBAUTEN ? [`und ${bloecke.length - AUFBAUTEN} weitere Aufbauten`] : [])].join('\n') : '';
}
