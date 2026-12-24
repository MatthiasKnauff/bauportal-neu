// Gebäudewissen – Schadstoff-Verdacht (Entscheidung von Matthias, 22.12.2026: „als offene Angabe mit Kostenspanne, bis ein Befund ihn bestätigt oder
// ausräumt“). Ob in einer Schicht, die zurückgebaut wird, ein Schadstoff steckt, sagt niemand ohne Probe; aus der Zeit, in der sie eingebaut wurde, folgt
// nur der Verdacht. Eine Häufigkeit dafür nennt keine der gelesenen Quellen – deshalb geht er nicht in die Mitte der Kosten ein: Er steht daneben, mit dem,
// was die Analyse kostet, und dem, was der Rückbau mehr kostet, wenn sie ihn bestätigt. Beides kommt aus den Rückbau-Vorlagen des Baukastens (Varianten
// mit `schadstoff`). Die Regeln sind Daten – sie kommen aus dem Katalog. Reine Rechnung.
import type { Teil, VorlageDaten } from '../gebaeudemodell/baukasten';
import type { Bauzeit } from './haeufigkeiten';
import { SCHADSTOFFE, type Schadstoff } from './schichtarten';
import { rueckbauAus, type Lage, type Rueckbaulage } from './vergleich';
import type { Werte } from '../../kern/modell';

/** Wann in einer Schichtart ein Schadstoff stecken kann. */
export interface Verdachtsregel {
  schadstoff: Schadstoff; /** Schichtarten (schichtarten.ts) */ arten: string[];
  /** … nur bei diesem Material, und wie es mit dem Schadstoff in der Rückbau-Vorlage heißt (eps → eps_hbcd) */ material?: string; wird?: string;
  /** eingebaut vor diesem Jahr: Verdacht */ vor: number; /** … und davor war es die Regel, nicht nur möglich */ regelVor?: number;
  grund: string; quelle: string;
}
export interface Verdacht { schadstoff: Schadstoff; lage: string; text: string; /** war damals die Regel – oder ist möglich */ regel: boolean; grund: string; quelle: string;
  /** je Einheit des Bauteils: die Analyse, und was der Rückbau bei Befund stattdessen braucht (`mit`) als ohne (`ohne`). null: Der Baukasten hat dafür keine Variante */
  analyse: Teil[]; mit: Teil[] | null; ohne: Teil[]; /** woraus die Schicht ist, weiß niemand: Der Verdacht gilt, falls sie aus diesem Material ist */ falls?: string }

/** Der Verdacht an den Schichten, die zurückgebaut werden. `gebaut`: die Bauzeit des Hauses. `spaeter`: Schichten, die auch später dazugekommen sein können
 *  (eine nachträgliche Dämmung) – für sie sagt das Baujahr nur, wann frühestens. */
