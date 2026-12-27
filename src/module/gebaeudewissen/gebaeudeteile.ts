// Zu welchem Gebäude und zu welchem Gebäudeteil ein Baustein gehört (Matthias, 27.12.2026: „konsequenter ausarbeiten, die Gebäudeteile“). Die eine Stelle dafür: Listen,
// Karten, 3D, Kosten und Terminplan fragen hier, damit überall dasselbe steht. Eine „Einheit“ ist ein Gebäude oder einer seiner weiteren Teile (Anbau, Aufstockung …) – das
// Gebäude selbst ist der erste Teil. Reine Rechnung: im Browser und auf dem Server gleich.
import type { Werte } from '../../kern/modell';

type Z = { id: string; werte: Werte; geloescht?: boolean };
/** Eine Zeile des Gebäudemodells nachschlagen. */
export type Nachschlag = (objekt: string, id: string) => Z | undefined;
/** Ein Gebäude oder ein Gebäudeteil. `gebaeude`: das Gebäude dazu (beim Gebäude selbst: es) */
export interface Einheit { id: string; name: string; /** im Zusammenhang: bei mehreren Gebäuden steht vor dem Teil sein Gebäude */ titel: string; gebaeude: string; teil: boolean; /** Nummer der Farbe */ farbe: number }
/** Die Farben, das erste Gebäude schiefergrau. Rot, Grün und Orange (Zustand, Belegstufen), Violett und Türkis (Bauteil, Aufbau) sind schon vergeben. Danach beginnt es von vorn. */
export const TEILFARBEN = ['#475569', '#be185d', '#1e40af', '#7c4a1e', '#6b6f1d', '#0284c7', '#f472b6', '#78716c'];

const text = (w: Werte | undefined, k: string) => String(w?.[k] ?? '').trim();
/** Nach der Reihenfolge, die der Server beim Anlegen vergibt; was noch keine hat, danach und nach Namen – nicht so, wie die Zeilen gerade geladen sind: Gerät und Server färben und zählen gleich. */
export const folge = (a: Z, b: Z): number => (Number(a.werte.reihe) || 1e9) - (Number(b.werte.reihe) || 1e9) || text(a.werte, 'name').localeCompare(text(b.werte, 'name'), 'de', { numeric: true }) || (a.id < b.id ? -1 : 1);
/** Die Reihenfolge für das, was noch keine hat – hinter allem, was eine hat, so wie die Zeilen kommen (in der Folge, in der sie angelegt wurden). */
export function reiheFehlend(zeilen: Z[]): { id: string; reihe: number }[] {
  let n = Math.max(0, ...zeilen.map((z) => Number(z.werte.reihe) || 0));
  return zeilen.filter((z) => !Number(z.werte.reihe)).map((z) => ({ id: z.id, reihe: ++n }));
}
/** Alle Einheiten einer Version: erst die Gebäude, dann ihre Teile. Ein Gebäude ohne eigenen Namen heißt „Haus“, solange es das einzige ist. */
export function einheiten(gebaeude: Z[], teile: Z[]): Einheit[] {
  const G = [...gebaeude].sort(folge), nr = new Map(G.map((g, i) => [g.id, i])), einziges = G.length === 1;
  const T = teile.filter((t) => nr.has(text(t.werte, 'gebaeude'))).sort((a, b) => nr.get(text(a.werte, 'gebaeude'))! - nr.get(text(b.werte, 'gebaeude'))! || folge(a, b));
  const haus = G.map((g) => ({ id: g.id, name: einziges && ['', 'Gebäude'].includes(text(g.werte, 'name')) ? 'Haus' : text(g.werte, 'name') || 'Gebäude', gebaeude: g.id, teil: false }));
  const alle = [...haus.map((h) => ({ ...h, titel: h.name })), ...T.map((t) => { const g = text(t.werte, 'gebaeude'), name = text(t.werte, 'name') || 'Gebäudeteil'; return { id: t.id, name, titel: einziges ? name : `${haus[nr.get(g)!]!.name} · ${name}`, gebaeude: g, teil: true }; })];
  return alle.map((e, i) => ({ ...e, farbe: i % TEILFARBEN.length }));
}
/** … so, wie sie in einer Liste stehen: jedes Gebäude mit seinen Teilen. */
export const jeGebaeude = (alle: Einheit[]): Einheit[] => alle.filter((e) => !e.teil).flatMap((g) => [g, ...alle.filter((e) => e.teil && e.gebaeude === g.id)]);

/** Die Einheit eines Bausteins (Geschoss, Raum, Wohnung, Bauteil, Leistung) – null: Er zählt über mehrere (Sammelzeile des Raumbuchs) oder niemand hat es gesagt.
 *  Der Generator nennt den Teil in der Kennung; sonst gilt, was am Baustein selbst steht, dann die Wand, in der er sitzt, sein Raum, sein Geschoss. */
export function einheitVon(w: Werte, da: Nachschlag): string | null {
  const zeile = (objekt: string, id: string): Z | undefined => { const z = id ? da(objekt, id) : undefined; return z && !z.geloescht ? z : undefined; };
  const teil = (id: string) => zeile('gebaeudeteil', id)?.id;
  const ueber = (objekt: string, feld: string): string | null => { const z = zeile(objekt, text(w, feld)); return z ? einheitVon(z.werte, da) : null; };
  const genannt = teil(/@([0-9a-f-]{36})/.exec(text(w, 'kennung'))?.[1] ?? '') ?? teil(text(w, 'gebaeudeteil')); if (genannt) return genannt;
  const hier = ueber('bauteil', 'wand') ?? ueber('bauteil', 'bauteil') ?? ueber('raum', 'raum') ?? ueber('geschoss', 'geschoss'); if (hier) return hier;
  // dieselbe Arbeit in mehreren Räumen: nur, wenn alle am selben Ort liegen
  const orte = new Set(text(w, 'raeume').split(',').filter(Boolean).map((id) => { const r = zeile('raum', id.trim()); return r ? einheitVon(r.werte, da) : null; }));
  if (orte.size) return orte.size === 1 ? [...orte][0]! : null;
  return zeile('gebaeude', text(w, 'gebaeude'))?.id ?? null;
}
