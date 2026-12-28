// Gebäudewissen – was sich an Boden, Wand und Decke der Räume ändert (24.12.2026; vereinbarte Folge: Außenwand, Fenster, Bodenaufbau einer
// Wohnung, Dachausbau). Je Raumfläche werden der Aufbau im Bestand und der geplante Schicht für Schicht verglichen, wie bei der Außenwand
// (vergleich.ts; Entscheidung: „Rückbau je Schicht; Schichten vor einer geänderten werden selbsttätig mitgenommen“). Daraus folgen die
// Leistungen: zurückbauen, was geht, und herstellen, was neu ist – was in beiden Zuständen gleich dasteht, bleibt und kostet nichts.
// Räume mit demselben Wechsel (aus Aufbau A wird Aufbau B) sind zusammen eine Leistung. Reine Rechnung: Server, Oberfläche und Tests.
import { teileLesen, type Teil, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { RAUMBUCH, RAUMFLAECHEN, mengeAus, raumFlaeche, wechselVon, type RaumTeile } from '../gebaeudemodell/raumbuch';
import type { Werte } from '../../kern/modell';
import { geltung, type Aussage } from './aussagen';
import { rueckbauJeLage, vergleicheLagen, type Aenderung, type Befundfrage, type Lage } from './vergleich';
import type { Schadstoff, Schichtart } from './schichtarten';
import { rund2 } from '../../kern/werttext';

/** Vorlagen des Baukastens für den Rückbau an Raumflächen: Bodenaufbau, Putz, Wandbelag, Unterdecke, Dämmung. */
export const VORLAGEN_RUECKBAU_RAUM = ['394.03', '394.10', '394.11', '394.13', '394.16'];

export type Befundstand = Partial<Record<Schadstoff, boolean>>;
type Zuordnung = [RegExp, Schichtart | null, string?];
// Was eine Schicht ist, sagt ihr Text („Estrich: Zementestrich …“ aus dem Baukasten, „Fliesen“ von Hand). Die Reihenfolge zählt: der Belag vor
// dem, worauf er liegt („Raufaser, Dispersionsanstrich“ ist eine Tapete). Das Material in der Schreibweise der Rückbau-Vorlagen. Was hier nicht
// erkannt wird (oder ausdrücklich keine Schichtart hat: Der Katalog hat dafür keine Rückbau-Variante), geht ohne Position zurück – das steht dann
// so an der Leistung, geraten wird nicht.
const DAEMMSTOFF: Zuordnung[] = [[/mineralwolle|mineralfaser|\bmw\b|glaswolle|steinwolle/i, 'daemmung', 'mineralwolle'], [/holzfaser|zellulose|hanf/i, 'daemmung', 'holzfaser'], [/\beps|\bxps|polystyrol/i, 'daemmung', 'eps']];
const ZUORDNUNG: Record<string, Zuordnung[]> = {
  boden: [[/heizestrich/i, 'estrich', 'heizestrich'], [/gussasphalt/i, 'estrich', 'gussasphalt'], [/trockenestrich|trockenschüttung|hohlboden|doppelboden|lagerhölzer|tritt-?\w*stufe|bodenplatte geglättet/i, null], [/zementestrich|schnellestrich|gefälleestrich|fließestrich|anhydrit|calciumsulfat|^estrich/i, 'estrich', 'estrich'],
    [/^(sockel: )?sockelleiste/i, 'sockelleiste'], [/laminat|klick/i, 'bodenbelag', 'laminat'], [/parkett|diele|holzpflaster/i, 'bodenbelag', 'parkett_dielen'],
    [/teppich|tufting|velours|schlinge|kugelgarn|nadelvlies|sisal|kokos|schurwolle|naturfaser|flachgewebe|\bpvc|vinyl|linoleum|kautschuk|designbelag|leitfähiger belag/i, 'bodenbelag', 'teppich_pvc'],
    [/bodenfliese|feinsteinzeug|\bfsz\b|spaltplatten|mosaik|naturstein|kalkstein|solnhofen|granit|marmor|schiefer|terrazzo|betonwerkstein|^fliesen(?!sockel)/i, 'bodenbelag', 'fliesen'],
    [/trittschall/i, 'trittschalldaemmung'], ...DAEMMSTOFF],
  wand: [[/raufaser|tapete|malervlies|glasgewebe|glasvlies/i, 'tapete', 'tapete'], [/wandfliese|bodenfliese|feinsteinzeug|mosaik|riemchen|keramische|naturstein|^fliesen/i, 'wandfliesen', 'fliesen'], [/vorsatzschale|gipskarton|gipsplatte|gipsfaser|\bgkb|metallständer/i, 'vorsatzschale', 'gipskarton'],
    [/^unterkonstruktion/i, 'unterkonstruktion'], [/panee?l|täfelung|holzbekleidung|profilholz|profilbrett|holzlamelle|furnierplatte|dreischicht|\bosb|siebdruck/i, 'wandbekleidung', 'holz'], [/gips-?putz/i, 'innenputz', 'gipsputz'], [/putz/i, 'innenputz', 'putz_innen'], ...DAEMMSTOFF],
  decke: [[/holzwolle|metallkassett/i, null], [/raufaser|tapete|malervlies/i, 'tapete', 'tapete'], [/mineralfaser(?!.*dämm)|rasterdecke|kassette/i, 'unterdecke', 'mineralfaser'], [/abgehängt|direkt befestigt|unterdecke|gipskarton|\bgk[bf]\b|gipsfaser|lochung/i, 'unterdecke', 'gipskarton'], [/panee?l|profilholz|profilbrett/i, 'unterdecke', 'holz'],
    [/rohrputz|schilfrohr|rohrgewebe/i, 'deckenputz', 'rohrputz'], [/gipsputz/i, 'deckenputz', 'gipsputz'], [/putz/i, 'deckenputz', 'putz_innen'], ...DAEMMSTOFF],
};
/** Was zu einer Schicht gehört und keinen eigenen Rückbau hat: Vorbereitung, Grundierung und Verbundabdichtung zu der, die darauf kommt; der
 *  Anstrich geht mit dem, worauf er ist. */
const OHNE_RUECKBAU = /haftbrücke|grundierung|spritzbewurf|anstrich|lasur|lasiert|farbe|lack|geölt|hartwachs|versiegel|beschichtung|spachtel|verbundabdichtung|schattenfuge|zulagen|ausschnitte|verspachtelt|vorbehandlung/i;
const VORBEREITUNG = /^(untergrund|vorarbeiten|vorbereitung|ausbesserung|zulagen|pflege|fugen)$/i;
/** … auch wenn „Putz“ oder „Platte“ darin vorkommt: eine Spachtelung unter „Putz“, der Rollputz, der Anstrich auf der Lochplatte. */
const NUR_OBERFLAECHE = /^putz: spachtel|rollputz|marmorputz|lochung frei|^\w+: ohne /i;
/** … außer, sie bringt selbst eine Schicht: „Kalkzementputz 15 mm als Fliesenuntergrund“. */
const PUTZ_MIT_DICKE = /putz\D*\d+ ?mm/i;
/** Arbeit an dem, was schon da ist (Vorlagen wie „Bodenbelag erneuern Bestand“, „Innenputz Bestand instandsetzen“): Der Rückbau steckt darin, was sie nicht nennt, bleibt. */
const AM_BESTAND = /^rückbau\b|\balt(putz|belag|anstrich|untergrund)|hohlstellen|putz (ausbessern|entfernen)|abschlagen|abwaschen|anschleifen/i;

/** Eine Zeile „Schicht“ des Aufbaus. */
export interface Schichtzeile { id: string; werte: Werte }
/** Ein Aufbau, wie er verglichen wird: sein Name, die immer enthaltenen Positionen, seine Schichten in ihrer Reihenfolge. */
export interface Vergleichsaufbau { name: string; fest: Teil[]; schichten: Schichtzeile[] }
/** Eine Raumlage: die Schicht mit ihrer Dicke in m; `ohne` – sie hat keinen eigenen Rückbau. */
export interface Raumlage extends Lage { d?: number; ohne?: boolean }

const flaechenart = (teil: string) => (teil === 'wand_rest' ? 'wand' : teil);
/** Die Schichten eines Aufbaus als Lagen des Vergleichs. Dieselbe Stelle in beiden Zuständen ist, was dieselbe Schichtart ist: der Belag
 *  tritt an die Stelle des Belags, der Estrich an die des Estrichs. Aus dem Baukasten heißt eine Schicht „Name: Option“. */
export function raumlagen(teil: string, a: Vergleichsaufbau): Raumlage[] {
  const gezaehlt = new Map<string, number>();
  return [...a.schichten].sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0)).map((s) => {
    const ganz = String(s.werte.material ?? '').trim(), i = ganz.indexOf(': '), name = i > 0 ? ganz.slice(0, i) : ganz, text = i > 0 ? ganz.slice(i + 2) : ganz;
    const vorbereitung = VORBEREITUNG.test(name), z = (vorbereitung && !PUTZ_MIT_DICKE.test(text)) || NUR_OBERFLAECHE.test(ganz) ? undefined : ZUORDNUNG[flaechenart(teil)]!.find(([rx]) => rx.test(vorbereitung ? text.replace(/ als .*/, '') : ganz)), art = z?.[1], stelle = art ?? name.toLowerCase(), n = (gezaehlt.get(stelle) ?? 0) + 1; gezaehlt.set(stelle, n);
    const d = Number(s.werte.dicke) || 0;
    return { id: n > 1 ? `${stelle}#${n}` : stelle, name, text, teile: teileLesen(s.werte.teile), schicht: true, ...(art ? { art, ...(z![2] ? { material: z![2] } : {}) } : vorbereitung || (!z && (OHNE_RUECKBAU.test(ganz) || NUR_OBERFLAECHE.test(ganz))) ? { ohne: true, frei: true } : {}), ...(d ? { d: d / 100 } : {}) };
  });
}
/** Beschreibt der geplante Aufbau eine Arbeit am vorhandenen, statt alle Schichten zu nennen? Das sagt sein Text – oder er besteht nur aus Oberfläche: Ein Anstrich
 *  braucht den Putz, auf dem er steht. Ein Aufbau ohne Schichten (eine einzelne Position) wird an seinem Namen gelesen. */
