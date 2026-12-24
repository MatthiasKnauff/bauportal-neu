// Die Fenster- & Türliste als Eingang ins Gebäudemodell (Entscheidung von Matthias, 24.12.2026: „Liste legt Bauteile an“): Wer eine Liste schreibt, ohne dass
// das Gebäudemodell seine Fenster oder Türen kennt, sagt damit etwas über das geplante Haus. Je Eintrag entsteht ein Bauteil als Gegenstand; Art, Lage, Anzahl,
// Maße, Geschoss und Raum stehen als Aussagen und Verbindungen da, mit der Liste als Beleg. Die Ausführung (Rahmen, Glas, Beschlag) bleibt in der Liste – von
// dort gehen Fenster und Türen ins LV. Reine Rechnung; geschrieben wird am Server (server/fensterliste.ts).
import type { Werte } from '../../kern/modell';
import { geschossEbene } from '../gebaeudemodell/wohnflaeche';
import { inMm } from './fensterbau';
import { gattungVon, tuerGruppe, type Gattung } from './tueren';

/** Kennung des Bauteils zu einem Eintrag, und die des Belegs einer Liste. */
export const AUS_LISTE = 'liste:', LISTENBELEG = 'fensterliste:';
/** Die Felder eines Eintrags, aus denen das Bauteil folgt – alles andere ist Ausführung. */
export const ORT_UND_MASS = ['nr', 'art', 'anzahl', 'b', 'h', 'bruestung', 'geschoss', 'raum', 'raumname', 'liste'];

const text = (v: unknown) => String(v ?? '').trim(), meter = (v: unknown) => { const mm = inMm(v); return mm ? Math.round(mm) / 1000 : null; };
type E = { id: string; werte: Werte };
/** Das Geschoss und der Raum des Modells, die der Eintrag nennt – nur, wenn es genau eines ist. Geraten und angelegt wird keines. */
export function ortImModell(w: Werte, geschosse: E[], raeume: E[]): { geschoss: string | null; raum: string | null } {
  const eins = (l: E[]) => (l.length === 1 ? l[0]! : null), gleich = (a: unknown, b: unknown) => !!text(a) && text(a).toLowerCase() === text(b).toLowerCase();
  const ebene = text(w.geschoss) ? geschossEbene({ name: text(w.geschoss) }) : null;
  const g = eins(geschosse.filter((x) => gleich(x.werte.name, w.geschoss))) ?? (ebene == null ? null : eins(geschosse.filter((x) => geschossEbene(x.werte) === ebene)));
  const hier = raeume.filter((r) => !g || r.werte.geschoss === g.id), r = eins(hier.filter((x) => gleich(x.werte.nummer, w.raum))) ?? eins(hier.filter((x) => gleich(x.werte.name, w.raumname)));
  return { geschoss: g?.id ?? (r ? String(r.werte.geschoss ?? '') || null : null), raum: r?.id ?? null };
}
/** Was ein Eintrag über sein Bauteil sagt. Ohne Art sagt er noch nichts (null). */
export function bauteilAusEintrag(w: Werte, ort: { geschoss: string | null; raum: string | null }): { gattung: Gattung; werte: Werte } | null {
  if (!text(w.art)) return null;
  const gattung = gattungVon(w), n = Number(w.anzahl);
  return { gattung, werte: { name: [text(w.nr), text(w.art)].filter(Boolean).join(' '), art: gattung, lage: tuerGruppe(w) === 'Innentüren' ? 'innen' : 'aussen', menge: Number.isFinite(n) && n > 0 ? n : 1, einheit: 'stk',
    laenge: meter(w.b), hoehe: meter(w.h), bruestung: gattung === 'fenster' ? meter(w.bruestung) : null, geschoss: ort.geschoss, raum: ort.raum } };
}
