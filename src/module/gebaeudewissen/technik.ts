// Gebäudewissen, Ebene 4 – der technische Generator, erster Teil: die Heizung (24.12.2026). Das Konzept unterscheidet „tatsächlich vorhandene,
// geplante und nur angenommene Systeme“: Welcher Wärmeerzeuger im Haus steht, ist festgestellt – oder angenommen, mit den Häufigkeiten der
// Erhebung des IWU; was geplant ist, ist eine Entscheidung. Das Neue kommt aus den Vorlagen des Baukastens (Kostengruppe 421), der Rückbau des
// Alten aus deren Schicht „Rückbau“, nach dem, was heute dort steht. Wärmeverteilung, Heizkörper und Warmwasser an anderer Stelle rechnet das
// noch nicht. Reine Rechnung.
import { optionText, standardWahl, type VorlageDaten, type VorlageSchicht } from '../gebaeudemodell/baukasten';
import type { Wandlage } from './bestand';
import { WERT } from './namen';
import type { Regel } from './netz';
import type { Element, Katalog, Rueckbauschicht, Teilelement } from './wand';

/** Die Wärmeerzeuger des Bestands, wie die Erhebung sie unterscheidet (zusammengefasst). */
export const ERZEUGER = ['gaskessel', 'oelkessel', 'fluessiggas', 'holzkessel', 'fernwaerme', 'waermepumpe', 'etagenheizung', 'oefen', 'stromheizung', 'andere_heizung'];
/** Die neuen Wärmeerzeuger, zu denen der Baukasten eine Vorlage hat – dieselben Wörter wie im Feld „Wärmeerzeuger“ am Gebäude. */
export const VORLAGEN_HEIZUNG: Record<string, string> = { wp_luft: '421.09', wp_sole: '421.03', fernwaerme: '421.07', pellet: '421.06', gas: '421.04' };

const RUECKBAU = /rückbau/i, ABGLEICH = /abgleich/i;
const haupt = (v: VorlageDaten): VorlageSchicht | undefined => v.schichten.find((s) => !RUECKBAU.test(s.name));
/** Die Leistungen, zwischen denen bei einer Vorlage gewählt wird (die Optionen ihrer ersten Schicht). */
export const heizungsWahlen = (v: VorlageDaten | undefined): { wert: string; text: string }[] => (v ? haupt(v)?.optionen ?? [] : []).map((o) => ({ wert: o.k, text: optionText(o) }));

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

/** Die Regeln der Heizung: ein Stück für das ganze Haus. */
export function heizungRegeln(e: Element, h: string, k: Katalog): Regel<unknown>[] {
  const n = (x: string) => `${e.id}.${x}`, hn = (x: string) => `${h}.${x}`;
  return [
    { ziel: hn('heizung_lagen'), aus: [hn('heizung')], rechne: (v): Wandlage[] => [{ id: 'erzeuger', name: 'Wärmeerzeuger', text: WERT[String(v[hn('heizung')])] ?? String(v[hn('heizung')]), teile: [], schicht: true }], text: 'der Wärmeerzeuger im Bestand' },
    { ziel: hn('heizung_weg'), aus: [hn('heizung_lagen'), hn('heizung'), hn('ziel_heizung'), hn('ziel_heizung_leistung'), n('einheiten')],
      rechne: (v) => heizweg(k, (v[hn('heizung_lagen')] as Wandlage[])[0]!, String(v[hn('heizung')]), String(v[hn('ziel_heizung')]), String(v[hn('ziel_heizung_leistung')]), Number(v[n('einheiten')])), text: 'der neue Wärmeerzeuger aus der Vorlage des Baukastens, der alte geht vorher' },
    { ziel: n('teile'), aus: [hn('heizung_weg')], rechne: (v): Teilelement[] | null => {
      const w = v[hn('heizung_weg')] as Heizweg, je = [...w.rueckbau.flatMap((r) => r.teile), ...w.ziel.flatMap((l) => l.teile)].map(([code, menge]) => ({ menge, preis: k.preis(code) }));
      return je.some((x) => !x.preis) ? null : je.map((x): Teilelement => ({ element: e.id, art: 'heizung', menge: x.menge, einheit: x.preis!.einheit, preis: x.preis! }));
    }, text: 'Positionen der Vorlage, einmal für das Haus' },
    { ziel: n('anzahl'), aus: [hn('heizung_lagen')], rechne: () => 1, text: 'eine Anlage für das Haus' },
  ];
}
