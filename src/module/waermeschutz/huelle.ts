// Die Hülle des Gebäudemodells im Nachweis (Plan-Dokument, Punkt 5; Entscheidungen von Matthias, 25.12.2026): Welche Bauteile dazugehören, woran sie grenzen und welche
// Maßnahme nach Anlage 7 an ihnen geschieht, folgt aus dem Gebäudemodell im gewählten Zustand. Der Nachweis legt keine eigenen Bauteile an – je Aufbau und Art steht eine
// Zeile da, die der Server nachführt (server/waermefolgen.ts). Reine Rechnung, im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { geschossEbene } from '../gebaeudemodell/wohnflaeche';
import { massnahmen, typVonArt } from './regeln';

type E = { id: string; werte: Werte };
export type WsZustand = 'ziel' | 'bestand';
export const wsZustand = (n: Werte | undefined): WsZustand => (n?.zustand === 'bestand' ? 'bestand' : 'ziel');
/** So beginnt die Kennung einer Zeile, die der Hülle folgt – dahinter Aufbau und Art. */
export const HUELLE = 'huelle:';
export const huellKennung = (aufbau: string, typ: string): string => `${HUELLE}${aufbau}:${typ}`;
/** Was unbeheizt ist: ganze Geschosse, und ob das geführte Dach über einem kalten Dachraum liegt. */
export interface Unbeheizt { geschosse: Set<string>; dach: boolean }
const NICHTS_KALT: Unbeheizt = { geschosse: new Set(), dach: false };
/** Welche Geschosse unbeheizt sind, sagt die Decke, die an sie grenzt: Grenzt eine an den unbeheizten Keller, sind es die Geschosse unter dem Erdgeschoss; grenzt eine an den
 *  unbeheizten Dachraum, das Geschoss über ihr. Die Hülle verläuft dort in der Decke – Kellerwände, Bodenplatte und Dachflächen gehören nicht dazu (wie der Giebel). */
export function unbeheizt(bauteile: { werte: Werte }[], geschosse: E[], z: WsZustand): Unbeheizt {
  const aus: Unbeheizt = { geschosse: new Set(), dach: false }, von = new Map(geschosse.map((g) => [g.id, { gebaeude: g.werte.gebaeude ?? null, ebene: geschossEbene(g.werte) }]));
  for (const { werte: b } of bauteile) {
    if (b.art !== 'decke' || !stehtDa(b, z) || (b.grenzt_an !== 'keller' && b.grenzt_an !== 'dachraum')) continue;
    if (b.grenzt_an === 'dachraum' && String(b.kennung ?? '').startsWith('gw:')) aus.dach = true;
    const g = von.get(String(b.geschoss ?? '')); if (g?.ebene == null) continue;
    for (const [id, x] of von) if (x.gebaeude === g.gebaeude && x.ebene != null && (b.grenzt_an === 'keller' ? x.ebene < 0 : x.ebene === g.ebene + 1)) aus.geschosse.add(id);
  }
  return aus;
}
/** Trennt ein Bauteil kein warmes von kalt? Der Giebel über einem kalten Dachraum wird mitgedämmt, gehört aber nicht zur Hülle (Entscheidung vom 25.12.2026). */
const nichtWarm = (b: Werte, kalt: Unbeheizt): boolean => /^gw:wand\.giebel:/.test(String(b.kennung ?? '')) || (kalt.dach && b.kennung === 'gw:dach:bestand')
  || (!b.grenzt_an && b.art !== 'decke' && kalt.geschosse.has(String(b.geschoss ?? '')));

