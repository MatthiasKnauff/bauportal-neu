// Welche Vorlage des Bauteil-Baukastens passt zu einem Aufbau aus dem Plan? (Entscheidung von Matthias, 25.12.2026: Das Bauportal schlägt vor, auch ohne KI –
// nichts gilt, bevor es ein Mensch bestätigt.) Verglichen wird der Querschnitt: Der Plan nennt Schichten mit Baustoff und Dicke, die Vorlage ab Fassung 4 des
// Baukastens je Option ebenso. Reine Rechnung ohne KI; die Schwellen sind eigene Werte, ohne Quelle.
import { zahlBis } from '../../kern/werttext';
import type { Werte } from '../../kern/modell';
import { standardWahl, WAERME_FELDER, type Option, type VorlageDaten } from './baukasten';
import { schichtAngaben } from './schichtangaben';

/** Eine Schicht aus dem Plan. `baustoff`: Kennung im Katalog, wenn sie schon einen hat. */
export interface Planlage { material: string; dicke: number | null; baustoff?: string | null }
export interface Kandidat { code: string; name: string; einheit: string; daten: VorlageDaten }
/** `paare`: Stelle der Schicht in der Vorlage → Stelle im Plan (besteht die Option aus mehreren Lagen: die dickste; dort bleibt die Dicke aus dem Plan). */
export interface Vorlagenvorschlag { code: string; name: string; einheit: string; wahl: number[]; anteil: number; /** sie bringt nichts mit, was nicht im Plan steht, dämmt mit demselben Stoff, und keine andere passt annähernd so gut */ eindeutig: boolean; gleich: string[]; anders: string[]; nichtInVorlage: string[]; nichtImPlan: string[]; paare: [number, number][]; /** Stellen im Plan ohne Entsprechung – diese Schichten bleiben stehen */ uebrig: number[] }

/** Ab hier wird vorgeschlagen; so weit muss die zweitbeste zurückliegen, damit die beste „eindeutig“ heißt; so weit darf eine Dicke abweichen (Anteil). */
const AB = 0.6, ABSTAND = 0.1, DICKE = 0.35;
const GRUPPEN: [RegExp, string][] = [[/^bs-porenbeton/, 'porenbeton'], [/^bs-beton_leicht/, 'leichtbeton'], [/^bs-beton/, 'beton'], [/^bs-hlz/, 'ziegel'], [/^bs-ks/, 'ks'], [/^bs-(mw|eps|xps|pur|phenol|wf|schaumglas|zellulose|mineralschaum|calciumsilikat|hanf|hanfjute|jute|flachs|schafwolle|kork|korkschrot|stroh|schilf|seegras|wiesengras|perlite|aerogel|vip)/, 'daemmung'], [/^bs-trittschall/, 'trittschall'], [/^bs-putz/, 'putz'], [/^bs-(gkb|gf)/, 'bauplatte'], [/^bs-estrich/, 'estrich']];
const gruppe = (k: string | null | undefined): string | null => (k ? GRUPPEN.find(([r]) => r.test(k))?.[1] ?? k : null);
/** Der Stoff ohne seine Sorte: Mineralwolle bleibt Mineralwolle, ob Fassadenplatte oder Filz – EPS ist ein anderer Dämmstoff (Preis, Brandverhalten). */
const familie = (k: string): string => k.split('_')[0]!;
const andererDaemmstoff = (p: { k: string | null }, l: { s: string }): boolean => gruppe(l.s) === 'daemmung' && gruppe(p.k) === 'daemmung' && !!p.k && familie(p.k) !== familie(l.s);
const cm = (n: number | null) => (n == null ? '' : ` ${zahlBis(n, 1)} cm`);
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
  // die Trittschallplatte unter dem Estrich führt der Baukasten auch als EPS (WLG 040)
  const tritt = gruppe(p.k) === 'trittschall' && l.s === 'bs-eps_040' && l.d <= 5;
  if (!p.k || (gruppe(p.k) !== gruppe(l.s) && !tritt)) return 0;
  const stoff = p.k === l.s || tritt ? 1 : andererDaemmstoff(p, l) ? 0.75 : gruppe(p.k) === 'daemmung' ? 0.95 : 0.9;
  if (p.dicke == null) return stoff * 0.7;
  const ab = Math.abs(p.dicke - l.d) / Math.max(p.dicke, l.d);
  return gewicht(p.dicke) > 3 && ab > DICKE ? 0 : stoff * (1 - ab);
}

