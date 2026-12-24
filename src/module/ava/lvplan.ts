// LV aus einer Quelle speisen (Fenster- & Türliste, Gebäudemodell): die Quelle plant Zeilen mit einem festen Schlüssel
// „Quelle | Gruppe [| …]“, das LV trägt ihn im Feld `quelle`. So bleiben LV und Quelle abgleichbar, ohne dass etwas gelöscht wird.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { istText } from '../../kern/lvarten';

type E = { id: string; werte: Werte };

/** Eine geplante LV-Zeile. `herkunft`: Kennungen der Einträge in der Quelle, aus denen sie entsteht. */
/** katalog: Nr. der Position in den Katalogen (für die eigenen Preise aus Vergaben) */
/** aufteilung: wohin die Zeile beim Aufteilen auf mehrere LVs gehört (Gebäudemodell: Leistungsbereich, sonst Kostengruppe) */
export interface LvZeilePlan { schluessel: string; art: 'titel' | 'hinweis' | 'normal'; kurztext: string; langtext: string; menge: number | null; einheit: string; herkunft: string[]; katalog?: string; ep?: number | null; aufteilung?: string; skizze?: string; skizzeMass?: string; massVorgabe?: boolean;
  /** Kostengruppe nach DIN 276, wo die Quelle sie eindeutig kennt (Fenster, Türen, Zubehör – Wunsch 10.12.2026) – nur beim Anlegen */
  kg?: string;
  /** Rechenweg der Menge (kern/rechenweg.ts), wo die Quelle ihn nennt: netto und übermessen nach VOB/C */
  rechenweg?: string;
  /** Wo die Zeile in der Quelle sitzt (Gebäudemodell: Bauteil und Schicht) – daran findet das LV sie wieder, wenn dort eine andere Position steht (lvfolgen.ts) */
  stellen?: string[];
  /** Belegstufe der Menge (Gebäudemodell): die schwächste der Bauteile, aus denen sie kommt */
  stufe?: string;
  /** Stichwort für den Leistungsbereich (Gewerk), wo die Quelle es kennt – gesetzt nur, wenn genau ein Gewerk dazu passt */
  gewerkWort?: string }   // skizze: Ansicht (SVG) aus der Fenster- & Türliste, skizzeMass: dieselbe mit Maßen; massVorgabe: mit Maßen, solange die Position nichts anderes sagt   // ep: Schätzpreis (nur beim Anlegen, z. B. aus der Kostenermittlung)

