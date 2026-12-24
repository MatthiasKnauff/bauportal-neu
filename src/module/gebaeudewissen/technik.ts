// Gebäudewissen, Ebene 4 – der technische Generator (24.12.2026): Heizung, Lüftung, Solarthermie, Photovoltaik. Das Konzept unterscheidet „tatsächlich vorhandene,
// geplante und nur angenommene Systeme“: Welcher Wärmeerzeuger im Haus steht, ist festgestellt – oder angenommen, mit den Häufigkeiten der
// Erhebung des IWU; was geplant ist, ist eine Entscheidung. Das Neue kommt aus den Vorlagen des Baukastens (Kostengruppen 421, 431, 442), der Rückbau des
// Alten aus deren Schicht „Rückbau“, nach dem, was heute dort steht. Wärmeverteilung, Heizkörper, Warmwasser, Sanitär und Elektro rechnet das
// noch nicht. Reine Rechnung.
import { optionText, standardWahl, type Option, type VorlageDaten, type VorlageSchicht } from '../gebaeudemodell/baukasten';
import type { Wandlage } from './bestand';
import { WERT } from './namen';
import type { Regel } from './netz';
import type { Element, Katalog, Rueckbauschicht, Teilelement } from './wand';

/** Die Wärmeerzeuger des Bestands, wie die Erhebung sie unterscheidet (zusammengefasst). */
export const ERZEUGER = ['gaskessel', 'oelkessel', 'fluessiggas', 'holzkessel', 'fernwaerme', 'waermepumpe', 'etagenheizung', 'oefen', 'stromheizung', 'andere_heizung'];
/** Die neuen Wärmeerzeuger, zu denen der Baukasten eine Vorlage hat – dieselben Wörter wie im Feld „Wärmeerzeuger“ am Gebäude. */
export const VORLAGEN_HEIZUNG: Record<string, string> = { wp_luft: '421.09', wp_sole: '421.03', fernwaerme: '421.07', pellet: '421.06', gas: '421.04' };

/** Die Anlagen, die der technische Generator kennt – jede ist ein Element des Hauses und ein eigener Bereich der Rechnung. Ihre Eigenschaft heißt wie sie:
 *  im Bestand, was da ist („keine“: es gibt sie nicht), geplant, was kommt. */
export type Anlage = 'heizung' | 'lueftung' | 'solarthermie' | 'photovoltaik';
export interface Anlagenart {
  name: string; /** wie die geplante heißt */ neu: string; /** Bauteilart und Kostengruppe im Gebäudemodell */ bauteilart: string; kg: string;
  /** was es im Bestand geben kann */ heute: string[]; /** was neu kommen kann → Vorlage im Baukasten */ vorlagen: Record<string, string>;
  /** Die Vorlage gilt je Wohnung, nicht für das Haus */ jeWohnung?: boolean; /** wonach bei der neuen gefragt wird (die Optionen der ersten Schicht) */ frage: string;
  /** welche Variante einer Schicht passt, wenn es nicht die erste übliche ist */ waehle?: (schicht: string, wo: Aufstellung) => RegExp | null;
}
export interface Aufstellung { neu: string; einheiten: number; flachdach: boolean }
export const ANLAGEN: Record<Anlage, Anlagenart> = {
  heizung: { name: 'Heizung', neu: 'Neue Heizung', bauteilart: 'heizung', kg: '421', heute: ERZEUGER, vorlagen: VORLAGEN_HEIZUNG, frage: 'Leistung der neuen Heizung' },
  // die Wohnungslüftung ist eine Anlage je Wohnung; im Mehrfamilienhaus gehören die Absperrvorrichtungen dazu
  lueftung: { name: 'Lüftung', neu: 'Neue Lüftung', bauteilart: 'lueftung', kg: '431', heute: ['keine', 'ohne_wrg', 'mit_wrg'], vorlagen: { zentral: '431.01' }, jeWohnung: true, frage: 'Gerät der neuen Lüftung',
    waehle: (schicht, wo) => (/brandschutz/i.test(schicht) ? (wo.einheiten > 2 ? /MFH/ : /ohne/i) : null) },
  solarthermie: { name: 'Solarthermie', neu: 'Neue Solarthermie', bauteilart: 'heizung', kg: '421', heute: ['keine', 'solar_ww', 'solar_hz'], vorlagen: { solar_ww: '421.08', solar_hz: '421.08' }, frage: 'Kollektoren der neuen Solarthermie',
    waehle: (schicht, wo) => (/kollektor/i.test(schicht) ? (wo.neu === 'solar_hz' ? /Heizung/ : /Warmwasser/) : /speicher/i.test(schicht) ? (wo.neu === 'solar_hz' ? /Kombispeicher/ : /Trinkwasserspeicher/) : null) },
  photovoltaik: { name: 'Photovoltaik', neu: 'Neue Photovoltaik', bauteilart: 'elektro', kg: '442', heute: ['keine', 'pv'], vorlagen: { pv: '442.01', pv_speicher: '442.01' }, frage: 'Leistung der neuen Photovoltaik',
    waehle: (schicht, wo) => (/generator/i.test(schicht) ? (wo.flachdach ? /Flachdach/ : /Aufdach/) : /speicher/i.test(schicht) ? (wo.neu === 'pv_speicher' ? /^(?!ohne)/i : /^ohne/i) : null) },
};
export const istAnlage = (art: string): art is Anlage => art in ANLAGEN;

