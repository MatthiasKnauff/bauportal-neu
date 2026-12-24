// Gebäudewissen, Ebene 4 – Fenster (24.12.2026; vereinbarte Folge: Außenwand, Fenster, Bodenaufbau, Dachausbau). Wie die Außenwand: Was im
// Bestand eingebaut ist, folgt aus Verglasung und Rahmen – nach der Erhebung des IWU und dem Katalog der Bestandsaufbauten, bis jemand
// nachgesehen hat. Der U-Wert ist der amtliche Pauschalwert des Fensters (Bekanntmachung 8.10.2020, Tabelle 3). Das Neue kommt aus der Vorlage
// „Fenstertausch Bestand“ des Baukastens, der Ausbau aus der Vorlage „Fenster ausbauen“, nach dem Rahmen des Bestands. Reine Rechnung.
import { optionText, standardWahl, type Teil as Position, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { wandUrsprung, type Wandlage } from './bestand';
import type { Regel } from './netz';
import { rueckbauAus, type Rueckbau } from './vergleich';
import type { Element, Katalog, Teilelement } from './wand';

/** Ein neues Fenster der Vorlage, zwischen denen gewählt wird: ihr Kürzel, der Text und der U-Wert, den der Text nennt („Uw 0,95“). Eine
 *  Option ohne U-Wert im Text (Kastenfenster fürs Denkmal) lässt sich nicht rechnen und fehlt. */
export interface Fensterwahl { wert: string; text: string; u: number }
const NEU = /fenster neu/i;
export const fensterWahlen = (v: VorlageDaten | undefined): Fensterwahl[] => (v?.schichten.find((s) => NEU.test(s.name))?.optionen ?? []).flatMap((o) => {
  const m = /Uw\s*(\d+(?:,\d+)?)/.exec(optionText(o)); return m ? [{ wert: o.k, text: optionText(o), u: Number(m[1]!.replace(',', '.')) }] : []; });

/** Was je m² Fenster neu entsteht (Schichten mit ihren Positionen) und was dafür ausgebaut wird. null: Eine Vorlage oder Position fehlt. */
export interface Fenstertausch { neu: Wandlage[]; ausbau: Rueckbau; stueck: number }
/** Die Vorlage gilt je Fenster; wie groß es ist, sagt die Menge ihres Fensters in m². Gerechnet wird je m²: die Fensterfläche ist, was bekannt ist.
 *  Wird die Fassade zugleich gedämmt, bringt das WDVS die Fensterbänke mit – hier bleiben sie dann. Den Ausbau, den die Vorlage mitführt, nimmt
 *  die Rückbau-Vorlage nach dem Rahmen: sonst zählte er doppelt. */
export function fenstertausch(k: Katalog, bestand: Wandlage, wahl: string, wdvs: boolean): Fenstertausch | null {
  const v = k.vorlagen.fenstertausch, r = k.vorlagen.fensterausbau, i = v?.schichten.findIndex((s) => NEU.test(s.name)) ?? -1, j = v && i >= 0 ? v.schichten[i]!.optionen.findIndex((o) => o.k === wahl) : -1;
  if (!v || !r || j < 0) return null;
  const ab = standardWahl(v), stueck = v.schichten[i]!.optionen[j]!.teile[0]?.[1] ?? 0;
  if (!(stueck > 0)) return null;
  const jeM2 = (teile: Position[]): Position[] => teile.map(([code, menge]) => [code, menge / stueck]);
  const neu = v.schichten.flatMap((s, n): Wandlage[] => {
    const bank = /fensterb/i.test(s.name) && wdvs ? s.optionen.findIndex((o) => !o.teile.length) : -1, o = s.optionen[n === i ? j : bank >= 0 ? bank : ab[n]!];
    return o?.teile.length ? [{ id: n === i ? bestand.id : `fenster:${s.name}`, name: n === i ? bestand.name : s.name, text: optionText(o), teile: jeM2(o.teile), schicht: n === i }] : [];
  });
  const fest = v.fest.filter(([code]) => !/ausbauen/i.test(k.preis(code)?.kurz ?? ''));
  const ausbau = rueckbauAus(r, { art: 'fenster', material: bestand.material, mass: stueck });   // der Rahmen in der Schreibweise der Rückbau-Vorlage: holz, kunststoff, metall
  if (!ausbau) { k.luecke?.(`Ausbau „${bestand.text}“: Der Katalog hat dafür keine Variante`); return null; }
  return { neu: [...neu, ...(fest.length ? [{ id: 'fenster:Einbau', name: 'Einbau', text: 'Anschluss abdichten, schützen', teile: jeM2(fest), schicht: false }] : [])], ausbau: { ...ausbau, teile: jeM2(ausbau.teile) }, stueck };
}

/** Die Regeln der Fenster: Die Fläche ist die Öffnungsfläche ihrer Wand (`an`); Verglasung und Rahmen gelten für das ganze Haus. */
export function fensterRegeln(h: string, k: Katalog, fenster: Element[]): Regel<unknown>[] {
  const hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x), wahlen = fensterWahlen(k.vorlagen.fenstertausch);
  const flaechen = fenster.map((f) => `${f.id}.flaeche`);
  return [
    ...fenster.map((f): Regel<unknown> => ({ ziel: `${f.id}.flaeche`, aus: [`${f.an}.oeffnungen_m2`], rechne: (v) => z(v[`${f.an}.oeffnungen_m2`]), text: 'Öffnungen der Wand' })),
    { ziel: hn('fenster_m2'), aus: flaechen, rechne: (v) => flaechen.reduce((s, n) => s + z(v[n]), 0), text: 'Fensterfläche aller Geschosse' },
    { ziel: hn('fenster_lagen'), aus: [hn('verglasung'), hn('rahmen')], rechne: (v) => {
      const r = wandUrsprung(k.bestand.fenster?.[String(v[hn('verglasung')])], (e) => v[hn(e)] as string);
      if (typeof r === 'string') { k.luecke?.(`Fenster – ${r}`); return null; }
      return r.map((l) => ({ ...l, material: String(v[hn('rahmen')]).toLowerCase() }));
    }, text: 'das Fenster im Bestand: Verglasung und Rahmen aus dem Katalog der Bestandsaufbauten' },
    { ziel: hn('fenster_u_bestand'), aus: [hn('fenster_lagen')], rechne: (v) => (v[hn('fenster_lagen')] as Wandlage[])[0]?.uAmtlich ?? null, text: 'amtlicher Pauschalwert des Fensters (Bekanntmachung zur Datenaufnahme im Wohngebäudebestand, Tabelle 3)' },
    { ziel: hn('fenster_u_ziel'), aus: [hn('fenster_u_bestand'), hn('ziel_fenster')], rechne: (v) => (v[hn('ziel_fenster')] === 'keine' ? z(v[hn('fenster_u_bestand')]) : wahlen.find((w) => w.wert === v[hn('ziel_fenster')])?.u ?? null), text: 'U-Wert des neuen Fensters, wie die Vorlage ihn nennt' },
    { ziel: hn('fenster_tausch'), aus: [hn('fenster_lagen'), hn('ziel_fenster'), hn('ziel_daemmung_cm')], rechne: (v): Fenstertausch | 'bleibt' | null =>
      (v[hn('ziel_fenster')] === 'keine' ? 'bleibt' : fenstertausch(k, (v[hn('fenster_lagen')] as Wandlage[])[0]!, String(v[hn('ziel_fenster')]), z(v[hn('ziel_daemmung_cm')]) > 0)), text: 'je m² Fenster: Einbau, Leibung und Fensterbank aus der Vorlage „Fenstertausch Bestand“, Ausbau nach dem Rahmen' },
    { ziel: hn('fenster_teile'), aus: [...flaechen, hn('fenster_tausch')], rechne: (v): Teilelement[] | null => {
      const t = v[hn('fenster_tausch')] as Fenstertausch | 'bleibt'; if (t === 'bleibt') return [];
      const je: { code: string; faktor: number }[] = [...t.ausbau.teile, ...t.neu.flatMap((l) => l.teile)].map(([code, faktor]) => ({ code, faktor }));
      const preise = je.map((x) => k.preis(x.code)); if (preise.some((p) => !p)) return null;
      return fenster.flatMap((f) => je.map((x, i): Teilelement => ({ element: f.id, art: 'fenster', menge: z(v[`${f.id}.flaeche`]) * x.faktor, einheit: preise[i]!.einheit, preis: preise[i]! })));
    }, text: 'Positionen je m² mal Fensterfläche' },
  ];
}
