// Die Hülle des Gebäudemodells im Nachweis (Plan-Dokument, Punkt 5; Entscheidungen von Matthias, 25.12.2026): Welche Bauteile dazugehören, woran sie grenzen und welche
// Maßnahme nach Anlage 7 an ihnen geschieht, folgt aus dem Gebäudemodell im gewählten Zustand. Der Nachweis legt keine eigenen Bauteile an – je Aufbau und Art steht eine
// Zeile da, die der Server nachführt (server/waermefolgen.ts). Reine Rechnung, im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { massnahmen, typVonArt } from './regeln';

type E = { id: string; werte: Werte };
export type WsZustand = 'ziel' | 'bestand';
export const wsZustand = (n: Werte | undefined): WsZustand => (n?.zustand === 'bestand' ? 'bestand' : 'ziel');
/** So beginnt die Kennung einer Zeile, die der Hülle folgt – dahinter Aufbau und Art. */
export const HUELLE = 'huelle:';
export const huellKennung = (aufbau: string, typ: string): string => `${HUELLE}${aufbau}:${typ}`;
/** Der Giebel über einem kalten Dachraum trennt kein warmes von kalt: Er wird mitgedämmt, gehört aber nicht zur Hülle (Entscheidung vom 25.12.2026). */
const nichtWarm = (b: Werte): boolean => /^gw:wand\.giebel:/.test(String(b.kennung ?? ''));

/** Woran ein Bauteil grenzt: was im Modell gesagt ist – sonst das Übliche (abgeleitet). `frage`: bei Decken sagt es niemand für uns. null: gehört nicht zur Hülle. */
export function grenztAn(b: Werte): { an: string; abgeleitet: boolean } | 'frage' | null {
  if (nichtWarm(b)) return null;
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
export function massnahmeZu(typ: string, b: Werte, heute: Werte[] | null, geplant: Werte[]): string {
  const l = massnahmen(typ), erste = l[0]?.nr ?? '';
  if (b.zustand === 'bestand') return '';
  if (!heute?.length || !['wand', 'innenwand', 'erdwand', 'steildach', 'flachdach', 'ogd', 'kellerdecke', 'bodenplatte', 'decke_aussen'].includes(typ)) return erste;
  const dickste = [...heute].sort((x, y) => (Number(y.dicke) || 0) - (Number(x.dicke) || 0))[0]!, gleich = (x: Werte) => (x.dicke ?? null) === (dickste.dicke ?? null) && ((!!x.baustoff && x.baustoff === dickste.baustoff) || String(x.material ?? '') === String(dickste.material ?? ''));
  if (!geplant.some(gleich)) return erste;
  return { wand: '1b', steildach: '5b', flachdach: '5b', ogd: '5b', decke_aussen: '6e' }[typ] ?? '6b';
}

export interface Huellzeile { kennung: string; aufbau: string; typ: string; name: string; massnahme: string; an: string; abgeleitet: boolean; teile: string[] }
export interface Huelle<Z extends E = E> { zeilen: Huellzeile[]; /** Decken, von denen niemand gesagt hat, was auf der anderen Seite liegt */ fragen: Z[]; /** Bauteile der Hülle ohne Aufbau: Sie lassen sich nicht rechnen */ ohneAufbau: Z[] }
/** Die Hülle in einem Zustand. `ersetzt`: die Beziehungen „wird ersetzt durch“ (was heute dasteht → was geplant ist). */
export function huelleAus<Z extends E>(e: { bauteile: Z[]; ersetzt: { werte: Werte }[]; aufbau: (id: string) => E | undefined; schichten: (id: string) => Werte[]; dachform?: unknown; zustand: WsZustand; neubau?: boolean }): Huelle<Z> {
  const vor = new Map(e.ersetzt.map((z) => [String(z.werte.nach), String(z.werte.von)])), alt = new Set(vor.values()), je = new Map(e.bauteile.map((b) => [b.id, b])), aus = new Map<string, Huellzeile>(), fragen: Z[] = [], ohneAufbau: Z[] = [];
  for (const b of e.bauteile) {
    if (!stehtDa(b.werte, e.zustand) || (e.zustand === 'ziel' && alt.has(b.id))) continue;
    const g = grenztAn(b.werte); if (!g) continue;
    const auf = b.werte.aufbau ? e.aufbau(String(b.werte.aufbau)) : undefined;
    if (g === 'frage') { if (auf) fragen.push(b); continue; }
    if (!auf) { ohneAufbau.push(b); continue; }
    const typ = artVon(b.werte, g.an, e.dachform), kennung = huellKennung(auf.id, typ), da = aus.get(kennung);
    const heute = vor.has(b.id) ? je.get(vor.get(b.id)!)?.werte.aufbau : null, m = e.neubau || e.zustand === 'bestand' ? '' : massnahmeZu(typ, b.werte, heute ? e.schichten(String(heute)) : null, e.schichten(auf.id));
    if (da) { da.teile.push(b.id); da.abgeleitet &&= g.abgeleitet; if (!da.massnahme) da.massnahme = m; }
    else aus.set(kennung, { kennung, aufbau: auf.id, typ, name: String(auf.werte.name ?? ''), massnahme: m, an: g.an, abgeleitet: g.abgeleitet, teile: [b.id] });
  }
  return { zeilen: [...aus.values()], fragen, ohneAufbau };
}
/** Die Fläche einer Zeile (m²): die Bauteile mit ihrem Aufbau, die in diesem Zustand dastehen – folgt sie der Hülle, nur die ihrer Art. null: keine. */
export function huellflaeche(mitAufbau: { werte: Werte }[], kennung: unknown, z: WsZustand): number | null {
  const typ = String(kennung ?? '').startsWith(HUELLE) ? String(kennung).split(':')[2] : null, dach = (t: string | null) => (t === 'flachdach' ? 'steildach' : t);
  const l = mitAufbau.filter((b) => String(b.werte.einheit ?? 'm2') === 'm2' && stehtDa(b.werte, z) && !nichtWarm(b.werte)).filter((b) => { if (!typ) return true; const g = grenztAn(b.werte); return !!g && g !== 'frage' && dach(artVon(b.werte, g.an)) === dach(typ); });
  return l.length ? l.reduce((s, b) => s + (Number(b.werte.menge) || 0), 0) : null;
}
