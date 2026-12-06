// Eingänge aus dem Partnerportal (06.12.2026): Alles, was eine Partner:in tut – Nachricht, Datei, Strich auf einem Plan, „geöffnet“,
// Anmeldung und zweiter Faktor ihres Zugangs, einen Anmeldelink anfordern – wird zuerst ein Eingang (kern_partner_eingang).
// Ein Befehl im Bauportal wird daraus erst hier, beim Verarbeiten. So läuft dasselbe, ob das Partnerportal im Bauportal mitläuft
// oder auf seinem eigenen Server: dort sammeln sich die Eingänge, und das Bauportal holt sie ab (server/partnerabgleich.ts) –
// der Server des Partnerportals schreibt nie selbst ins Bauportal.
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import type { Werte } from '../kern/modell';
import { heuteIso } from '../kern/datum';
import { SYSTEM, type Db } from './db';
import { ALLES_GESEHEN, vorgangAusfuehren } from './protokoll';
import { dokumentAblegen } from './dokument';
import { dateiLesen } from './ablage';
import { endungVon as endung } from '../kern/ablageordner';

export type Eingang =
  | { art: 'nachricht'; freigabe: string; text: string }
  | { art: 'datei'; freigabe: string; name: string; text: string }
  | { art: 'strich'; freigabe: string; id: string; werte: Record<string, unknown>; png?: string }
  | { art: 'strich_weg'; freigabe: string; id: string }
  | { art: 'geoeffnet'; freigabe: string; zeit: string }
  | { art: 'konto'; konto: string; werte: { zweiter_faktor?: boolean; angemeldet?: string } }
  | { art: 'anmeldelink'; konto: string; adresse: string };

/** Mit Vorschaubild abgelegt (PDF, Bilder) – Word und Excel kommen im Original ohne Vorschau. */
const MIT_VORSCHAU = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp']);
export const DATEI_GRENZE = 50 * 1024 * 1024;   // wie bisher im Bauherrenportal je Datei bis 50 MB

/** Einen Eingang festhalten (die Datei gleich mit). Gibt seine Kennung zurück. */
export async function eingangAblegen(db: Db, e: Eingang, datei?: Buffer): Promise<string> {
  const id = randomUUID();
  await db.query('insert into kern_partner_eingang (id, art, freigabe, konto, daten, datei) values ($1, $2, $3, $4, $5, $6)',
    [id, e.art, 'freigabe' in e ? e.freigabe : null, 'konto' in e ? e.konto : null, JSON.stringify(e), datei ?? null]);
  return id;
}

/** Wie viele Nachrichten und Dateien ein Link heute schon geschickt hat (je Link und Tag höchstens JE_TAG). */
export async function heuteGeschickt(db: Db, freigabe: string): Promise<number> {
  return Number((await db.query("select count(*)::int as n from kern_partner_eingang where freigabe = $1 and art in ('nachricht', 'datei') and zeit >= $2::date",
    [freigabe, heuteIso()])).rows[0].n);
}

/** Wer den Link angelegt hat (aus dem Protokoll) – an sie gehen Nachrichten und Dateien als To-do. */
async function ansprechpartner(db: Db, freigabe: string): Promise<string | null> {
  const id = (await db.query("select benutzer_id from kern_befehl where objekt = 'freigabe' and art = 'anlegen' and objekt_id = $1 order by seq limit 1", [freigabe])).rows[0]?.benutzer_id;
  return id && id !== SYSTEM.id ? String(id) : null;
}

const bueroName = async (db: Db) => String((await db.query("select name from o_buero where not geloescht limit 1")).rows[0]?.name ?? 'Bauportal');

