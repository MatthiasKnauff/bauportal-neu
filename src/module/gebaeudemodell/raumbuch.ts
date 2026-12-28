// Raumbuch (wie im bisherigen Bauportal): je Raum Boden, Wand und Decke – ein Aufbau des Gebäudemodells (Art Bodenbelag, Wandbekleidung,
// Deckenbekleidung). Gleiche Aufbauten werden je Zustand eine Zeile der Bauteile („Böden: Estrich + Parkett“, Menge = Summe der Räume, die Räume in
// der Abmessung; neu, Bestand, Abbruch getrennt); der Server führt diese Zeilen bei jeder Änderung eines Raums oder Aufbaus nach (Herkunft „raumbuch“).
// Wand = Umfang × lichte Höhe; Fliesen nur bis 1,20 m oder im Spritzbereich (4 m²) nehmen davon den Anteil. Vorschlag nach Raumart (Name).
// Reine Rechnung: Server, Oberfläche und Tests.
import type { SollZeile } from '../../kern/abgleich';
import type { Werte } from '../../kern/modell';
import { rund2 } from '../../kern/werttext';

export const RAUMTEILE = [
  { teil: 'boden', titel: 'Böden', art: 'bodenbelag', kg: '353' },
  { teil: 'wand', titel: 'Wände', art: 'wandbekleidung', kg: '345' },
  { teil: 'decke', titel: 'Decken', art: 'deckenbekleidung', kg: '354' },
] as const;
/** Wand, übrige (Entscheidung von Matthias, 23.12.2026): Ist eine Wand nur zum Teil gefliest (bis 1,20 m, Spritzbereich), ist der Rest eine zweite
 *  Fläche am Raum mit eigenem Aufbau, eigener Menge und eigenem Beleg („hat den Aufbau“ mit Rolle wand_rest). */
export const WAND_REST = { teil: 'wand_rest', titel: 'Wände, übrige', art: 'wandbekleidung', kg: '345' } as const;
/** Alle Flächen eines Raums mit Aufbau: Boden, Wand, übrige Wand, Decke. */
export const RAUMFLAECHEN = [RAUMTEILE[0], RAUMTEILE[1], WAND_REST, RAUMTEILE[2]] as const;
export const RAUMBUCH = 'raumbuch:';   // Kennung der Bauteile aus dem Raumbuch: raumbuch:<teil>:<Aufbau>
const SPRITZ_M2 = 4;

const RAUMART: [RegExp, string][] = [[/\b(bad|dusch|wc|sanit|nass)/i, 'Bad/WC'], [/(küche|kueche|kochen)/i, 'Küche'], [/(flur|diele|gang|eingang|windfang)/i, 'Flur'],
  [/(treppe)/i, 'Treppe'], [/(keller|lager|abstell|technik|heiz|hausanschl)/i, 'Keller/Technik'], [/(wohn|ess|schlaf|kind|zimmer|arbeit|büro|buero|gast)/i, 'Wohnraum']];
/** Raumart aus dem Namen („Bad OG“ → Bad/WC); sonst „Raum“. */
export const raumart = (name: unknown): string => RAUMART.find(([r]) => r.test(String(name ?? '')))?.[1] ?? 'Raum';
/** Vorschlag je Raumart: Vorlagen des Baukastens für Boden, Wand, Decke und die Fliesenhöhe (wie bisher). */
const VORSCHLAG: Record<string, [string, string, string, string]> = {
  'Bad/WC': ['353.09', '345.02', '354.01', 'raumhoch'], 'Küche': ['353.01', '345.01', '354.01', ''], 'Flur': ['353.01', '345.01', '354.01', ''],
  'Treppe': ['353.01', '345.01', '354.01', ''], 'Keller/Technik': ['353.06', '345.01', '354.01', ''], 'Wohnraum': ['353.02', '345.01', '354.01', ''], 'Raum': ['353.02', '345.01', '354.01', ''],
};
export function vorschlag(name: unknown): { boden: string; wand: string; decke: string; fliesen: string } {
  const [boden, wand, decke, f] = VORSCHLAG[raumart(name)]!;
  // WC, Gäste-WC: Fliesen bis 1,20 m; Bad und Dusche raumhoch
  return { boden, wand, decke, fliesen: f && !/\b(bad|dusch)/i.test(String(name ?? '')) ? '120' : f };
}

/** Woraus die Fläche eines Teils gerechnet ist (raumFlaeche): die Felder des Raums. Wand = Umfang × lichte Höhe, davon der geflieste Anteil. */
export const mengeAus = (r: Werte, teil: string): string[] => (teil !== 'wand' && teil !== 'wand_rest' ? ['flaeche'] : ['umfang', 'hoehe', ...(r.fliesen === '120' || r.fliesen === 'spritz' ? ['fliesen'] : [])]);
/** Lichte Höhe eines Raums, solange sie niemand gesagt hat (m) – eigener Richtwert, ohne Quelle. */
export const RAUMHOEHE = 2.5;
/** Fläche, die ein Raum für einen Teil beisteuert (m²) – null, wenn Angaben fehlen. */
export function raumFlaeche(r: Werte, teil: string): number | null {
  const fl = Number(r.flaeche) || 0;
  if (teil !== 'wand' && teil !== 'wand_rest') return fl || null;
  const h = Number(r.hoehe) || RAUMHOEHE, u = Number(r.umfang) || 0;
  if (!u) return null;
  const wand = u * h, f = String(r.fliesen ?? '');
  const gefliest = f === '120' ? wand * Math.min(1, 1.2 / h) : f === 'spritz' ? Math.min(wand, SPRITZ_M2) : wand;
  // die übrige Wand: was über den Fliesen bleibt – 0, wenn die ganze Wand einen Aufbau hat
  return teil === 'wand' ? gefliest : wand - gefliest;
}