/** Woran ein Bauteil grenzt: was im Modell gesagt ist – sonst das Übliche (abgeleitet). `frage`: bei Decken sagt es niemand für uns. null: gehört nicht zur Hülle. */
export function grenztAn(b: Werte, kalt: Unbeheizt = NICHTS_KALT): { an: string; abgeleitet: boolean } | 'frage' | null {
  if (nichtWarm(b, kalt)) return null;
  const an = String(b.grenzt_an ?? ''); if (an) return ['nachbar', 'beheizt'].includes(an) ? null : { an, abgeleitet: false };
  switch (b.art) {
    case 'aussenwand': case 'dach': return { an: 'aussenluft', abgeleitet: true };
    case 'fenster': case 'tuer': return b.lage === 'innen' || (b.art === 'tuer' && b.lage !== 'aussen') ? null : { an: 'aussenluft', abgeleitet: true };
    case 'bodenplatte': return { an: 'erdreich', abgeleitet: true };
    case 'decke': return b.lage === 'aussen' ? { an: 'aussenluft', abgeleitet: true } : 'frage';
    default: return null;
  }
}
/** Die Art im Wärmeschutz: Bauteilart und was dahinter liegt. */
export function artVon(b: Werte, an: string, dachform?: unknown): string {
  if (b.art === 'decke') return an === 'dachraum' ? 'ogd' : an === 'aussenluft' ? 'decke_aussen' : 'kellerdecke';
  if (b.art === 'aussenwand' || b.art === 'innenwand') return an === 'aussenluft' ? 'wand' : an === 'erdreich' ? 'erdwand' : 'innenwand';
  if (b.art === 'bodenplatte') return an === 'erdreich' ? 'bodenplatte' : 'kellerdecke';
  return typVonArt(b.art, dachform);
}
/** Steht das Bauteil in diesem Zustand da? */
export const stehtDa = (b: Werte, z: WsZustand): boolean => (z === 'bestand' ? b.zustand === 'bestand' || b.zustand === 'abbruch' : b.zustand !== 'abbruch');

/** Was am Bauteil geschieht, nach Anlage 7: neu oder ersetzt – „Ersatz oder Einbau“; bleibt das Tragende und kommt etwas dazu – „Dämmung“. Leer: Es bleibt, wie es ist. */
export function massnahmeZu(typ: string, b: Werte, heute: Werte[] | null, geplant: Werte[], geaendert = false): string {
  const l = massnahmen(typ), erste = l[0]?.nr ?? '';
  if (b.zustand === 'bestand' && !geaendert) return '';
  if (!heute?.length || !['wand', 'innenwand', 'erdwand', 'steildach', 'flachdach', 'ogd', 'kellerdecke', 'bodenplatte', 'decke_aussen'].includes(typ)) return erste;
  const dickste = [...heute].sort((x, y) => (Number(y.dicke) || 0) - (Number(x.dicke) || 0))[0]!, gleich = (x: Werte) => (x.dicke ?? null) === (dickste.dicke ?? null) && ((!!x.baustoff && x.baustoff === dickste.baustoff) || String(x.material ?? '') === String(dickste.material ?? ''));
  if (!geplant.some(gleich)) return erste;
  return { wand: '1b', steildach: '5b', flachdach: '5b', ogd: '5b', decke_aussen: '6e' }[typ] ?? '6b';
}