const amBestand = (teil: string, a: Vergleichsaufbau): boolean => { const schichten = a.schichten.length ? a.schichten : [{ id: '', werte: { material: a.name } }];
  return schichten.some((s) => AM_BESTAND.test(String(s.werte.material ?? '').trim())) || raumlagen(teil, { ...a, schichten }).every((l) => l.ohne); };

/** Je Schicht (Stelle) gesagt: erneuern, obwohl sie gleich geplant ist – oder stehen lassen, obwohl sie sonst mitginge (Entscheidung von Matthias, 24.12.2026). */
export type Schichtwahl = Record<string, 'erneuern' | 'bleibt'>;
/** Eigenschaft der Aussage dazu – am Raum, für den geplanten Zustand. */
export const schichtEigenschaft = (teil: string, stelle: string): string => `schicht_${teil}:${stelle}`;
export const schichtEigenschaftLesen = (eigenschaft: string): { teil: string; stelle: string } | null => { const m = /^schicht_([a-z_]+):(.+)$/.exec(eigenschaft); return m ? { teil: m[1]!, stelle: m[2]! } : null; };
/** Was zu den Schichten eines Raums gesagt ist und gilt, je Fläche. */
export function schichtwahlen(aussagen: Aussage[], raum: string): Record<string, Schichtwahl> {
  const aus: Record<string, Schichtwahl> = {};
  for (const e of new Set(aussagen.filter((a) => a.element === raum).map((a) => a.eigenschaft))) { const x = schichtEigenschaftLesen(e), w = x && geltung(aussagen, raum, e, 'ziel').gilt?.wert; if (x && (w === 'erneuern' || w === 'bleibt')) (aus[x.teil] ??= {})[x.stelle] = w; }
  return aus;
}
/** Was an einer Raumfläche heute ist, mit dem, was zu ihren Schichten und Schadstoffen gesagt ist – für den Assistenten, der den Vergleich vorab rechnet. */
export interface Raumstand { rolle: string; von: Vergleichsaufbau; wahl?: Schichtwahl; befunde?: Befundstand }
/** Eine Schicht im Vergleich, wie sie angezeigt wird: was mit ihr geschieht, weshalb, und ob man es anders sagen kann. */
export interface Schichtstand { stelle: string; schicht: string; heute: string; geplant: string; was: Aenderung; wegen?: string; waehlbar: boolean }

