// Maße aus dem Plan für das Rechenmodell des Gebäudewissens (Konzept, Ebene 1: „Wenn ein Grundriss vorhanden ist, soll dieser die zuvor
// geschätzte Geometrie ersetzen oder präzisieren“; Forschungsdokument: „Sobald Außenmaße bekannt sind, ist die erzeugte Geometrie der
// statistischen Formel vorzuziehen; die Formel bleibt … als Gegenprobe“). Die Außenwände, Fenster und Dachflächen, die als Bauteile im
// Gebäudemodell stehen – aus einem Plan, vom Aufmaß, von Hand –, sind die des Hauses: Ein Bauteil gibt es einmal. Der Generator stellt keine
// geschätzte Wand daneben, sondern rechnet mit ihnen. Reine Rechnung: läuft in der Ansicht und auf dem Server gleich.
import type { Werte } from '../../kern/modell';
import { geschossEbene } from '../gebaeudemodell/wohnflaeche';
import { GW, istGefuehrt } from './gefuehrt';
import type { BelegDaten } from './aussagen';
import type { PlanSchicht, PlanWand } from './planwand';

/** Kennung der Zeilen, die der frühere Assistent geschätzt hat – sie sind selbst Schätzung und zählen nicht als Plan. */
const ASSISTENT = 'assistent:';
/** Ein Bauteil aus dem Plan, mit dem gerechnet wird: Außenwand, Fenster oder Dachfläche. `ort`: was das geplante Bauteil daneben von ihm übernimmt –
 *  Geschoss, beim Fenster auch Raum, Wand, Breite, Höhe und Brüstung: Getauscht wird das Fenster, die Öffnung bleibt. */
export interface PlanTeil { id: string; name: string; /** Fläche netto in m² (ohne Öffnungen, beim Dach ohne Überstand) */ flaeche: number; /** beim Dach, wenn es übersteht: die ganze Fläche – so viel wird gedeckt */ gedeckt?: number; beleg: string | null; ort: Werte; /** Außenwand, deren Schichten der Plan nennt: ihr Aufbau (Kennung) – das Geplante kommt an diese Schichten */ aufbau?: string; schichten?: PlanSchicht[] }
/** Was der Plan zu einer Ebene (0 = Erdgeschoss) sagt. `fenster`: Fläche der Fenster in m² – null, wenn sie sich aus dem Plan nicht ergibt. */
export interface PlanEbene { ebene: number; waende: PlanTeil[]; fenster: number | null; fensterBeleg: string | null; fensterTeile: PlanTeil[] }
/** `dach`: die Dachflächen des Gebäudes (geneigte Fläche); leer, wenn der Plan keine vollständige zeigt.
 *  `decken`: Ein Plan des ganzen Gebäudes zeigt Decken – zu welchem Geschoss eine gehört (dem darunter oder dem darüber), sagt eine Datei nicht einheitlich. */
export interface Planmasse { ebenen: Map<number, PlanEbene>; /** Ebenen, von denen nur ein Teil dasteht (die Wände einer Wohnung, eine Wand von Hand): Diese Wände zählen, der Rest bleibt geschätzt */ teile: Map<number, PlanEbene>; dach: PlanTeil[]; decken?: boolean;
  /** die Außenwände des Bestands mit ihren Schichten – nur, wenn eine Quelle das ganze Gebäude zeigt; was daraus folgt, liest planwand.ts */ waende?: PlanWand[]; /** … und die Dachflächen */ dachflaechen?: PlanWand[] }
/** Arten von Bauteilen, deren Schichten etwas über das Haus sagen. */
export const MIT_SCHICHTEN = ['aussenwand', 'dach'];
/** Arten von Bauteilen, die als Maße gelesen werden (Ansicht und Server fragen nur diese ab). */
export const PLANARTEN = ['aussenwand', 'fenster', 'dach', 'decke'];
export interface PlanZeile { id: string; werte: Werte; /** Beleg je Feld (Zeile.beleg) */ beleg?: Record<string, string>; /** die Schichten seines Aufbaus, von außen nach innen */ schichten?: PlanSchicht[] }
/** Die Schichten eines Aufbaus als Zeilen (Objekt „aufbau_schicht“) → was der Plan über das Bauteil sagt. */
export const planSchichten = (zeilen: { werte: Werte; beleg?: Record<string, string> }[]): PlanSchicht[] => [...zeilen].sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0))
  .map((z) => ({ material: String(z.werte.material ?? ''), dicke: zahl(z.werte.dicke), beleg: z.beleg?.material ?? z.beleg?.dicke ?? null, werte: z.werte, belege: z.beleg ?? {} }));

