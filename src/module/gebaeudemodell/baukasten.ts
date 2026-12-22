// Bauteil-Baukasten → Aufbau (wie im bisherigen Bauportal): Eine Vorlage hat Schichten, jede Schicht Optionen, jede Option hängt mit
// einem Mengenfaktor an Positionen der Positionsdatenbank (Menge der Position je Einheit des Bauteils). Gewählt wird je Schicht eine
// Option; daraus werden die Schichten des Aufbaus. Preis eines Aufbaus = Σ Faktor × Einheitspreis der Positionen (von, Mittel, bis).
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { schichtAngaben, zeichenSchicht } from './schichtangaben';

export type Teil = [string, number];
/** Eine Option einer Schicht. Nur im Rückbau (Bauteil-Baukasten ab Fassung 2): `deckt` – Schichtarten, die der Abbruch mit abdeckt, die
 *  Hauptschicht zuerst; `material` – wofür die Variante gilt (Abbruch: Material der Schicht, Entsorgung: der Abfall); `bis` – größte Dicke
 *  in cm, bei `mass` „m2“ größte Fläche in m²; `schadstoff` – nur bei diesem Verdacht (Schlüssel wie gebaeudewissen/schichtarten.ts). */
export interface Option { k: string; t: string; teile: Teil[]; std?: boolean; deckt?: string[]; material?: string; bis?: number; mass?: string; schadstoff?: string;
  /** Nur im Bestand (Katalog „Bestandsaufbauten nach Baualter“): `w` – Wert der Eigenschaft, die zwischen den Optionen der Schicht unterscheidet
   *  („Vollziegel“); `art` – Schichtart; `stoff` – Kennung im Katalog „Baustoffe“; `d` – Dicke in cm; `jahre` – Bauzeit, in der die Option üblich
   *  ist (von, bis); `u` – amtlicher Pauschalwert der ganzen Wand als Paare [ab Baujahr, W/(m²K)]; `quelle`, `hinweis`. */
  w?: string; art?: string; stoff?: string; d?: number; jahre?: [number, number]; u?: [number, number][]; quelle?: string; hinweis?: string }
/** Eine Schicht mit ihren Optionen. Nur im Bestand: `id` – Stelle im Bauteil; `eig` – Eigenschaft im Gebäudewissen, die zwischen den Optionen
 *  unterscheidet; `eigDicke` – Eigenschaft für die Dicke, wenn derselbe Baustoff in mehreren Dicken vorkommt. */
export interface VorlageSchicht { name: string; optionen: Option[]; id?: string; eig?: string; eigDicke?: string }
export interface VorlageDaten { fest: Teil[]; schichten: VorlageSchicht[] }
export interface Preis { von: number; mittel: number; bis: number; fehlt: string[] }
type E = { id: string; werte: Werte };

