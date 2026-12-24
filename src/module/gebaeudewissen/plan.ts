// Maße aus dem Plan für das Rechenmodell des Gebäudewissens (Konzept, Ebene 1: „Wenn ein Grundriss vorhanden ist, soll dieser die zuvor
// geschätzte Geometrie ersetzen oder präzisieren“; Forschungsdokument: „Sobald Außenmaße bekannt sind, ist die erzeugte Geometrie der
// statistischen Formel vorzuziehen; die Formel bleibt … als Gegenprobe“). Die Außenwände und Fenster, die als Bauteile im Gebäudemodell
// stehen – aus einem Plan, vom Aufmaß, von Hand –, sind die Wände des Hauses: Ein Bauteil gibt es einmal. Der Generator stellt keine
// geschätzte Wand daneben, sondern rechnet mit ihnen. Reine Rechnung: läuft in der Ansicht und auf dem Server gleich.
import type { Werte } from '../../kern/modell';
import { RAUMBUCH } from '../gebaeudemodell/raumbuch';
import { GW } from './generator';
import type { BelegDaten, Stufe } from './aussagen';

/** Kennung der Zeilen, die der bisherige Assistent geschätzt hat – sie sind selbst Schätzung und zählen nicht als Plan. */
const ASSISTENT = 'assistent:';
export interface PlanWand { id: string; name: string; /** Fläche netto in m² (ohne Öffnungen) */ flaeche: number; beleg: string | null }
/** Was der Plan zu einer Ebene (0 = Erdgeschoss) sagt. `fenster`: Fläche der Fenster in m² – null, wenn sie sich aus dem Plan nicht ergibt. */
export interface PlanEbene { ebene: number; waende: PlanWand[]; aussenwand: number; fenster: number | null; fensterBeleg: string | null }
export type Planmasse = Map<number, PlanEbene>;
export interface PlanZeile { id: string; werte: Werte; /** Beleg je Feld (Zeile.beleg) */ beleg?: Record<string, string> }

const zahl = (w: unknown): number | null => (typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : null);
/** Die Belege, die das ganze Gebäude zeigen – mit den älteren Ständen derselben Datei: Was der neue Stand unverändert lässt, steht am alten
 *  Beleg (Punkt 48); was die Datei zeigt, sagt ihr neuester Stand. */
export function zeigtGanzes(belege: Map<string, BelegDaten>): Set<string> {
  const abgeloest = new Set([...belege.values()].flatMap((b) => b.loestAb ?? [])), aus = new Set<string>();
  for (const [id, b] of belege) if (!abgeloest.has(id) && b.umfang === 'ganz') for (const x of [id, ...(b.loestAb ?? [])]) aus.add(x);
  return aus;
}
/** Eine Außenwand des Bestands, die als Bauteil dasteht: nicht vom Programm geführt, nicht vom Assistenten geschätzt. */
export const istPlanteil = (w: Werte): boolean => { const k = String(w.kennung ?? ''); return !k.startsWith(GW) && !k.startsWith(RAUMBUCH) && !k.startsWith(ASSISTENT) && !!w.zustand; };   // Bestand oder Abbruch: beides gibt es heute
/** Die Außenwände und Fenster des Bestands je Ebene – aus den Bauteilen einer Version, die nicht das Programm führt und nicht geschätzt sind.
 *  Eine Ebene zählt nur, wenn ihre Außenwände vollständig sind: Eine Quelle, die das ganze Gebäude zeigt (`ganze`), hat dort Wände – die Wände
 *  einer einzelnen Wohnung oder eine von Hand eingetragene Wand sind nicht alle Wände des Geschosses – und zu jeder steht eine Fläche da. */
export function planmasse(bauteile: PlanZeile[], geschosse: { id: string; werte: Werte }[], ganze: Set<string>): Planmasse {
  const ebeneVon = new Map(geschosse.map((g) => [g.id, Number(g.werte.ebene)])), aus: Planmasse = new Map(), unvollstaendig = new Set<number>(), vollstaendig = new Set<number>();
  const eigen = bauteile.filter((b) => istPlanteil(b.werte));
  const ebene = (b: PlanZeile) => { const e = ebeneVon.get(String(b.werte.geschoss ?? '')); return e != null && Number.isFinite(e) && e >= 0 ? e : null; };
  const eintrag = (e: number) => aus.get(e) ?? aus.set(e, { ebene: e, waende: [], aussenwand: 0, fenster: null, fensterBeleg: null }).get(e)!;
  for (const b of eigen.filter((x) => x.werte.art === 'aussenwand')) {
    const e = ebene(b); if (e == null) continue;
    const einheit = String(b.werte.einheit ?? ''), f = zahl(b.werte.flaeche) ?? (einheit === 'm2' || einheit === '' ? zahl(b.werte.menge) : null);
    if (f == null) { unvollstaendig.add(e); continue; }
    const x = eintrag(e), beleg = b.beleg?.flaeche ?? b.beleg?.menge ?? null; x.waende.push({ id: b.id, name: String(b.werte.name ?? ''), flaeche: f, beleg }); x.aussenwand += f;
    if (beleg && ganze.has(beleg)) vollstaendig.add(e);
  }
  for (const e of [...aus.keys()]) if (unvollstaendig.has(e) || !vollstaendig.has(e)) aus.delete(e);
  // Fenster: Breite × Höhe × Anzahl – nur, wenn jedes Fenster der Ebene seine Maße hat
  const offen = new Set<number>();
  for (const b of eigen.filter((x) => x.werte.art === 'fenster' && x.werte.lage !== 'innen')) {
    const e = ebene(b), x = e != null ? aus.get(e) : undefined; if (e == null || !x) continue;
    const breite = zahl(b.werte.laenge), hoehe = zahl(b.werte.hoehe), einheit = String(b.werte.einheit ?? '');
    const f = zahl(b.werte.flaeche) ?? (breite && hoehe ? breite * hoehe * (einheit === 'stk' ? zahl(b.werte.menge) ?? 1 : 1) : einheit === 'm2' ? zahl(b.werte.menge) : null);
    if (f == null) { offen.add(e); continue; }
    x.fenster = (x.fenster ?? 0) + f; x.fensterBeleg = b.beleg?.laenge ?? b.beleg?.flaeche ?? b.beleg?.menge ?? x.fensterBeleg;
  }
  for (const e of offen) { const x = aus.get(e); if (x) { x.fenster = null; x.fensterBeleg = null; } }
  return aus;
}
/** Der Beleg, auf den sich die Wandfläche einer Ebene stützt: der schwächste ihrer Wände (errechneter Wert zeigt die schwächste Stufe seiner
 *  Eingänge) – null, wenn eine Wand keinen Beleg trägt. */
export function wandBeleg(e: PlanEbene, stufe: (beleg: string) => Stufe | undefined): string | null {
  const RANG: Record<Stufe, number> = { A: 0, B: 1, C: 2, D: 3 };
  let aus: string | null = null, rang = -1;
  for (const w of e.waende) { const s = w.beleg ? stufe(w.beleg) : undefined; if (!w.beleg || !s) return null; if (RANG[s] > rang) { rang = RANG[s]; aus = w.beleg; } }
  return aus;
}
