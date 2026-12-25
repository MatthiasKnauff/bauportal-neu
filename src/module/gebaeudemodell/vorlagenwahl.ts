// Welche Vorlage des Bauteil-Baukastens passt zu einem Aufbau aus dem Plan? (Entscheidung von Matthias, 25.12.2026: Das Bauportal schlägt vor, auch ohne KI –
// nichts gilt, bevor es ein Mensch bestätigt.) Verglichen wird der Querschnitt: Der Plan nennt Schichten mit Baustoff und Dicke, die Vorlage ab Fassung 4 des
// Baukastens je Option ebenso. Reine Rechnung ohne KI; die Schwellen sind eigene Werte, ohne Quelle.
import type { Werte } from '../../kern/modell';
import { standardWahl, WAERME_FELDER, type Option, type VorlageDaten } from './baukasten';
import { schichtAngaben } from './schichtangaben';

/** Eine Schicht aus dem Plan. `baustoff`: Kennung im Katalog, wenn sie schon einen hat. */
export interface Planlage { material: string; dicke: number | null; baustoff?: string | null }
export interface Kandidat { code: string; name: string; einheit: string; daten: VorlageDaten }
/** `paare`: Stelle der Schicht in der Vorlage → Stelle im Plan (nur, wo die Option aus einer Lage besteht: Dort bleibt die Dicke aus dem Plan). */
export interface Vorlagenvorschlag { code: string; name: string; einheit: string; wahl: number[]; anteil: number; /** sie bringt nichts mit, was nicht im Plan steht, und keine andere passt annähernd so gut */ eindeutig: boolean; gleich: string[]; anders: string[]; nichtInVorlage: string[]; nichtImPlan: string[]; paare: [number, number][]; /** Stellen im Plan ohne Entsprechung – diese Schichten bleiben stehen */ uebrig: number[] }

/** Ab hier wird vorgeschlagen; so weit muss die zweitbeste zurückliegen, damit die beste „eindeutig“ heißt; so weit darf eine Dicke abweichen (Anteil). */
const AB = 0.6, ABSTAND = 0.1, DICKE = 0.35;
const GRUPPEN: [RegExp, string][] = [[/^bs-porenbeton/, 'porenbeton'], [/^bs-beton_leicht/, 'leichtbeton'], [/^bs-beton/, 'beton'], [/^bs-hlz/, 'ziegel'], [/^bs-ks/, 'ks'], [/^bs-(mw|eps|xps|pur|wf|schaumglas|zellulose)/, 'daemmung'], [/^bs-trittschall/, 'trittschall'], [/^bs-putz/, 'putz'], [/^bs-(gkb|gf)/, 'bauplatte'], [/^bs-estrich/, 'estrich']];
const gruppe = (k: string | null | undefined): string | null => (k ? GRUPPEN.find(([r]) => r.test(k))?.[1] ?? k : null);
const cm = (n: number | null) => (n == null ? '' : ` ${n.toLocaleString('de-DE', { maximumFractionDigits: 1 })} cm`);
/** Dünnes (Putz, Folie) wiegt wenig, das Tragende und die Dämmung viel. */
const gewicht = (d: number | null) => Math.max(1, Math.min(d ?? 1, 20));

/** Wie gut eine Lage der Vorlage zu einer Schicht des Plans passt: 0 gar nicht, 1 gleich. */
function passt(p: Planlage & { k: string | null }, l: { s: string; d: number }): number {
  if (!p.k || gruppe(p.k) !== gruppe(l.s)) return 0;
  const stoff = p.k === l.s ? 1 : gruppe(p.k) === 'daemmung' ? 0.75 : 0.9;
  if (p.dicke == null) return stoff * 0.7;
  const ab = Math.abs(p.dicke - l.d) / Math.max(p.dicke, l.d);
  return gewicht(p.dicke) > 3 && ab > DICKE ? 0 : stoff * (1 - ab);
}

