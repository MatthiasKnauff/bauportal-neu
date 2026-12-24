// Gebäudewissen – die Hülle eines Neubaus (Konzept: „Neubau- und ein Bestandsmodell müssen später nicht mehr unterschieden werden, wenn es um die Berechnung …
// eines U-Wertes … geht“). Eine Grenze des Hauses besteht aus mehreren Vorlagen: das Dach aus Dachstuhl, Deckung und Bekleidung, der Boden aus Platte und
// Estrich. Hier werden ihre Lagen in die Reihenfolge des Bauteils gebracht, Dämmung zwischen den Sparren bekommt deren Holz, und daraus folgt der U-Wert – mit
// demselben Rechenkern wie im Bestand und im Wärmeschutz. Woraus eine Option besteht, sagt der Bauteil-Baukasten (ab Fassung 4), nicht das Programm: Nennt er
// den Querschnitt nicht, steht das als Lücke da. Zum Vergleich steht das Referenzgebäude (GModG Anlage 1) daneben – ein Nachweis ist das nicht. Reine Rechnung.
import { REF } from '../waermeschutz/regeln';
import { anbauLesen } from './anbau';
import type { Wandlage } from './bestand';
import { OBERSTE_DECKE, type Neubaustueck } from './neubau';
import { schichtenU } from './stoffe';
import type { Katalog } from './wand';

export interface Huellteil { id: 'wand' | 'fenster' | 'tuer' | 'oben' | 'unten'; name: string; typ: string; /** m²; null: in einer anderen enthalten (die Haustür in der Außenwand) */ flaeche: number | null; u: number | null; /** U-Wert des Referenzgebäudes */ ref: number;
  /** die Lagen, die zählen, von außen nach innen */ lagen: Wandlage[]; /** wovon der Baukasten den Querschnitt nicht nennt */ fehlt: string[]; hinweis?: string }
/** Die Lagen eines Körpers von außen nach innen – an Decken und Böden von unten nach oben. Was nicht zählt (Lattung, Belag), steht ohne Dicke an seiner Stelle. */
export interface Querschnitt { lagen: Wandlage[]; fehlt: string[]; hinweis?: string }

