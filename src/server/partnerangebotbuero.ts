// Online-Angebot, Seite des Bauportals: ein Stand aus dem Partnerportal (Eingang „angebot“) wird zu Preisen am Angebot der Bieter:in
// (angebot_preis, wie beim Einlesen einer GAEB-Datei) und zum Stand „Online-Angebot“ an der Karte. Bei öffentlichen Ausschreibungen
// (VOB/A) bleibt er bis zur Eröffnung liegen; „bis Fertig“ zählt dann nur, was abgegeben ist. Sonst sieht das Büro jeden Stand sofort.
import type { Modulregister } from '../kern/modul';
import { heuteIso } from '../kern/datum';
import type { Db } from './db';
import { lvEinstellung, type Entwurf } from './partnerangebot';

type Befehl = (objekt: string, art: 'anlegen' | 'aendern' | 'loeschen', objektId: string, werte?: Record<string, unknown>) => Promise<unknown>;
const geld = (n: number | null | undefined) => (n == null ? '–' : `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);

/** false: noch nicht (öffentliche Ausschreibung vor der Eröffnung) – der Eingang bleibt liegen und kommt beim nächsten Mal wieder dran. */
export async function angebotUebernehmen(db: Db, register: Modulregister, befehl: Befehl, angebotId: string, e: Entwurf): Promise<boolean> {
  const a = (await db.query('select id, projekt, lv from o_angebot where id::text = $1 and not geloescht', [angebotId])).rows[0];
  const le = a ? await lvEinstellung(db, register, String(a.lv)) : null;
  if (!a || !le) return true;
  if (le.einstellung.oeffentlich) {
    const eroeffnung = String(le.lv.eroeffnung ?? '').slice(0, 10);
    if (!eroeffnung || eroeffnung > heuteIso()) return false;
    if (le.einstellung.aendern === 'fertig' && !e.fertig) return true;   // nicht abgegeben: zählt nicht
  }
  const positionen = new Set((await db.query('select id from o_lv_position where lv = $1 and not geloescht', [a.lv])).rows.map((z) => String(z.id)));
  const da = new Map((await db.query('select id, position, ep, angaben from o_angebot_preis where angebot = $1 and not geloescht', [a.id])).rows.map((z) => [String(z.position), z]));
  for (const [pos, ep] of Object.entries(e.ep ?? {})) {
    if (!positionen.has(pos)) continue;
    const angaben = String(e.angaben?.[pos] ?? '') || null, x = da.get(pos);
    if (x) { if (Number(x.ep ?? NaN) !== (ep ?? NaN) || (x.angaben ?? null) !== angaben) await befehl('angebot_preis', 'aendern', String(x.id), { ep, angaben }); }
    else if (ep != null) await befehl('angebot_preis', 'anlegen', crypto.randomUUID(), { projekt: String(a.projekt), angebot: String(a.id), position: pos, ep, angaben });
  }
  const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' });
  const zusatz = [...(e.zusatz ?? []).map((z) => `${z.kurztext} – ${z.menge ?? 1} ${z.einheit || 'psch'} à ${geld(z.ep)}`), ...(e.bemerkung ? [`Bemerkung: ${e.bemerkung}`] : [])].join('\n');
  await befehl('angebot', 'aendern', String(a.id), {
    online: e.fertig ? `abgegeben am ${zeit(e.fertig)}` : `in Arbeit – zuletzt gespeichert ${zeit(e.geaendert ?? new Date().toISOString())}`,
    online_zusatz: zusatz || null, nachlass: e.nachlass ?? null, skonto: e.skonto ?? null, skonto_tage: e.skonto_tage ?? null,
    ...(e.fertig ? { eingang: e.fertig.slice(0, 10) } : {}) });
  return true;
}
