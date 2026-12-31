// Gebäudewissen – Vergleichswerte aus veröffentlichten Untersuchungen (Katalog „Vergleichswerte aus Studien“). Sie rechnen nirgends mit: Sie stehen neben
// dem Ergebnis, damit zu sehen ist, ob es in der Größenordnung liegt, die andere gemessen haben. Die Zahlen und ihre Fundstellen stehen im Katalog, hier
// nur, wie sie gelesen werden. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import { KERNDAEMMUNG, type Durchstich } from './wand';

interface Herkunft { quelle: string; hinweis: string }
/** Kosten je m² Bauteil als Gerade über der Dämmstärke, netto im Preisstand der Untersuchung. */
export interface Kostengerade extends Herkunft { bauteil: Gegenteil; fest: number; jeCm: number; stand: string }
/** Wie weit die wirkliche Dauer eines Vorgangs von der geplanten abweicht: Faktoren, zwischen denen 80 % der Vorgänge liegen. */
export interface Dauerstreuung extends Herkunft { von: number; bis: number }
/** In wie vielen Gebäuden ein Schadstoff gefunden wurde, in %. */
export interface Fundhaeufigkeit extends Herkunft { schadstoff: string; anteil: number; gilt: string }
export interface Vergleichswerte { kosten: Kostengerade[]; dauer: Dauerstreuung | null; funde: Fundhaeufigkeit[] }

/** Bauteile, zu denen es eine Gegenprobe gibt. */
export const GEGENTEILE = { wand: 'Außenwand mit WDVS', dach: 'Dach, von außen gedämmt', kellerdecke: 'Kellerdecke, von unten gedämmt' } as const;
export type Gegenteil = keyof typeof GEGENTEILE;

export function vergleichswerteAus(eintraege: Werte[]): Vergleichswerte {
  const je = (art: string) => eintraege.filter((w) => w.art === art), herkunft = (w: Werte): Herkunft => ({ quelle: [w.quelle, w.fundstelle].filter(Boolean).join(', '), hinweis: String(w.hinweis ?? '') });
  const dauer = je('dauer').find((w) => Number(w.von) > 0 && Number(w.bis) > 0);
  return {
    kosten: je('kosten').filter((w) => String(w.wert) in GEGENTEILE && Number(w.fest) > 0).map((w) => ({ bauteil: w.wert as Gegenteil, fest: Number(w.fest), jeCm: Number(w.je_cm) || 0, stand: String(w.stand ?? ''), ...herkunft(w) })),
    dauer: dauer ? { von: Number(dauer.von), bis: Number(dauer.bis), ...herkunft(dauer) } : null,
    funde: je('fund').filter((w) => Number(w.anteil) > 0).map((w) => ({ schadstoff: String(w.wert), anteil: Number(w.anteil), gilt: String(w.gilt ?? ''), ...herkunft(w) })),
  };
}

export interface Gegenprobe { bauteil: Gegenteil; cm: number; flaeche: number; /** je m² netto: hier gerechnet und nach der Untersuchung, auf heute und die Region */ hier: number; dort: number; quelle: string; hinweis: string }
/** Was das gezeigte Haus je m² kostet, neben dem, was die Untersuchung für dieselbe Dämmstärke nennt. Ohne den Rückbau der alten Schichten; ein Bauteil
 *  mit mehreren Dämmstärken steht nur da, wenn alle gleich sind. `faktor`: Preisstand der Untersuchung → heute und Region. */
export function gegenproben(e: Pick<Durchstich, 'bauteile'>, v: Vergleichswerte, faktor: (stand: string) => number): Gegenprobe[] {
  const teil = (b: Durchstich['bauteile'][number]): Gegenteil | null => (b.art === 'aussenwand' || b.art === 'dachwand' ? 'wand' : b.art === 'dach' && b.verfahren === 'aussen' ? 'dach' : b.art === 'kellerdecke' ? 'kellerdecke' : null);
  return v.kosten.flatMap((k): Gegenprobe[] => {
    const l = e.bauteile.filter((b) => teil(b) === k.bauteil).flatMap((b) => { const neu = (b.ziel ?? []).filter((x) => x.id === DAEMMSCHICHT[k.bauteil] && x.teile.length); return neu.length && b.flaeche > 0 ? [{ b, cm: neu.reduce((s, x) => s + (x.d ?? 0) * 100, 0) }] : []; });
    const cm = l[0]?.cm ?? 0, flaeche = l.reduce((s, x) => s + x.b.flaeche, 0);
    if (!(cm > 0) || l.some((x) => Math.abs(x.cm - cm) > 0.01 || x.b.teile.some((t) => t.preis.code === KERNDAEMMUNG))) return [];
    const kosten = l.reduce((s, { b }) => { const ab = new Set((b.rueckbau ?? []).flatMap((x) => x.teile.map(([code]) => code))); return s + b.teile.reduce((y, t) => y + (t.art === 'rueckbau' || ab.has(t.preis.code) ? 0 : t.menge * t.preis.mittel), 0); }, 0);
    return [{ bauteil: k.bauteil, cm, flaeche, hier: kosten / flaeche, dort: (k.fest + k.jeCm * cm) * faktor(k.stand), quelle: k.quelle, hinweis: k.hinweis }];
  });
}
/** Die neue Dämmschicht im geplanten Aufbau, je Bauteil (Kennungen aus wand.ts, dachbau.ts, unten.ts). */
const DAEMMSCHICHT: Record<Gegenteil, string> = { wand: 'wdvs:Dämmung', dach: 'auf', kellerdecke: 'daemmung' };
