// Gebäudewissen, Ebene 3 – Bestandsaufbauten nach Baualter. Wie ein Bauteil gebaut wurde, steht nicht im Programm, sondern im Katalog
// „Bestandsaufbauten nach Baualter“ (Format wie der Bauteil-Baukasten: je Bauart Schichten, je Schicht Optionen mit Baustoff, Dicke,
// Bauzeit und amtlichem Pauschalwert). Hier wird er für ein Haus gelesen: Was in seiner Bauzeit üblich war, steht als Möglichkeit da –
// alle gleich wahrscheinlich, bis jemand nachgesehen hat (Entscheidung 22.12.2026). Das Baujahr macht eine Bauweise wahrscheinlich,
// es beweist sie nicht. Reine Rechnung ohne Datenbank und ohne KI.
import { kommaText, rundAuf } from '../../kern/werttext';
import { optionText, type Holz, type Querlage, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { UEBERGANG } from '../waermeschutz/physik';
import type { Aussage, Wert, Zustand } from './aussagen';
import type { Bauzeit } from './haeufigkeiten';
import { SCHICHTARTEN, type Schichtart } from './schichtarten';
import type { Lage } from './vergleich';

export const QUELLE_BESTAND = 'Katalog „Bestandsaufbauten nach Baualter“ – was in der Bauzeit üblich war, gleich wahrscheinlich (keine Statistik)';
/** Dach und oberste Decke: Die Typologie zeigt je Baualter ein Beispielhaus – das ist ein Beleg für die Bauweise der Zeit, keine Häufigkeit. */
export const QUELLE_BEISPIEL = 'Katalog „Bestandsaufbauten nach Baualter“ – Beispielhaus der Baualtersklasse (IWU, Deutsche Wohngebäudetypologie 2015), keine Häufigkeit';
export const komma = (x: number) => kommaText(rundAuf(x, 1));

/** Eine Schicht der Außenwand: Lage für den Zustandsvergleich, dazu für den U-Wert entweder Stoff und Dicke oder – wo der Katalog die
 *  Schichten nicht einzeln führt (Fachwerk, Holzbau, Fertigteil) – der Wärmedurchlasswiderstand `r` aus dem amtlichen Pauschalwert.
 *  `uAmtlich`: der amtliche Pauschalwert der ganzen Wand, zum Vergleich mit dem gerechneten U-Wert. */
export interface Wandlage extends Lage { /** Baustoff des Katalogs (Kennung) */ stoff?: string; /** Rechenwert aus dem Wortlaut der Position, W/(m·K) */ lambda?: number; d?: number; r?: number; uAmtlich?: number; /** Holz in der Dämmebene (Sparren): Baustoff des Katalogs, Breite und Achsmaß in cm */ gefach?: { stoff: string; breite: number; abstand: number; /** liegt für sich, nicht in Flucht mit dem Holz davor (Lattung über Ständern) */ kreuz?: boolean }; /** Neubau: ihre Stelle im Bauteil und woraus sie im Querschnitt besteht (null: Der Baukasten nennt es nicht) – daraus wird der Aufbau (neuhuelle.ts) */ quer?: { stelle: number; lagen: Querlage[] | null; holz?: Holz }; /** U-Wert eines Fensters oder einer Außentür laut Position */ uw?: number; /** eine Anlage, die es nicht gibt */ keine?: boolean }

/** Der Aufbau einer Wand (oder eines Fensters: seine eine Schicht) in einem Satz: die tragende Schicht und was an Dämmung oder Luftschicht dazukommt. */
export const wandText = (lagen: Wandlage[]): string => {
  const trag = lagen.find((l) => l.id === 'trag' || l.id === 'zwischen') ?? lagen.find((l) => l.schicht && l.stoff) ?? lagen[0];
  return [trag, ...lagen.filter((l) => l !== trag && (l.hohl || ['kerndaemmung', 'wdvs_daemmung', 'daemmung'].includes(String(l.art))))].map((l) => l?.text ?? '').filter(Boolean).join(' · ');
};

/** Eine Option einer Schicht, für die Bauzeit des Hauses gelesen. */
export interface Bestandsoption { w: string; text: string; art: Schichtart; stoff?: string; d: number /* cm */; r?: number; ueblich: boolean; uAmtlich?: number; quelle: string }
export interface Bestandsschicht { id: string; name: string; eig?: string; eigDicke?: string; optionen: Bestandsoption[] }
/** Eine Bauart: ihre Schichten von außen nach innen. */
export type Bestandsbauart = Bestandsschicht[];

/** Eine Bauart aus dem Katalog für die Bauzeit eines Hauses: welche Optionen damals üblich waren, und der amtliche Pauschalwert dieser Zeit.
 *  Ohne Bauzeit gilt alles als üblich. Optionen ohne bekannte Schichtart, ohne Baustoff und Pauschalwert oder ohne Wert lassen sich nicht rechnen und fehlen
 *  (ohne Wert lässt sich auch nichts über das Gebäude sagen: Die Möglichkeiten stehen als Annahmen am Gebäude). */
export function bestandLesen(v: VorlageDaten, z?: Bauzeit | null): Bestandsbauart {
  const ue = UEBERGANG.wand!;
  return v.schichten.map((s, i) => ({ id: s.id ?? `s${i}`, name: s.name, ...(s.eig ? { eig: s.eig } : {}), ...(s.eigDicke ? { eigDicke: s.eigDicke } : {}),
    optionen: s.optionen.flatMap((o): Bestandsoption[] => {
      if (!o.art || !(o.art in SCHICHTARTEN) || (!o.stoff && !o.u?.length) || !(o.w ?? o.k)) return [];
      const amtlich = o.u?.length ? (z ? o.u.filter(([ab]) => ab <= z.jahr).at(-1) : undefined)?.[1] ?? o.u[0]![1] : undefined;
      return [{ w: o.w ?? o.k, text: optionText(o), art: o.art as Schichtart, ...(o.stoff ? { stoff: o.stoff } : {}), d: o.d ?? 0,
        ...(!o.stoff && amtlich ? { r: Math.max(0, 1 / amtlich - ue.rsi - ue.rse) } : {}), ueblich: !z || !o.jahre || (o.jahre[0] <= z.bis && z.von <= o.jahre[1]),
        ...(amtlich != null ? { uAmtlich: amtlich } : {}), quelle: o.quelle ?? '' }];
    }) }));
}

/** Was in der Bauzeit üblich war – gibt es dort nichts, dann alles, was der Katalog für die Schicht kennt. */
const ueblich = (s: Bestandsschicht) => { const u = s.optionen.filter((o) => o.ueblich); return u.length ? u : s.optionen; };

/** Die Bestandsaufbauten, für die Bauzeit eines Hauses gelesen: die Außenwand je Bauart, die Fenster je Verglasung, die Decke über dem Keller und der Boden (fehlen, solange der Katalog sie nicht führt). */
export interface Bestandsbibliothek { wand: Record<string, Bestandsbauart>; fenster?: Record<string, Bestandsbauart>; unten?: { kellerdecke: Bestandsbauart; boden: Bestandsbauart }; /** das geneigte Dach und die Decke unter einem kalten Dachraum, wie sie ohne Dämmung gebaut wurden (ab Fassung 4) */ oben?: { dach: Bestandsbauart; decke: Bestandsbauart } }
/** Vorwissen aus dem Katalog: je Bauart die Möglichkeiten jeder Schicht, die Varianten hat – gleich wahrscheinlich (Stufe D: geschätzt, keine
 *  Statistik). Die Möglichkeiten hängen an der Bauart (`nach`: beim Fenster an der Verglasung), die Dicke zusätzlich am Baustoff. Was zur Wand gesagt
 *  ist, gilt „wie gebaut“; ein Fenster ist oft schon getauscht – es gilt für den Bestand heute. */
export function vorwissenBestand(element: string, bauarten: Record<string, Bestandsbauart>, nach = 'bauart', zustand: Zustand = 'ursprung'): Aussage[] {
  const aus: Aussage[] = [];
  const a = (eigenschaft: string, wert: Wert, gewicht: number, wenn: { eigenschaft: string; wert: Wert }[], sonst: Wert) =>
    aus.push({ id: `${element}.${eigenschaft}=${wert}@${wenn.map((b) => b.wert).join('/')}`, element, eigenschaft, wert, stufe: 'D', quelle: QUELLE_BESTAND, zustand, gewicht, wenn, sonst });
  for (const [bauart, schichten] of Object.entries(bauarten)) for (const s of schichten) {
    if (!s.eig) continue;
    const da = ueblich(s), werte = [...new Set(da.map((o) => o.w))];
    for (const w of werte) {
      a(s.eig, w, 1 / werte.length, [{ eigenschaft: nach, wert: bauart }], '');
      if (!s.eigDicke) continue;
      const dicken = [...new Set(da.filter((o) => o.w === w).map((o) => o.d))];
      for (const d of dicken) a(s.eigDicke, d, 1 / dicken.length, [{ eigenschaft: nach, wert: bauart }, { eigenschaft: s.eig, wert: w }], 0);
    }
  }
  return aus;
}

/** Vorwissen aus dem Katalog zu einem Bauteil, das es nur in einer Bauart gibt (die Decke über dem Keller): was in der Bauzeit üblich war, gleich wahrscheinlich. */
export const vorwissenBauteil = (element: string, schichten: Bestandsbauart, zustand: Zustand = 'ursprung', beispiel = false): Aussage[] => schichten.flatMap((s) => { if (!s.eig) return [];
  const werte = [...new Set(ueblich(s).map((o) => o.w))];
  return werte.map((w): Aussage => ({ id: `${element}.${s.eig}=${w}`, element, eigenschaft: s.eig!, wert: w, ...(beispiel ? { stufe: 'C' as const, quelle: QUELLE_BEISPIEL } : { stufe: 'D' as const, quelle: QUELLE_BESTAND }), zustand, gewicht: 1 / werte.length })); });

/** Die Eigenschaften, an denen die Schichten des Bestands hängen (Baustoff, Dicke, Zwischenraum …) – so, wie der Katalog sie nennt. */
export const bestandEigenschaften = (bauarten: Record<string, Bestandsbauart>): string[] =>
  [...new Set(Object.values(bauarten).flatMap((b) => b.flatMap((s) => [s.eig, s.eigDicke])).filter((e): e is string => !!e))];

/** Die Wand, wie sie gebaut wurde: je Schicht die Option, die zum Wert ihrer Eigenschaft passt – unter den in der Bauzeit üblichen, sonst
 *  unter allen. Eine festgestellte Dicke geht der üblichen vor. Als Text: was sich mit dem Katalog nicht bilden lässt. */
export function wandUrsprung(b: Bestandsbauart | undefined, wert: (eigenschaft: string) => Wert | undefined): Wandlage[] | string {
  if (!b) return 'Für diese Bauart kennt der Katalog der Bestandsaufbauten keinen Aufbau';
  const lagen: Wandlage[] = [];
  for (const s of b) {
    const w = s.eig ? wert(s.eig) : undefined, passend = s.eig ? s.optionen.filter((o) => o.w === w) : s.optionen;
    if (!passend.length) return `${s.name}: „${String(w ?? '')}“ gibt es bei dieser Bauart im Katalog der Bestandsaufbauten nicht`;
    const da = passend.some((o) => o.ueblich) ? passend.filter((o) => o.ueblich) : passend;
    const dick = s.eigDicke ? Number(wert(s.eigDicke)) || 0 : 0, o = (dick > 0 ? da.find((x) => x.d === dick) : undefined) ?? da[0]!, cm = dick > 0 ? dick : o.d;
    lagen.push({ id: s.id, name: s.optionen.some((x) => x.art !== o.art) ? SCHICHTARTEN[o.art] : s.name, text: cm !== o.d ? `${o.w} ${komma(cm)} cm` : o.text, teile: [], schicht: true, art: o.art,
      ...(o.art === 'luftschicht' ? { hohl: true } : {}), ...(o.stoff ? { stoff: o.stoff, d: cm / 100 } : o.r != null ? { r: o.r, d: cm / 100 } : {}), ...(o.uAmtlich != null ? { uAmtlich: o.uAmtlich } : {}) });
  }
  return lagen;
}