/** Schichten und Optionen einer Vorlage aus ihrem Feld „aufbau“. */
export function vorlageLesen(json: unknown): VorlageDaten {
  const d = JSON.parse(String(json ?? '{}')) as Partial<VorlageDaten>;
  return { fest: d.fest ?? [], schichten: (d.schichten ?? []).map((s) => ({ name: s.name, ...(s.id ? { id: s.id } : {}), ...(s.eig ? { eig: s.eig } : {}), ...(s.eigDicke ? { eigDicke: s.eigDicke } : {}),
    optionen: s.optionen.map((o) => ({ k: o.k ?? '', t: o.t ?? '', teile: o.teile ?? [], std: o.std,
      ...(o.deckt ? { deckt: o.deckt } : {}), ...(o.material ? { material: o.material } : {}), ...(o.bis != null ? { bis: o.bis } : {}), ...(o.mass ? { mass: o.mass } : {}), ...(o.schadstoff ? { schadstoff: o.schadstoff } : {}),
      ...(o.w ? { w: o.w } : {}), ...(o.art ? { art: o.art } : {}), ...(o.stoff ? { stoff: o.stoff } : {}), ...(o.d != null ? { d: o.d } : {}), ...(o.jahre ? { jahre: o.jahre } : {}), ...(o.u ? { u: o.u } : {}),
      ...(o.quelle ? { quelle: o.quelle } : {}), ...(o.hinweis ? { hinweis: o.hinweis } : {}) })) })) };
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
  const schichten = d.schichten.flatMap((s, i) => {
    const o = s.optionen[wahl[i] ?? 0];
    if (!o || (!o.teile.length && o.d == null)) return [];
    // Dicke und Baustoff: was die Option selbst nennt (Bestand), sonst aus dem Optionstext (21.12.2026) – λ, ρ, μ kommen dann vom Baustoff
    const a = o.d != null ? { dicke: o.d, baustoff: o.stoff } : schichtAngaben(s.name, optionText(o)), bs = a.baustoff ? baustoffId(a.baustoff) : null;
    return [{ material: `${s.name}: ${optionText(o)}`, ...(o.teile.length ? { teile: JSON.stringify(o.teile) } : {}), ...(a.dicke != null ? { dicke: a.dicke } : {}), ...(bs ? { baustoff: bs } : {}) }];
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

/** Aufbau aus einer Vorlage: je Schicht die übliche Option, oder die, deren Text zur Regel passt (z. B. Rollladen statt Raffstore). */
/** Schicht, die eine Regel vor die Schichten der Vorlage setzt (z. B. Höhenausgleich im Bestand unter dem neuen Estrich, 21.12.2026). */
export interface Zusatzschicht { name: string; text: string; teile: Teil[] }
export function aufbauAusVorlage(v: Werte, art: string, regel?: Record<string, RegExp>, baustoffId?: (kennung: string) => string | null, davor: Zusatzschicht[] = []) {
  const d0 = vorlageLesen(v.aufbau), d: VorlageDaten = { ...d0, schichten: [...davor.map((z) => ({ name: z.name, optionen: [{ k: '', t: z.text, teile: z.teile, std: true }] })), ...d0.schichten] };
  const wahl = standardWahl(d);
  d.schichten.forEach((sch, i) => {
    const r = regel?.[sch.name];
    const j = r ? sch.optionen.findIndex((o) => r.test(o.k) || r.test(o.t)) : -1;
    if (j >= 0) wahl[i] = j;
  });
  const { aufbau, schichten } = ausVorlage(v, d, wahl, baustoffId);
  const ks = d.schichten.map((sch, i) => sch.optionen[wahl[i]!]).filter((o) => o && o.teile.length).map((o) => optionText(o!));
  return { schluessel: `${String(v.code)}:${davor.map((z) => z.teile.map((t) => t[0]).join('+')).join('|')}${davor.length ? ':' : ''}${wahl.join('.')}`, werte: { ...aufbau, art, name: [`${String(v.code)} ${String(v.name ?? '')}`, ...ks.slice(0, 2)].join(', ') }, schichten };
}

/** Dach als ein Aufbau (Entscheidung 21.12.2026): das Tragwerk (KG 361) mit Bekleidung innen (364), Dämmung und Abdichtung bzw. Deckung (363)
 *  in einem Aufbau – der Wärmeschutz rechnet den U-Wert mit der Dämmung. Die Kosten bleiben, wo sie sind: die dazugekommenen Schichten tragen
 *  keine Positionen (die hängen an ihren eigenen Bauteilen), nur das Tragwerk. Dämmung zwischen Sparren oder Balken wird eine Schicht mit
 *  Gefach (Holz, Breite und Achsmaß aus „KVH 80 × 200 mm, e ≈ 75 cm“) an der Stelle der Sparren. Reihenfolge innen → außen. */
export interface DachTeil { lage: 'innen' | 'aussen'; titel: string; schichten: Werte[] }
const ZWISCHEN = /zwischen/i;
export function dachVereinen(trag: { werte: Werte; schichten: Werte[] }, teile: DachTeil[], holz: string | null): { werte: Werte; schichten: Werte[] } {
  const ohneKosten = (s: Werte): Werte => { const { teile: _t, ...rest } = s; return rest; };
  // nur Schichten, die man zeichnet – Entwässerung, Anschlüsse u. ä. bleiben beim eigenen Bauteil
  const zeichnet = (s: Werte) => zeichenSchicht(String(s.material ?? '').split(':')[0]!.trim());
  const innen = teile.filter((t) => t.lage === 'innen').flatMap((t) => t.schichten.filter(zeichnet).map(ohneKosten));
  const aussen: Werte[] = [], gefach: Werte[] = [];
  for (const t of teile.filter((x) => x.lage === 'aussen')) for (const s of t.schichten.filter(zeichnet)) (ZWISCHEN.test(String(s.material ?? '')) ? gefach : aussen).push(ohneKosten(s));
  const mitte = trag.schichten.map((s) => {
    const m = String(s.material ?? ''), q = /(\d+)\s*×\s*(\d+)\s*mm/.exec(m), e = /e\s*≈?\s*(\d+(?:,\d+)?)\s*cm/.exec(m);
    const d = gefach.shift();
    if (!d || !holz || !q || !/sparren|balken|kvh/i.test(m)) { if (d) gefach.unshift(d); return s; }
    return <Werte>{ ...d, material: `${m.split(':')[0]}: ${m.split(':').slice(1).join(':').trim()} mit ${String(d.material ?? '').split(':').slice(1).join(':').trim()}`, teile: s.teile ?? null,
      dicke: Number(d.dicke) || Number(q[2]) / 10, gefach_baustoff: holz, gefach_breite: Number(q[1]) / 10, ...(e ? { gefach_abstand: Number(e[1]!.replace(',', '.')) } : {}) };
  });
  const schichten = [...innen, ...mitte, ...gefach, ...aussen].map((s, i) => ({ ...s, reihe: i + 1 }));
  const name = [String(trag.werte.name ?? '').split(',')[0], ...teile.map((t) => t.titel)].join(' + ');
  return { werte: { ...trag.werte, name }, schichten };
}