export function verdachtAn<L extends Lage & { d?: number }>(regeln: Verdachtsregel[], vorlagen: VorlageDaten[], lagen: L[], gebaut: Bauzeit, spaeter: ReadonlySet<string> = new Set()): Verdacht[] {
  return lagen.flatMap((l) => (l.art && !l.hohl ? regeln.filter((r) => r.arten.includes(l.art!) && (!r.material || !l.material || r.material === l.material) && gebaut.von < r.vor) : []).map((r): Verdacht => {
    const material = l.material ?? r.material, offen = !l.material && !!r.material;
    const lage: Rueckbaulage = { art: l.art!, ...(material ? { material } : {}), ...(l.d != null ? { mass: Math.round(l.d * 1000) / 10 } : {}) };
    const v = vorlagen.find((x) => rueckbauAus(x, lage) !== undefined), ohne = v ? rueckbauAus(v, lage) : null, mit = v ? rueckbauAus(v, { ...lage, ...(r.wird ? { material: r.wird } : {}) }, [r.schadstoff]) : null;
    // die Analyse ist die Zulage der Vorlage, die für den Schadstoff da ist, gleich welches Material: Sie fällt an, damit man es weiß
    const analyse = v?.schichten.filter((s) => !s.optionen.some((o) => o.deckt)).flatMap((s) => s.optionen.find((o) => o.schadstoff === r.schadstoff && !o.material)?.teile ?? []) ?? [];
    const rest = (teile: Teil[]) => { const weg = analyse.map(([code]) => code); return teile.filter(([code]) => !weg.includes(code)); };
    const anders = mit && ohne && JSON.stringify(rest(mit.teile)) !== JSON.stringify(ohne.teile);
    return { schadstoff: r.schadstoff, lage: l.id, text: l.text, regel: !!r.regelVor && gebaut.bis < r.regelVor && !spaeter.has(l.id) && !offen, ...(offen ? { falls: r.material! } : {}), grund: r.grund, quelle: r.quelle, analyse, mit: anders ? rest(mit.teile) : null, ohne: ohne?.teile ?? [] };
  }));
}
/** Was ein Verdacht je Einheit kostet: die Analyse, und der Mehrpreis des Rückbaus, wenn sie ihn bestätigt – null, wo eine Position oder Variante fehlt. */
export function verdachtKosten(v: Verdacht, preis: (code: string) => { von: number; mittel: number; bis: number } | null): { analyse: number | null; mehr: { von: number; bis: number } | null } {
  const summe = (teile: Teil[], was: 'von' | 'mittel' | 'bis') => teile.reduce<number | null>((s, [code, menge]) => { const p = preis(code); return s == null || !p ? null : s + menge * p[was]; }, 0);
  const mit = v.mit && [summe(v.mit, 'von'), summe(v.mit, 'bis')], ohne = summe(v.ohne, 'mittel');
  return { analyse: v.analyse.length ? summe(v.analyse, 'mittel') : null, mehr: mit && mit[0] != null && mit[1] != null && ohne != null ? { von: Math.max(0, mit[0] - ohne), bis: Math.max(0, mit[1] - ohne) } : null };
}

// ---------- Regeln aus dem Katalog und Befunde am Gebäude ----------
/** Die Regeln aus den Einträgen „Schadstoff“ des Katalogs „Bestandsaufbauten nach Baualter“ (ab Fassung 3). Unlesbares fehlt. */
export const schadstoffregelnAus = (eintraege: Werte[]): Verdachtsregel[] => eintraege.filter((w) => w.bauteil === 'Schadstoff').flatMap((w) => { try { return ((JSON.parse(String(w.aufbau ?? '{}')) as { regeln?: Verdachtsregel[] }).regeln ?? []).filter((r) => r.schadstoff in SCHADSTOFFE && Array.isArray(r.arten) && r.vor > 0); } catch { return []; } });
/** Teile des Hauses, zu denen es einen Befund geben kann: Eine Probe an der Fassade sagt nichts über das Dach. */
export const BEFUNDTEILE = { wand: 'Außenwand', dach: 'Dach', unten: 'Kellerdecke' } as const;
export type Befundteil = keyof typeof BEFUNDTEILE;
/** Eigenschaft der Aussage „in diesem Teil ist der Schadstoff nachgewiesen“ (ja) oder ausgeräumt (nein). */
export const befundEigenschaft = (teil: Befundteil, stoff: Schadstoff): string => `schadstoff_${teil}_${stoff}`;
export type Befunde = Partial<Record<Befundteil, Partial<Record<Schadstoff, boolean>>>>;
/** Die Befunde aus den Aussagen am Gebäude (Bestand heute). */
export function befundeAus(eigen: { werte: Werte }[]): Befunde {
  const aus: Befunde = {};
  for (const teil of Object.keys(BEFUNDTEILE) as Befundteil[]) for (const stoff of Object.keys(SCHADSTOFFE) as Schadstoff[]) {
    const w = eigen.find((z) => z.werte.eigenschaft === befundEigenschaft(teil, stoff) && z.werte.zustand === 'bestand')?.werte.wort;
    if (w === 'ja' || w === 'nein') (aus[teil] ??= {})[stoff] = w === 'ja';
  }
  return aus;
}
/** Was ein bestätigter Befund am Rückbau einer Lage ändert: das Material, wie es mit dem Schadstoff in der Vorlage heißt, und dass deren Varianten dafür zählen. */
export const befundAn = (regeln: Verdachtsregel[], befund: Partial<Record<Schadstoff, boolean>> | undefined) => (l: Lage): { material?: string; verdacht: string[] } => {
  const r = regeln.filter((x) => befund?.[x.schadstoff] && !!l.art && x.arten.includes(l.art) && (!x.material || !l.material || x.material === l.material)), wird = r.find((x) => x.wird)?.wird;
  return { ...(wird ? { material: wird } : {}), verdacht: r.map((x) => x.schadstoff) };
};