function vergleiche(plan: (Planlage & { k: string | null })[], v: Kandidat): Vorlagenvorschlag & { haupt: boolean; offenDick: number } {
  const frei = new Set(plan.map((_, i) => i)), std = standardWahl(v.daten), wahl = [...std], gleich: string[] = [], anders: string[] = [], nichtImPlan: string[] = [], paare: [number, number][] = [];
  const hauptlage = plan.reduce((m, p, i) => (gewicht(p.dicke) > gewicht(plan[m]!.dicke) || (gewicht(p.dicke) === gewicht(plan[m]!.dicke) && gruppe(p.k) !== 'daemmung' && gruppe(plan[m]!.k) === 'daemmung') ? i : m), 0);
  // an einer Wand (Plan: von außen nach innen) steht, was innen liegt, hinter der dicksten Schicht – der Putz außen ist nicht der Innenputz
  const seite = (o: number | undefined, j: number) => !v.code.startsWith('33') || o == null || o === 50 || gewicht(plan[j]!.dicke) > 3 || (o > 50 ? j >= hauptlage : j <= hauptlage);
  let treffer = 0, zuviel = 0; const getroffen = new Set<number>();
  // die dicksten Schichten der Vorlage suchen sich zuerst ihre Entsprechung – sonst nähme der Putz außen den von innen
  const dickste = (o: Option) => Math.max(0, ...(o.lagen ?? []).map((l) => l.d));
  const folge = v.daten.schichten.map((s, i) => ({ s, i, d: Math.max(0, ...s.optionen.map(dickste)) })).filter((x) => x.d > 0).sort((a, b) => b.d - a.d);
  for (const { s, i } of folge) {
    let best: { o: number; punkte: number; paar: [number, number, number][] } | null = null;
    s.optionen.forEach((o, k) => {
      const lagen = [...(o.lagen ?? [])].sort((a, b) => b.d - a.d); if (!lagen.length) return;
      const da = new Set(frei), paar: [number, number, number][] = []; let punkte = 0;
      lagen.forEach((l, n) => {
        const m = [...da].map((j) => ({ j, w: passt(plan[j]!, l) })).filter((x) => x.w > 0 && seite(s.o, x.j)).sort((x, y) => y.w - x.w)[0];
        if (m) { da.delete(m.j); paar.push([m.j, n, m.w]); punkte += m.w * gewicht(l.d); } else punkte -= 0.25 * gewicht(l.d);
      });
      if (paar.length && (!best || punkte > best.punkte + 1e-9 || (Math.abs(punkte - best.punkte) < 1e-9 && k === std[i]))) best = { o: k, punkte, paar };
    });
    const b = best as { o: number; punkte: number; paar: [number, number, number][] } | null;
    if (!b || b.punkte <= 0) {   // nichts davon im Plan: „ohne“, wo es das gibt – sonst die übliche Option, und das steht da
      const ohne = s.optionen.findIndex((o) => !o.teile.length); wahl[i] = ohne >= 0 ? ohne : std[i]!;
      if (ohne < 0) { nichtImPlan.push(`${s.name}: ${s.optionen[wahl[i]!]!.t || s.optionen[wahl[i]!]!.k}`); zuviel += Math.min(gewicht(dickste(s.optionen[wahl[i]!]!)), 20) * (s.optionen[wahl[i]!]!.lagen?.length ? 1 : 0); }
      continue;
    }
    wahl[i] = b.o; const o = s.optionen[b.o]!, lagen = [...o.lagen!].sort((x, y) => y.d - x.d);
    for (const [j, , w] of b.paar) { const p = plan[j]!; frei.delete(j); getroffen.add(j); treffer += w * gewicht(p.dicke);
      (w > 0.97 ? gleich : anders).push(w > 0.97 ? `${p.material}${/\d\s*cm/.test(p.material) ? '' : cm(p.dicke)}` : `${p.material}${/\d\s*cm/.test(p.material) ? '' : cm(p.dicke)} → ${o.t || o.k}`);
      if (lagen.length === 1) paare.push([i, j]); }
    for (let n = 0; n < lagen.length; n++) if (!b.paar.some((x) => x[1] === n)) zuviel += gewicht(lagen[n]!.d);
  }
  for (const [i, s] of v.daten.schichten.entries()) if (!folge.some((x) => x.i === i) && s.optionen[wahl[i]!]?.teile.length) nichtImPlan.push(`${s.name}: ${s.optionen[wahl[i]!]!.t || s.optionen[wahl[i]!]!.k}`);
  const imPlan = plan.reduce((m, p) => m + gewicht(p.dicke), 0), nichtInVorlage = [...frei].map((j) => `${plan[j]!.material}${/\d\s*cm/.test(plan[j]!.material) ? '' : cm(plan[j]!.dicke)}`);
  return { code: v.code, name: v.name, einheit: v.einheit, wahl, anteil: imPlan + zuviel > 0 ? treffer / (imPlan + zuviel) : 0, eindeutig: false, gleich, anders, nichtInVorlage, nichtImPlan, paare, uebrig: [...frei], haupt: getroffen.has(hauptlage), offenDick: [...frei].filter((j) => gewicht(plan[j]!.dicke) > 3).length };
}

