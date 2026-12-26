// Bauteil-Baukasten → Aufbau (wie im bisherigen Bauportal): Eine Vorlage hat Schichten, jede Schicht Optionen, jede Option hängt mit
// einem Mengenfaktor an Positionen der Positionsdatenbank (Menge der Position je Einheit des Bauteils). Gewählt wird je Schicht eine
// Option; daraus werden die Schichten des Aufbaus. Preis eines Aufbaus = Σ Faktor × Einheitspreis der Positionen (von, Mittel, bis).
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { schichtAngaben } from './schichtangaben';

export type Teil = [string, number];
/** Holz in einer Ebene (Ständer, Sparren, Balken): Baustoff, Breite und Achsmaß in cm, Höhe in cm, wenn eine Dämmung dazwischen liegt. */
export interface Holz { s: string; b: number; a: number; h?: number }
/** Eine Lage des Querschnitts (Bauteil-Baukasten ab Fassung 4): `s` – Kennung im Katalog „Baustoffe“; `d` – Dicke in cm; `l` – Rechenwert in W/(m·K), wo der
 *  Wortlaut der Position einen eigenen nennt („WLS 032“); `o` – ihre Stelle, wenn sie von der ihrer Schicht abweicht; `t` – wie sie heißt; `holz` – das Holz in
 *  ihrer Ebene; `zwischen` – sie liegt zwischen den Hölzern einer anderen Schicht (Sparren). */
export interface Querlage { s: string; d: number; l?: number; o?: number; t?: string; holz?: Holz; zwischen?: boolean }
/** Eine Option einer Schicht. Nur im Rückbau (Bauteil-Baukasten ab Fassung 2): `deckt` – Schichtarten, die der Abbruch mit abdeckt, die
 *  Hauptschicht zuerst; `material` – wofür die Variante gilt (Abbruch: Material der Schicht, Entsorgung: der Abfall); `bis` – größte Dicke
 *  in cm, bei `mass` „m2“ größte Fläche in m²; `schadstoff` – nur bei diesem Verdacht (Schlüssel wie gebaeudewissen/schichtarten.ts). */
export interface Option { k: string; t: string; teile: Teil[]; std?: boolean; deckt?: string[]; material?: string; bis?: number; mass?: string; schadstoff?: string;
  /** Nur im Bestand (Katalog „Bestandsaufbauten nach Baualter“): `w` – Wert der Eigenschaft, die zwischen den Optionen der Schicht unterscheidet
   *  („Vollziegel“); `art` – Schichtart; `stoff` – Kennung im Katalog „Baustoffe“; `d` – Dicke in cm; `jahre` – Bauzeit, in der die Option üblich
   *  ist (von, bis); `u` – amtlicher Pauschalwert der ganzen Wand als Paare [ab Baujahr, W/(m²K)]; `quelle`, `hinweis`. */
  w?: string; art?: string; stoff?: string; d?: number; jahre?: [number, number]; u?: [number, number][]; quelle?: string; hinweis?: string;
  /** Ab Fassung 4 des Baukastens: `lagen` – woraus die Option im Querschnitt besteht (keine: sie zählt für den Wärmedurchgang nicht); `holz` – Sparren oder Balken,
   *  zwischen denen eine andere Schicht liegt; `uw` – U-Wert eines Fensters oder einer Außentür laut Position. */
  lagen?: Querlage[]; holz?: Holz; uw?: number }
/** Eine Schicht mit ihren Optionen. Nur im Bestand: `id` – Stelle im Bauteil; `eig` – Eigenschaft im Gebäudewissen, die zwischen den Optionen
 *  unterscheidet; `eigDicke` – Eigenschaft für die Dicke, wenn derselbe Baustoff in mehreren Dicken vorkommt. `o` (ab Fassung 4) – ihre Stelle im Bauteil:
 *  von außen nach innen, an Decken und Böden von unten nach oben. */
export interface VorlageSchicht { name: string; optionen: Option[]; id?: string; eig?: string; eigDicke?: string; o?: number }
export interface VorlageDaten { fest: Teil[]; schichten: VorlageSchicht[] }
export interface Preis { von: number; mittel: number; bis: number; fehlt: string[] }
type E = { id: string; werte: Werte };