/** Die Bauteile und Geschosse eines Gebäudes: Zu welchem ein Bauteil gehört, sagt sein Geschoss (beim Einlesen eines Plans wird danach gefragt). Steht nur ein
 *  Gebäude in der Version, gehört ihm alles, auch was in keinem Geschoss steht. */
export function planVon<B extends PlanZeile, G extends { id: string; werte: Werte }>(bauteile: B[], geschosse: G[], gebaeude: string, allein: boolean): { bauteile: B[]; geschosse: G[] } {
  if (allein) return { bauteile, geschosse };
  const eigene = geschosse.filter((g) => g.werte.gebaeude === gebaeude), ids = new Set(eigene.map((g) => g.id));
  return { bauteile: bauteile.filter((b) => ids.has(String(b.werte.geschoss ?? ''))), geschosse: eigene };
}

/** Welche Bauteilarten eines Neubaus schon als eigene Bauteile dastehen (aus einem Plan, von Hand, aus den Räumen) – ein Bauteil gibt es einmal: Der Generator
 *  stellt keine geschätzten daneben. */
export const eigeneArten = (bauteile: PlanZeile[], geschosse: { id: string; werte: Werte }[], gebaeude: string, allein: boolean): Set<string> =>
  new Set(planVon(bauteile.filter((b) => !b.werte.zustand && !String(b.werte.kennung ?? '').startsWith(GW)), geschosse, gebaeude, allein).bauteile.map((b) => String(b.werte.art ?? '')));
/** … dasselbe für eine Aufstockung: was eine Planung in den Geschossen ab dieser Ebene und als neues Dach zeigt. */
export const artenAb = (bauteile: PlanZeile[], geschosse: { id: string; werte: Werte }[], gebaeude: string, allein: boolean) => (ab: number): Set<string> => {
  const oben = new Set(geschosse.filter((g) => Number(g.werte.ebene) >= ab).map((g) => g.id)); return eigeneArten(bauteile.filter((b) => oben.has(String(b.werte.geschoss ?? '')) || (b.werte.art === 'dach' && !b.werte.geschoss)), geschosse, gebaeude, allein); };

const zahl = (w: unknown): number | null => (typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : null);
/** Die Belege, die das ganze Gebäude zeigen – mit den älteren Ständen derselben Datei: Was der neue Stand unverändert lässt, steht am alten
 *  Beleg (Punkt 48); was die Datei zeigt, sagt ihr neuester Stand. */
export function zeigtGanzes(belege: Map<string, BelegDaten>): Set<string> {
  const abgeloest = new Set([...belege.values()].flatMap((b) => b.loestAb ?? [])), aus = new Set<string>();
  for (const [id, b] of belege) if (!abgeloest.has(id) && b.umfang === 'ganz') for (const x of [id, ...(b.loestAb ?? [])]) aus.add(x);
  return aus;
}
/** Eine Außenwand des Bestands, die als Bauteil dasteht: nicht vom Programm geführt, nicht vom früheren Assistenten geschätzt. */
export const istPlanteil = (w: Werte): boolean => { const k = String(w.kennung ?? ''); return !istGefuehrt(k) && !k.startsWith(ASSISTENT) && !!w.zustand; };   // Bestand oder Abbruch: beides gibt es heute
/** Die Außenwände und Fenster des Bestands je Ebene und die Dachflächen – aus den Bauteilen einer Version, die nicht das Programm führt und nicht geschätzt sind.
 *  Eine Ebene löst die Schätzung ganz ab, wenn ihre Außenwände vollständig sind: Eine Quelle, die das ganze Gebäude zeigt (`ganze`), hat dort Wände, und zu
 *  jeder steht eine Fläche da. Sonst – die Wände einer einzelnen Wohnung, eine von Hand eingetragene Wand – zählen die Wände, deren Fläche dasteht, und der
 *  Rest des Geschosses bleibt geschätzt (`teile`; Entscheidung von Matthias, 24.12.2026). */