/** Eine Schicht einer Leistung: was geschieht, an welcher Schicht, mit welchen Positionen je m² (leer: dafür gibt es im Katalog keine). */
export interface Leistungsschicht { stelle: string; text: string; teile: Teil[] }
export interface Wechsel { /** was herzustellen ist; null: der ganze geplante Aufbau */ herstellen: Leistungsschicht[] | null; rueckbau: Leistungsschicht[]; schichten: Schichtstand[] }
/** Was aus dem Vergleich zweier Aufbauten einer Raumfläche zu tun ist. `nach` null: Die Fläche entfällt (der Raum geht), alles wird zurückgebaut.
 *  Gearbeitet wird von der Raumseite: Was vor einer geänderten Schicht liegt, muss mit weg und wieder neu. `befund`: festgestellte Schadstoffe im alten Aufbau. */
export function wechsel(teil: string, von: Vergleichsaufbau, nach: Vergleichsaufbau | null, vorlagen: VorlageDaten[], wahl: Schichtwahl = {}, befund?: Befundfrage<Lage>): Wechsel {
  // eine Schicht von heute ohne Positionen (von Hand eingetragen, aus einem Plan) ist an ihrem Wortlaut zu erkennen: Steht er an derselben Stelle wieder da, ist es dieselbe
  const neu = nach ? raumlagen(teil, nach) : [], alt = raumlagen(teil, von).map((l) => (l.teile.length ? l : { ...l, teile: neu.find((n) => n.id === l.id && n.text === l.text)?.teile ?? [] })), lage = (id: string) => neu.find((l) => l.id === id) ?? alt.find((l) => l.id === id)!;
  const gesagt = (was: 'erneuern' | 'bleibt') => Object.keys(wahl).filter((k) => wahl[k] === was);
  const v = vergleicheLagen(alt, neu, { seite: 'innen', ohne: gesagt('bleibt'), erneuern: gesagt('erneuern') }).schichten;
  // Arbeit am Bestand: Sie ist ganz zu leisten, ihr Rückbau steckt darin, und die übrigen Schichten bleiben
  if (nach && amBestand(teil, nach)) return { herstellen: null, rueckbau: [], schichten: v.map((s): Schichtstand => ({ stelle: s.id, schicht: s.schicht, heute: s.bestand, geplant: s.ziel || s.bestand, was: s.aenderung === 'entfaellt' ? 'bleibt' : s.aenderung === 'bleibt' ? 'erneuert' : s.aenderung, waehlbar: false })) };
  // Grundierung, Abdichtung: Sie gehören zu der Schicht, die darauf kommt – bleibt die, bleiben sie; wird sie neu, kommen sie mit
  const darauf = (i: number) => v.slice(i + 1).find((s) => !lage(s.id).ohne);
  const bleibt = v.map((s, i) => { const d = lage(s.id).ohne ? darauf(i) : undefined; return (d ?? s).aenderung === 'bleibt'; });
  const geht = (i: number) => (bleibt[i] || v[i]!.aenderung === 'neu' ? [] : alt.filter((l) => l.id === v[i]!.id && !l.ohne));
  const r = rueckbauJeLage(vorlagen, v.flatMap((_s, i) => geht(i)), befund), deckt = new Set(r.teile.flatMap((x) => x.deckt));
  // was der Abbruch mitnimmt, bleibt nicht liegen, auch wenn es gleich geplant ist: Der Estrich geht mit seiner Dämmschicht – sie kommt neu
  v.forEach((s, i) => { const art = lage(s.id).art; if (bleibt[i] && art && deckt.has(art) && wahl[s.id] !== 'bleibt') bleibt[i] = false; });
  const mitgenommen = r.teile.find((x) => x.deckt.length > 1)?.lage.name;
  const schichten = v.map((s, i): Schichtstand => { const was = bleibt[i] ? 'bleibt' : s.aenderung === 'bleibt' ? 'erneuert' : s.aenderung, wegen = was !== 'erneuert' || wahl[s.id] === 'erneuern' ? undefined : s.wegen ?? mitgenommen;
    return { stelle: s.id, schicht: s.schicht, heute: s.bestand, geplant: s.ziel, was, ...(wegen ? { wegen } : {}), waehlbar: !lage(s.id).ohne && (was === 'bleibt' || was === 'erneuert') }; });
  const kommt = v.flatMap((s, i): Leistungsschicht[] => { const teile = bleibt[i] ? [] : neu.find((l) => l.id === s.id)?.teile ?? []; return teile.length ? [{ stelle: s.id, text: `${s.schicht}: ${s.ziel}`, teile }] : []; });
  const herstellen = nach && bleibt.some(Boolean) ? kommt : null;
  // ohne Schichten weiß niemand, woraus der alte Aufbau besteht: Er geht als Ganzes, ohne Position
  if (!alt.length) return { herstellen, rueckbau: [{ stelle: 'ganz', text: `Rückbau: ${von.name}`, teile: [] }], schichten };
  return { herstellen, schichten, rueckbau: [...r.teile.map((x) => ({ stelle: x.lage.id, text: `Rückbau: ${x.lage.text}${x.variante ? ` (${x.variante})` : ''}`, teile: x.teile })),
    ...[...r.ohneVariante, ...r.ohneVorlage].map((l) => ({ stelle: l.id, text: `Rückbau: ${l.name === l.text ? l.text : `${l.name} ${l.text}`}`, teile: [] }))] };
}

