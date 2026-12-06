// Zubehör der Fenster (Entscheidung 06.12.2026): Was ein Fenster haben kann (Fensterbank innen/außen, Rollladen, Sonnenschutz, frei
// erweiterbar), steht einmal je Liste als Zeilen der Vorbemerkung – je Art eine oder mehrere Ausführungen, frei geschrieben oder aus den
// Baudaten (Nummer, Kurztext, Einheit, Preis). Je Fenster wird nur gewählt: nein oder welche Ausführung. Daraus entstehen im LV die
// Zeilen der Systembeschreibung und je Ausführung eine Position mit der Menge aus den Fenstern (Meter aus den Breiten oder Stück).
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { inMm } from './fensterbau';

export interface Ausfuehrung { name: string; frei?: string; code?: string; kurz?: string; einheit?: string; ep?: number | null }
export interface ZubehoerArt { k: string; titel: string; mehr: string; eh: 'm' | 'St'; zugabe?: number /* mm je Fenster (Fensterbank innen: Einbindung) */; ausf: Ausfuehrung[] }

/** Ab Werk (wie im Mock 06.12.2026) – die Liste kann sie ändern, löschen und weitere anlegen. */
export const ZUBEHOER_AB_WERK: ZubehoerArt[] = [
  { k: 'fbi', titel: 'Fensterbank innen', mehr: 'Innenfensterbänke', eh: 'm', zugabe: 50, ausf: [{ name: 'Standard', frei: 'Innenfensterbank, Ausführung nach Wahl des Bauherrn – bitte ergänzen.' }] },
  { k: 'fba', titel: 'Fensterbank außen', mehr: 'Außenfensterbänke', eh: 'm', ausf: [{ name: 'Standard', frei: 'Außenfensterbank Aluminium, mit seitlichen Abschlüssen und Antidröhnbeschichtung.' }] },
  { k: 'rollo', titel: 'Rollladen', mehr: 'Rollläden', eh: 'St', ausf: [{ name: 'Standard', frei: 'Vorbaurollladen, Aluminium-Lamellen ausgeschäumt, Elektroantrieb mit Funk.' }] },
  { k: 'sonne', titel: 'Sonnenschutz', mehr: 'Sonnenschutz', eh: 'St', ausf: [{ name: 'Raffstore', frei: 'Raffstore, Lamellen 80 mm, Elektroantrieb mit Wind- und Sonnenwächter.' }] },
];
/** Vorlagen für weitere Zeilen. */
export const ZUBEHOER_VORLAGEN: ZubehoerArt[] = [
  { k: 'insekt', titel: 'Insektenschutz', mehr: 'Insektenschutz', eh: 'St', ausf: [{ name: 'Spannrahmen', frei: 'Insektenschutz-Spannrahmen, Aluminium pulverbeschichtet, Gewebe anthrazit.' }] },
  { k: 'luefter', titel: 'Fensterlüfter', mehr: 'Fensterfalzlüfter', eh: 'St', ausf: [{ name: 'Falzlüfter', frei: 'Fensterfalzlüfter, selbstregulierend, nach Lüftungskonzept DIN 1946-6.' }] },
];

const lies = <T>(v: unknown, sonst: T): T => { try { const x = JSON.parse(String(v ?? '')) as T; return x ?? sonst; } catch { return sonst; } };
/** Die Zeilen der Vorbemerkung einer Liste (ohne eigene: ab Werk). */
export const zubehoerDerListe = (liste: Werte | undefined): ZubehoerArt[] => { const l = lies<ZubehoerArt[] | null>(liste?.zubehoer, null); return Array.isArray(l) ? l : ZUBEHOER_AB_WERK; };
/** Was ein Fenster hat: je Art die Nummer der Ausführung (fehlt = nein). */
export const zubehoerDesFensters = (w: Werte): Record<string, number> => lies<Record<string, number>>(w.zubehoer, {});

/** Text der Ausführung (aus den Baudaten der Kurztext mit Nummer, sonst der freie Text). */
export const ausfuehrungText = (a: Ausfuehrung) => (a.code ? `${a.kurz ?? ''} (${a.code})` : a.frei ?? '').trim();

/** Zeilen der Systembeschreibung: je verwendeter Ausführung „Innenfensterbänke: …“. */
export function zubehoerVorbemerkung(arten: ZubehoerArt[], fenster: { werte: Werte }[]): string[] {
  const z: string[] = [];
  for (const a of arten) a.ausf.forEach((x, j) => {
    if (fenster.some((f) => zubehoerDesFensters(f.werte)[a.k] === j)) z.push(`${a.mehr}${a.ausf.length > 1 ? ` – ${x.name}` : ''}: ${ausfuehrungText(x)}`);
  });
  return z;
}

/** Je Ausführung eine Position: Menge in m (Summe der Breiten plus Zugabe, je Stück) oder in Stück. */
export function zubehoerPositionen(arten: ZubehoerArt[], fenster: { id: string; werte: Werte }[]): { k: string; j: number; kurztext: string; menge: number; einheit: string; code?: string; ep?: number | null; herkunft: string[] }[] {
  const aus: ReturnType<typeof zubehoerPositionen> = [];
  for (const a of arten) a.ausf.forEach((x, j) => {
    const L = fenster.filter((f) => zubehoerDesFensters(f.werte)[a.k] === j);
    if (!L.length) return;
    const stk = (f: { werte: Werte }) => Math.max(1, Math.round(Number(f.werte.anzahl ?? 1)) || 1);
    const menge = a.eh === 'm' ? Math.round(L.reduce((s, f) => s + (inMm(f.werte.b) + (a.zugabe ?? 0)) * stk(f), 0) / 10) / 100 : L.reduce((s, f) => s + stk(f), 0);
    aus.push({ k: a.k, j, kurztext: x.code ? (x.kurz ?? a.titel) : `${a.titel}${a.ausf.length > 1 ? ` – ${x.name}` : ''} gemäß Vorbemerkung`, menge, einheit: x.einheit || a.eh, code: x.code, ep: x.ep ?? null, herkunft: L.map((f) => f.id) });
  });
  return aus;
}
