// Die abgeleitete Darstellung eines Bausteins (Konzept: „Seine Geometrie und seine Bauteile sind daraus abgeleitete, veränderbare
// Darstellungen“; Entscheidungen 37 und 40): Die Werte in den Feldern eines Bausteins – eines Bauteils, Raums, Geschosses, einer Schicht –
// werden aus den Aussagen und Beziehungen errechnet, die an ihm hängen. Welche Felder das sind, sagt der Beipackzettel (Stellschraube
// „errechnet“). Welche Aussage gilt, entscheidet dieselbe Regel wie überall (aussagen.ts: A vor B vor C vor D, ein Vorschlag der KI erst nach
// Bestätigung). Reine Rechnung: auf dem Server und im Gerät gleich.
import { leerwert, type Feld, type ObjektModell, type Werte, type Wert as Feldwert } from '../../kern/modell';
import { GIBT_ES, ZUSTAENDE, aussagenAusZeilen, folgeVon, geltung, zustandAusGibtEs, type Aussage, type BelegDaten, type Wert, type Zustand } from './aussagen';

/** Ein errechneter Feldwert und der Beleg der Aussage, aus der er kommt. Ohne Beleg: Es ist etwas gesagt, aber nichts gilt (mehrere
 *  Möglichkeiten sind offen) – das Feld ist leer. */
export interface Errechnet { wert: Feldwert; beleg?: string }

/** In welchem Zustand ein Baustein dargestellt wird: im letzten der Kette (fertig ← geplant ← Bestand ← wie gebaut) – der jüngste Stand, zu
 *  dem etwas gesagt ist. Ein Bauteil, das sich ändert, steht als zweites neben dem Bestand („wird ersetzt durch“); an einem Baustein stehen
 *  deshalb in aller Regel nur Aussagen eines Zustands. */
const DARGESTELLT: Zustand = 'fertig';

/** Der Wert einer Aussage in der Art des Felds – undefined, wenn er dort nicht hineinpasst (die Regel des Speichers lässt das gar nicht zu). */
export function feldwert(f: Feld, w: Wert): Feldwert | undefined {
  switch (f.art) {
    case 'zahl': return typeof w === 'number' && Number.isFinite(w) ? w : undefined;
    case 'ja_nein': return w === 'ja' || w === true ? true : w === 'nein' || w === false ? false : undefined;
    case 'auswahl': return typeof w === 'string' && f.optionen!.some((o) => o.wert === w) ? w : undefined;
    case 'text': case 'langtext': case 'verweis': return typeof w === 'string' ? w : undefined;
    default: return undefined;
  }
}

export type Beziehungsfeld = Feld & { errechnet: { beziehung: string; rolle?: string } };
/** Ein Feld, dessen Wert eine Beziehung ist („gehört zu“, „hat den Aufbau“, „grenzt an“ …). */
export const istBeziehungsfeld = (f: Feld): f is Beziehungsfeld => typeof f.errechnet === 'object';
/** Das andere Ende der Beziehung, wie das Feld es zeigt: ein Baustein (Verweis: `nach`) – oder, bei „grenzt an“, was außerhalb des Modells
 *  liegt (Auswahl: `gegen`, z. B. Außenluft). Die eine Stelle fürs Lesen und Schreiben. */
export const endeVon = (f: Feld): { spalte: 'nach' | 'gegen'; mehr: Record<string, string> } => (f.art === 'verweis' ? { spalte: 'nach', mehr: { nach_art: f.ziel! } } : { spalte: 'gegen', mehr: {} });
/** Meint diese Beziehung das Feld? (Art, Rolle und die Art ihres anderen Endes) */
export const gehoertZumFeld = (f: Beziehungsfeld, w: Record<string, unknown>): boolean =>
  f.errechnet.beziehung === w.art && (f.errechnet.rolle ?? '') === String(w.rolle ?? '') && String(w.nach_art ?? '') === (endeVon(f).mehr.nach_art ?? '');
/** Beziehungen eines Bausteins als Aussagen über seine Verweisfelder: „Fenster sitzt in Wand W2“ ist die Aussage „wand = W2“ am Fenster. So
 *  gilt für Beziehungen dieselbe Regel wie für Werte (welche gilt, was offen ist, was die KI nur vorschlägt). */