/** Schichten und Optionen einer Vorlage aus ihrem Feld „aufbau“. */
export function vorlageLesen(json: unknown): VorlageDaten {
  const d = JSON.parse(String(json ?? '{}')) as Partial<VorlageDaten>;
  return { fest: d.fest ?? [], schichten: (d.schichten ?? []).map((s) => ({ name: s.name, ...(s.id ? { id: s.id } : {}), ...(s.eig ? { eig: s.eig } : {}), ...(s.eigDicke ? { eigDicke: s.eigDicke } : {}), ...(s.o != null ? { o: s.o } : {}),
    optionen: s.optionen.map((o) => ({ k: o.k ?? '', t: o.t ?? '', teile: o.teile ?? [], std: o.std,
      ...(o.deckt ? { deckt: o.deckt } : {}), ...(o.material ? { material: o.material } : {}), ...(o.bis != null ? { bis: o.bis } : {}), ...(o.mass ? { mass: o.mass } : {}), ...(o.schadstoff ? { schadstoff: o.schadstoff } : {}),
      ...(o.w ? { w: o.w } : {}), ...(o.art ? { art: o.art } : {}), ...(o.stoff ? { stoff: o.stoff } : {}), ...(o.d != null ? { d: o.d } : {}), ...(o.jahre ? { jahre: o.jahre } : {}), ...(o.u ? { u: o.u } : {}),
      ...(o.quelle ? { quelle: o.quelle } : {}), ...(o.hinweis ? { hinweis: o.hinweis } : {}), ...(o.lagen ? { lagen: o.lagen } : {}), ...(o.holz ? { holz: o.holz } : {}), ...(o.uw != null ? { uw: o.uw } : {}) })) })) };
}

/** Positionen eines Aufbaus oder einer Schicht aus dem Feld „teile“ (JSON [[Code, Faktor] …]). */
export const teileLesen = (json: unknown): Teil[] => (json ? (JSON.parse(String(json)) as Teil[]) : []);

/** Ab Werk je Schicht die erste übliche Option (wie bisher „std“), sonst die erste. */
export const standardWahl = (d: VorlageDaten): number[] => d.schichten.map((s) => Math.max(0, s.optionen.findIndex((o) => o.std)));

/** Alle Positionen der Vorlage – für das Nachschlagen der Preise. */
export const alleCodes = (d: VorlageDaten): string[] => [...new Set([...d.fest, ...d.schichten.flatMap((s) => s.optionen.flatMap((o) => o.teile))].map((t) => t[0]))];

/** Text einer Option: Langform, sonst Kürzel, sonst „ohne“. */
export const optionText = (o: Option) => o.t || o.k || 'ohne';

/** Σ Faktor × Einheitspreis. Positionen ohne Preis (nicht im Katalog) stehen in „fehlt“. `umrechnen`: Faktor je Position auf heute und die Region. */
export function preisVon(teile: Teil[], positionen: Record<string, Werte | undefined>, umrechnen: (w: Werte) => number = () => 1): Preis {
  const p: Preis = { von: 0, mittel: 0, bis: 0, fehlt: [] };
  for (const [code, f] of teile) {
    const w = positionen[code];
    if (!w) { p.fehlt.push(code); continue; }
    const u = f * umrechnen(w);
    p.von += u * Number(w.ep_von ?? 0); p.mittel += u * Number(w.ep_mittel ?? 0); p.bis += u * Number(w.ep_bis ?? 0);
  }
  return p;
}

/** Positionen der gewählten Optionen, mit den immer enthaltenen Teilen. */
export const teileDerWahl = (d: VorlageDaten, wahl: number[]): Teil[] => [...d.fest, ...d.schichten.flatMap((s, i) => s.optionen[wahl[i] ?? 0]?.teile ?? [])];

const EINHEIT: Record<string, string> = { 'm²': 'm2', 'm³': 'm3', m: 'm', St: 'stk', psch: 'psch' };
/** Einheit der Vorlage in der Schreibweise der Bauteile (m² → m2 …). */
export const einheitBauteil = (e: string) => EINHEIT[e] ?? e;

/** Werte des Aufbaus und seiner Schichten aus einer Vorlage – Schichten ohne Positionen („ohne …“) fallen weg. Schichten des Bestands
 *  (Katalog „Bestandsaufbauten“) haben keine Positionen, nennen aber Dicke und Baustoff selbst: Sie bleiben, mit genau diesen Angaben.
 *  baustoffId: Kennung im Katalog „Baustoffe“ → Eintrag (ohne: keine Baustoffe, z. B. ohne eingespielten Katalog). */
