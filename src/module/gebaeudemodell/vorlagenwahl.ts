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
export interface Vorlagenvorschlag { code: string; name: string; einheit: string; wahl: number[]; anteil: number; /** sie bringt nichts mit, was nicht im Plan steht, dämmt mit demselben Stoff, und keine andere passt annähernd so gut */ eindeutig: boolean; gleich: string[]; anders: string[]; nichtInVorlage: string[]; nichtImPlan: string[]; paare: [number, number][]; /** Stellen im Plan ohne Entsprechung – diese Schichten bleiben stehen */ uebrig: number[] }

/** Ab hier wird vorgeschlagen; so weit muss die zweitbeste zurückliegen, damit die beste „eindeutig“ heißt; so weit darf eine Dicke abweichen (Anteil). */
const AB = 0.6, ABSTAND = 0.1, DICKE = 0.35;
const GRUPPEN: [RegExp, string][] = [[/^bs-porenbeton/, 'porenbeton'], [/^bs-beton_leicht/, 'leichtbeton'], [/^bs-beton/, 'beton'], [/^bs-hlz/, 'ziegel'], [/^bs-ks/, 'ks'], [/^bs-(mw|eps|xps|pur|wf|schaumglas|zellulose)/, 'daemmung'], [/^bs-trittschall/, 'trittschall'], [/^bs-putz/, 'putz'], [/^bs-(gkb|gf)/, 'bauplatte'], [/^bs-estrich/, 'estrich']];
const gruppe = (k: string | null | undefined): string | null => (k ? GRUPPEN.find(([r]) => r.test(k))?.[1] ?? k : null);
/** Der Stoff ohne seine Sorte: Mineralwolle bleibt Mineralwolle, ob Fassadenplatte oder Filz – EPS ist ein anderer Dämmstoff (Preis, Brandverhalten). */
const familie = (k: string): string => k.split('_')[0]!;
const andererDaemmstoff = (p: { k: string | null }, l: { s: string }): boolean => gruppe(l.s) === 'daemmung' && !!p.k && familie(p.k) !== familie(l.s);
const cm = (n: number | null) => (n == null ? '' : ` ${n.toLocaleString('de-DE', { maximumFractionDigits: 1 })} cm`);
/** Sind zwei Schichten dieselbe – eine von heute und eine geplante? Gleich dick und derselbe Stoff; „Mauerwerk“ allein passt zu jedem Stein (26.12.2026). */
export function dieselbeSchicht(a: Planlage, b: Planlage): boolean {
  if ((a.dicke ?? null) !== (b.dicke ?? null)) return false;
  const text = (s: Planlage) => s.material.replace(/^[^:]+: /, '').toLowerCase().replace(/[\d.,]+ ?(cm|mm)/g, '').replace(/[^a-zäöüß]/g, ''), k = (s: Planlage) => s.baustoff || schichtAngaben('Wand', s.material).baustoff || null, nurStein = (s: Planlage) => !k(s) && /^(tragschicht: )?mauerwerk[\s\d.,cm]*$/i.test(s.material.trim());
  if (text(a) === text(b)) return true;
  const x = k(a), y = k(b), stein = ['ziegel', 'ks', 'porenbeton', 'leichtbeton'];
  if ((nurStein(a) && stein.includes(gruppe(y) ?? '')) || (nurStein(b) && stein.includes(gruppe(x) ?? ''))) return true;
  return !!x && !!y && gruppe(x) === gruppe(y) && (gruppe(x) !== 'daemmung' || familie(x) === familie(y));
}
/** Dünnes (Putz, Folie) wiegt wenig, das Tragende und die Dämmung viel. */
const gewicht = (d: number | null) => Math.max(1, Math.min(d ?? 1, 20));

/** Wie gut eine Lage der Vorlage zu einer Schicht des Plans passt: 0 gar nicht, 1 gleich. */
function passt(p: Planlage & { k: string | null }, l: { s: string; d: number }): number {
  if (!p.k || gruppe(p.k) !== gruppe(l.s)) return 0;
  const stoff = p.k === l.s ? 1 : andererDaemmstoff(p, l) ? 0.75 : gruppe(p.k) === 'daemmung' ? 0.95 : 0.9;
  if (p.dicke == null) return stoff * 0.7;
  const ab = Math.abs(p.dicke - l.d) / Math.max(p.dicke, l.d);
  return gewicht(p.dicke) > 3 && ab > DICKE ? 0 : stoff * (1 - ab);
}