const zahl = (x: number) => x.toLocaleString('de-DE', { maximumFractionDigits: 1 });
/** Bringt die Lagen aller Vorlagen, die an einem Körper bauen, in die Reihenfolge des Bauteils. null: Eine von ihnen nennt keinen Querschnitt (Baukasten vor Fassung 4). */
export function querschnitt(stuecke: Pick<Neubaustueck, 'vorlage' | 'schichten'>[]): Querschnitt | null {
  const alle = stuecke.flatMap((s) => s.schichten.filter((l) => l.schicht).map((l) => ({ l, unter: s.vorlage.startsWith('354') })));
  if (!alle.length || alle.some((x) => !x.l.quer)) return null;
  const holz = alle.find((x) => x.l.quer!.holz)?.l.quer!.holz, dach = stuecke.some((s) => s.vorlage.startsWith('36')), fehlt: string[] = []; let hinweis: string | undefined;
  // eine Deckenbekleidung zählt von unten nach oben; unter einem Dach ist unten innen
  const stelle = (o: number, unter: boolean) => (unter && dach ? 100 - o : o);
  const lagen = alle.flatMap(({ l, unter }) => { const q = l.quer!;
    if (!q.lagen) fehlt.push(l.text);
    if (!q.lagen?.length) return [{ o: stelle(q.stelle, unter), l: { id: l.id, name: l.name, text: l.text, teile: [], schicht: true } as Wandlage }];
    return q.lagen.map((x, i) => { const h = x.zwischen ? holz : x.holz, d = x.zwischen && holz?.h ? Math.min(x.d, holz.h) : x.d;
      if (d < x.d) hinweis = `Die Dämmung (${zahl(x.d)} cm) ist dicker als die Sparren hoch sind (${zahl(d)} cm) – gerechnet ist mit der Sparrenhöhe`;
      return { o: stelle(x.o ?? q.stelle, unter), l: { id: i ? `${l.id}:${i + 1}` : l.id, name: l.name, text: x.t ?? l.text, teile: [], schicht: true, stoff: x.s, d: d / 100, ...(x.l != null ? { lambda: x.l } : {}),
        ...(h ? { gefach: { stoff: h.s, breite: h.b, abstand: h.a, ...(x.zwischen ? {} : { kreuz: true }) } } : {}) } as Wandlage }; }); });
  return { lagen: lagen.map((x, i) => ({ ...x, i })).sort((x, y) => x.o - y.o || x.i - y.i).map((x) => x.l), fehlt, ...(hinweis ? { hinweis } : {}) };
}
const koerperVon = (m: { koerper: string | null }) => anbauLesen(m.koerper ?? '').name;
/** Ob eine Vorlage überhaupt an einer Grenze der beheizten Räume baut. */
export const anHuelle = (s: Neubaustueck): boolean => s.mengen.some((m) => /^(wand\.|fenster\.|haustuer$|dach$|platte$|decke\.|boden\.0$)/.test(koerperVon(m)));
/** Die Grenzen der beheizten Räume eines Neubaus (oder Anbaus) mit ihrem U-Wert – aus dem, was seine Teile bauen. */
export function neuhuelle(k: Katalog, stuecke: Neubaustueck[]): Huellteil[] {
  const an = (rx: RegExp) => stuecke.filter((s) => s.mengen.some((m) => rx.test(koerperVon(m)))), menge = (s: Neubaustueck, rx: RegExp) => s.mengen.filter((m) => rx.test(koerperVon(m))).reduce((x, m) => x + m.menge, 0);
  // gebaut wird mitunter mehr, als das Bauteil groß ist (die Deckung mit Überstand): Seine Größe ist die kleinste Menge
  const flaeche = (l: Neubaustueck[], rx: RegExp) => Math.min(...l.map((s) => menge(s, rx)));
  const teil = (id: Huellteil['id'], name: string, typ: string, l: Neubaustueck[], f: number, innenUnten = false): Huellteil[] => { if (!l.length) return [];
    const q = querschnitt(l), kopf = { id, name, typ, flaeche: f, ref: REF[typ]! }; if (!q) return [{ ...kopf, u: null, lagen: [], fehlt: l.filter((s) => s.schichten.some((x) => x.schicht && !x.quer)).map((s) => s.name) }];
    const lagen = innenUnten ? [...q.lagen].reverse() : q.lagen; return [{ ...kopf, u: q.fehlt.length ? null : schichtenU(k, typ, lagen), lagen: lagen.filter((x) => x.d), fehlt: q.fehlt, ...(q.hinweis ? { hinweis: q.hinweis } : {}) }]; };
  const offen = (id: Huellteil['id'], name: string, typ: string, l: Neubaustueck[], f: number | null): Huellteil[] => { const s = l[0]; if (!s) return []; const x = s.schichten.find((y) => y.uw != null);
    return [{ id, name, typ, flaeche: f, u: x?.uw ?? null, ref: REF[typ]!, lagen: [], fehlt: x ? [] : [s.schichten[0]?.text ?? s.name] }]; };
  const wand = an(/^wand\./), fenster = an(/^fenster\./), dach = an(/^dach$/), ogd = stuecke.find((s) => s.vorlage === OBERSTE_DECKE), oben = ogd && koerperVon(ogd.mengen[0]!), genau = (x: string) => new RegExp(`^${x.replace('.', '\\.')}$`);
  const keller = an(/^decke\.-1$/), platte = an(/^platte$/), boden = an(/^boden\.0$/);
  return [...teil('wand', 'Außenwand', 'wand', wand, wand.length ? flaeche(wand, /^wand\./) : 0), ...offen('fenster', 'Fenster', 'fenster', fenster, fenster.length ? menge(fenster[0]!, /^fenster\./) : 0), ...offen('tuer', 'Haustür', 'tuer', an(/^haustuer$/), null),
    ...(oben ? teil('oben', 'Oberste Geschossdecke', 'ogd', an(genau(oben)), flaeche(an(genau(oben)), genau(oben)), true) : teil('oben', dach.some((s) => /^361\.0[12]/.test(s.vorlage)) ? 'Dach' : 'Flachdach', dach.some((s) => /^361\.0[12]/.test(s.vorlage)) ? 'steildach' : 'flachdach', dach, dach.length ? flaeche(dach, /^dach$/) : 0)),
    ...(keller.length ? teil('unten', 'Decke über dem Keller', 'kellerdecke', [...keller, ...boden], flaeche(keller, /^decke\.-1$/)) : platte.length ? teil('unten', 'Boden gegen Erdreich', 'bodenplatte', [...platte, ...boden], flaeche(platte, /^platte$/)) : [])];
}
/** Der Wärmeverlust durch die Bauteile in W/K (U-Wert mal Fläche, ohne Wärmebrücken) – daneben derselbe Baukörper mit den U-Werten des Referenzgebäudes. Was keinen U-Wert hat, fehlt in beiden. */
export const huellverlust = (l: Huellteil[]): { haus: number; referenz: number } => l.reduce((s, t) => (t.u == null || !t.flaeche ? s : { haus: s.haus + t.u * t.flaeche, referenz: s.referenz + t.ref * t.flaeche }), { haus: 0, referenz: 0 });
