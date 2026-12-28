// Positionsarten eines LV: die eine Stelle für die Regel, welche Zeilen nur Text sind (ohne Menge und Preis).
// Im Kern neben oz.ts, weil Druckwerk, GAEB, Rechenwege und Oberfläche sie gleichermaßen brauchen.
import { zahlLesen, type Werte } from './modell';
import { rund2 } from './werttext';

/** Hinweistext oder Vorbemerkung (GAEB: Remark). */
export const istHinweis = (art: unknown) => art === 'hinweis' || art === 'vorbemerkung';
/** Zeile ohne Menge und Preis: Titel, Hinweistext, Vorbemerkung. */
export const istText = (art: unknown) => art === 'titel' || istHinweis(art);

/** Zählt die Position zur Summe (Schätzung, Angebot, Auftrag, Abrechnung, Ausdruck)? Nicht: Text, Bedarfs- und Alternativposition
 *  (nur Einheitspreis – außer Bedarf „mit Gesamtpreis“) und eine Position, die entfällt. Die eine Stelle für diese Regel. */
export const zaehltZurSumme = (w: Werte): boolean => !w.entfaellt
  && (['normal', 'pauschal', 'stundenlohn', 'zuschlag', ''].includes(String(w.art ?? '')) || (w.art === 'bedarf' && w.mit_gp === true));
/** Merktext im Ausdruck unter dem Langtext, warum eine Position nicht oder anders zählt. */
export function merktext(w: Werte): string {
  if (w.entfaellt) return 'Position entfällt';
  if (w.art === 'bedarf') return w.mit_gp ? 'Bedarfsposition – mit Gesamtpreis' : 'Bedarfsposition – nur Einheitspreis';
  if (w.art === 'alternativ') return 'Alternativposition – nur Einheitspreis';
  if (w.art === 'stundenlohn') return 'Stundenlohnarbeiten';
  return '';
}

// ---------- Zuschlagsposition (GAEB „MarkupItem“, wie bisher Art Z) ----------
// Der EP ist ein Satz in %, gerechnet auf die Gesamtpreise der gewählten Positionen. Als Menge zählt deren Summe / 100 –
// so bleibt GP = Menge × EP überall gleich: in der Schätzung, im Angebot (Preise der Bieter:in), im Auftrag und im Aufmaß
// (Menge und EP kommen jeweils aus derselben Quelle wie bei den übrigen Positionen).
type E = { id: string; werte: Werte };
export const istZuschlag = (art: unknown) => art === 'zuschlag';
/** Die Positionen, auf die der Zuschlag gerechnet wird (Kennungen, gespeichert als „a,b,c“). */
export const zuschlagAuf = (w: Werte): string[] => String(w.zuschlag_auf ?? '').split(',').map((s) => s.trim()).filter(Boolean);
/** Menge, wie sie im LV steht. Eine Pauschale, an der keine steht, ist eine Leistung im Ganzen: 1. Die eine Stelle für diese Regel. */
export const lvMenge = (y: { werte: Werte }): number => zahlLesen(y.werte.menge) ?? (y.werte.art === 'pauschal' ? 1 : 0);
/** Positionen nach Kennung – für mengeVon. */
export const nachKennung = <T extends E>(positionen: T[]): ReadonlyMap<string, T> => new Map(positionen.map((p) => [p.id, p]));
/** Menge, mit der eine Position zählt: ihre eigene – bei einer Zuschlagsposition die Summe der GP ihrer Positionen / 100. */
export function mengeVon<T extends E>(q: T, alle: ReadonlyMap<string, T>, menge: (y: T) => number, ep: (y: T) => number | null): number {
  if (!istZuschlag(q.werte.art)) return menge(q);
  let s = 0;
  for (const id of zuschlagAuf(q.werte)) {
    const y = alle.get(id); if (!y || istZuschlag(y.werte.art)) continue;
    const e = ep(y); if (e != null) s += rund2(menge(y) * e);
  }
  return s / 100;
}

