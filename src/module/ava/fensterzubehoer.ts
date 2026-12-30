// Zubehör der Fenster (Entscheidung 06.12.2026): Was ein Fenster haben kann (Fensterbank innen/außen, Rollladen, Sonnenschutz, frei
// erweiterbar), steht einmal je Liste als Zeilen der Vorbemerkung – je Art eine oder mehrere Ausführungen, frei geschrieben oder aus den
// Kataloge (Nummer, Kurztext, Einheit, Preis). Je Fenster wird nur gewählt: nein oder welche Ausführung. Daraus entstehen im LV die
// Zeilen der Systembeschreibung und je Ausführung eine Position mit der Menge aus den Fenstern (Meter aus den Breiten oder Stück).
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import { zahlLesen } from '../../kern/modell';
import type { Werte } from '../../kern/modell';
import { inMm } from './fensterbau';
import { jsonAus, rund2, kommaText } from '../../kern/werttext';

/** Eine Position der Kataloge; die Geschwister derselben Grundposition sind ihre Varianten (Tiefe, Ausladung, „TH≤12m“ …). */
export interface Variante { code: string; kurz: string; einheit?: string; ep?: number | null }
/** Ausführung: freier Text oder Position der Kataloge. Mit „varianten“ wählt das Bauportal die passende Variante aus den Katalogen des
 *  Gebäudes (Wanddicke der Fenster, Traufhöhe) – als Vorschlag; „hand“: von Hand gewählt, dann bleibt es dabei (Entscheidung 07.12.2026). */
export interface Ausfuehrung { name: string; frei?: string; code?: string; kurz?: string; einheit?: string; ep?: number | null; varianten?: Variante[]; hand?: boolean }
/** Was vom Gebäude bekannt ist (Traufhöhe in m aus dem Gebäudemodell). */
export interface Gebaeudedaten { traufhoehe?: number | null }
export interface ZubehoerArt { k: string; titel: string; mehr: string; eh: 'm' | 'St'; ausf: Ausfuehrung[] }

/** Ab Werk (wie im Mock 06.12.2026) – die Liste kann sie ändern, löschen und weitere anlegen. */
export const ZUBEHOER_AB_WERK: ZubehoerArt[] = [
  { k: 'fbi', titel: 'Fensterbank innen', mehr: 'Innenfensterbänke', eh: 'm', ausf: [{ name: 'Standard', frei: 'Innenfensterbank, Ausführung nach Wahl des Bauherrn – bitte ergänzen.' }] },
  { k: 'fba', titel: 'Fensterbank außen', mehr: 'Außenfensterbänke', eh: 'm', ausf: [{ name: 'Standard', frei: 'Außenfensterbank Aluminium, mit seitlichen Abschlüssen und Antidröhnbeschichtung.' }] },
  { k: 'rollo', titel: 'Rollladen', mehr: 'Rollläden', eh: 'St', ausf: [{ name: 'Standard', frei: 'Vorbaurollladen, Aluminium-Lamellen ausgeschäumt, Elektroantrieb mit Funk.' }] },
  { k: 'sonne', titel: 'Sonnenschutz', mehr: 'Sonnenschutz', eh: 'St', ausf: [{ name: 'Raffstore', frei: 'Raffstore, Lamellen 80 mm, Elektroantrieb mit Wind- und Sonnenwächter.' }] },
];
/** Vorlagen für weitere Zeilen. */
export const ZUBEHOER_VORLAGEN: ZubehoerArt[] = [
  { k: 'insekt', titel: 'Insektenschutz', mehr: 'Insektenschutz', eh: 'St', ausf: [{ name: 'Spannrahmen', frei: 'Insektenschutz-Spannrahmen, Aluminium pulverbeschichtet, Gewebe anthrazit.' }] },
  { k: 'luefter', titel: 'Fensterlüfter', mehr: 'Fensterfalzlüfter', eh: 'St', ausf: [{ name: 'Falzlüfter', frei: 'Fensterfalzlüfter, selbstregulierend, nach Lüftungskonzept DIN 1946-6.' }] },
];

/** Die Zeilen der Vorbemerkung einer Liste (ohne eigene: ab Werk). */
export const zubehoerDerListe = (liste: Werte | undefined): ZubehoerArt[] => { const l = jsonAus<ZubehoerArt[] | null>(liste?.zubehoer, null); return Array.isArray(l) ? l : ZUBEHOER_AB_WERK; };
/** Was ein Fenster hat: je Art die Nummer der Ausführung (fehlt = nein). */
export const zubehoerDesFensters = (w: Werte): Record<string, number> => jsonAus<Record<string, number>>(w.zubehoer, {});