/** Was für Boden, Wand oder Decke eines Raums im Bestand heute und im geplanten Zustand gilt (Kennung des Aufbaus) – aus den Beziehungen
 *  „hat den Aufbau“ des Raums. Fehlt der Eintrag für einen Teil, ist dazu keine Beziehung gesagt: Dann zählt das Feld des Raums, als neu. */
export type RaumTeile = Partial<Record<string, { bestand: string | null; ziel: string | null; /** Belege der beiden Aussagen */ belege?: { bestand: string | null; ziel: string | null } }>>;
/** Eine Sammelzeile und je errechnetem Feld die Belege seiner Eingänge (null: ein Eingang ohne Beleg) – der schwächste steht dann am Feld. */
/** `raeume`: die Räume, aus denen sie kommt, mit der Fläche, die jeder beiträgt (null: es fehlt ein Maß). */
export interface RaumbuchZeile extends SollZeile { eingaenge: { menge: (string | null)[]; aufbau: (string | null)[] }; raeume: { id: string; menge: number | null }[] }
const ZUSTAND_KENNUNG: Record<string, string> = { '': '', bestand: ':bestand', abbruch: ':abbruch' };

/** Was sich an einer Raumfläche vom Bestand heute zum geplanten Zustand ändert: aus welchem Aufbau welcher wird (gleich: er bleibt; `von` null: neu;
 *  `nach` null: die Fläche geht mit ihrem Raum). null: Zu dieser Fläche ist nichts gesagt. Der Raum selbst (Feld „Zustand“, errechnet aus
 *  „gibt es“) zählt mit: Ein Raum, den es geplant nicht mehr gibt, verliert, was er im Bestand hat; ein neuer Raum (auch: einer, zu dem
 *  „gibt es“ nicht gesagt ist) hat keinen Bestand, der entfallen könnte. */
export function wechselVon(r: Werte, teile: RaumTeile | undefined, teil: string): { von: string | null; nach: string | null } | null {
  const g = teile?.[teil], raum = String(r.zustand ?? '');
  if (!g) return raum !== 'abbruch' && r[teil] ? { von: null, nach: String(r[teil]) } : null;
  if (raum === 'abbruch') return g.bestand ? { von: g.bestand, nach: null } : null;
  return !g.ziel ? null : { von: raum === '' ? null : g.bestand, nach: g.ziel };
}

/** Die Bauteile aus dem Raumbuch einer Version: je Teil, Aufbau und Zustand eine Zeile (Entscheidung von Matthias, 23.12.2026) – was bleibt,
 *  ist Bestand (kostet nichts); was geplant anders ist als im Bestand, ist neu, und der bisherige Aufbau ist Abbruch. aufbauName: Name des Aufbaus. */
export function raumbuchBauteile(raeume: { id?: string; werte: Werte; teile?: RaumTeile; /** Beleg je Feld des Raums */ beleg?: Record<string, string> }[], aufbauName: (id: string) => string): RaumbuchZeile[] {
  const je = new Map<string, { teil: (typeof RAUMFLAECHEN)[number]; aufbau: string; zustand: string; menge: number; nummern: string[]; fehlt: number; belegMenge: (string | null)[]; belegAufbau: (string | null)[]; raeume: RaumbuchZeile['raeume'] }>();
  for (const r of raeume) for (const t of RAUMFLAECHEN) {
    const g = r.teile?.[t.teil], w = wechselVon(r.werte, r.teile, t.teil);
    const posten: [string, string][] = !w ? [] : w.von && w.von === w.nach ? [[w.von, 'bestand']] : [...(w.nach ? [[w.nach, ''] as [string, string]] : []), ...(w.von ? [[w.von, 'abbruch'] as [string, string]] : [])];
    for (const [a, zustand] of posten) {
      const k = `${RAUMBUCH}${t.teil}:${a}${ZUSTAND_KENNUNG[zustand]}`;
      const e = je.get(k) ?? { teil: t, aufbau: a, zustand, menge: 0, nummern: [], fehlt: 0, belegMenge: [], belegAufbau: [], raeume: [] };
      const f = raumFlaeche(r.werte, t.teil);
      if (f === 0) continue;   // keine übrige Wand: die ganze Wand hat den einen Aufbau
      if (f == null) e.fehlt++; else { e.menge += f; e.belegMenge.push(...mengeAus(r.werte, t.teil).map((k) => r.beleg?.[k] ?? null)); }
      // dass dieser Aufbau hier liegt, sagt die Aussage des Zustands, aus dem er kommt (neu: geplant; Bestand und Abbruch: Bestand heute)
      e.belegAufbau.push((g ? (zustand === '' ? g.belege?.ziel : g.belege?.bestand) : r.beleg?.[t.teil]) ?? null);
      e.raeume.push({ id: r.id ?? '', menge: f });
      e.nummern.push(String(r.werte.nummer || r.werte.name || 'Raum'));
      je.set(k, e);
    }
  }
  return [...je.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([kennung, e]) => ({
    kennung, eingaenge: { menge: e.fehlt || !e.belegMenge.length ? [null] : e.belegMenge, aufbau: e.belegAufbau }, raeume: e.raeume,
    werte: { name: `${e.teil.titel}: ${aufbauName(e.aufbau)}`, art: e.teil.art, lage: 'innen', zustand: e.zustand, menge: rund2(e.menge), einheit: 'm2', aufbau: e.aufbau,
      abmessung: e.nummern.sort((a, b) => a.localeCompare(b, 'de', { numeric: true })).join(', ') + (e.fehlt ? ` (${e.fehlt} ohne ${e.teil.teil === 'wand' || e.teil.teil === 'wand_rest' ? 'Umfang' : 'Fläche'})` : '') },
  }));
}