/** Eine Leistung an Raumflächen, wie sie im Gebäudemodell stehen soll. `an`: Kennung der Sammelzeile des Raumbuchs, zu der sie gehört; `ganz`: Sie
 *  hat den geplanten Aufbau selbst – sonst einen eigenen mit den Positionen, die zu leisten sind. */
export interface Raumleistung { kennung: string; art: 'herstellen' | 'rueckbau'; teil: string; kg: string; name: string; an: string; ganz: string | null; schichten: Leistungsschicht[]; menge: number; rechenweg: string; raeume: string[]; belege: (string | null)[] }
interface Raum { id: string; werte: Werte; teile: RaumTeile; beleg?: Record<string, string>; /** je Fläche, was zu einzelnen Schichten gesagt ist */ wahl?: Record<string, Schichtwahl> }
/** Was je Fläche gewählt ist, als Teil der Kennung: Räume mit demselben Wechsel, aber anderer Wahl sind zwei Leistungen. */
const wahlText = (w: Schichtwahl | undefined): string => (w && Object.keys(w).length ? `~${Object.entries(w).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => `${k.replace(/[:@~>]/g, ' ')}${x === 'erneuern' ? '+' : '-'}`).join(',')}` : '');

/** Was die Kennung einer Raumleistung sagt: die Fläche, der bisherige und der geplante Aufbau (null: ganz neu bzw. entfällt). Null: keine Raumleistung. */
export function raumleistungLesen(kennung: unknown): { teil: string; von: string | null; nach: string | null } | null {
  const m = /^raumbuch:([a-z_]+):([^:>]+)>([^:@~]+)(?:@[^:~]+)?(?:~[^:]+)?:(?:herstellen|rueckbau)$/.exec(String(kennung ?? ''));
  return m ? { teil: m[1]!, von: m[2] === 'neu' ? null : m[2]!, nach: m[3] === 'weg' ? null : m[3]! } : null;
}