/** Fenster oder Tür? Aus dem Quellenschlüssel einer Position („<liste>#fenster|…“, module/ava/tueren.ts) – für Ausdruck und Oberfläche. */
export const elementGattung = (quelle: unknown): 'fenster' | 'tuer' | null => { const g = String(quelle ?? '').split('|')[0]!.split('#')[1]; return g === 'fenster' || g === 'tuer' ? g : null; };
/** Steht die Ansicht der Position im Ausdruck? wahl (Layout des LV, je Gattung): „alle“, „keine“ oder wie an der Position eingestellt. */
export const ansichtImDruck = (w: Werte, wahl: string | undefined): boolean => !!w.skizze && (wahl === 'alle' || (wahl !== 'keine' && w.ohne_skizze !== true));

// ---------- Bezugs- und Wiederholungsbeschreibung (GAEB DA XML, Fachdokumentation 4.4.4) ----------
// Eine Position mit „Bezug auf Position“ ist eine Wiederholungsbeschreibung: Ihr Langtext nennt nur, was gegenüber der Bezugsposition
// anders ist. Die Kennzeichnungen „Bezugsbeschreibung“ und „Wiederholungsbeschreibung zu …, jedoch“ setzt das Programm (Druck, GAEB).
// Regeln des GAEB: die Bezugsposition steht davor, ist selbst keine Wiederholung und hat dieselbe Einheit. Die eine Stelle dafür.
export interface Bezuege {
  /** gültige Bezugsposition einer Wiederholungsbeschreibung */
  zu: (id: string) => E | undefined;
  /** wird auf diese Position (gültig) Bezug genommen? */
  istBezug: (id: string) => boolean;
  /** Kennzeichnung über dem Langtext – leer, wenn die Position weder Bezug noch Wiederholung ist */
  kennzeichen: (id: string) => string;
  /** warum der eingetragene Bezug nicht gilt – leer, wenn alles passt */
  hinweis: (id: string) => string;
}
/** Kommt ziel als Bezugsposition für eine Position mit den Werten w in Frage? Dieselben Regeln wie in bezuege – für die Auswahl am Feld:
 *  eine vollständig beschriebene Position davor (davor: Vergleich in LV-Reihenfolge), mit derselben Einheit. */
export const bezugMoeglich = (w: Werte, ziel: E, davor: (ziel: E) => boolean): boolean => {
  const eh = (x: Werte) => String(x.einheit ?? '').trim().toLowerCase();
  return !istText(ziel.werte.art) && !ziel.werte.bezug && davor(ziel) && !(eh(w) && eh(ziel.werte) && eh(w) !== eh(ziel.werte));
};
/** positionen: in der Reihenfolge des LV (nachOz). */
export function bezuege(positionen: E[]): Bezuege {
  const stelle = new Map(positionen.map((p, i) => [p.id, i])), alle = nachKennung(positionen);
  const zu = new Map<string, E>(), hinweis = new Map<string, string>(), ziele = new Set<string>();
  for (const p of positionen) {
    const b = String(p.werte.bezug ?? ''); if (!b || istText(p.werte.art)) continue;
    const z = alle.get(b), oz = String(z?.werte.oz ?? '');
    const eh = (y: E) => String(y.werte.einheit ?? '').trim().toLowerCase();
    const warum = !z || istText(z.werte.art) ? 'Die Bezugsposition gibt es in diesem LV nicht mehr.'
      : z.id === p.id ? 'Eine Position kann sich nicht auf sich selbst beziehen.'
      : z.werte.bezug ? `Pos. ${oz} ist selbst eine Wiederholungsbeschreibung – Bezug nur auf eine vollständig beschriebene Position.`
      : stelle.get(z.id)! > stelle.get(p.id)! ? `Die Bezugsposition ${oz} muss im LV vor dieser Position stehen.`
      : eh(z) !== eh(p) && eh(z) && eh(p) ? `Die Einheit muss dieselbe sein wie bei der Bezugsposition ${oz} (${String(z.werte.einheit)}).` : '';
    if (warum) hinweis.set(p.id, warum); else { zu.set(p.id, z!); ziele.add(z!.id); }
  }
  return { zu: (id) => zu.get(id), istBezug: (id) => ziele.has(id), hinweis: (id) => hinweis.get(id) ?? '',
    kennzeichen: (id) => (zu.has(id) ? `Wiederholungsbeschreibung zu ${String(zu.get(id)!.werte.oz ?? '')}, jedoch` : ziele.has(id) ? 'Bezugsbeschreibung' : '') };
}