function vergleiche(plan: (Planlage & { k: string | null })[], v: Kandidat): Vorlagenvorschlag & { haupt: boolean; offenDick: number; fremd: boolean } {
  const frei = new Set(plan.map((_, i) => i)), std = standardWahl(v.daten), wahl = [...std], gleich: string[] = [], anders: string[] = [], nichtImPlan: string[] = [], paare: [number, number][] = [], daneben: number[] = [];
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
    }
    // Fasst die Vorlage zusammen, was der Plan einzeln zeigt (Dämmung und Trittschall), trägt die dickste Schicht die Positionen; die übrigen bleiben mit ihrer Dicke stehen
    if (!lagen.some((l) => l.zwischen)) { const [haupt, ...rest] = [...b.paar].sort((x, y) => x[1] - y[1]); if (haupt![1] === 0) { paare.push([i, haupt![0]]); daneben.push(...rest.map((x) => x[0])); } }
    for (let n = 0; n < lagen.length; n++) if (!b.paar.some((x) => x[1] === n)) zuviel += gewicht(lagen[n]!.d);
  }
  for (const [i, s] of v.daten.schichten.entries()) if (!folge.some((x) => x.i === i) && s.optionen[wahl[i]!]?.teile.length) nichtImPlan.push(`${s.name}: ${s.optionen[wahl[i]!]!.t || s.optionen[wahl[i]!]!.k}`);
  const imPlan = plan.reduce((m, p) => m + gewicht(p.dicke), 0), nichtInVorlage = [...frei].map((j) => `${plan[j]!.material}${/\d\s*cm/.test(plan[j]!.material) ? '' : cm(plan[j]!.dicke)}`);
  return { code: v.code, name: v.name, einheit: v.einheit, wahl, anteil: imPlan + zuviel > 0 ? treffer / (imPlan + zuviel) : 0, eindeutig: false, gleich, anders, nichtInVorlage, nichtImPlan, paare, uebrig: [...frei, ...daneben].sort((x, y) => x - y), haupt: getroffen.has(hauptlage), offenDick: [...frei].filter((j) => gewicht(plan[j]!.dicke) > 3).length, fremd };
}

/** Der beste Vorschlag für einen Aufbau aus dem Plan – null, wenn keine Vorlage nahe genug kommt: lieber keine Zuordnung als eine falsche.
 *  Hat eine dicke Schicht des Plans in der Vorlage keine Entsprechung (der Estrich auf der Rohdecke), wird nicht vorgeschlagen. Fehlt der Vorlage etwas aus dem Plan und bringt sie zugleich anderes mit, ist es ein anderes Bauteil (Ziegeldach gegen abgedichtetes Flachdach) – außer bei einem `teil` einer Decke: Sockelleiste und Anstrich zeichnet niemand. */
export function vorlageZumPlan(schichten: Planlage[], vorlagen: Kandidat[], teil = false): Vorlagenvorschlag | null {
  const plan = schichten.filter((s) => s.material.trim()).map((s) => ({ ...s, k: s.baustoff || schichtAngaben('Wand', s.material).baustoff })); if (!plan.length) return null;
  const l = vorlagen.map((v) => vergleiche(plan, v)).filter((x) => x.haupt && x.anteil >= AB && x.offenDick === 0 && (teil || !(x.nichtInVorlage.length && x.nichtImPlan.length))).sort((a, b) => b.anteil - a.anteil || a.code.localeCompare(b.code)), [erste, zweite] = l; if (!erste) return null;
  const { haupt: _, offenDick: _d, fremd, ...aus } = erste; return { ...aus, eindeutig: !fremd && !erste.nichtImPlan.length && (!zweite || erste.anteil - zweite.anteil >= ABSTAND) };
}