/** Einen Eingang im Bauportal verarbeiten: daraus werden Befehle (vom System, Herkunft „partner“). */
async function verarbeiten(db: Db, register: Modulregister, umgebung: string, e: Eingang, datei: Buffer | null): Promise<void> {
  const befehl = (objekt: string, art: 'anlegen' | 'aendern' | 'loeschen', objektId: string, werte?: Record<string, unknown>) =>
    vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'partner', objekt, art, objektId, ...(werte ? { werte: werte as Werte } : {}) }]);
  const freigabe = 'freigabe' in e ? (await db.query('select id, projekt, name from o_freigabe where id = $1 and not geloescht', [e.freigabe])).rows[0] : null;
  if ('freigabe' in e && !freigabe) return;   // die Freigabe gibt es nicht mehr – nichts zu tun
  const todo = async (titel: string, notiz: string) => befehl('aufgabe', 'anlegen', randomUUID(), {
    titel: titel.slice(0, 200), notiz, faellig: heuteIso(), erledigt: false, projekt: String(freigabe.projekt), personen: await ansprechpartner(db, String(freigabe.id)), von: null, partner: String(freigabe.id) });
  switch (e.art) {
    case 'nachricht': await todo(`Nachricht von ${freigabe.name}: ${e.text.split('\n')[0]!.slice(0, 80)}`, e.text); return;
    case 'datei': {
      if (!datei) return;
      const art = endung(e.name).toLowerCase();
      const vorschau = MIT_VORSCHAU.has(art) ? Buffer.from((await dateiLesen(e.name, datei)).vorschau, 'base64') : Buffer.alloc(0);
      const r = await dokumentAblegen(db, register, umgebung, SYSTEM, { id: randomUUID(), projekt: String(freigabe.projekt), art: 'Partnerportal', name: e.name,
        unterordner: `Partnerportal/${String(freigabe.name)}`, daten: datei, vorschau, bezugObjekt: 'freigabe', bezug: String(freigabe.id), grenze: DATEI_GRENZE });
      await todo(`Datei von ${freigabe.name}: ${r.name}`, e.text ? `${e.text}\n\nDatei: ${r.name}` : `Datei: ${r.name}`);
      return;
    }
    case 'strich': {
      if ((await db.query('select 1 from o_skizzenstrich where id = $1', [e.id])).rows.length) return;   // schon da (doppelt abgeholt)
      if (e.png && e.werte.bild) await db.query('insert into kern_bild (id, von, bild) values ($1, $2, $3) on conflict (id) do nothing', [e.werte.bild, SYSTEM.id, Buffer.from(e.png, 'base64')]);
      await befehl('skizzenstrich', 'anlegen', e.id, { ...e.werte, projekt: String(freigabe.projekt), von: null, partner: String(freigabe.id) });
      return;
    }
    case 'strich_weg': {
      const z = (await db.query('select partner from o_skizzenstrich where id = $1 and not geloescht', [e.id])).rows[0];
      if (z && z.partner === freigabe.id) await befehl('skizzenstrich', 'loeschen', e.id);   // nur eigene Striche
      return;
    }
    case 'geoeffnet': await befehl('freigabe', 'aendern', String(freigabe.id), { geoeffnet: e.zeit }); return;
    case 'konto': {
      if ((await db.query('select 1 from o_partner_konto where id = $1 and not geloescht', [e.konto])).rows.length) await befehl('partner_konto', 'aendern', e.konto, e.werte);
      return;
    }
    case 'anmeldelink': {
      // die eine Mail ohne Blick aus dem Büro (Entscheidung 06.12.2026): nur an die hinterlegte Adresse, sie enthält nur den Link
      const k = (await db.query('select name, email from o_partner_konto where id = $1 and not geloescht and not coalesce(gesperrt, false)', [e.konto])).rows[0];
      if (!k?.email) return;
      const buero = await bueroName(db);
      await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'nachricht', art: 'anlegen', objektId: randomUUID(), werte: {
        an: String(k.email), betreff: `Anmelden im Partnerportal von ${buero}`, art: 'mitteilung', stand: 'wartet', quelle: `partner_konto|${e.konto}`,
        text: `Guten Tag ${String(k.name ?? '')},\n\nmit diesem Link melden Sie sich an (einmal gültig, 30 Minuten):\n${e.adresse}\n\nHaben Sie den Link nicht angefordert, können Sie diese Mail einfach löschen.\n\nMit freundlichen Grüßen\n${buero}` } }]);
      return;
    }
  }
}

/** Alle offenen Eingänge verarbeiten. Was nicht geht (z. B. die Ablage ist gerade nicht erreichbar), bleibt offen, mit dem Fehler
 *  am Eingang, und kommt beim nächsten Mal wieder dran. Gibt die Kennungen zurück, die nicht gingen. */
export async function eingaengeVerarbeiten(db: Db, register: Modulregister, umgebung: string, nachBefehlen: () => void, log?: (err: unknown) => void): Promise<Set<string>> {
  const offen = (await db.query('select id, daten, datei from kern_partner_eingang where verarbeitet is null order by zeit, id')).rows, nicht = new Set<string>();
  for (const z of offen) {
    try {
      await verarbeiten(db, register, umgebung, z.daten as Eingang, (z.datei as Buffer | null) ?? null);
      await db.query('update kern_partner_eingang set verarbeitet = now(), fehler = null, datei = null where id = $1', [z.id]);
    } catch (err) {
      log?.(err); nicht.add(String(z.id));
      await db.query('update kern_partner_eingang set fehler = $2 where id = $1', [z.id, String((err as Error).message ?? err).slice(0, 500)]);
    }
  }
  if (offen.length > nicht.size) nachBefehlen();
  return nicht;
}

/** Die Stelle, an der Partnerseiten ihre Eingänge abgeben. Läuft das Partnerportal im Bauportal mit, wird gleich verarbeitet
 *  (wie bisher: die Nachricht ist sofort ein To-do); auf dem eigenen Server bleibt der Eingang liegen, bis das Bauportal ihn abholt.
 *  true: angekommen. */
export type Eingangsstelle = (e: Eingang, datei?: Buffer) => Promise<boolean>;
export function eingangsstelle(db: Db, register: Modulregister, umgebung: string, nachBefehlen: () => void, eigenerServer: boolean, log?: (err: unknown) => void): Eingangsstelle {
  return async (e, datei) => {
    const id = await eingangAblegen(db, e, datei);
    return eigenerServer || !(await eingaengeVerarbeiten(db, register, umgebung, nachBefehlen, log)).has(id);
  };
}
