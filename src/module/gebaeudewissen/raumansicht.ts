// Ansicht „Nach Raum“ (Entscheidungen zum Entwurf „Bad“, 23.12.2026) – die reine Rechnung: was Boden, Wand und Decke eines Raums in einem
// Zustand gegenüber dem Zustand davor sind, und in welche Gruppe ein Treffer aus Baukasten oder Positionen gehört. Oberfläche und Tests.
import type { Werte } from '../../kern/modell';
import { technikArt } from '../gebaeudemodell/beipackzettel';
import { RAUMFLAECHEN, RAUMTEILE, type RaumTeile } from '../gebaeudemodell/raumbuch';
import { ERBT_VON, geltung, type Aussage, type Zustand } from './aussagen';

export const TEIL_TITEL: Record<string, string> = { boden: 'Boden', wand: 'Wände', wand_rest: 'Wände, übrige', decke: 'Decke' };
export type Im = 'bleibt' | 'neu' | 'entfällt';
export interface Flaeche { teil: string; titel: string; im: Im; aufbau: string; beleg: string | undefined }

/** Boden, Wand, Decke eines Raums im Zustand z gegenüber dem Zustand davor: bleibt, neu – und der bisherige Aufbau, der dafür entfällt. */
export function flaechenVon(aussagen: Aussage[], raum: string, z: Zustand): Flaeche[] {
  const vor = ERBT_VON[z], aus: Flaeche[] = [];
  for (const t of RAUMFLAECHEN) {
    const jetzt = geltung(aussagen, raum, t.teil, z).gilt, davor = vor ? geltung(aussagen, raum, t.teil, vor).gilt : null, titel = TEIL_TITEL[t.teil]!;
    // wie bei den Bauteilen (imZustand): Im Bestand ist da, was da ist – ohne Aussage zum Zustand davor ist nichts „neu“
    const bestand = z === 'ursprung' || z === 'bestand';
    if (jetzt) aus.push({ teil: t.teil, titel, im: davor ? (davor.wert === jetzt.wert ? 'bleibt' : 'neu') : bestand ? 'bleibt' : 'neu', aufbau: String(jetzt.wert), beleg: jetzt.beleg });
    if (davor && jetzt && davor.wert !== jetzt.wert) aus.push({ teil: t.teil, titel: `${titel}, bisher`, im: 'entfällt', aufbau: String(davor.wert), beleg: davor.beleg });
  }
  return aus;
}
/** Was für die Flächen eines Raums im Bestand heute und geplant gilt – der Eingang des Raumbuchs (raumbuchBauteile). `gesagt`: die Beziehungen
 *  „hat den Aufbau“ als Aussagen. Ein Teil, zu dem nichts gesagt ist, fehlt. */
export function raumTeile(gesagt: Aussage[], raum: string): RaumTeile {
  const teile: RaumTeile = {};
  for (const t of RAUMFLAECHEN) if (gesagt.some((a) => a.element === raum && a.eigenschaft === t.teil)) {
    const b = geltung(gesagt, raum, t.teil, 'bestand').gilt, n = geltung(gesagt, raum, t.teil, 'ziel').gilt;
    teile[t.teil] = { bestand: b ? String(b.wert) : null, ziel: n ? String(n.wert) : null, belege: { bestand: b?.beleg ?? null, ziel: n?.beleg ?? null } };
  }
  return teile;
}
export type Gruppe = 'boden' | 'wand' | 'decke' | 'stueck' | 'technik';
export const GRUPPE: Record<Gruppe, string> = { boden: 'Fläche mit Aufbau · Boden', wand: 'Fläche mit Aufbau · Wand', decke: 'Fläche mit Aufbau · Decke', stueck: 'Stückteil', technik: 'Technik am Raum' };
export interface Treffer { quelle: 'vorlage' | 'position'; werte: Werte; gruppe: Gruppe; code: string; name: string; einheit: string }
/** Die Gruppe eines Treffers aus seiner Kostengruppe (DIN 276) – bei Vorlagen 353 Boden, 345 Wand, 354 Decke; Technik, wo es dafür eine
 *  Bauteilart gibt (410–450); sonst Stückteil. */
export function gruppeVon(quelle: 'vorlage' | 'position', kg: string): Gruppe {
  if (quelle === 'vorlage') { const t = RAUMTEILE.find((x) => kg.startsWith(x.kg)); if (t) return t.teil; }
  return technikArt(kg) ? 'technik' : 'stueck';
}