/** Ein Teil einer Decke, die der Plan als Ganzes zeigt: seine Vorlage und die Schichten des Plans (Stellen), für die sie steht. */
export interface Vorlagenteil extends Vorlagenvorschlag { stellen: number[]; /** Schicht der Vorlage, die für die Balkenlage steht: Der Plan nennt deren Höhe, die Vorlage die Dämmung dazwischen; `vor`: Die Luft darüber kommt in der Reihenfolge des Plans zuerst */ balken?: { schicht: number; vor: boolean } }
/** Balken als tragende Schicht einer Decke – im Plan mit ihrer Höhe gezeichnet. */
const BALKEN = /balken|\bKVH\b|\bBSH\b/i, BALKEN_AB = 12;
/** Was auf den Balken liegt und mit ihnen in einer Vorlage steht. */
const BEPLANKUNG: [RegExp, string][] = [[/\bOSB\b/i, 'bs-osb'], [/schalung|rauspund/i, 'bs-schalung'], [/spanplatte/i, 'bs-spanplatte']];
/** Die Vorlagen einer Holzbalkendecke, für den Vergleich mit der Höhe der Balken aus dem Wortlaut („120 × 240 mm“) statt der Dämmung dazwischen. */
const mitBalken = (l: Kandidat[]): Kandidat[] => l.flatMap((v) => { const hoehe = (o: Option) => { const m = /\d+ × (\d+) mm/.exec(o.t ?? ''); return m && o.lagen?.some((x) => x.holz) ? Number(m[1]) / 10 : null; }, i = v.daten.schichten.findIndex((s) => s.optionen.some((o) => hoehe(o)));
  return i < 0 ? [] : [{ ...v, daten: { ...v.daten, schichten: v.daten.schichten.map((s, k) => (k !== i ? s : { ...s, optionen: s.optionen.map((o) => ({ ...o, lagen: hoehe(o) ? [{ s: 'bs-holz_nadel', d: hoehe(o)! }] : [] })) })) } }]; });
/** Woran der Belag im Plan zu erkennen ist – im Baukasten ist er eine Schicht mit denselben Worten. */
const BELAG: [RegExp, RegExp][] = [[/fliese|feinsteinzeug|keramik/i, /fliese|feinsteinzeug/i], [/parkett|dielen/i, /parkett|dielen/i], [/lino|pvc|vinyl|kautschuk|designbelag/i, /lino|pvc|vinyl|kautschuk|designbelag/i], [/teppich|textil/i, /teppich|tufting|nadelvlies/i], [/belag/i, /./]];
/** Eine Decke oder Bodenplatte, die der Plan mit Fußboden zeigt (26.12.2026): Der Baukasten führt Rohdecke, Fußboden und Unterseite als eigene Vorlagen – zusammen sind sie
 *  der Aufbau. Zerlegt wird an der tragenden Schicht; der Fußboden liegt dort, wo der Estrich ist. Findet ein Teil mit dicken Schichten keine Vorlage, gibt es keinen
 *  Vorschlag. Nie eindeutig: Den Belag nennt der Plan selten, und derselbe Fußboden kann schon an den Räumen stehen. Reihenfolge der Teile wie im Plan.
 *  Trägt eine Balkenlage (27.12.2026), gehört die Beplankung darauf zur Rohdecke, und die Unterseite ist die einer Holzbalkendecke. Beton auf Balken ist keins von beiden. */