const RUECKBAU = /rückbau/i, ABGLEICH = /abgleich/i;
const haupt = (v: VorlageDaten): VorlageSchicht | undefined => v.schichten.find((s) => !RUECKBAU.test(s.name));
/** Wonach bei einer neuen Anlage gefragt wird: die Optionen der ersten Schicht ihrer Vorlage – bei der Solarthermie die, die zum Zweck passen. */
export const anlagenWahlen = (v: VorlageDaten | undefined, art: Anlage, neu: string): { wert: string; text: string }[] => {
  const s = v && haupt(v), rx = s && art === 'solarthermie' ? ANLAGEN[art].waehle!(s.name, { neu, einheiten: 1, flachdach: false }) : null;
  return (s?.optionen ?? []).filter((o) => !rx || rx.test(optionText(o))).map((o) => ({ wert: o.k, text: optionText(o) }));
};

/** Was vom alten Wärmeerzeuger zu tun ist, so wie die Schicht „Rückbau“ der Vorlagen es nennt. Für alles andere (Etagenheizung, Öfen,
 *  Nachtspeicher, Flüssiggastank …) hat der Baukasten nichts – das wird gemeldet und nicht geschätzt. */
const ALT: Record<string, RegExp> = { gaskessel: /gaskessel|^alten heizkessel/i, oelkessel: /öltank bis 5/i, holzkessel: /^alten heizkessel/i };
/** Der Rückbau des alten Wärmeerzeugers: zuerst aus der Vorlage des neuen, sonst aus einer der übrigen Heizungsvorlagen. */
function rueckbauAlt(k: Katalog, neu: string, alt: string): Rueckbauschicht | null {
  const vorlagen = k.vorlagen.heizung ?? {}, rx = ALT[alt];
  for (const v of rx ? [vorlagen[neu], ...Object.values(vorlagen)] : []) {
    const o = v?.schichten.find((s) => RUECKBAU.test(s.name))?.optionen.find((x) => rx!.test(optionText(x)));
    if (o) return { lage: 'erzeuger', text: WERT[alt] ?? alt, variante: optionText(o), teile: o.teile };
  }
  k.luecke?.(`Rückbau „${WERT[alt] ?? alt}“: Der Baukasten hat dafür keine Vorlage`);
  return null;
}

/** Was aus der Heizung wird: der neue Wärmeerzeuger mit allem, was seine Vorlage dazu nennt, und der Rückbau des alten. */
export interface Heizweg { ziel: Wandlage[]; rueckbau: Rueckbauschicht[] }
export function heizweg(k: Katalog, bestand: Wandlage, alt: string, neu: string, leistung: string, einheiten: number): Heizweg | null {
  if (neu === 'keine') return { ziel: [bestand], rueckbau: [] };
  const v = k.vorlagen.heizung?.[neu], erste = v && haupt(v);
  if (!v || !erste) { k.luecke?.(`Heizung „${WERT[neu] ?? neu}“: Die Vorlage fehlt im Baukasten`); return null; }
  const ab = standardWahl(v), ziel: Wandlage[] = [];
  for (const [i, s] of v.schichten.entries()) {
    if (RUECKBAU.test(s.name)) continue;
    // der Abgleich gilt für ein Einfamilienhaus oder zwei Wohnungen – für mehr hat die Vorlage nichts
    const o = s === erste ? s.optionen.find((x) => x.k === leistung) ?? s.optionen[ab[i]!]
      : ABGLEICH.test(s.name) ? (einheiten > 2 ? undefined : s.optionen.find((x) => (einheiten === 2 ? /^ZFH/ : /^EFH/).test(x.k)) ?? s.optionen[ab[i]!]) : s.optionen[ab[i]!];
    if (!o) { k.luecke?.(`Heizung „${WERT[neu] ?? neu}“: Die Vorlage gilt für ein oder zwei Wohnungen, nicht für ${einheiten}`); return null; }
    if (o.teile.length) ziel.push({ id: s === erste ? bestand.id : `heizung:${s.name}`, name: s === erste ? bestand.name : s.name, text: optionText(o), teile: o.teile, schicht: false });
  }
  if (v.fest.length) ziel.push({ id: 'heizung:Einbau', name: 'Einbau', text: 'Anschluss, Sicherheitseinrichtungen, Inbetriebnahme', teile: v.fest, schicht: false });
  const weg = rueckbauAlt(k, neu, alt);
  return weg ? { ziel, rueckbau: [weg] } : null;
}

