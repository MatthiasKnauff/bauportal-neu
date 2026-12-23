// Die abgeleitete Darstellung eines Bausteins (Konzept: „Seine Geometrie und seine Bauteile sind daraus abgeleitete, veränderbare
// Darstellungen“; Entscheidungen 37 und 40): Die Werte in den Feldern eines Bausteins – eines Bauteils, Raums, Geschosses, einer Schicht –
// werden aus den Aussagen und Beziehungen errechnet, die an ihm hängen. Welche Felder das sind, sagt der Beipackzettel (Stellschraube
// „errechnet“). Welche Aussage gilt, entscheidet dieselbe Regel wie überall (aussagen.ts: A vor B vor C vor D, ein Vorschlag der KI erst nach
// Bestätigung). Reine Rechnung: auf dem Server und im Gerät gleich.
import { leerwert, type Feld, type ObjektModell, type Wert as Feldwert } from '../../kern/modell';
import { GIBT_ES, ZUSTAENDE, geltung, zustandAusGibtEs, type Aussage, type BelegDaten, type Wert, type Zustand } from './aussagen';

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

/** Beziehungen eines Bausteins als Aussagen über seine Verweisfelder: „Fenster sitzt in Wand W2“ ist die Aussage „wand = W2“ am Fenster. So
 *  gilt für Beziehungen dieselbe Regel wie für Werte (welche gilt, was offen ist, was die KI nur vorschlägt). */
export function beziehungenAlsAussagen(m: ObjektModell, zeilen: { id: string; werte: Record<string, unknown> }[], belege: Map<string, BelegDaten>): Aussage[] {
  const felder = m.felder.filter((f): f is Feld & { errechnet: { beziehung: string; rolle?: string } } => f.art === 'verweis' && typeof f.errechnet === 'object');
  return zeilen.flatMap(({ id, werte: w }): Aussage[] => {
    const beleg = belege.get(String(w.beleg ?? ''));
    const f = felder.find((x) => x.errechnet.beziehung === w.art && (x.errechnet.rolle ?? '') === String(w.rolle ?? '') && x.ziel === w.nach_art);
    if (!beleg || !f || typeof w.von !== 'string' || typeof w.nach !== 'string') return [];
    return [{ id, element: w.von, eigenschaft: f.name, wert: w.nach, stufe: beleg.stufe, quelle: beleg.quelle, beleg: String(w.beleg), zustand: String(w.zustand) in ZUSTAENDE ? (w.zustand as Zustand) : 'bestand',
      ...(typeof w.gewicht === 'number' ? { gewicht: w.gewicht } : {}), ...(beleg.vonKi ? { vonKi: true } : {}), ...(beleg.loestAb ? { loestAb: beleg.loestAb } : {}), ...(w.bestaetigt === true ? { bestaetigt: true } : {}) }];
  });
}

/** Die errechneten Felder eines Bausteins. `aussagen`: was an ihm hängt (Aussagen und seine Beziehungen als Aussagen). Ein Feld, zu dem
 *  nichts gesagt ist, fehlt im Ergebnis – dort hat die Darstellung nichts zu sagen. */
export function darstellung(m: ObjektModell, id: string, aussagen: Aussage[]): Map<string, Errechnet> {
  const hier = aussagen.filter((a) => a.element === id), aus = new Map<string, Errechnet>();
  for (const f of m.felder) {
    if (f.errechnet === 'gibt_es') {   // das Feld „Zustand“: aus „gibt es“ im Bestand heute und geplant
      const z = hier.some((a) => a.eigenschaft === GIBT_ES) ? zustandAusGibtEs(hier, id) : undefined;
      if (z) aus.set(f.name, { wert: z.wert, ...(z.aussage.beleg ? { beleg: z.aussage.beleg } : {}) });
      continue;
    }
    if (!f.errechnet || !hier.some((a) => a.eigenschaft === f.name)) continue;
    const g = geltung(hier, id, f.name, DARGESTELLT), w = g.gilt ? feldwert(f, g.gilt.wert) : undefined;
    aus.set(f.name, w === undefined ? { wert: leerwert(f) } : { wert: w, ...(g.gilt!.beleg ? { beleg: g.gilt!.beleg } : {}) });
  }
  return aus;
}
