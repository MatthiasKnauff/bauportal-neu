// Was ein Plan des ganzen Gebäudes über das Haus sagt (Konzept, Ebene 1: „Wenn ein Grundriss vorhanden ist, soll dieser die zuvor geschätzte Geometrie ersetzen
// oder präzisieren“): wie viele volle Geschosse es hat, wie groß sie außen gemessen sind, was über dem obersten liegt und ob es einen Keller gibt. Gesagt wird nur,
// was sich eindeutig ergibt (Entscheidung von Matthias, 24.12.2026: „nur Eindeutiges automatisch“) – alles Übrige bleibt offen und wird gefragt. Dass unter dem Dach
// nichts ausgebaut ist, wenn der Plan dort keine Räume zeigt, folgt daraus, dass er das ganze Gebäude zeigt (Entscheidung 3 vom 23.12.2026: Was in einer solchen
// Datei fehlt, gibt es nicht). Reine Rechnung.
import type { Wert } from './aussagen';
import { HAUSMASS } from './hausmass';

/** Womit die Kennung des Belegs einer eingelesenen IFC-Datei beginnt; dahinter steht die Prüfsumme der Datei. */
export const IFC_BELEG = 'ifc:';

/** Das Gelesene einer IFC-Datei, soweit es dafür zählt. `flaeche`: was die Außenwände des Geschosses umschließen; `neigung` in Grad, `richtung`: wohin eine Dachfläche fällt. */
export interface PlanHaus {
  geschosse: { kennung: string; name: string; ebene: number; flaeche?: number | null }[]; raeume: { geschoss: string | null }[];
  bauteile: { art: string; geschoss: string | null; menge: number | null; neigung?: number | null; richtung?: number | null }[];
}
const DACHNAME = /dach|spitzboden|^\s*DG\b/i;
/** Ab dieser Neigung ist ein Dach geneigt, darunter flach – dazwischen (flach geneigt) sagt der Plan nichts Eindeutiges. Eigene Grenzen, ohne Quelle. */
const STEIL = 15, FLACH = 5;
/** Ein volles Geschoss ist das oberste, wenn es wenigstens so viel Fläche und Außenwand hat wie das darunter – eigene Grenzen, ohne Quelle. */
const VOLL = { flaeche: 0.9, wand: 0.8 };

/** Was von einer Datei mit mehreren Gebäuden zu einem davon gehört (27.12.2026) – nach den Geschossen. Dachflächen ohne Geschoss kann niemand zuordnen: Dann sagt der Plan zu
 *  keinem Haus etwas über das Dach, statt nur einen Teil davon zu zählen. */
export function teilDesPlans(d: Omit<PlanHaus, 'geschosse'> & { geschosse: (PlanHaus['geschosse'][number] & { gebaeude: string | null })[] }, gebaeude: string): PlanHaus {
  const geschosse = d.geschosse.filter((g) => g.gebaeude === gebaeude), hier = new Set(geschosse.map((g) => g.kennung)), da = new Set(d.geschosse.map((g) => g.kennung)), dachOffen = d.bauteile.some((b) => b.art === 'dach' && !da.has(b.geschoss ?? ''));
  return { geschosse, raeume: d.raeume.filter((r) => hier.has(r.geschoss ?? '')), bauteile: d.bauteile.filter((b) => hier.has(b.geschoss ?? '') && !(dachOffen && b.art === 'dach')) };
}

export function hausLesen(d: PlanHaus): Record<string, Wert> {
  const aus: Record<string, Wert> = {}, wand = (g: { kennung: string }) => d.bauteile.filter((b) => b.art === 'aussenwand' && b.geschoss === g.kennung), raeume = (g: { kennung: string }) => d.raeume.some((r) => r.geschoss === g.kennung);
  const nach = [...d.geschosse].sort((a, b) => a.ebene - b.ebene), oben = nach.filter((g) => g.ebene >= 0 && wand(g).length), eg = oben[0];
  // die Geschosse müssen lückenlos über dem Erdgeschoss stehen, jede Ebene einmal
  if (!eg || oben.some((g, i) => g.ebene !== i)) return aus;
  if (eg.flaeche) aus[HAUSMASS.grund] = eg.flaeche;
  const keller = nach.filter((g) => g.ebene < 0);
  if (keller.some((g) => wand(g).length)) aus.keller_da = 'ja';
  else if (!keller.length && d.bauteile.some((b) => b.art === 'bodenplatte')) aus.unter_eg = 'kein_keller';

  const dach = d.bauteile.filter((b) => b.art === 'dach'), steil = dach.length > 0 && dach.some((b) => (b.neigung ?? 0) >= STEIL), flach = dach.length > 0 && dach.every((b) => b.neigung != null && b.neigung <= FLACH);
  const letztes = oben.at(-1)!, unter = oben.at(-2), menge = (g: { kennung: string }) => wand(g).reduce((s, b) => s + (b.menge ?? 0), 0);
  // unter dem Dach: So heißt das oberste Geschoss – ein volles ist es, wenn es so groß ist wie das darunter und so viel Wand hat
  const imDach = oben.length > 1 && DACHNAME.test(letztes.name), voll = !imDach && !DACHNAME.test(letztes.name) && (!unter || (!!letztes.flaeche && !!unter.flaeche && letztes.flaeche >= unter.flaeche * VOLL.flaeche && menge(letztes) >= menge(unter) * VOLL.wand));
  if (imDach && steil) {
    aus.geschosszahl = oben.length - 1;
    if (raeume(letztes)) aus.dach_oben = 'ausgebaut'; else if (d.raeume.length) aus.dach_oben = 'kalt';
  } else if (voll) {
    aus.geschosszahl = oben.length;
    // über dem obersten vollen Geschoss steht keine Wand und kein Raum mehr: Unter einem geneigten Dach ist das ein kalter Dachraum – wenn der Plan überhaupt Räume zeigt
    // … stehen darüber Räume, ohne dass das Geschoss eigene Außenwände hätte (das Dach reicht bis auf die Decke), ist das Dachgeschoss ausgebaut
    if (steil && d.raeume.length) aus.dach_oben = nach.some((g) => g.ebene > letztes.ebene && raeume(g)) ? 'ausgebaut' : 'kalt';
    if (flach) { aus.dach_oben = 'nichts'; aus.dachform = 'flach'; }
  }
  // die Form: wohin die Flächen fallen – eine Richtung Pult, zwei gegenüber Sattel, vier Walm
  if (steil && dach.every((b) => b.richtung != null)) {
    const richtungen: number[] = []; for (const b of dach) if (!richtungen.some((r) => Math.abs(((b.richtung! - r + 540) % 360) - 180) < 10)) richtungen.push(b.richtung!);
    if (richtungen.length === 1) aus.dachform = 'pult';
    else if (richtungen.length === 2 && Math.abs(Math.abs(((richtungen[0]! - richtungen[1]! + 540) % 360) - 180) - 180) < 10) aus.dachform = 'sattel';
    else if (richtungen.length === 4) aus.dachform = 'walm';
  }
  return aus;
}