const liste = (w: unknown): string[] => (typeof w === 'string' && w ? w.split(',') : []);
/** Liegt ein Raum im Bereich einer Maßnahme? Über sich selbst, seine Wohnung, sein Geschoss – oder weil sie das ganze Gebäude umfasst. */
export const raumImBereich = (m: Werte, r: { id: string; zone?: unknown; geschoss?: unknown }): boolean => liste(m.huelle).includes('gebaeude') || liste(m.raeume).includes(r.id)
  || (!!r.zone && liste(m.zonen).includes(String(r.zone))) || (!!r.geschoss && liste(m.geschosse).includes(String(r.geschoss)));
/** Die Maßnahme, zu der ein Raum gehört: die erste nach ihrem Namen, in deren Bereich er liegt – in „Maßnahmen“ und am Server dieselbe Folge. */
export const inFolge = <M extends { id: string; werte: Werte }>(massnahmen: M[]): M[] => [...massnahmen].sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de', { numeric: true }) || a.id.localeCompare(b.id));

/** Die Leistungen aus dem Vergleich von Bestand und Planung aller Räume, je Maßnahme getrennt (`massnahmen` in ihrer Folge): Was sich in ihrem Bereich
 *  ändert, gehört zu ihr – derselbe Wechsel im Bad (Badsanierung) und im Flur (keine Maßnahme) sind zwei Leistungen.
 *  Herstellen steht nur da, wo es einen Bestand gibt – sonst ist alles neu
 *  und die Sammelzeile des Raumbuchs trägt es wie bisher. Haben mehrere Räume denselben geplanten Aufbau, aber nur einer einen Bestand, steht
 *  das Herstellen für alle als Leistung da (die Sammelzeile ist dann nur der körperliche Teil). `befund`: was zu den Schadstoffen eines Aufbaus festgestellt ist. */