function vergleiche(plan: (Planlage & { k: string | null })[], v: Kandidat): Vorlagenvorschlag & { haupt: boolean; offenDick: number; fremd: boolean } {
  const frei = new Set(plan.map((_, i) => i)), std = standardWahl(v.daten), wahl = [...std], gleich: string[] = [], anders: string[] = [], nichtImPlan: string[] = [], paare: [number, number][] = [];
  const hauptlage = plan.reduce((m, p, i) => (gewicht(p.dicke) > gewicht(plan[m]!.dicke) || (gewicht(p.dicke) === gewicht(plan[m]!.dicke) && gruppe(p.k) !== 'daemmung' && gruppe(plan[m]!.k) === 'daemmung') ? i : m), 0);
  // an einer Wand (Plan: von außen nach innen) steht, was innen liegt, hinter der dicksten Schicht – der Putz außen ist nicht der Innenputz
  const seite = (o: number | undefined, j: number) => !v.code.startsWith('33') || o == null || o === 50 || gewicht(plan[j]!.dicke) > 3 || (o > 50 ? j >= hauptlage : j <= hauptlage);
  let treffer = 0, zuviel = 0, fremd = false; const getroffen = new Set<number>();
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
      // … oder die, die selbst nichts Dickes mitbringt („ohne Dämmung, PE-Folie“): Der Plan zeigt dort nichts
      const ohne = s.optionen.findIndex((o) => !o.teile.length), duenn = s.optionen[std[i]!]?.lagen?.length ? s.optionen.findIndex((o) => o.lagen?.length === 0) : -1; wahl[i] = ohne >= 0 ? ohne : duenn >= 0 ? duenn : std[i]!;
      if (ohne < 0) { nichtImPlan.push(`${s.name}: ${s.optionen[wahl[i]!]!.t || s.optionen[wahl[i]!]!.k}`); zuviel += Math.min(gewicht(dickste(s.optionen[wahl[i]!]!)), 20) * (s.optionen[wahl[i]!]!.lagen?.length ? 1 : 0); }
      continue;
    }
    wahl[i] = b.o; const o = s.optionen[b.o]!, lagen = [...o.lagen!].sort((x, y) => y.d - x.d);
    for (const [j, n, w] of b.paar) { const p = plan[j]!; if (andererDaemmstoff(p, lagen[n]!)) fremd = true; frei.delete(j); getroffen.add(j); treffer += w * gewicht(p.dicke);
      (w > 0.97 ? gleich : anders).push(w > 0.97 ? `${p.material}${/\d\s*cm/.test(p.material) ? '' : cm(p.dicke)}` : `${p.material}${/\d\s*cm/.test(p.material) ? '' : cm(p.dicke)} → ${o.t || o.k}`);
      if (lagen.length === 1) paare.push([i, j]); }
    for (let n = 0; n < lagen.length; n++) if (!b.paar.some((x) => x[1] === n)) zuviel += gewicht(lagen[n]!.d);
  }
  for (const [i, s] of v.daten.schichten.entries()) if (!folge.some((x) => x.i === i) && s.optionen[wahl[i]!]?.teile.length) nichtImPlan.push(`${s.name}: ${s.optionen[wahl[i]!]!.t || s.optionen[wahl[i]!]!.k}`);
  const imPlan = plan.reduce((m, p) => m + gewicht(p.dicke), 0), nichtInVorlage = [...frei].map((j) => `${plan[j]!.material}${/\d\s*cm/.test(plan[j]!.material) ? '' : cm(plan[j]!.dicke)}`);
  return { code: v.code, name: v.name, einheit: v.einheit, wahl, anteil: imPlan + zuviel > 0 ? treffer / (imPlan + zuviel) : 0, eindeutig: false, gleich, anders, nichtInVorlage, nichtImPlan, paare, uebrig: [...frei], haupt: getroffen.has(hauptlage), offenDick: [...frei].filter((j) => gewicht(plan[j]!.dicke) > 3).length, fremd };
}

/** Der beste Vorschlag für einen Aufbau aus dem Plan – null, wenn keine Vorlage nahe genug kommt: lieber keine Zuordnung als eine falsche.
 *  Hat eine dicke Schicht des Plans in der Vorlage keine Entsprechung (der Estrich auf der Rohdecke), wird nicht vorgeschlagen. Fehlt der Vorlage etwas aus dem Plan und bringt sie zugleich anderes mit, ist es ein anderes Bauteil (Ziegeldach gegen abgedichtetes Flachdach). */
export function vorlageZumPlan(schichten: Planlage[], vorlagen: Kandidat[]): Vorlagenvorschlag | null {
  const plan = schichten.filter((s) => s.material.trim()).map((s) => ({ ...s, k: s.baustoff || schichtAngaben('Wand', s.material).baustoff })); if (!plan.length) return null;
  const l = vorlagen.map((v) => vergleiche(plan, v)).filter((x) => x.haupt && x.anteil >= AB && x.offenDick === 0 && !(x.nichtInVorlage.length && x.nichtImPlan.length)).sort((a, b) => b.anteil - a.anteil || a.code.localeCompare(b.code)), [erste, zweite] = l; if (!erste) return null;
  const { haupt: _, offenDick: _d, fremd, ...aus } = erste; return { ...aus, eindeutig: !fremd && !erste.nichtImPlan.length && (!zweite || erste.anteil - zweite.anteil >= ABSTAND) };
}

/** Die Schichten einer übernommenen Vorlage mit dem, was der Plan zu ihnen sagt (Dicke, Baustoff, λ, Gefach) – der Plan geht vor. Schichten des Plans, die die Vorlage
 *  nicht kennt (eine Luftschicht), bleiben an ihrer Stelle stehen, ohne Positionen. `neu`: aus `ausVorlage`; `plan`: die Schichten des Aufbaus in ihrer Reihenfolge. */