/** Was aus einer anderen Anlage wird: Die neue kommt mit allem, was ihre Vorlage nennt, je Schicht die passende oder die erste übliche Variante. Steht schon
 *  eine da, müsste sie erst weg – dafür hat der Baukasten nichts; das wird gemeldet und nicht geschätzt. */
export function anlagenweg(k: Katalog, art: Anlage, bestand: Wandlage, alt: string, leistung: string, wo: Aufstellung): Heizweg | null {
  const a = ANLAGEN[art], { neu } = wo;
  if (art === 'heizung') return heizweg(k, bestand, alt, neu, leistung, wo.einheiten);
  if (neu === 'keine') return { ziel: [bestand], rueckbau: [] };
  const v = k.vorlagen[art]?.[neu], erste = v && haupt(v);
  if (!v || !erste) { k.luecke?.(`${a.name} „${WERT[neu] ?? neu}“: Die Vorlage fehlt im Baukasten`); return null; }
  if (alt !== 'keine') { k.luecke?.(`Rückbau „${WERT[alt] ?? alt}“: Der Baukasten hat dafür keine Vorlage`); return null; }
  const ab = standardWahl(v), mal = a.jeWohnung ? Math.max(1, wo.einheiten) : 1, je = (teile: Option['teile']): Option['teile'] => (mal === 1 ? teile : teile.map(([code, menge]) => [code, menge * mal]));
  const ziel = v.schichten.flatMap((s, i): Wandlage[] => {
    const rx = a.waehle?.(s.name, wo), o = (s === erste && leistung ? s.optionen.find((x) => x.k === leistung) : undefined) ?? (rx ? s.optionen.find((x) => rx.test(optionText(x))) : undefined) ?? s.optionen[ab[i]!];
    return o?.teile.length ? [{ id: `${art}:${s.name}`, name: s.name, text: optionText(o), teile: je(o.teile), schicht: false }] : [];
  });
  return { ziel: [...ziel, ...(v.fest.length ? [{ id: `${art}:Einbau`, name: 'Einbau', text: 'was die Vorlage immer enthält', teile: je(v.fest), schicht: false }] : [])], rueckbau: [] };
}

/** Die Regeln einer Anlage: ein Stück für das ganze Haus. */
export function anlagenRegeln(e: Element, h: string, k: Katalog): Regel<unknown>[] {
  const art = e.art as Anlage, n = (x: string) => `${e.id}.${x}`, hn = (x: string) => `${h}.${x}`, wort = (v: Record<string, unknown>, x: string) => String(v[hn(x)]);
  return [
    { ziel: hn(`${art}_lagen`), aus: [hn(art)], rechne: (v): Wandlage[] => [wort(v, art) === 'keine' ? { id: 'keine', name: ANLAGEN[art].name, text: 'keine', teile: [], schicht: true, keine: true }
      : { id: 'erzeuger', name: art === 'heizung' ? 'Wärmeerzeuger' : ANLAGEN[art].name, text: WERT[wort(v, art)] ?? wort(v, art), teile: [], schicht: true }], text: art === 'heizung' ? 'der Wärmeerzeuger im Bestand' : 'die Anlage im Bestand' },
    { ziel: hn(`${art}_weg`), aus: [hn(`${art}_lagen`), hn(art), hn(`ziel_${art}`), hn(`ziel_${art}_leistung`), n('einheiten')],
      rechne: (v) => anlagenweg(k, art, (v[hn(`${art}_lagen`)] as Wandlage[])[0]!, wort(v, art), wort(v, `ziel_${art}_leistung`), { neu: wort(v, `ziel_${art}`), einheiten: Number(v[n('einheiten')]), flachdach: !!e.flachdach }),
      text: art === 'heizung' ? 'der neue Wärmeerzeuger aus der Vorlage des Baukastens, der alte geht vorher' : 'die neue Anlage aus der Vorlage des Baukastens' },
    { ziel: n('teile'), aus: [hn(`${art}_weg`)], rechne: (v): Teilelement[] | null => {
      const w = v[hn(`${art}_weg`)] as Heizweg, je = [...w.rueckbau.flatMap((r) => r.teile), ...w.ziel.flatMap((l) => l.teile)].map(([code, menge]) => ({ menge, preis: k.preis(code) }));
      return je.some((x) => !x.preis) ? null : je.map((x): Teilelement => ({ element: e.id, art, menge: x.menge, einheit: x.preis!.einheit, preis: x.preis! }));
    }, text: ANLAGEN[art].jeWohnung ? 'Positionen der Vorlage, einmal je Wohnung' : 'Positionen der Vorlage, einmal für das Haus' },
    { ziel: n('anzahl'), aus: [hn(`${art}_lagen`)], rechne: () => 1, text: 'eine Anlage für das Haus' },
  ];
}
