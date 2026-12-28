// Kopierquelle (wie im bisherigen Bauportal): Zeilen aus einem anderen LV oder aus der Positionsdatenbank ins LV übernehmen –
// gewählte Titel bringen alles darunter mit; Mengen und Preise (als Schätzung) wahlweise. Dieselbe Ablage nimmt Kopieren/Einfügen.
import type { Werte } from '../../kern/modell';
import type { LvZeile } from './lvbaum';
import { rund2 } from '../../kern/werttext';

export type Ablage = { titel: boolean; oz: string; werte: Werte }[];
/** Was beim Kopieren einer Zeile mitgeht. */
export const KOPIERT = ['art', 'kurztext', 'langtext', 'menge', 'einheit', 'ep', 'ep_herkunft', 'kostengruppe', 'katalog', 'herkunft'] as const;

/** Woher eine Position ins LV kam (Wunsch 09.12.2026: Quellverweis in den Eigenschaften): Art, Kennung der Quelle (wenn es sie im Bauportal gibt)
 *  und der Name zur Zeit der Übernahme – bleibt lesbar, auch wenn die Quelle längst gelöscht ist. Kopieren im LV behält die Herkunft. */
export type Herkunft = { art: 'katalog' | 'lv' | 'orca' | 'gaeb' | 'netz'; id?: string; name: string; url?: string };   // netz: aus einer Internetseite gezogen (18.12.2026)
export const herkunftText = (h: Herkunft): string => JSON.stringify(h);
export function herkunftLesen(w: unknown): Herkunft | null {
  if (typeof w !== 'string' || !w.startsWith('{')) return null;
  try { const h = JSON.parse(w) as Herkunft; return h && typeof h.name === 'string' && ['katalog', 'lv', 'orca', 'gaeb', 'netz'].includes(h.art) ? h : null; } catch { return null; }
}

/** Die gewählten Zeilen eines LV mit allem unter ihren Titeln, in LV-Reihenfolge. ohne Mengen/Preise: leer (die Quelle bleibt eine Vorlage). */
/** Preis einer Zeile aus ihren Angeboten nach der Wahl (ORCA-Datei und LV eines Projekts gleich): ein bestimmtes Angebot (Kennung bzw. Nr.),
 *  „mittel“ (Mittel der Angebote mit Preis) oder „aus“. 0 heißt „ohne Preis angeboten“ (in anderer Position enthalten) – kein Schätzpreis. */
export function angebotsPreis(preise: Record<string, number>, wahl: string | number): number | null {
  if (wahl === 'aus') return null;
  if (wahl === 'mittel') { const l = Object.values(preise).filter((x) => x > 0); return l.length ? rund2(l.reduce((s, x) => s + x, 0) / l.length) : null; }
  const x = preise[String(wahl)]; return x ? x : null;
}
export function ablageAus(zeilen: LvZeile[], werteVon: (id: string) => Werte | undefined, gewaehlt: string[], o: { mengen?: boolean; preise?: boolean; herkunft?: (id: string) => Herkunft } = {}): Ablage {
  const ids = new Set(gewaehlt);
  for (const z of zeilen) if (z.eltern && ids.has(z.eltern)) ids.add(z.id);
  return zeilen.filter((z) => ids.has(z.id)).map((z) => {
    const w = werteVon(z.id) ?? {}, werte: Werte = Object.fromEntries(KOPIERT.map((f) => [f, w[f] ?? null]));
    if (o.mengen === false) werte.menge = null;
    if (o.preise === false) werte.ep = null;
    if (o.herkunft && !z.titel) werte.herkunft = herkunftText(o.herkunft(z.id));
    return { titel: z.titel, oz: z.oz, werte };
  });
}

/** Positionen aus der Positionsdatenbank (auch eigene und eingelesene): Kurztext, Grund- und Folgetext, Einheit; Preis als Schätzung, wenn gewünscht –
 *  welcher (Katalog tief · mittel · hoch, eigene), sagt `preis` (kataloge/erfahrung.ts preisNachWahl, auf heute und die Region umgerechnet). Die Nr. (eingelesene: „Katalog:Nr.“) geht mit – für die eigenen Preise aus Vergaben. */
export function ablageAusKatalog(treffer: Werte[], o: { preis?: (t: Werte) => number | null; herkunft?: (i: number) => Herkunft } = {}): Ablage {
  return treffer.map((t, i) => ({ titel: false, oz: `k${String(i).padStart(5, '0')}`, werte: {
    art: 'normal', kurztext: String(t.kurz ?? '').slice(0, 300), langtext: [t.grundtext, t.langtext].map((x) => String(x ?? '').trim()).filter(Boolean).join('\n'),
    menge: null, einheit: String(t.einheit ?? ''), ep: ((x) => (x == null ? null : rund2(x)))(o.preis?.(t) ?? null), kostengruppe: null, katalog: String(t.kennung ?? t.code ?? '') || null, herkunft: o.herkunft ? herkunftText(o.herkunft(i)) : null } }));
}

/** Text, der aus einer Internetseite (z. B. ausschreiben.de) per Drag & Drop ins LV gezogen wird, als neue Position (Wunsch 18.12.2026):
 *  die erste Zeile ist der Kurztext, der Rest der Langtext (Absätze bleiben). Ein Fließtext ohne Zeilen: Kurztext ist sein Anfang bis zum
 *  ersten Satzende bzw. 70 Zeichen (wie in GAEB), der Langtext der ganze Text. Leer: null. */
export function positionAusText(text: string): Werte | null {
  const zeilen = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n').map((z) => z.replace(/[ \t]+/g, ' ').trim());
  while (zeilen.length && !zeilen[0]) zeilen.shift();
  while (zeilen.length && !zeilen[zeilen.length - 1]) zeilen.pop();
  if (!zeilen.length) return null;
  let kurz = zeilen[0]!, lang = zeilen.slice(1).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!lang && kurz.length > 70) {   // ein einziger langer Absatz
    const satz = /^(.{10,70}?[.:;])\s/.exec(kurz)?.[1], wort = kurz.slice(0, 70).replace(/\s+\S*$/, '');
    lang = kurz; kurz = (satz ?? wort).replace(/[.:;]$/, '');
  }
  return { art: 'normal', kurztext: kurz.slice(0, 300), langtext: lang, menge: null, einheit: '', ep: null };
}

/** Ein Eintrag aus dem Katalogbaum einer Internetseite (z. B. ausschreiben.de) ins LV gezogen: der Browser gibt nur den Link und den Titel
 *  der Zeile mit, keinen Langtext – ein Ordner wird Gliederungspunkt, sonst eine Position; der Link steht als Herkunft dabei („Quelle ↗“). */
export function zeileAusLink(titel: string, url: string, ordner: boolean): { titel: boolean; werte: Werte } | null {
  const t = titel.replace(/\s+/g, ' ').trim();
  if (!t || !/^https?:\/\//i.test(url)) return null;
  let seite = url; try { seite = new URL(url).hostname.replace(/^www\./, ''); } catch { /* wie gegeben */ }
  const herkunft = herkunftText({ art: 'netz', name: seite, url });
  return ordner ? { titel: true, werte: { art: 'titel', kurztext: t.slice(0, 300), herkunft } }
    : { titel: false, werte: { art: 'normal', kurztext: t.slice(0, 300), langtext: '', menge: null, einheit: '', ep: null, herkunft } };
}
