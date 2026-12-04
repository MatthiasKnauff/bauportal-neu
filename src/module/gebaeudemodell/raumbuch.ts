// Raumbuch (wie im bisherigen Bauportal): je Raum Boden, Wand und Decke – ein Aufbau des Gebäudemodells (Art Bodenbelag, Wandbekleidung,
// Deckenbekleidung). Gleiche Aufbauten werden je eine Zeile der Bauteile („Böden: Estrich + Parkett“, Menge = Summe der Räume, die Räume in
// der Abmessung); der Server führt diese Zeilen bei jeder Änderung eines Raums oder Aufbaus nach (Herkunft „raumbuch“).
// Wand = Umfang × lichte Höhe; Fliesen nur bis 1,20 m oder im Spritzbereich (4 m²) nehmen davon den Anteil. Vorschlag nach Raumart (Name).
// Reine Rechnung: Server, Oberfläche und Tests.
import type { Werte } from '../../kern/modell';

export const RAUMTEILE = [
  { teil: 'boden', titel: 'Böden', art: 'bodenbelag', kg: '353' },
  { teil: 'wand', titel: 'Wände', art: 'wandbekleidung', kg: '345' },
  { teil: 'decke', titel: 'Decken', art: 'deckenbekleidung', kg: '354' },
] as const;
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

/** Fläche, die ein Raum für einen Teil beisteuert (m²) – null, wenn Angaben fehlen. */
export function raumFlaeche(r: Werte, teil: string): number | null {
  const fl = Number(r.flaeche) || 0;
  if (teil !== 'wand') return fl || null;
  const h = Number(r.hoehe) || 2.5, u = Number(r.umfang) || 0;
  if (!u) return null;
  const wand = u * h, f = String(r.fliesen ?? '');
  if (f === '120') return wand * Math.min(1, 1.2 / h);
  if (f === 'spritz') return Math.min(wand, SPRITZ_M2);
  return wand;
}

export interface SollBauteil { kennung: string; werte: Werte }
/** Die Bauteile aus dem Raumbuch einer Version: je Teil und Aufbau eine Zeile. aufbauName: Name des Aufbaus. */
export function raumbuchBauteile(raeume: { werte: Werte }[], aufbauName: (id: string) => string): SollBauteil[] {
  const je = new Map<string, { teil: (typeof RAUMTEILE)[number]; aufbau: string; menge: number; nummern: string[]; fehlt: number }>();
  for (const r of raeume) for (const t of RAUMTEILE) {
    const a = r.werte[t.teil];
    if (!a) continue;
    const k = `${RAUMBUCH}${t.teil}:${String(a)}`;
    const e = je.get(k) ?? { teil: t, aufbau: String(a), menge: 0, nummern: [], fehlt: 0 };
    const f = raumFlaeche(r.werte, t.teil);
    if (f == null) e.fehlt++; else e.menge += f;
    e.nummern.push(String(r.werte.nummer || r.werte.name || 'Raum'));
    je.set(k, e);
  }
  return [...je.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([kennung, e]) => ({
    kennung,
    werte: { name: `${e.teil.titel}: ${aufbauName(e.aufbau)}`, art: e.teil.art, lage: 'innen', menge: Math.round(e.menge * 100) / 100, einheit: 'm2', aufbau: e.aufbau,
      abmessung: e.nummern.sort((a, b) => a.localeCompare(b, 'de', { numeric: true })).join(', ') + (e.fehlt ? ` (${e.fehlt} ohne ${e.teil.teil === 'wand' ? 'Umfang' : 'Fläche'})` : '') },
  }));
}

/** Was sich an den Bauteilen aus dem Raumbuch ändern muss: anlegen, ändern (nur abweichende Felder), löschen. */
export function raumbuchAbgleich(soll: SollBauteil[], vorhanden: { id: string; werte: Werte }[]): { anlegen: SollBauteil[]; aendern: { id: string; werte: Werte }[]; loeschen: string[] } {
  const da = new Map(vorhanden.filter((z) => String(z.werte.kennung ?? '').startsWith(RAUMBUCH)).map((z) => [String(z.werte.kennung), z]));
  const anlegen: SollBauteil[] = [], aendern: { id: string; werte: Werte }[] = [];
  for (const s of soll) {
    const z = da.get(s.kennung);
    da.delete(s.kennung);
    if (!z) { anlegen.push(s); continue; }
    const w = Object.fromEntries(Object.entries(s.werte).filter(([k, v]) => (k === 'menge' ? Number(z.werte[k]) !== v : (z.werte[k] ?? '') !== (v ?? ''))));
    if (Object.keys(w).length) aendern.push({ id: z.id, werte: w });
  }
  return { anlegen, aendern, loeschen: [...da.values()].map((z) => z.id) };
}
