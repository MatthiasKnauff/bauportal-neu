// Datum lesen und zeigen wie man es hier schreibt: „27.11.2026“, „27.11.26“, „27.11.“ (dieses Jahr), dazu ISO; „+7“, „+2w“, „+1m“,
// „heute“, „morgen“ rechnen ab heute. Gespeichert wird immer JJJJ-MM-TT (sortiert richtig, ohne Zeitzone).
import type { DatumVorschlag } from './modell';
export type { DatumVorschlag };
const zwei = (n: number) => String(n).padStart(2, '0');
export const isoVon = (d: Date) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
/** Heute als JJJJ-MM-TT, nach der Uhr hier – nie über toISOString (Weltzeit: kurz nach Mitternacht wäre das noch gestern). */
export const heuteIso = (): string => isoVon(new Date());
/** heute in Deutschland – auf dem Server (läuft in UTC) statt heuteIso */
export const heuteBerlin = (): string => tagBerlin(new Date());
/** Der Tag eines Zeitpunkts hier (JJJJ-MM-TT) – nicht der in UTC: kurz nach Mitternacht wäre das noch gestern. */
export function tagBerlin(zeit: Date | string): string { return new Date(zeit).toLocaleDateString('sv', { timeZone: 'Europe/Berlin' }); }
/** Minute in Berliner Zeit „JJJJ-MM-TT HH:MM“ (die Zeiten des Büros sind Ortszeit) – nie über toISOString: Das ist Weltzeit, eine oder zwei Stunden zurück. */
export function minuteBerlin(d: Date): string {
  const t = Object.fromEntries(new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${t.year}-${t.month}-${t.day} ${t.hour}:${t.minute}`;
}
/** Eine gespeicherte Minute zum Lesen: „28.12.2026 · 19:12“ */
export const minuteText = (minute: unknown): string => { const s = String(minute ?? ''), u = /^\d{4}-\d{2}-\d{2}[ T](\d{2}:\d{2})/.exec(s); return u ? `${datumText(s)} · ${u[1]}` : datumText(s); };
/** Kalendertag eines gespeicherten Zeitpunkts: mit Zonenangabe (…Z, +01:00) der Tag in Berlin – nach Mitternacht sonst der Vortag aus UTC;
 *  ein reines Datum oder eine Ortszeit ohne Zone bleibt, wie es ist (20.12.2026). */
export const tagVonZeit = (zeit: string): string => (/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(zeit) ? tagBerlin(zeit) : zeit.slice(0, 10));
/** Ein Zeitpunkt zum Lesen in hiesiger Zeit: „08.12.26, 00:45“ – lang: „08.12.2026, 00:45“. */
/** Datum und Uhrzeit in Berlin (lang: „20.12.2026, 01:30“ mit ausgeschriebenem Monat); ohne gültige Zeit leer statt „Invalid Date“ */
export function zeitBerlin(zeit: Date | string, lang = false): string { const d = new Date(zeit); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: lang ? 'medium' : 'short', timeStyle: 'short' }); }
/** Uhrzeit eines Zeitpunkts in Berliner Zeit: „14:05“ */
export const uhrText = (zeit: Date | string): string => minuteBerlin(new Date(zeit)).slice(11);
/** Zeitpunkt ohne Jahr: „30.12., 14:05“ (Verläufe, Stand einer Liste) */
export const tagUhrText = (zeit: Date | string): string => { const m = minuteBerlin(new Date(zeit)); return `${datumKurz(m)}, ${m.slice(11)}`; };
/** Monat „JJJJ-MM“ als „Dezember 2026“ */
export const monatText = (monat: string): string => `${MONATE[Number(monat.slice(5, 7)) - 1] ?? ''} ${monat.slice(0, 4)}`;
const gueltig = (j: number, m: number, t: number) => { const d = new Date(j, m - 1, t); return d.getFullYear() === j && d.getMonth() === m - 1 && d.getDate() === t ? isoVon(d) : null; };

/** Abstand zu einem Datum (ISO) – Tage, Wochen, Monate (Monatsende bleibt im Monat: 31.01. + 1 Monat = 28./29.02.). */
export function datumPlus(iso: string, o: { tage?: number; wochen?: number; monate?: number }): string {
  const [j, m, t] = iso.split('-').map(Number) as [number, number, number];
  if (o.monate) { const ziel = new Date(j, m - 1 + o.monate, 1), letzter = new Date(ziel.getFullYear(), ziel.getMonth() + 1, 0).getDate(); return isoVon(new Date(ziel.getFullYear(), ziel.getMonth(), Math.min(t, letzter))); }
  return isoVon(new Date(j, m - 1, t + (o.tage ?? 0) + 7 * (o.wochen ?? 0)));
}

/** Ende einer Frist in Jahren (auch 5,25 = fünf Jahre und drei Monate): derselbe Tag, am Monatsende der letzte (29.02. + 1 Jahr = 28.02.). */
export const plusJahre = (iso: string, jahre: number): string => datumPlus(iso.slice(0, 10), { monate: Math.round(jahre * 12) });
/** ISO-Datum (auch mit Uhrzeit) plus n Tage → ISO-Datum */
export const plusTage = (iso: string, n: number): string => datumPlus(iso.slice(0, 10), { tage: n });
/** Tag und Monat ohne Jahr: das Datum, das heute am nächsten liegt – „12.1.“ meint Ende Dezember den kommenden Januar, „28.12.“ Anfang Januar den
 *  vergangenen Dezember (28.12.2026, vorher immer das laufende Jahr). null: diesen Tag gibt es nicht. */
export function naechstesJahr(monat: number, tag: number, heute: Date = new Date()): string | null {
  const j = heute.getFullYear(), fern = (iso: string) => Math.abs(Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${isoVon(heute)}T12:00:00Z`));
  return [j, j - 1, j + 1].map((x) => gueltig(x, monat, tag)).filter((x): x is string => !!x).sort((a, b) => fern(a) - fern(b))[0] ?? null;
}
/** Text → JJJJ-MM-TT; '' bleibt leer; null: kein Datum. */
export function datumAusText(roh: string, heute: Date = new Date()): string | null {
  const t = roh.trim().toLowerCase();
  if (!t) return '';
  const h = isoVon(heute);
  if (t === 'heute') return h;
  if (t === 'morgen') return datumPlus(h, { tage: 1 });
  let r = /^\+\s*(\d{1,3})\s*([twm]?)$/.exec(t);
  if (r) { const n = Number(r[1]); return datumPlus(h, r[2] === 'w' ? { wochen: n } : r[2] === 'm' ? { monate: n } : { tage: n }); }
  r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (r) return gueltig(Number(r[1]), Number(r[2]), Number(r[3]));
  r = /^(\d{1,2})\.(\d{1,2})\.?(\d{2}|\d{4})?$/.exec(t);
  if (r) return r[3] ? gueltig(r[3].length === 2 ? 2000 + Number(r[3]) : Number(r[3]), Number(r[2]), Number(r[1])) : naechstesJahr(Number(r[2]), Number(r[1]), heute);
  return null;
}

/** JJJJ-MM-TT → TT.MM.JJJJ (sonst unverändert). */
export const datumText = (iso: unknown): string => { const s = String(iso ?? ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : s; };

export const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** JJJJ-MM-TT → TT.MM. (sonst leer). */
export const datumKurz = (iso: unknown): string => { const s = String(iso ?? ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}.${s.slice(5, 7)}.` : ''; };

/** JJJJ-MM-TT → TT.MM.JJ (sonst leer) – wo es eng ist, das Jahr aber zählt. */
export const datumKurzJahr = (iso: unknown): string => { const s = String(iso ?? ''); return datumKurz(s) && `${datumKurz(s)}${s.slice(2, 4)}`; };

/** Vorschläge zum Antippen (Stellschraube am Feld); ab Werk +1 Woche · +2 Wochen · +1 Monat ab heute. */
export const DATUM_VORSCHLAEGE: DatumVorschlag[] = [{ titel: '+1 Woche', wochen: 1 }, { titel: '+2 Wochen', wochen: 2 }, { titel: '+1 Monat', monate: 1 }];