/** Kurzer, fester Fingerabdruck eines Textes (FNV-1a, 8 Hex-Zeichen). */
export function abdruck(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** Die Ansicht einer Planzeile für eine Position: mit Maßen, wenn die Position es will („ja“) bzw. nichts sagt und die Quelle es vorgibt. */
export const skizzeFuer = (z: LvZeilePlan, w: Werte): string => ((w.skizze_mass === 'ja' || (w.skizze_mass !== 'nein' && z.massVorgabe)) && z.skizzeMass ? z.skizzeMass : z.skizze ?? '');
/** Ansicht für die Felder der Position: `skizze` wie gewählt, `skizze_ohne` dieselbe ohne Maße, wenn `skizze` Maße trägt – damit der Ausdruck
 *  die Maße weglassen kann (Druckvorschau „Ansichten & Fotos“, Wunsch 17.12.2026). */
export const skizzeWerte = (z: LvZeilePlan, w: Werte): { skizze: string | null; skizze_ohne: string | null } => {
  const s = skizzeFuer(z, w);
  return { skizze: s || null, skizze_ohne: s && z.skizze && s !== z.skizze ? z.skizze : null };
};
/** Die Stellen, wie sie an der Position gemerkt sind – höchstens die ersten zwölf Bauteile: Zum Wiederfinden reicht eines davon. */
export const stellenText = (l: string[]): string => { const je = [...new Set(l)].sort(), teile = new Set([...new Set(je.map((x) => x.split(/[.~]/)[0]!))].slice(0, 12)); return je.filter((x) => teile.has(x.split(/[.~]/)[0]!)).join(' '); };
export const quelleVon = (p: E) => String(p.werte.quelle ?? '').split('|')[0] ?? '';

/** Stand der Quelle bei der letzten Übernahme (Wunsch 05.12.2026): je Feld ein Fingerabdruck. Damit ist klar, wer geändert hat –
 *  die Quelle (kommt ins LV) oder jemand im LV (bleibt). */
const FELDER = ['kurztext', 'langtext', 'menge'] as const;
export type StandFeld = typeof FELDER[number];
export const fp = (f: StandFeld, v: unknown) => (f === 'menge' ? String(v == null ? '' : Number(v)) : abdruck(String(v ?? '')));
export const standVon = (w: { kurztext?: unknown; langtext?: unknown; menge?: unknown }): string => FELDER.map((f) => fp(f, w[f])).join('|');
export const standLesen = (t: unknown): Record<StandFeld, string> | null => { const x = String(t ?? '').split('|'); return x.length === 3 ? { kurztext: x[0]!, langtext: x[1]!, menge: x[2]! } : null; };
export interface Abgleich { neu: LvZeilePlan[]; aendern: { id: string; werte: Werte }[]; null: string[]; gleich: number }
/** Was sich im LV ändern muss, damit es zur Quelle passt: neue Zeilen, geänderte Mengen und Texte, weggefallene Positionen auf Menge 0
 *  (OZ, Preise und Vergabe bleiben – gelöscht wird nichts). Nur Zeilen mit dem Schlüssel dieser Quelle zählen. */
export function abgleichen(plan: LvZeilePlan[], vorhanden: E[], quelle: string): Abgleich {
  const da = new Map(vorhanden.filter((p) => quelleVon(p) === quelle).map((p) => [String(p.werte.quelle), p]));
  const erg: Abgleich = { neu: [], aendern: [], null: [], gleich: 0 };
  const geplant = new Set(plan.map((z) => z.schluessel));
  for (const z of plan) {
    const p = da.get(z.schluessel);
    if (!p) { erg.neu.push(z); continue; }
    const w: Werte = {}, st = standLesen(p.werte.quelle_stand);
    // mit Stand: nur, was die Quelle seitdem geändert hat – Änderungen im LV bleiben; ohne Stand (ältere Zeilen): wie die Quelle
    const quelleNeu = (f: StandFeld) => !st || fp(f, z[f]) !== st[f];
    if (quelleNeu('kurztext') && String(p.werte.kurztext ?? '') !== z.kurztext) w.kurztext = z.kurztext;
    if (z.art !== 'titel' && quelleNeu('langtext') && String(p.werte.langtext ?? '') !== z.langtext) w.langtext = z.langtext;
    if (z.menge != null && quelleNeu('menge') && Number(p.werte.menge ?? 0) !== z.menge) w.menge = z.menge;
    // der Rechenweg gehört zur Menge der Quelle: Er kommt mit ihr, und wer die Menge im LV selbst gesetzt hat, behält seinen
    if (z.menge != null && z.menge === Number(w.menge ?? p.werte.menge ?? 0) && String(p.werte.mengen_rechenweg ?? '') !== (z.rechenweg ?? '') && (w.menge != null || z.rechenweg)) w.mengen_rechenweg = z.rechenweg ?? null;
    // die Ansicht folgt immer der Liste – mit oder ohne Maße, wie die Position es sagt. „Nicht im LV“ (ohne_skizze) nimmt sie nur aus dem
    // Ausdruck: an der Position bleibt sie blass stehen (09.12.2026)
    const sk = skizzeWerte(z, p.werte);
    if ((sk.skizze ?? '') !== String(p.werte.skizze ?? '')) w.skizze = sk.skizze;
    if ((sk.skizze_ohne ?? '') !== String(p.werte.skizze_ohne ?? '')) w.skizze_ohne = sk.skizze_ohne;
    if (Object.keys(w).length || (st && standVon(z) !== String(p.werte.quelle_stand))) w.quelle_stand = standVon(z);
    if (Object.keys(w).length) erg.aendern.push({ id: p.id, werte: w }); else erg.gleich++;
  }
  for (const [k, p] of da) if (!geplant.has(k) && !istText(p.werte.art) && Number(p.werte.menge ?? 0) !== 0) erg.null.push(p.id);
  return erg;
}

/** Nur die Zeilen, die schon im LV stehen oder gewählt sind – Titel und Hinweise kommen mit, wenn eine Position unter ihrem Schlüssel
 *  dabei ist („modell|330“ ist Titel von „modell|330|…“). Eine Quelle wie das Gebäudemodell geht oft auf mehrere LVs (je Gewerk);
 *  jedes LV gleicht nur ab, was es von ihr übernommen hat. */
export function teilplan(plan: LvZeilePlan[], vorhanden: E[], quelle: string, gewaehlt: Set<string> = new Set()): LvZeilePlan[] {
  const im = new Set(vorhanden.filter((p) => quelleVon(p) === quelle).map((p) => String(p.werte.quelle)));
  const nimm = (z: LvZeilePlan) => im.has(z.schluessel) || gewaehlt.has(z.schluessel);
  const genommen = plan.filter((z) => z.art === 'normal' && nimm(z)).map((z) => z.schluessel);
  return plan.filter((z) => nimm(z) || (z.art !== 'normal' && genommen.some((k) => k.startsWith(`${z.schluessel}|`))));
}