// ---------- Der Verdacht am ganzen Haus ----------
/** Schichten, die auch später dazugekommen sein können: eine Dämmung. Für sie sagt das Baujahr nur, seit wann sie frühestens da ist. */
const NACHTRAEGLICH: ReadonlySet<string> = new Set(['daemmung', 'daemmung_vorh', 'zwischen']);
const TEILE_DER_HUELLE: Record<Befundteil, string[]> = { wand: ['aussenwand', 'dachwand'], dach: ['dach'], unten: ['kellerdecke'] };
/** Was am Haus zurückgebaut wird, steht am Bild seiner Bauteile (wand.ts): heutige Schichten, geplante, Fläche. */
export interface Rueckbaubild { art: string; flaeche: number; bestand?: (Lage & { d?: number })[]; ziel?: Lage[]; rueckbau?: { lage: string }[] }
export interface Hausverdacht extends Omit<Verdacht, 'lage' | 'analyse' | 'mit' | 'ohne'> { teil: Befundteil; flaeche: number; /** für das ganze Bauteil; null: Der Baukasten hat dafür keine Position */ analyse: number | null; mehr: { von: number; bis: number } | null;
  /** nachgewiesen (dann steckt der Mehrpreis in den Kosten), ausgeräumt – oder offen */ befund: boolean | null }
/** Womit bei dem, was am Haus zurückgebaut wird, zu rechnen ist – je Bauteil und Schadstoff einmal. Ohne Rückbau steht nichts da: Wer nichts anfasst, setzt nichts frei. */
export function verdachtAmHaus(regeln: Verdachtsregel[], vorlagen: Record<Befundteil, VorlageDaten | undefined>, bilder: Rueckbaubild[], gebaut: Bauzeit, befunde: Befunde, preis: Parameters<typeof verdachtKosten>[1]): Hausverdacht[] {
  return (Object.keys(TEILE_DER_HUELLE) as Befundteil[]).flatMap((teil) => {
    const dort = bilder.filter((b) => TEILE_DER_HUELLE[teil].includes(b.art) && b.rueckbau?.length), erstes = dort.find((b) => b.bestand), v = vorlagen[teil]; if (!erstes || !v) return [];
    const flaeche = dort.reduce((s, b) => s + b.flaeche, 0), geht = erstes.bestand!.filter((l) => erstes.rueckbau!.some((r) => r.lage === l.id) || !erstes.ziel?.some((z) => z.id === l.id && z.text === l.text));
    const je = new Map<Schadstoff, Verdacht>();
    for (const x of verdachtAn(regeln, [v], geht, gebaut, NACHTRAEGLICH)) if (!je.has(x.schadstoff)) je.set(x.schadstoff, x);
    return [...je.values()].map(({ lage: _lage, analyse, mit, ohne, ...x }): Hausverdacht => {
      // am Dach steckt der gewöhnliche Ausbau der Dämmung in der Position der Bekleidung: Der Ausbau als Schadstoff kommt ganz dazu
      const k = verdachtKosten({ lage: _lage, analyse, mit, ohne: teil === 'dach' ? ohne.filter(([c]) => mit?.some(([d]) => d === c)) : ohne, ...x }, preis);
      return { ...x, teil, flaeche, analyse: k.analyse == null ? null : k.analyse * flaeche, mehr: k.mehr && { von: k.mehr.von * flaeche, bis: k.mehr.bis * flaeche }, befund: befunde[teil]?.[x.schadstoff] ?? null };
    });
  });
}