export function planmasse(bauteile: PlanZeile[], geschosse: { id: string; werte: Werte }[], ganze: Set<string>): Planmasse {
  const ebeneVon = new Map(geschosse.map((g) => [g.id, geschossEbene(g.werte)])), aus = new Map<number, PlanEbene>(), unvollstaendig = new Set<number>(), vollstaendig = new Set<number>();
  const eigen = bauteile.filter((b) => istPlanteil(b.werte)), waende: PlanWand[] = [];
  const ebene = (b: PlanZeile) => { const e = ebeneVon.get(String(b.werte.geschoss ?? '')); return e != null && e >= 0 ? e : null; };
  const eintrag = (e: number) => aus.get(e) ?? aus.set(e, { ebene: e, waende: [], fenster: null, fensterBeleg: null, fensterTeile: [] }).get(e)!;
  const ort = (b: PlanZeile, felder: string[]): Werte => Object.fromEntries(felder.map((f) => [f, b.werte[f] ?? null]));
  const teil = (b: PlanZeile): PlanTeil | null => {
    const einheit = String(b.werte.einheit ?? ''), f = zahl(b.werte.flaeche) ?? (einheit === 'm2' || einheit === '' ? zahl(b.werte.menge) : null);
    return f == null ? null : { id: b.id, name: String(b.werte.name ?? ''), flaeche: f, beleg: b.beleg?.flaeche ?? b.beleg?.menge ?? null, ort: ort(b, ['geschoss']),
      ...(b.werte.art === 'aussenwand' && b.werte.aufbau && b.schichten?.some((s) => s.dicke) ? { aufbau: String(b.werte.aufbau), schichten: b.schichten } : {}) };
  };
  // die Schichten: aus dem Aufbau, sonst das eine Material, das der Plan nennt
  const mitSchichten = (b: PlanZeile, t: PlanTeil | null): PlanWand => ({ name: String(b.werte.name ?? ''), flaeche: t?.flaeche ?? 0, schichten: b.schichten?.length ? b.schichten : b.werte.material ? [{ material: String(b.werte.material), dicke: null, beleg: b.beleg?.material ?? null }] : [] });
  const zeigt = (t: PlanTeil) => !!t.beleg && ganze.has(t.beleg);
  for (const b of eigen.filter((x) => x.werte.art === 'aussenwand')) {
    const e = ebene(b); if (e == null) continue;
    const t = teil(b);
    waende.push(mitSchichten(b, t));
    if (!t) { unvollstaendig.add(e); continue; }
    eintrag(e).waende.push(t);
    if (zeigt(t)) vollstaendig.add(e);
  }
  // Fenster: Breite × Höhe × Anzahl – nur, wenn jedes Fenster der Ebene seine Maße hat
  const offen = new Set<number>();
  for (const b of eigen.filter((x) => x.werte.art === 'fenster' && x.werte.lage !== 'innen')) {
    const e = ebene(b), x = e != null ? aus.get(e) : undefined; if (e == null || !x) continue;
    const breite = zahl(b.werte.laenge), hoehe = zahl(b.werte.hoehe), einheit = String(b.werte.einheit ?? '');
    const f = zahl(b.werte.flaeche) ?? (breite && hoehe ? breite * hoehe * (einheit === 'stk' ? zahl(b.werte.menge) ?? 1 : 1) : einheit === 'm2' ? zahl(b.werte.menge) : null);
    if (f == null) { offen.add(e); continue; }
    const beleg = b.beleg?.laenge ?? b.beleg?.flaeche ?? b.beleg?.menge ?? null;
    x.fenster = (x.fenster ?? 0) + f; x.fensterBeleg = beleg ?? x.fensterBeleg;
    x.fensterTeile.push({ id: b.id, name: String(b.werte.name ?? ''), flaeche: f, beleg, ort: ort(b, ['geschoss', 'raum', 'wand', 'laenge', 'hoehe', 'bruestung', 'abmessung']) });
  }
  for (const e of offen) { const x = aus.get(e); if (x) { x.fenster = null; x.fensterBeleg = null; x.fensterTeile = []; } }
  const teile = new Map<number, PlanEbene>();
  for (const [e, x] of [...aus]) if (unvollstaendig.has(e) || !vollstaendig.has(e)) { aus.delete(e); if (x.waende.every((w) => w.beleg)) teile.set(e, x); }
  // Dach: alle Dachflächen des Gebäudes, gleich an welchem Geschoss sie hängen – nur, wenn jede ihre Fläche hat
  // … eine Fläche, die ganz außerhalb des Hauses liegt (Vordach), gehört nicht zur Hülle
  const dachZeilen = eigen.filter((x) => x.werte.art === 'dach' && x.werte.flaeche !== 0), flaechen = dachZeilen.map((b) => { const t = teil(b), ganz = zahl(b.werte.menge); return t && ganz && ganz > t.flaeche + 0.01 && b.werte.einheit === 'm2' ? { ...t, gedeckt: ganz } : t; }), dach = flaechen.filter((t) => t != null);
  const decken = eigen.filter((x) => x.werte.art === 'decke').map(teil).some((t) => !!t && zeigt(t));
  const ganz = dach.length === flaechen.length && dach.some(zeigt);
  return { ebenen: aus, teile, decken, ...(aus.size ? { waende } : {}), dach: ganz ? dach : [], ...(ganz ? { dachflaechen: dachZeilen.map((b, i) => mitSchichten(b, flaechen[i]!)) } : {}) };
}
