// Gebäudewissen – Schadstoff-Verdacht (Entscheidung von Matthias, 22.12.2026: „als offene Angabe mit Kostenspanne, bis ein Befund ihn bestätigt oder
// ausräumt“). Ob in einer Schicht, die zurückgebaut wird, ein Schadstoff steckt, sagt niemand ohne Probe; aus der Zeit, in der sie eingebaut wurde, folgt
// nur der Verdacht. Eine Häufigkeit dafür nennt keine der gelesenen Quellen – deshalb geht er nicht in die Mitte der Kosten ein: Er steht daneben, mit dem,
// was die Analyse kostet, und dem, was der Rückbau mehr kostet, wenn sie ihn bestätigt. Beides kommt aus den Rückbau-Vorlagen des Baukastens (Varianten
// mit `schadstoff`). Die Regeln sind Daten – sie kommen aus dem Katalog. Reine Rechnung.
import type { Teil, VorlageDaten } from '../gebaeudemodell/baukasten';
import type { Bauzeit } from './haeufigkeiten';
import type { Schadstoff } from './schichtarten';
import { rueckbauAus, type Lage, type Rueckbaulage } from './vergleich';

/** Wann in einer Schichtart ein Schadstoff stecken kann. */
export interface Verdachtsregel {
  schadstoff: Schadstoff; /** Schichtarten (schichtarten.ts) */ arten: string[];
  /** … nur bei diesem Material, und wie es mit dem Schadstoff in der Rückbau-Vorlage heißt (eps → eps_hbcd) */ material?: string; wird?: string;
  /** eingebaut vor diesem Jahr: Verdacht */ vor: number; /** … und davor war es die Regel, nicht nur möglich */ regelVor?: number;
  grund: string; quelle: string;
}
export interface Verdacht { schadstoff: Schadstoff; lage: string; text: string; /** war damals die Regel – oder ist möglich */ regel: boolean; grund: string; quelle: string;
  /** je Einheit des Bauteils: die Analyse, und was der Rückbau bei Befund stattdessen braucht (`mit`) als ohne (`ohne`). null: Der Baukasten hat dafür keine Variante */
  analyse: Teil[]; mit: Teil[] | null; ohne: Teil[] }

/** Der Verdacht an den Schichten, die zurückgebaut werden. `gebaut`: die Bauzeit des Hauses. `spaeter`: Schichten, die auch später dazugekommen sein können
 *  (eine nachträgliche Dämmung) – für sie sagt das Baujahr nur, wann frühestens. */
export function verdachtAn<L extends Lage & { d?: number }>(regeln: Verdachtsregel[], vorlagen: VorlageDaten[], lagen: L[], gebaut: Bauzeit, spaeter: ReadonlySet<string> = new Set()): Verdacht[] {
  return lagen.flatMap((l) => (l.art && !l.hohl ? regeln.filter((r) => r.arten.includes(l.art!) && (!r.material || !l.material || r.material === l.material) && gebaut.von < r.vor) : []).map((r): Verdacht => {
    const lage: Rueckbaulage = { art: l.art!, ...(l.material ? { material: l.material } : {}), ...(l.d != null ? { mass: Math.round(l.d * 1000) / 10 } : {}) };
    const v = vorlagen.find((x) => rueckbauAus(x, lage) !== undefined), ohne = v ? rueckbauAus(v, lage) : null, mit = v ? rueckbauAus(v, { ...lage, ...(r.wird ? { material: r.wird } : {}) }, [r.schadstoff]) : null;
    // die Analyse ist die Zulage der Vorlage, die für den Schadstoff da ist, gleich welches Material: Sie fällt an, damit man es weiß
    const analyse = v?.schichten.filter((s) => !s.optionen.some((o) => o.deckt)).flatMap((s) => s.optionen.find((o) => o.schadstoff === r.schadstoff && !o.material)?.teile ?? []) ?? [];
    const rest = (teile: Teil[]) => { const weg = analyse.map(([code]) => code); return teile.filter(([code]) => !weg.includes(code)); };
    const anders = mit && ohne && JSON.stringify(rest(mit.teile)) !== JSON.stringify(ohne.teile);
    return { schadstoff: r.schadstoff, lage: l.id, text: l.text, regel: !!r.regelVor && gebaut.bis < r.regelVor && !spaeter.has(l.id), grund: r.grund, quelle: r.quelle, analyse, mit: anders ? rest(mit.teile) : null, ohne: ohne?.teile ?? [] };
  }));
}
/** Was ein Verdacht je Einheit kostet: die Analyse, und der Mehrpreis des Rückbaus, wenn sie ihn bestätigt – null, wo eine Position oder Variante fehlt. */
export function verdachtKosten(v: Verdacht, preis: (code: string) => { von: number; mittel: number; bis: number } | null): { analyse: number | null; mehr: { von: number; bis: number } | null } {
  const summe = (teile: Teil[], was: 'von' | 'mittel' | 'bis') => teile.reduce<number | null>((s, [code, menge]) => { const p = preis(code); return s == null || !p ? null : s + menge * p[was]; }, 0);
  const mit = v.mit && [summe(v.mit, 'von'), summe(v.mit, 'bis')], ohne = summe(v.ohne, 'mittel');
  return { analyse: v.analyse.length ? summe(v.analyse, 'mittel') : null, mehr: mit && mit[0] != null && mit[1] != null && ohne != null ? { von: Math.max(0, mit[0] - ohne), bis: Math.max(0, mit[1] - ohne) } : null };
}