/** Der beste Vorschlag für einen Aufbau aus dem Plan – null, wenn keine Vorlage nahe genug kommt: lieber keine Zuordnung als eine falsche.
 *  Hat eine dicke Schicht des Plans in der Vorlage keine Entsprechung (der Estrich auf der Rohdecke), wird nicht vorgeschlagen. Fehlt der Vorlage etwas aus dem Plan und bringt sie zugleich anderes mit, ist es ein anderes Bauteil (Ziegeldach gegen abgedichtetes Flachdach). */
export function vorlageZumPlan(schichten: Planlage[], vorlagen: Kandidat[]): Vorlagenvorschlag | null {
  const plan = schichten.filter((s) => s.material.trim()).map((s) => ({ ...s, k: s.baustoff || schichtAngaben('Wand', s.material).baustoff })); if (!plan.length) return null;
  const l = vorlagen.map((v) => vergleiche(plan, v)).filter((x) => x.haupt && x.anteil >= AB && x.offenDick === 0 && !(x.nichtInVorlage.length && x.nichtImPlan.length)).sort((a, b) => b.anteil - a.anteil || a.code.localeCompare(b.code)), [erste, zweite] = l; if (!erste) return null;
  const { haupt: _, offenDick: _d, ...aus } = erste; return { ...aus, eindeutig: !erste.nichtImPlan.length && (!zweite || erste.anteil - zweite.anteil >= ABSTAND) };
}

/** Die Schichten einer übernommenen Vorlage mit dem, was der Plan zu ihnen sagt (Dicke, Baustoff, λ, Gefach) – der Plan geht vor. Schichten des Plans, die die Vorlage
 *  nicht kennt (eine Luftschicht), bleiben dahinter stehen, ohne Positionen. `neu`: aus `ausVorlage`; `plan`: die Schichten des Aufbaus in ihrer Reihenfolge. */
export function mitPlan(neu: Werte[], d: VorlageDaten, plan: Werte[], v: Pick<Vorlagenvorschlag, 'paare' | 'uebrig'>): Werte[] {
  const alt = plan.filter((w) => String(w.material ?? '').trim()), zu = new Map(v.paare.map(([i, j]) => [`${d.schichten[i]!.name}: `, alt[j]!]));
  const mit = neu.map((n) => { const w = [...zu].find(([name]) => String(n.material).startsWith(name))?.[1], aus: Werte = { ...n };
    if (w) for (const f of WAERME_FELDER) if (w[f] !== null && w[f] !== undefined && w[f] !== '') aus[f] = w[f]!;
    return aus; });
  return [...mit, ...v.uebrig.map((j): Werte => ({ material: alt[j]!.material!, ...Object.fromEntries(WAERME_FELDER.filter((f) => alt[j]![f] != null && alt[j]![f] !== '').map((f) => [f, alt[j]![f]!])) }))].map((w, i) => ({ ...w, reihe: i + 1 }));
}