/** Wanddicke eines Elements in mm (eingegeben in m, cm oder mm). */
export const wandMm = (v: unknown): number => { const n = zahlLesen(v) ?? NaN; return !Number.isFinite(n) || n <= 0 ? 0 : n < 2 ? n * 1000 : n < 100 ? n * 10 : n; };
/** Nötige Tiefe der Fensterbank aus der Wanddicke: Fenster in der Wandmitte (Rahmen 70 mm), innen 20 mm, außen 40 mm Überstand. */
export const fensterbankTiefe = (k: string, wand: number): number | null => (wand > 0 && (k === 'fbi' || k === 'fba') ? Math.round((wand - 70) / 2 + (k === 'fbi' ? 20 : 40)) : null);

const MASS = /(?:Tiefe|Ausladung)\s*(?:bis|≤)\s*(\d+(?:[,.]\d+)?)\s*(mm|cm)/i, TH = /,?\s*TH\s*(≤|<=|>)\s*(\d+(?:[,.]\d+)?)\s*m\b/i;
const zahl = (t: string) => Number(t.replace(',', '.'));
/** Eine Variante zerlegt: Tiefe (mm), Grenze der Traufhöhe und der Rest des Textes (Vorgaben des Büros wie „Kante gerundet“). */
function zerlegt(v: Variante) {
  const m = MASS.exec(v.kurz), t = TH.exec(v.kurz);
  return { tiefe: m ? zahl(m[1]!) * (m[2]!.toLowerCase() === 'cm' ? 10 : 1) : null, th: t ? { bis: t[1] !== '>', m: zahl(t[2]!) } : null,
    rest: v.kurz.replace(MASS, '').replace(TH, '').replace(/[\s,]+/g, ' ').trim().toLowerCase() };
}
const meter = (x: number) => `${kommaText(rund2(x))} m`;
/** Vorschlag des Bauportals: die Variante, die Tiefe und Traufhöhe erfüllt (kleinste ausreichende Tiefe), dabei so nah wie möglich an
 *  der gewählten (gleicher Rest). Ohne Angaben zum Gebäude: keiner. */
export function varianteVorschlag(x: Ausfuehrung, bedarf: { tiefe?: number | null; traufhoehe?: number | null }): { v: Variante; grund: string } | null {
  const L = (x.varianten ?? []).map((v) => ({ v, ...zerlegt(v) }));
  if (L.length < 2 || (!bedarf.tiefe && !bedarf.traufhoehe)) return null;
  const jetzt = L.find((z) => z.v.code === x.code);
  const grund: string[] = [];
  const mitTiefe = L.filter((z) => z.tiefe !== null);
  let tiefe: number | null = null;
  if (bedarf.tiefe && mitTiefe.length) {
    const reicht = mitTiefe.filter((z) => z.tiefe! >= bedarf.tiefe!);
    tiefe = reicht.length ? Math.min(...reicht.map((z) => z.tiefe!)) : Math.max(...mitTiefe.map((z) => z.tiefe!));
    grund.push(`nötige Tiefe ${bedarf.tiefe} mm → bis ${tiefe} mm`);
  }
  const passtTh = (z: (typeof L)[number]) => !z.th || !bedarf.traufhoehe || (z.th.bis ? bedarf.traufhoehe <= z.th.m : bedarf.traufhoehe > z.th.m);
  const wert = (z: (typeof L)[number]) => (tiefe !== null && z.tiefe !== tiefe ? 100 : 0) + (passtTh(z) ? 0 : 50)
    + (bedarf.traufhoehe && L.some((y) => y.th && passtTh(y)) && !z.th ? 10 : 0) + (jetzt && z.rest !== jetzt.rest ? 5 : 0);
  const best = [...L].sort((a, b) => wert(a) - wert(b))[0]!;
  if (bedarf.traufhoehe && L.some((z) => z.th)) grund.push(`Traufhöhe ${meter(bedarf.traufhoehe)}${best.th ? ` → TH${best.th.bis ? '≤' : '>'}${meter(best.th.m).replace(' m', 'm')}` : ''}`);
  if (jetzt && best.rest === jetzt.rest && jetzt.rest !== zerlegt({ code: '', kurz: L[0]!.v.kurz }).rest) grund.push('übrige Ausführung wie gewählt');
  return { v: best.v, grund: grund.join('; ') };
}
/** Was gilt: von Hand gewählt oder ohne Varianten – die Ausführung selbst, sonst der Vorschlag aus den Fenstern (größte nötige Tiefe) und dem Gebäude. */
export function wirksam(a: ZubehoerArt, x: Ausfuehrung, fenster: { werte: Werte }[], g: Gebaeudedaten = {}): Ausfuehrung & { grund?: string } {
  if (x.hand || !x.varianten?.length) return x;
  const tiefen = fenster.map((f) => fensterbankTiefe(a.k, wandMm(f.werte.wand))).filter((t): t is number => t !== null);
  const vor = varianteVorschlag(x, { tiefe: tiefen.length ? Math.max(...tiefen) : null, traufhoehe: g.traufhoehe });
  return vor ? { ...x, code: vor.v.code, kurz: vor.v.kurz, einheit: vor.v.einheit ?? x.einheit, ep: vor.v.ep ?? null, grund: vor.grund } : x;
}