export function ausVorlage(v: Werte, d: VorlageDaten, wahl: number[], baustoffId: (kennung: string) => string | null = () => null): { aufbau: Werte; schichten: Werte[] } {
  // Wand und Dach von außen nach innen, wie im Plan – so rechnet der Wärmeschutz das Tauwasser; der Baukasten nennt das Tragende zuerst und dazu je Schicht ihre Stelle (26.12.2026)
  const folge = d.schichten.map((s, i) => ({ s, i })); if (/^3[36]/.test(String(v.code ?? '')) && folge.every((x) => x.s.o != null)) folge.sort((x, y) => x.s.o! - y.s.o! || x.i - y.i);
  const schichten = folge.flatMap(({ s, i }) => {
    const o = s.optionen[wahl[i] ?? 0];
    if (!o || (!o.teile.length && o.d == null)) return [];
    // Dicke und Baustoff: was die Option selbst nennt (Bestand, Querschnitt aus einer Lage), sonst aus dem Optionstext (21.12.2026) – λ, ρ, μ kommen dann vom Baustoff
    const eine = o.lagen?.length === 1 ? o.lagen[0]! : null, a = o.d != null ? { dicke: o.d, baustoff: o.stoff } : eine ? { dicke: eine.d, baustoff: eine.s } : schichtAngaben(s.name, optionText(o)), bs = a.baustoff ? baustoffId(a.baustoff) : null, holz = eine?.holz && baustoffId(eine.holz.s);
    return [{ material: `${s.name}: ${optionText(o)}`, ...(o.teile.length ? { teile: JSON.stringify(o.teile) } : {}), ...(a.dicke != null ? { dicke: a.dicke } : {}), ...(bs ? { baustoff: bs } : {}), ...(bs && eine?.l != null ? { lambda: eine.l } : {}), ...(holz ? { gefach_baustoff: holz, gefach_breite: eine!.holz!.b, gefach_abstand: eine!.holz!.a } : {}) }];
  }).map((w, i) => ({ ...w, reihe: i + 1 }));
  return { aufbau: { vorlage: String(v.code ?? ''), einheit: einheitBauteil(String(v.einheit ?? '')), teile: d.fest.length ? JSON.stringify(d.fest) : null }, schichten };
}

/** Was eine Schicht aus dem Wärmeschutz mitbringt (Baustoff, λ, Dicke, Gefach …) – bleibt beim Wechsel auf eine Vorlage erhalten (Entscheidung 20.12.2026). */
export const WAERME_FELDER = ['dicke', 'lambda', 'baustoff', 'mu', 'sd', 'gefach_baustoff', 'gefach_breite', 'gefach_abstand', 'gefach_flucht'] as const;
const worte = (t: unknown): string[] => String(t ?? '').toLowerCase().split(/[^a-zäöüß]+/).filter((w) => w.length >= 4 && w !== 'ohne' && w !== 'schicht');
/** Neue Schichten aus der Vorlage mit den Angaben gleichartiger alter Schichten: gleich ist, was ein Schlüsselwort der Schichtart teilt
 *  (Vorlage „Mauerwerk: Hlz 36,5“ ↔ Plan „Mauerwerk KS“); jede alte Schicht höchstens einmal, in der Reihenfolge der neuen. */
export function waermeBehalten(neu: Werte[], alt: Werte[]): Werte[] {
  const frei = alt.map((w) => ({ w, wo: worte(w.material) }));
  return neu.map((n) => {
    const art = worte(String(n.material ?? '').split(':')[0]);
    const i = frei.findIndex((x) => x.wo.some((w) => art.includes(w)));
    if (i < 0) return n;
    const w = frei.splice(i, 1)[0]!.w;
    const mit: Werte = { ...n };
    for (const f of WAERME_FELDER) if (w[f] !== null && w[f] !== undefined && w[f] !== '') mit[f] = w[f]!;
    return mit;
  });
}

/** Preis eines Aufbaus je Einheit aus seinen Schichten und den immer enthaltenen Teilen – null, wenn keine Schicht Positionen hat. */
export function aufbauPreis(aufbau: E, schichten: E[], positionen: Record<string, Werte | undefined>, umrechnen?: (w: Werte) => number): Preis | null {
  const teile = [...teileLesen(aufbau.werte.teile), ...schichten.filter((s) => s.werte.aufbau === aufbau.id).flatMap((s) => teileLesen(s.werte.teile))];
  return teile.length ? preisVon(teile, positionen, umrechnen) : null;
}
