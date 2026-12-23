// Pfeile des Balkenplans (Verknüpfungen) als reine Geometrie: je Verknüpfung der Weg vom Ende bzw. Anfang des Vorgängers zum
// Anfang bzw. Ende des Nachfolgers – kritisch markiert; bei geteilten Vorgängen vom bzw. zum gewählten Teil.
// Die Wege laufen wie im bisherigen Bauportal: nie durch den Balken des Nachfolgers. Ende–Anfang mit Luft dazwischen geht waagerecht
// hinüber und von oben (bzw. unten) in den Anfang des Balkens; schließt der Nachfolger direkt an (oder liegt er davor), läuft der Pfeil
// auf der Zeilengrenze um den Balken herum und kommt von der Seite an.
import type { L } from './bearbeiten';
import type { Termin } from './rechnung';

export type Pfeilmodus = 'markiert' | 'kritisch' | 'alle' | 'keine';
export interface Pfeil { id: string; d: string; spitze: string; kritisch: boolean; zuMarkiert: 'vor' | 'nach' | '' }   // spitze: die Pfeilspitze als Fläche; zuMarkiert: Verknüpfung zum Vorgänger bzw. Nachfolger der gewählten Leistung

const LUFT = 7, UM = 11.2, RAND = 5;   // Abstand des Wegs vom Balken · Abstand, in dem er um einen Balken herumläuft · Abstand des Balkens vom Rand seiner Zeile
const r = (n: number) => Math.round(n * 10) / 10;   // Bildpunkte auf eine Stelle – keine Rechenreste im Weg
const SPITZE = { rechts: 'l-7,-4.5 v9 z', links: 'l7,-4.5 v9 z', unten: 'l-4.5,-7 h9 z', oben: 'l-4.5,7 h9 z' };

/** zeile: Vorgang → sichtbare Zeile; x/xEnde: Arbeitstag → Bildpunkt (Anfang bzw. Ende eines Abschnitts); h: Zeilenhöhe. */
export function pfeilWege(links: L[], termine: Map<string, Termin>, zeile: Map<string, number>, modus: Pfeilmodus | string, markiert: string | null,
  g: { x: (w: number) => number; xEnde: (s: number, f: number) => number; h: number }): Pfeil[] {
  if (modus === 'keine') return [];
  const t = termine;
  return links.filter((l) => zeile.has(l.von) && zeile.has(l.nach)
    && (modus === 'alle' || (modus === 'kritisch' ? t.get(l.von)!.kritisch && t.get(l.nach)!.kritisch : l.von === markiert || l.nach === markiert)))
    .map((l) => {
      const teil = (tm: Termin, k: number | null | undefined) => (k != null && tm.abschnitte[k]) || tm;
      const a = teil(t.get(l.von)!, l.vonAbschnitt), b = teil(t.get(l.nach)!, l.nachAbschnitt);
      const oben = zeile.get(l.nach)! * g.h, ya = zeile.get(l.von)! * g.h + g.h / 2, yb = oben + g.h / 2, abwaerts = yb >= ya;
      const a1 = r(g.x(a.s)), a2 = r(g.xEnde(a.s, a.f)), b1 = r(g.x(b.s)), b2 = r(g.xEnde(b.s, b.f));
      const grenze = abwaerts ? oben : oben + g.h;   // die Zeilengrenze vor dem Nachfolger: Dort läuft der Weg um seinen Balken herum
      const weg = (): { d: string; spitze: string } => {
        const an = (x: number, y: number, nach: keyof typeof SPITZE) => `M${x},${y} ${SPITZE[nach]}`;
        if (l.art === 'aa') return { d: `M${a1},${ya} H${r(Math.min(a1, b1) - UM)} V${yb} H${b1}`, spitze: an(b1, yb, 'rechts') };
        if (l.art === 'ee') return { d: `M${a2},${ya} H${r(Math.max(a2, b2) + UM)} V${yb} H${b2}`, spitze: an(b2, yb, 'links') };
        if (l.art === 'ae') return { d: `M${a1},${ya} H${a1 - LUFT} V${grenze} H${r(b2 + UM)} V${yb} H${b2}`, spitze: an(b2, yb, 'links') };
        // Ende–Anfang: Der Pfeil kommt kurz hinter dem Anfang des Nachfolgers an (bei einem kurzen Balken in seiner Mitte)
        const rein = r(b1 + Math.min(6, (b2 - b1) / 2)), kante = abwaerts ? oben + RAND : oben + g.h - RAND;
        if (rein >= a2 + LUFT + 3) return { d: `M${a2},${ya} H${rein} V${kante}`, spitze: an(rein, kante, abwaerts ? 'unten' : 'oben') };
        return { d: `M${a2},${ya} H${a2 + LUFT} V${grenze} H${r(b1 - UM)} V${yb} H${b1}`, spitze: an(b1, yb, 'rechts') };
      };
      return { id: l.id, ...weg(), kritisch: !!(t.get(l.von)!.kritisch && t.get(l.nach)!.kritisch), zuMarkiert: markiert && l.nach === markiert ? 'vor' : markiert && l.von === markiert ? 'nach' : '' };
    });
}