export function vorlagenZurDecke(schichten: Planlage[], vorlagen: Kandidat[], art: string): Vorlagenteil[] | null {
  const plan = schichten.map((s, i) => ({ s, i, g: gruppe(s.baustoff || schichtAngaben('Wand', s.material).baustoff) })).filter((x) => x.s.material.trim());
  const estrich = plan.findIndex((x) => x.g === 'estrich'), beton = plan.reduce((m, x, j) => (x.g === 'beton' && (m < 0 || (x.s.dicke ?? 0) > (plan[m]!.s.dicke ?? 0)) ? j : m), -1), balken = art === 'decke' ? plan.findIndex((x) => BALKEN.test(x.s.material) && (x.s.dicke ?? 0) >= BALKEN_AB) : -1;
  if (estrich < 0 || (beton < 0) === (balken < 0)) return null;
  const holz = balken >= 0, platte = holz ? balken : beton, boden = art === 'bodenplatte', davor = plan.slice(0, platte), danach = plan.slice(platte + 1), obenVorn = estrich < platte, ueber = obenVorn ? davor : danach, unten = obenVorn ? danach : davor;
  // was zwischen Balken und Estrich liegt und Beplankung ist, gehört zur Rohdecke
  const planke = (x: typeof plan[number]) => BEPLANKUNG.find(([r]) => r.test(x.s.material))?.[1], decke = holz ? ueber.filter((x) => planke(x) && (obenVorn ? x.i > plan[estrich]!.i : x.i < plan[estrich]!.i)) : [], oben = ueber.filter((x) => !decke.includes(x));
  const rohLagen = [{ ...plan[platte]!, s: holz ? { ...plan[platte]!.s, baustoff: 'bs-holz_nadel' } : plan[platte]!.s }, ...decke.map((x) => ({ ...x, s: { ...x.s, baustoff: x.s.baustoff || planke(x)! } }))].sort((a, b) => a.i - b.i);
  const mit = (r: RegExp) => vorlagen.filter((v) => r.test(v.code)), dick = (l: typeof plan) => l.some((x) => gewicht(x.s.dicke) > 3);
  // `lose`: Schichten, die der Baukasten nur mit Worten führt (Belag, Kies unter der Platte) – sie zählen im Vergleich nicht mit und gehören zu dieser Stelle der Vorlage
  const suche = (l: typeof plan, v: Kandidat[], lose: (x: typeof plan[number]) => boolean = () => false, stelle = 0): Vorlagenteil | null => {
    const an = l.flatMap((x, j) => (lose(x) ? [] : [j])), x = vorlageZumPlan(an.map((j) => l[j]!.s), v, true); if (!x) return null;
    const schicht = v.find((y) => y.code === x.code)!.daten.schichten, si = schicht.findIndex((y) => y.o === stelle), los = l.flatMap((y, j) => (lose(y) ? [j] : [])), dazu = los.length && si >= 0;
    return { ...x, eindeutig: false, stellen: l.map((y) => y.i), uebrig: [...x.uebrig.map((j) => an[j]!), ...(dazu ? los.slice(1) : los)].sort((a, b) => a - b), paare: [...x.paare.map(([a, j]): [number, number] => [a, an[j]!]), ...(dazu ? [[si, los[0]!] as [number, number]] : [])],
      ...(dazu ? { nichtImPlan: x.nichtImPlan.filter((t) => !t.startsWith(`${schicht[si]!.name}: `)), anders: [...x.anders, `${l[los[0]!]!.s.material} → ${schicht[si]!.optionen[x.wahl[si]!]!.t || schicht[si]!.optionen[x.wahl[si]!]!.k}`] } : { nichtInVorlage: [...x.nichtInVorlage, ...los.map((j) => l[j]!.s.material)] }) }; };
  // die Dämmung unter einer Bodenplatte gehört zu ihrer Vorlage, unter einer Decke ist sie eine eigene
  const roh = boden ? suche(obenVorn ? [plan[platte]!, ...unten] : [...unten, plan[platte]!], mit(/^322/), (x) => /kies|schotter|frostschutz|sauberkeit|magerbeton/i.test(x.s.material), 5) : suche(rohLagen, holz ? mitBalken(mit(/^351/)) : mit(/^351/)); if (!roh) return null;
  if (holz) roh.balken = { schicht: roh.paare.find(([, j]) => rohLagen[j]!.i === plan[platte]!.i)![0], vor: obenVorn };
  const heiz = /heiz/i.test(plan[estrich]!.s.material), belag = BELAG.find(([r]) => oben.some((x) => x.g !== 'estrich' && r.test(x.s.material))), istBelag = (x: typeof plan[number]) => !!belag && x.g !== 'estrich' && belag[0].test(x.s.material);
  const passend = mit(boden ? /^324/ : /^353/).flatMap((v): Kandidat[] => { const s = v.daten.schichten, b = s.findIndex((x) => x.o === 90), e = s.findIndex((x) => x.o === 60);
    // nur Beläge und Estriche, die zum Wort im Plan passen; die übliche Option bleibt vorn, wenn sie dazugehört
    const nur = (k: number, r: (t: string) => boolean) => s[k]?.optionen.filter((o) => r(`${o.t ?? ''} ${o.k}`)) ?? [], bl = nur(b, (t) => !belag || belag[1].test(t)), 
      es = nur(e, (t) => /heiz/i.test(t) === heiz).map((o) => (/über Rohr/i.test(o.t ?? '') ? { ...o, lagen: o.lagen?.map((l) => ({ ...l, d: l.d + 2 })), an: o } : o));   // der Plan zeichnet den Heizestrich mit dem Rohr (rund 2 cm), der Baukasten nennt die Dicke darüber
    return bl.length && es.length ? [{ ...v, daten: { ...v.daten, schichten: s.map((x, i) => (i === b ? { ...x, optionen: bl } : i === e ? { ...x, optionen: es } : x)) } }] : []; });
  // „Dämmung“ ohne Stoff ist unter einem Estrich nichts Falsches: Vorgeschlagen wird die übliche, sichtbar als „ähnlich“
  const f0 = suche(oben.map((x) => (!x.g && /dämm/i.test(x.s.material) ? { ...x, s: { ...x.s, baustoff: 'bs-eps_ohne' } } : x)), passend, istBelag, 90); if (!f0) return null;
  // die Wahl zählt in der Vorlage, wie sie im Baukasten steht – nicht in der für den Vergleich gekürzten
  const voll = vorlagen.find((v) => v.code === f0.code)!.daten.schichten, kurz = passend.find((v) => v.code === f0.code)!.daten.schichten, fuss: Vorlagenteil = { ...f0, wahl: f0.wahl.map((w, i) => voll[i]!.optionen.findIndex((o) => { const k = kurz[i]!.optionen[w] as (Option & { an?: Option }) | undefined; return o === (k?.an ?? k); })) };
  let teile = [roh, fuss];
  if (!boden && unten.length) {
    // unter Balken eine Bekleidung für Balken, unter Beton eine für Beton; die Lattung steckt in der Position der Bekleidung
    const u = suche(unten, mit(/^354/).filter((v) => /holzbalken/i.test(v.name) === holz), (x) => holz && /latt|schiene|unterkonstruktion|folie|bremse/i.test(x.s.material)), ab = obenVorn ? 0 : unten.length;
    if (u) teile.push(u); else if (dick(unten)) return null;
    else teile = [{ ...roh, stellen: (obenVorn ? [...rohLagen, ...unten] : [...unten, ...rohLagen]).map((x) => x.i), uebrig: [...roh.uebrig.map((j) => j + ab), ...unten.map((_, j) => (obenVorn ? j + rohLagen.length : j))].sort((a, b) => a - b), nichtInVorlage: [...roh.nichtInVorlage, ...unten.map((x) => x.s.material)], paare: roh.paare.map(([i, j]): [number, number] => [i, j + ab]) }, fuss];
  }
  return teile.sort((x, y) => x.stellen[0]! - y.stellen[0]!);
}