export function raumleistungen(raeume: Raum[], aufbau: (id: string) => Vergleichsaufbau | undefined, vorlagen: VorlageDaten[], massnahmen: { id: string; werte: Werte }[] = [], befund?: (aufbau: string) => Befundfrage<Lage> | undefined): Raumleistung[] {
  type Gruppe = { teil: (typeof RAUMFLAECHEN)[number]; massnahme: string; von: string | null; nach: string | null; wahl: Schichtwahl; menge: number; fehlt: boolean; raeume: { id: string; text: string }[]; belege: (string | null)[] };
  const je = new Map<string, Gruppe>(), mitBestand = new Set<string>();
  for (const r of raeume) for (const t of RAUMFLAECHEN) {
    const w = wechselVon(r.werte, r.teile, t.teil); const wahl = r.wahl?.[t.teil] ?? {}; if (!w || (w.von === w.nach && !Object.values(wahl).includes('erneuern'))) continue;
    const f = raumFlaeche(r.werte, t.teil); if (f === 0) continue;
    const massnahme = massnahmen.find((m) => raumImBereich(m.werte, { id: r.id, zone: r.werte.zone, geschoss: r.werte.geschoss }))?.id ?? '';
    const k = `${t.teil}:${w.von ?? 'neu'}>${w.nach ?? 'weg'}${massnahme ? `@${massnahme}` : ''}${w.von ? wahlText(wahl) : ''}`, g = je.get(k) ?? { teil: t, massnahme, ...w, wahl, menge: 0, fehlt: false, raeume: [], belege: [] };
    const name = [r.werte.nummer, r.werte.name].map((x) => String(x ?? '').trim()).filter(Boolean).join(' ') || 'Raum';
    if (f == null) g.fehlt = true; else { g.menge += f; g.belege.push(...mengeAus(r.werte, t.teil).map((x) => r.beleg?.[x] ?? null)); }
    g.raeume.push({ id: r.id, text: `${name} ${f == null ? '(Maß fehlt)' : `${f.toLocaleString('de-DE', { maximumFractionDigits: 2 })} m²`}` });
    if (w.von && w.nach) mitBestand.add(`${t.teil}:${w.nach}`);
    je.set(k, g);
  }
  return [...je].sort(([a], [b]) => a.localeCompare(b)).flatMap(([k, g]): Raumleistung[] => {
    const von = g.von ? aufbau(g.von) : undefined, nach = g.nach ? aufbau(g.nach) : undefined;
    const w: Wechsel = von ? wechsel(g.teil.teil, von, nach ?? null, vorlagen, g.wahl, befund?.(g.von!)) : { herstellen: null, rueckbau: [], schichten: [] };
    const dort = g.raeume.sort((a, b) => a.text.localeCompare(b.text, 'de', { numeric: true }) || a.id.localeCompare(b.id));   // in fester Folge – sonst sähe derselbe Stand jedes Mal anders aus
    const kopf = { teil: g.teil.teil, menge: rund2(g.menge), rechenweg: dort.slice(0, 12).map((x) => x.text).join(' + ') + (dort.length > 12 ? ` und ${dort.length - 12} weitere Räume` : ''), raeume: dort.map((x) => x.id), belege: g.fehlt ? [null] : g.belege };
    return [
      // geht nur etwas (die Sockelleiste), ist nichts herzustellen: Die Leistung steht mit Menge 0 da – sonst zählte die Sammelzeile, als wäre alles neu
      ...(nach && mitBestand.has(`${g.teil.teil}:${g.nach}`) ? [{ ...kopf, ...(w.herstellen && !w.herstellen.length ? { menge: 0 } : {}), kennung: `${RAUMBUCH}${k}:herstellen`, art: 'herstellen' as const, kg: g.teil.kg,
        name: `${g.teil.titel}: ${nach.name} – ${!w.herstellen ? 'herstellen' : w.herstellen.length ? 'herstellen, ein Teil bleibt' : 'nichts herzustellen'}`,
        an: `${RAUMBUCH}${g.teil.teil}:${g.nach}${g.von === g.nach ? ':bestand' : ''}`, ganz: w.herstellen ? null : g.nach, schichten: w.herstellen ?? [] }] : []),
      ...(von && w.rueckbau.length ? [{ ...kopf, kennung: `${RAUMBUCH}${k}:rueckbau`, art: 'rueckbau' as const, kg: '394', name: `${g.teil.titel}: ${von.name} – ${g.von === g.nach ? 'zum Teil zurückbauen' : 'zurückbauen'}`,
        an: `${RAUMBUCH}${g.teil.teil}:${g.von}:${g.von === g.nach ? 'bestand' : 'abbruch'}`, ganz: null, schichten: w.rueckbau }] : []),
    ];
  });
}