export function beziehungenAlsAussagen(m: ObjektModell, zeilen: { id: string; werte: Record<string, unknown>; seq?: number }[], belege: Map<string, BelegDaten>): Aussage[] {
  const felder = m.felder.filter(istBeziehungsfeld);
  return zeilen.flatMap((zeile): Aussage[] => {
    const { id, werte: w } = zeile, folge = folgeVon(zeile);
    const beleg = belege.get(String(w.beleg ?? ''));
    const f = felder.find((x) => gehoertZumFeld(x, w)), wert = f && w[endeVon(f).spalte];
    if (!beleg || !f || typeof w.von !== 'string' || typeof wert !== 'string' || !wert) return [];
    return [{ id, element: w.von, eigenschaft: f.name, wert, stufe: beleg.stufe, quelle: beleg.quelle, beleg: String(w.beleg), zustand: String(w.zustand) in ZUSTAENDE ? (w.zustand as Zustand) : 'bestand',
      ...(folge ? { folge } : {}), ...(typeof w.gewicht === 'number' ? { gewicht: w.gewicht } : {}), ...(beleg.vonKi ? { vonKi: true } : {}), ...(beleg.loestAb ? { loestAb: beleg.loestAb } : {}), ...(w.bestaetigt === true ? { bestaetigt: true } : {}) }];
  });
}

/** Die errechneten Felder eines Bausteins. `aussagen`: was an ihm hängt (Aussagen und seine Beziehungen als Aussagen). Ein Feld, zu dem
 *  nichts gesagt ist, fehlt im Ergebnis – dort hat die Darstellung nichts zu sagen. */
export function darstellung(m: ObjektModell, id: string, aussagen: Aussage[], zustand: Zustand = DARGESTELLT): Map<string, Errechnet> {
  const hier = aussagen.filter((a) => a.element === id), aus = new Map<string, Errechnet>();
  for (const f of m.felder) {
    if (f.errechnet === 'gibt_es') {   // das Feld „Zustand“: aus „gibt es“ im Bestand heute und geplant
      const z = hier.some((a) => a.eigenschaft === GIBT_ES) ? zustandAusGibtEs(hier, id) : undefined;
      if (z) aus.set(f.name, { wert: z.wert, ...(z.aussage.beleg ? { beleg: z.aussage.beleg } : {}) });
      continue;
    }
    if (!f.errechnet || !hier.some((a) => a.eigenschaft === f.name)) continue;
    const g = geltung(hier, id, f.name, zustand), w = g.gilt ? feldwert(f, g.gilt.wert) : undefined;
    aus.set(f.name, w === undefined ? { wert: leerwert(f) } : { wert: w, ...(g.gilt!.beleg ? { beleg: g.gilt!.beleg } : {}) });
  }
  return aus;
}

/** Zustände nach dem Bestand: Nur wer dazu etwas sagt, macht Darstellung und Bestand verschieden. */
export const NACH_BESTAND: Zustand[] = ['ziel', 'ausfuehrung', 'fertig'];
/** Bausteine, wie sie heute sind (26.12.2026): Zeigt eine Planung dieselbe Wand wie der Bestandsplan, stehen an ihr Aussagen beider Zustände, und ihre Felder zeigen
 *  die geplanten. Wer den Bestand rechnet, nimmt hiermit, was heute gilt – mit dem Beleg, der es für heute sagt. `aussagen`: was an den Bausteinen hängt. */
export function wieHeute<Z extends { id: string; werte: Werte; beleg?: Record<string, string> }>(m: ObjektModell, zeilen: Z[], aussagen: Aussage[]): Z[] {
  const je = new Map<string, Aussage[]>(); for (const a of aussagen) { const l = je.get(a.element); if (l) l.push(a); else je.set(a.element, [a]); }
  return zeilen.map((z) => {
    const alle = je.get(z.id); if (!alle?.some((a) => NACH_BESTAND.includes(a.zustand))) return z;
    const werte = { ...z.werte }, beleg = { ...z.beleg };
    for (const [f, x] of darstellung(m, z.id, alle, 'bestand')) { werte[f] = x.wert; if (x.beleg) beleg[f] = x.beleg; else delete beleg[f]; }
    return { ...z, werte, beleg };
  });
}
/** … aus den Zeilen des Speichers: Gerechnet wird nur, wo an einem Baustein etwas für später gesagt ist. */
export function heuteAus<Z extends { id: string; werte: Werte; beleg?: Record<string, string> }>(m: ObjektModell, zeilen: Z[], d: { angaben: (id: string) => Gesagt[]; beziehungen: (id: string) => Gesagt[]; belege: () => Map<string, BelegDaten> }): Z[] {
  return wieHeute(m, zeilen, zeilen.flatMap((z) => { const a = d.angaben(z.id), b = d.beziehungen(z.id);
    return [...a, ...b].some((x) => NACH_BESTAND.includes(x.werte.zustand as Zustand)) ? [...aussagenAusZeilen(a, d.belege()), ...beziehungenAlsAussagen(m, b, d.belege())] : []; }));
}
type Gesagt = { id: string; werte: Record<string, unknown>; seq?: number };