/** Die Schichten einer übernommenen Vorlage mit dem, was der Plan zu ihnen sagt (Dicke, Baustoff, λ, Gefach) – der Plan geht vor. Schichten des Plans, die die Vorlage
 *  nicht kennt (eine Luftschicht), bleiben an ihrer Stelle stehen, ohne Positionen. Von Balken nennt der Plan die Höhe: Die Dämmung dazwischen kommt aus der Vorlage, der
 *  Rest der Höhe ist Luft (`luft`: ihr Eintrag im Katalog „Baustoffe“) – außer der Plan sagt selbst, was dazwischen liegt. `neu`: aus `ausVorlage`; `plan`: die Schichten des Aufbaus in ihrer Reihenfolge. */
export function mitPlan(neu: Werte[], d: VorlageDaten, plan: Werte[], v: Pick<Vorlagenteil, 'paare' | 'uebrig' | 'balken'>, luft: string | null = null): Werte[] {
  const alt = plan.filter((w) => String(w.material ?? '').trim()), zu = new Map(v.paare.map(([i, j]) => [`${d.schichten[i]!.name}: `, j])), felder = (w: Werte) => Object.fromEntries(WAERME_FELDER.filter((f) => w[f] != null && w[f] !== '').map((f) => [f, w[f]!]));
  const lage = v.balken ? `${d.schichten[v.balken.schicht]!.name}: ` : null;
  const aus = neu.flatMap((n): { j: number | null; w: Werte }[] => { const j = [...zu].find(([name]) => String(n.material).startsWith(name))?.[1] ?? null;
    if (j != null && lage && String(n.material).startsWith(lage) && !alt[j]!.gefach_baustoff) { const rest = Number(alt[j]!.dicke ?? 0) - Number(n.dicke ?? 0); if (rest <= 0) return [{ j, w: n }];
      const gefach = Object.fromEntries((['gefach_baustoff', 'gefach_breite', 'gefach_abstand'] as const).filter((f) => n[f] != null).map((f) => [f, n[f]!])), hohl = { j, w: { material: 'Luft zwischen den Balken', dicke: rest, ...(luft ? { baustoff: luft } : {}), ...gefach } as Werte };
      return v.balken!.vor ? [hohl, { j, w: n }] : [{ j, w: n }, hohl]; }
    return [{ j, w: { ...n, ...(j == null ? {} : felder(alt[j]!)) } as Werte }]; });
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
