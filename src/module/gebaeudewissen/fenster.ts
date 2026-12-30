// Gebäudewissen, Ebene 4 – Fenster (24.12.2026; vereinbarte Folge: Außenwand, Fenster, Bodenaufbau, Dachausbau). Wie die Außenwand: Was im
// Bestand eingebaut ist, folgt aus Verglasung und Rahmen – nach der Erhebung des IWU und dem Katalog der Bestandsaufbauten, bis jemand
// nachgesehen hat. Der U-Wert ist der amtliche Pauschalwert des Fensters (Bekanntmachung 8.10.2020, Tabelle 3). Das Neue kommt aus der Vorlage
// „Fenstertausch Bestand“ des Baukastens, der Ausbau aus der Vorlage „Fenster ausbauen“, nach dem Rahmen des Bestands. Reine Rechnung.
import { optionText, standardWahl, type Teil as Position, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { wandUrsprung, type Wandlage } from './bestand';
import type { Regel } from './netz';
import { rueckbauAus, type Rueckbau } from './vergleich';
import { WOHNUNGSANTEIL } from './flaechen';
import { type Katalog, type Teilelement } from './wand';
import { FLAECHE, beiOrt } from './groessen';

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

/** Fenster, wie die Rechnung sie braucht: die Wand, in der sie sitzen, der Ort mit einem eigenen Ziel (sonst das des Hauses) und der ihrer Wand. `flaeche`: woraus
 *  ihre Fläche folgt – belegt, als Anteil einer Wohnung oder (null) alle Öffnungen der Wand. */
export interface Fensterlos { id: string; an: string; ort?: string; wandort?: string; flaeche: typeof FLAECHE | typeof WOHNUNGSANTEIL | null }
/** Der Tausch hängt am Ziel der Fenster und an dem ihrer Wand – ohne eigene Ziele gibt es einen für das Haus. */
export const tauschName = (f: Pick<Fensterlos, 'ort' | 'wandort'>): string => (f.ort || f.wandort ? `fenster_tausch@${f.ort ?? ''}${f.wandort ? `|${f.wandort}` : ''}` : 'fenster_tausch');
/** Die Regeln der Fenster: Verglasung und Rahmen gelten für das ganze Haus, das Ziel auch – außer in Geschossen und Wohnungen, für die etwas Eigenes gesagt ist. */
export function fensterRegeln(h: string, k: Katalog, fenster: Fensterlos[], datenblatt: { heute?: boolean; neu?: boolean } = {}): Regel<unknown>[] {
  const hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x), wahlen = fensterWahlen(k.vorlagen.fenstertausch);
  const flaechen = fenster.map((f) => `${f.id}.flaeche`), orte = [...new Set(fenster.map((f) => f.ort))], alleOrte = orte.includes(undefined) ? orte : [undefined, ...orte], lose = [...new Map(fenster.map((f) => [tauschName(f), f])).values()];
  return [
    ...fenster.map((f): Regel<unknown> => { const ziel = `${f.id}.flaeche`, wand = `${f.an}.oeffnungen_m2`, eigen = `${f.id}.${f.flaeche}`;
      return f.flaeche === FLAECHE ? { ziel, aus: [eigen], rechne: (v) => z(v[eigen]), text: 'Fensterfläche aus dem Plan' } : f.flaeche ? { ziel, aus: [wand, eigen], rechne: (v) => z(v[wand]) * z(v[eigen]), text: 'Öffnungen des Geschosses × Anteil der Wohnung' } : { ziel, aus: [wand], rechne: (v) => z(v[wand]), text: 'Öffnungen der Wand' }; }),
    { ziel: hn('fenster_m2'), aus: flaechen, rechne: (v) => flaechen.reduce((s, n) => s + z(v[n]), 0), text: 'Fensterfläche aller Geschosse' },
    { ziel: hn('fenster_lagen'), aus: [hn('verglasung'), hn('rahmen')], rechne: (v) => {
      const r = wandUrsprung(k.bestand.fenster?.[String(v[hn('verglasung')])], (e) => v[hn(e)] as string);
      if (typeof r === 'string') { k.luecke?.(`Fenster – ${r}`); return null; }
      return r.map((l) => ({ ...l, material: String(v[hn('rahmen')]).toLowerCase() }));
    }, text: 'das Fenster im Bestand: Verglasung und Rahmen aus dem Katalog der Bestandsaufbauten' },
    // ein U-Wert laut Datenblatt (fenster_uw, fenster_uw_neu) geht dem amtlichen Pauschalwert und dem der Vorlage vor
    datenblatt.heute ? { ziel: hn('fenster_u_bestand'), aus: [hn('fenster_uw')], rechne: (v) => z(v[hn('fenster_uw')]), text: 'U-Wert des Fensters laut Datenblatt' } : { ziel: hn('fenster_u_bestand'), aus: [hn('fenster_lagen')], rechne: (v) => (v[hn('fenster_lagen')] as Wandlage[])[0]?.uAmtlich ?? null, text: 'amtlicher Pauschalwert des Fensters (Bekanntmachung zur Datenaufnahme im Wohngebäudebestand, Tabelle 3)' },
    ...alleOrte.map((o): Regel<unknown> => { const was = hn(beiOrt('ziel_fenster', o)); return { ziel: hn(beiOrt('fenster_u_ziel', o)), aus: [hn('fenster_u_bestand'), was, ...(datenblatt.neu ? [hn('fenster_uw_neu')] : [])], rechne: (v) => (v[was] === 'keine' ? z(v[hn('fenster_u_bestand')]) : datenblatt.neu ? z(v[hn('fenster_uw_neu')]) : wahlen.find((w) => w.wert === v[was])?.u ?? null), text: 'U-Wert des neuen Fensters, wie die Vorlage ihn nennt' }; }),
    ...lose.map((f): Regel<unknown> => { const was = hn(beiOrt('ziel_fenster', f.ort)), wand = hn(beiOrt('ziel_daemmung_cm', f.wandort)); return { ziel: hn(tauschName(f)), aus: [hn('fenster_lagen'), was, wand], rechne: (v): Fenstertausch | 'bleibt' | null =>
      (v[was] === 'keine' ? 'bleibt' : fenstertausch(k, (v[hn('fenster_lagen')] as Wandlage[])[0]!, String(v[was]), z(v[wand]) > 0)), text: 'je m² Fenster: Einbau, Leibung und Fensterbank aus der Vorlage „Fenstertausch Bestand“, Ausbau nach dem Rahmen' }; }),
    ...(orte.some((o) => o) ? [{ ziel: hn('fenster_u_ziel_alle'), aus: [...flaechen, ...orte.map((o) => hn(beiOrt('fenster_u_ziel', o)))], rechne: (v: Record<string, unknown>) => { const ganz = flaechen.reduce((s, n) => s + z(v[n]), 0); return ganz > 0 ? fenster.reduce((s, f) => s + z(v[`${f.id}.flaeche`]) * z(v[hn(beiOrt('fenster_u_ziel', f.ort))]), 0) / ganz : null; }, text: 'U-Werte danach, nach Fläche gemittelt' } satisfies Regel<unknown>] : []),
    { ziel: hn('fenster_teile'), aus: [...flaechen, ...lose.map((f) => hn(tauschName(f)))], rechne: (v): Teilelement[] | null => {
      const aus: Teilelement[] = [];
      for (const f of fenster) {
        const t = v[hn(tauschName(f))] as Fenstertausch | 'bleibt'; if (t === 'bleibt') continue;
        const je: { code: string; faktor: number }[] = [...t.ausbau.teile, ...t.neu.flatMap((l) => l.teile)].map(([code, faktor]) => ({ code, faktor }));
        for (const x of je) { const preis = k.preis(x.code); if (!preis) return null; aus.push({ element: f.id, art: 'fenster', menge: z(v[`${f.id}.flaeche`]) * x.faktor, einheit: preis.einheit, preis }); }
      }
      return aus;
    }, text: 'Positionen je m² mal Fensterfläche' },
  ];
}