/** Text der Ausführung (aus den Katalogen der Kurztext mit Nummer, sonst der freie Text). */
export const ausfuehrungText = (a: Ausfuehrung) => (a.code ? `${a.kurz ?? ''} (${a.code})` : a.frei ?? '').trim();

/** Zeilen der Systembeschreibung: je verwendeter Ausführung „Innenfensterbänke: …“. */
export function zubehoerVorbemerkung(arten: ZubehoerArt[], fenster: { werte: Werte }[], g: Gebaeudedaten = {}): string[] {
  const z: string[] = [];
  for (const a of arten) a.ausf.forEach((x, j) => {
    const L = fenster.filter((f) => zubehoerDesFensters(f.werte)[a.k] === j);
    if (L.length) z.push(`${a.mehr}${a.ausf.length > 1 ? ` – ${x.name}` : ''}: ${ausfuehrungText(wirksam(a, x, L, g))}`);
  });
  return z;
}

/** Hinweis im Text jeder Zubehörposition (Wunsch 11.12.2026): die Maße sind die der Fenster – ohne Zugabe (vorher bei der Fensterbank innen 50 mm). */
/** Maßhinweis je Zubehörart (14.12.2026: vorher ein Satz für alle – Fensterbank-Einbindung stand auch beim Rollladen). */
export function zubehoerMasshinweis(k: string): string {
  const grund = 'Maße: Es gelten die Maße der Fenster (Breite × Höhe laut Einbauposition).';
  if (k.startsWith('fb')) return `${grund} Seitliche Einbindung der Fensterbank sowie End- und Kopfstücke sind einzukalkulieren.`;
  if (k.startsWith('rollo')) return `${grund} Die Größe des Rollladens entspricht dem Fenster; die Einbindung des Rollladenkastens ist einzukalkulieren.`;
  if (k.startsWith('sonne')) return `${grund} Die Größe des Sonnenschutzes entspricht dem Fenster.`;
  return grund;
}
/** Je Ausführung eine Position: Menge in m (Summe der Fensterbreiten, je Stück) oder in Stück. */
export function zubehoerPositionen(arten: ZubehoerArt[], fenster: { id: string; werte: Werte }[], g: Gebaeudedaten = {}): { k: string; j: number; kurztext: string; menge: number; einheit: string; code?: string; ep?: number | null; herkunft: string[]; stueck: number }[] {
  const aus: ReturnType<typeof zubehoerPositionen> = [];
  for (const a of arten) a.ausf.forEach((x0, j) => {
    const L = fenster.filter((f) => zubehoerDesFensters(f.werte)[a.k] === j);
    if (!L.length) return;
    const x = wirksam(a, x0, L, g);
    const stk = (f: { werte: Werte }) => Math.max(1, Math.round(Number(f.werte.anzahl ?? 1)) || 1);
    const stueck = L.reduce((s, f) => s + stk(f), 0), menge = a.eh === 'm' ? Math.round(L.reduce((s, f) => s + inMm(f.werte.b) * stk(f), 0) / 10) / 100 : stueck;
    aus.push({ k: a.k, j, kurztext: x.code ? (x.kurz ?? a.titel) : `${a.titel}${a.ausf.length > 1 ? ` – ${x.name}` : ''} gemäß Vorbemerkung`, menge, einheit: x.einheit || a.eh, code: x.code, ep: x.ep ?? null, herkunft: L.map((f) => f.id), stueck });
  });
  return aus;
}
