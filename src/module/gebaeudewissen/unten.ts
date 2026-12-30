// Gebäudewissen, Ebene 4 – die untere Grenze der Hülle (24.12.2026): die Decke über dem unbeheizten Keller, ohne Keller der Boden gegen
// Erdreich. Die Schichten kennt niemand – gerechnet wird mit dem amtlichen Pauschalwert der ganzen Decke aus dem Katalog der
// Bestandsaufbauten, verbessert um eine nachträgliche Dämmung (Bekanntmachung 8.10.2020, 3.3: 1/U = 1/U₀ + d/λ). Welche Decke es ist, bleibt
// offen, bis jemand nachgesehen hat; ob sie gedämmt ist, sagt die Erhebung des IWU. Gedämmt wird die Kellerdecke von unten, aus der Vorlage
// „Kellerdeckendämmung“ des Baukastens; eine vorhandene Dämmung geht vorher (Vorlage „Dämmung ausbauen“). Reine Rechnung.
import { rundAuf } from '../../kern/werttext';
import { optionText, standardWahl, type Teil as Position, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { komma, wandUrsprung, type Wandlage } from './bestand';
import type { Regel } from './netz';
import { befundAn } from './schadstoffe';
import { BAUSTOFF, baustoffVon, waermeleitstufe } from './stoffe';
import { rueckbauAus } from './vergleich';
import { type Element, type Katalog, type Teilelement } from './wand';
import { flaecheRegel } from './groessen';

/** Eine Dämmung der Vorlage: Dicke und Rechenwert stehen in ihrem Text („EPS WLS 035 …, 100 mm“). Ohne beides lässt sie sich nicht rechnen und fehlt. */
export interface Kellerwahl { wert: string; text: string; cm: number; lambda: number }
const DAEMMUNG = /dämmung/i;
export const kellerWahlen = (v: VorlageDaten | undefined): Kellerwahl[] => (v?.schichten.find((s) => DAEMMUNG.test(s.name))?.optionen ?? []).flatMap((o) => {
  const t = optionText(o), lambda = waermeleitstufe(t), d = /(\d+) mm/.exec(t); return lambda && d ? [{ wert: o.k, text: t, cm: Number(d[1]) / 10, lambda }] : []; });

/** U-Wert eines Bauteils mit einer zusätzlichen Dämmschicht. */
export const mitDaemmung = (u0: number, cm: number, lambda: number): number => (cm > 0 ? 1 / (1 / u0 + cm / 100 / lambda) : u0);

/** Was aus der Kellerdecke wird: ihre Schichten danach (von oben nach unten), der U-Wert, und was vorher zurückgebaut wird. */
export interface Kellerweg { ziel: Wandlage[]; u: number; rueckbau: { lage: string; text: string; variante: string; teile: Position[] }[] }
export function kellerweg(k: Katalog, bestand: Wandlage[], u: number, wie: string): Kellerweg | null {
  if (wie === 'keine') return { ziel: bestand, u, rueckbau: [] };
  const v = k.vorlagen.kellerdecke, w = kellerWahlen(v).find((x) => x.wert === wie), decke = bestand[0]!, alt = bestand[1];
  if (!v || !w) return null;
  const wahl = standardWahl(v), o = v.schichten.find((s) => DAEMMUNG.test(s.name))!.optionen.find((x) => x.k === w.wert)!;
  const dazu = v.schichten.flatMap((s, i): Wandlage[] => { const x = s.optionen[wahl[i] ?? 0]; return DAEMMUNG.test(s.name) || !x?.teile.length ? [] : [{ id: `keller:${s.name}`, name: s.name, text: optionText(x), teile: x.teile, schicht: false }]; });
  // das Material der alten Dämmung ist nicht bekannt: die kleinste Variante, die ihre Dicke fasst
  const b = alt && befundAn(k.schadstoffe ?? [], k.befunde?.unten)(alt);
  const ab = alt && k.vorlagen.daemmungRueckbau ? rueckbauAus(k.vorlagen.daemmungRueckbau, { art: 'daemmung', ...(b?.material ? { material: b.material } : {}), mass: rundAuf((alt.d ?? 0) * 100, 1) }, b?.verdacht) : null;
  if (alt && !ab) { k.luecke?.(`Rückbau „${alt.text}“: Der Katalog hat dafür keine Variante`); return null; }
  return { ziel: [decke, ...dazu, { id: 'daemmung', name: 'Dämmung unter der Decke', text: w.text, teile: [...o.teile, ...v.fest], schicht: true, d: w.cm / 100, r: w.cm / 100 / w.lambda, art: 'daemmung' }],
    u: mitDaemmung(decke.uAmtlich!, w.cm, w.lambda), rueckbau: alt && ab ? [{ lage: alt.id, text: alt.text, variante: ab.variante, teile: ab.teile }] : [] };
}

/** Die Regeln der unteren Grenze; `e.art`: Kellerdecke oder Boden (der bleibt, wie er ist). */
export function untenRegeln(e: Element, h: string, k: Katalog, gemessen = false): Regel<unknown>[] {
  const n = (x: string) => `${e.id}.${x}`, hn = (x: string) => `${h}.${x}`, z = (x: unknown) => Number(x), decke = e.art === 'kellerdecke';
  const bau = decke ? [hn('kellerdecke'), hn('kd_gedaemmt'), hn('kd_daemmung_cm')] : [];
  return [
    flaecheRegel(e.id, gemessen),
    { ziel: hn('unten_lagen'), aus: bau, rechne: (v): Wandlage[] | null => {
      const r = wandUrsprung(decke ? k.bestand.unten?.kellerdecke : k.bestand.unten?.boden, (x) => v[hn(x)] as string);
      if (typeof r === 'string' || r[0]?.uAmtlich == null) { k.luecke?.(`${e.name} – ${typeof r === 'string' ? r : 'kein Pauschalwert'}`); return null; }
      const cm = decke && v[bau[1]!] === 'ja' ? z(v[bau[2]!]) : 0;
      return [{ ...r[0], name: e.name }, ...(cm > 0 ? [{ id: 'daemmung', name: 'Dämmung unter der Decke', text: `vorhandene Dämmung ${komma(cm)} cm`, teile: [], schicht: true, stoff: BAUSTOFF.daemmungAlt, d: cm / 100, art: 'daemmung' as const }] : [])];
    }, text: decke ? 'die Kellerdecke im Bestand: Bauart aus dem Katalog der Bestandsaufbauten, dazu eine nachträgliche Dämmung' : 'der Boden gegen Erdreich aus dem Katalog der Bestandsaufbauten' },
    { ziel: hn('unten_u_bestand'), aus: [hn('unten_lagen')], rechne: (v) => { const [decke, alt] = v[hn('unten_lagen')] as [Wandlage, Wandlage?], lambda = alt ? baustoffVon(k, alt.stoff!, alt.text)?.lambda : null;
      return !alt ? decke.uAmtlich! : lambda ? mitDaemmung(decke.uAmtlich!, alt.d! * 100, lambda) : null; }, text: 'amtlicher Pauschalwert, mit nachträglicher Dämmung (Bekanntmachung zur Datenaufnahme im Wohngebäudebestand, Tabelle 2 und 3.3)' },
    { ziel: hn('unten_weg'), aus: decke ? [hn('unten_lagen'), hn('unten_u_bestand'), hn('ziel_kellerdecke_daemmung')] : [hn('unten_lagen'), hn('unten_u_bestand')],
      rechne: (v) => kellerweg(k, v[hn('unten_lagen')] as Wandlage[], z(v[hn('unten_u_bestand')]), decke ? String(v[hn('ziel_kellerdecke_daemmung')]) : 'keine'), text: 'neue Dämmung von unten aus der Vorlage „Kellerdeckendämmung“, eine vorhandene geht vorher' },
    { ziel: hn('unten_u_ziel'), aus: [hn('unten_weg')], rechne: (v) => (v[hn('unten_weg')] as Kellerweg).u, text: 'Pauschalwert der Decke mit der neuen Dämmung' },
    { ziel: n('teile'), aus: [n('flaeche'), hn('unten_weg')], rechne: (v): Teilelement[] | null => {
      const w = v[hn('unten_weg')] as Kellerweg, f = z(v[n('flaeche')]), je = [...w.rueckbau.flatMap((r) => r.teile), ...w.ziel.flatMap((l) => l.teile)].map(([code, faktor]) => ({ faktor, preis: k.preis(code) }));
      return je.some((x) => !x.preis) ? null : je.map((x): Teilelement => ({ element: e.id, art: 'keller', menge: f * x.faktor, einheit: x.preis!.einheit, preis: x.preis! }));
    }, text: 'Positionen der Schichten mal Deckenfläche' },
  ];
}