export interface Huellzeile { kennung: string; aufbau: string; typ: string; name: string; massnahme: string; an: string; abgeleitet: boolean; teile: string[] }
export interface Huelle<Z extends E = E> { zeilen: Huellzeile[]; /** Decken, von denen niemand gesagt hat, was auf der anderen Seite liegt */ fragen: Z[]; /** Bauteile der Hülle ohne Aufbau: Sie lassen sich nicht rechnen */ ohneAufbau: Z[] }
/** Die Hülle in einem Zustand. `bauteile`: wie sie in diesem Zustand sind; `heute`: der Aufbau, den ein Bauteil, das bleibt, heute hat (die Planung zeigt dort einen anderen). `ersetzt`: die Beziehungen „wird ersetzt durch“ (was heute dasteht → was geplant ist). */
export function huelleAus<Z extends E>(e: { bauteile: Z[]; geschosse?: E[]; ersetzt: { werte: Werte }[]; heute?: Map<string, string>; aufbau: (id: string) => E | undefined; schichten: (id: string) => Werte[]; dachform?: unknown; zustand: WsZustand; neubau?: boolean }): Huelle<Z> {
  const vor = new Map(e.ersetzt.map((z) => [String(z.werte.nach), String(z.werte.von)])), alt = new Set(vor.values()), je = new Map(e.bauteile.map((b) => [b.id, b])), aus = new Map<string, Huellzeile>(), fragen: Z[] = [], ohneAufbau: Z[] = [], kalt = unbeheizt(e.bauteile, e.geschosse ?? [], e.zustand);
  // dieselbe Decke zweimal: die des Plans, von der jemand gesagt hat, woran sie grenzt, und die geführte mit dem amtlichen U-Wert – gerechnet wird mit der geführten
  const gefuehrte = new Set(e.bauteile.filter((b) => b.werte.art === 'decke' && String(b.werte.kennung ?? '').startsWith('gw:') && b.werte.aufbau && stehtDa(b.werte, e.zustand)).map((b) => String(b.werte.grenzt_an ?? '')).filter(Boolean));
  for (const b of e.bauteile) {
    if (!stehtDa(b.werte, e.zustand) || (e.zustand === 'ziel' && alt.has(b.id))) continue;
    const g = grenztAn(b.werte, kalt); if (!g || (g !== 'frage' && b.werte.art === 'decke' && !String(b.werte.kennung ?? '').startsWith('gw:') && gefuehrte.has(g.an))) continue;
    const auf = b.werte.aufbau ? e.aufbau(String(b.werte.aufbau)) : undefined;
    if (g === 'frage') { if (auf) fragen.push(b); continue; }
    if (!auf) { ohneAufbau.push(b); continue; }
    const typ = artVon(b.werte, g.an, e.dachform), kennung = huellKennung(auf.id, typ), da = aus.get(kennung);
    const vorher = e.heute?.get(b.id), anders = !!vorher && vorher !== auf.id, heute = vor.has(b.id) ? je.get(vor.get(b.id)!)?.werte.aufbau : anders ? vorher : null, m = e.neubau || e.zustand === 'bestand' ? '' : massnahmeZu(typ, b.werte, heute ? e.schichten(String(heute)) : null, e.schichten(auf.id), anders);
    if (da) { da.teile.push(b.id); da.abgeleitet &&= g.abgeleitet; if (!da.massnahme) da.massnahme = m; }
    else aus.set(kennung, { kennung, aufbau: auf.id, typ, name: String(auf.werte.name ?? ''), massnahme: m, an: g.an, abgeleitet: g.abgeleitet, teile: [b.id] });
  }
  return { zeilen: [...aus.values()], fragen, ohneAufbau };
}
/** Die Fläche einer Zeile (m²): die Bauteile mit ihrem Aufbau, die in diesem Zustand dastehen – folgt sie der Hülle, nur die ihrer Art. null: keine. */
export function huellflaeche(mitAufbau: { werte: Werte }[], kennung: unknown, z: WsZustand, kalt: Unbeheizt = NICHTS_KALT): number | null {
  const typ = String(kennung ?? '').startsWith(HUELLE) ? String(kennung).split(':')[2] : null, dach = (t: string | null) => (t === 'flachdach' ? 'steildach' : t);
  const l = mitAufbau.filter((b) => String(b.werte.einheit ?? 'm2') === 'm2' && stehtDa(b.werte, z) && !nichtWarm(b.werte, kalt)).filter((b) => { if (!typ) return true; const g = grenztAn(b.werte, kalt); return !!g && g !== 'frage' && dach(artVon(b.werte, g.an)) === dach(typ); });
  return l.length ? l.reduce((s, b) => s + (Number(b.werte.menge) || 0), 0) : null;
}