export function mitPlan(neu: Werte[], d: VorlageDaten, plan: Werte[], v: Pick<Vorlagenvorschlag, 'paare' | 'uebrig'>): Werte[] {
  const alt = plan.filter((w) => String(w.material ?? '').trim()), zu = new Map(v.paare.map(([i, j]) => [`${d.schichten[i]!.name}: `, j])), felder = (w: Werte) => Object.fromEntries(WAERME_FELDER.filter((f) => w[f] != null && w[f] !== '').map((f) => [f, w[f]!]));
  const aus = neu.map((n) => { const j = [...zu].find(([name]) => String(n.material).startsWith(name))?.[1]; return { j: j ?? null, w: { ...n, ...(j == null ? {} : felder(alt[j]!)) } as Werte }; });
  // was nur der Plan zeigt, steht dort, wo er es zeigt: vor der ersten Schicht, die im Plan weiter innen liegt
  for (const j of v.uebrig) { const vor = aus.findIndex((x) => x.j != null && x.j > j); aus.splice(vor < 0 ? aus.length : vor, 0, { j, w: { material: alt[j]!.material!, ...felder(alt[j]!) } }); }
  return aus.map((x, i) => ({ ...x.w, reihe: i + 1 }));
}

// ---------- Bauteile, von denen der Plan nur Lage und Größe nennt (Fenster, Türen, Dachflächen) ----------
/** Bauteile derselben Art und Größe, für die eine Ausführung aus dem Baukasten vorgeschlagen wird. Mehrere Vorlagen: Zusammen sind sie das Bauteil (Dachstuhl und Deckung). */
export interface OhneAufbau<Z> { titel: string; codes: string[]; teile: Z[]; woran: string }
/** Die Fenstervorlagen des Baukastens je Stück, mit der Größe, für die sie gelten (m²) – genommen wird die nächste. */
const FENSTER: [string, number, string][] = [['334.05', 1, 'klein'], ['334.06', 1.75, 'mittel'], ['334.07', 3, 'groß']];
const zahl = (w: unknown): number => (Number.isFinite(Number(w)) ? Number(w) : 0);
/** Welche Vorlage zu Bauteilen ohne Aufbau passt – nach Art, Lage und Größe. Woraus sie sind, sagt der Plan nicht: Die Vorlage bringt ihre übliche Ausführung mit, deshalb
 *  ist keiner dieser Vorschläge eindeutig. Fehlt die Größe eines Fensters, gibt es keinen. `dach`: was über dem obersten Geschoss liegt. */
export function vorlagenOhneAufbau<Z extends { werte: Werte }>(teile: Z[], o: { dach?: unknown; raumName?: (z: Z) => string; imKeller?: (z: Z) => boolean } = {}): OhneAufbau<Z>[] {
  const aus = new Map<string, OhneAufbau<Z>>(), dazu = (titel: string, codes: string[], woran: string, z: Z) => { const k = codes.join('+'), da = aus.get(k); if (da) da.teile.push(z); else aus.set(k, { titel, codes, teile: [z], woran }); };
  for (const z of teile) {
    const w = z.werte, stk = w.einheit === 'stk', b = zahl(w.laenge), h = zahl(w.hoehe);
    if (w.art === 'fenster' && w.lage !== 'innen' && stk && b > 0 && h > 0) {
      if (o.imKeller?.(z)) dazu('Kellerfenster', ['334.14'], 'unter dem Erdgeschoss', z);
      else if (h >= 2) dazu('Fenstertüren', ['334.08'], 'mindestens 2 m hoch', z);
      else { const f = b * h, [code, , wort] = FENSTER.reduce((x, y) => (Math.abs(y[1] - f) < Math.abs(x[1] - f) ? y : x)); dazu(`Fenster, ${wort}`, [code], 'nach der Größe im Plan', z); }
    } else if (w.art === 'tuer' && stk) {
      if (w.lage === 'aussen') dazu('Haustür', ['334.10'], 'Außentür', z);
      else if (/\b(bad|wc|dusche|gäste-?wc)\b/i.test(o.raumName?.(z) ?? '')) dazu('Innentüren Bad und WC', ['344.02'], 'gehört zu einem Bad oder WC', z);
      else dazu('Innentüren', ['344.01'], 'Tür innen', z);
    } else if (w.art === 'dach' && (w.einheit === 'm2' || !w.einheit)) {
      if (o.dach === 'flach') dazu('Flachdach', ['361.04', '363.09'], 'Flachdach', z);
      else if (o.dach === 'ausgebaut') dazu('Dach', ['361.02', '363.01', '364.03'], 'geneigt, darunter ein ausgebautes Dachgeschoss', z);
      else dazu('Dach', ['361.02', '363.01'], o.dach === 'kalt' ? 'geneigt, darunter ein kalter Dachraum' : 'geneigt', z);
    }
  }
  return [...aus.values()];
}
