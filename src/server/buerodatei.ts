// Bürodateien (wie im bisherigen Bauportal): das Logo für den Briefkopf der Ausdrucke und der Briefbogen als PDF – daraus
// entstehen beim Hochladen die Word-Vorlagen „Kopfbogen“ und „Geschäftsbrief“ (Office ▸ Neu ▸ aus Vorlage) und ein Vorschaubild.
// Beides liegt klein in der Datenbank (Einstellungen des Büros, keine Originale aus der Ablage) und ist jederzeit änderbar.
// Wer es ändern darf, entscheidet das Recht am Büro: der Stand wird als Befehl am Büro vermerkt (Feld „logo“ bzw. „briefbogen“),
// erst danach wird die Datei abgelegt; über den Abgleich sehen alle Geräte den neuen Stand.
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { dienst } from './ablage';
import type { Db } from './db';
import { Ablehnung, befehlAusfuehren } from './protokoll';
import { ortText } from '../kern/werttext';

interface Art { typ: string; kopf: Buffer; groesse: number; fehler: string }
const ARTEN: Record<string, Art> = {
  logo: { typ: 'image/png', kopf: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), groesse: 600 * 1024, fehler: 'Bitte ein Bild wählen (PNG, JPG oder WebP)' },
  briefbogen: { typ: 'application/pdf', kopf: Buffer.from('%PDF-'), groesse: 8 * 1024 * 1024, fehler: 'Bitte den Briefbogen als PDF wählen' },
};
/** Word-Vorlagen aus dem Briefbogen in der Vorlagenliste von Office: Name dort → Bürodatei. Kopfbogen: leeres Dokument mit Kopf und
 *  Fuß des Büros; Geschäftsbrief: dazu Anschriftfeld, Informationsblock, Betreff, Anrede und Gruß nach DIN 5008 Form B. */
const ABGELEITET: Record<string, string[]> = { briefbogen: ['briefbogen.docx', 'geschaeftsbrief.docx', 'briefbogen.png'] };

/** Eine Bürodatei (logo, briefbogen, briefbogen.docx, briefbogen.png) – null, wenn keine da ist. */
/** Der Name des Büros (für Kopfzeilen, Mails, Partnerseiten) – leer, wenn noch keiner eingetragen ist. */
export async function bueroName(db: Pick<Db, 'query'>): Promise<string> {
  return String((await db.query('select name from o_buero where id = $1', [BUERO_ID])).rows[0]?.name ?? '');
}
export async function buerodatei(db: Db, name: string): Promise<Buffer | null> {
  const r = (await db.query('select inhalt from kern_buerodatei where name = $1', [name])).rows[0] as { inhalt: Buffer } | undefined;
  return r?.inhalt ?? null;
}
/** Das Logo als data:-Adresse für das PDF (der Druckdienst holt keine Adressen) – '' ohne Logo. */
export async function logoDaten(db: Db): Promise<string> {
  const b = await buerodatei(db, 'logo');
  return b ? `data:image/png;base64,${b.toString('base64')}` : '';
}

/** Wie weit Kopf und Fuß des Briefbogens reichen (mm, mit Abstand) – für den Ausdruck darauf und die Druckvorschau; null ohne Briefbogen. */
export async function briefbogenRaender(db: Db, bogen?: Buffer | null): Promise<{ oben: number; unten: number } | null> {
  const b = bogen ?? await buerodatei(db, 'briefbogen');
  return b ? (await (await dienst('/briefbogen/unterlegen', { briefbogen: b.toString('base64') }, 60000)).json()) as { oben: number; unten: number } : null;
}

const TYPEN: Record<string, string> = { logo: 'image/png', briefbogen: 'application/pdf', 'briefbogen.png': 'image/png', 'briefbogen.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'geschaeftsbrief.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };

const ablegen = (db: Db, name: string, inhalt: Buffer) => db.query('insert into kern_buerodatei (name, inhalt) values ($1, $2) on conflict (name) do update set inhalt = excluded.inhalt, geaendert = now()', [name, inhalt]);

/** Logo oder Briefbogen ablegen: prüfen, beim Briefbogen die Word-Vorlagen und das Vorschaubild rechnen – erst dann `vorher`
 *  (der Vermerk am Büro, prüft das Recht) und ablegen. Ist das PDF nicht lesbar, bleibt alles beim Alten. Auch für die Übernahme. */
export async function buerodateiSpeichern(db: Db, n: string, daten: unknown, vorher?: () => Promise<unknown>): Promise<void> {
  const a = ARTEN[n]; if (!a) throw new Ablehnung('Diese Bürodatei gibt es nicht');
  if (!Buffer.isBuffer(daten) || daten.length < 100 || !daten.subarray(0, a.kopf.length).equals(a.kopf)) throw new Ablehnung(a.fehler);
  if (daten.length > a.groesse) throw new Ablehnung(`Die Datei ist zu groß (höchstens ${Math.round(a.groesse / 1024 / 1024 * 10) / 10} MB)`);
  const dazu: [string, Buffer][] = [];
  if (n === 'briefbogen') {
    const b = (await db.query('select name, strasse, plz, ort from o_buero where id = $1', [BUERO_ID])).rows[0] as Record<string, unknown> | undefined;
    const absender = [b?.name, b?.strasse, ortText(b)].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
    const r = (await (await dienst('/briefbogen', { inhalt: daten.toString('base64'), absender }, 120000)).json()) as { docx: string; brief: string; vorschau: string };
    dazu.push(['briefbogen.docx', Buffer.from(r.docx, 'base64')], ['geschaeftsbrief.docx', Buffer.from(r.brief, 'base64')], ['briefbogen.png', Buffer.from(r.vorschau, 'base64')]);
  }
  await vorher?.();
  await ablegen(db, n, daten);
  for (const [x, b] of dazu) await ablegen(db, x, b);
}

export function buerodateiRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  for (const a of new Set(Object.values(ARTEN).map((x) => x.typ))) app.addContentTypeParser(a, { parseAs: 'buffer', bodyLimit: Math.max(...Object.values(ARTEN).map((x) => x.groesse)) }, (_req, body, fertig) => fertig(null, body));
  const vermerken = (req: FastifyRequest, feld: string, stand: string) =>
    befehlAusfuehren(e.db, e.register, req.benutzer!, { id: randomUUID(), objekt: 'buero', art: 'aendern', objektId: BUERO_ID, werte: { [feld]: stand } });
  const art = (req: FastifyRequest) => { const n = (req.params as { name: string }).name; if (!ARTEN[n]) throw new Ablehnung('Diese Bürodatei gibt es nicht'); return { n }; };

  app.post('/api/buero/datei/:name', { preHandler: e.nurAngemeldet, bodyLimit: Math.max(...Object.values(ARTEN).map((x) => x.groesse)) }, async (req) => {
    const { n } = art(req);
    await buerodateiSpeichern(e.db, n, req.body, () => vermerken(req, n, new Date().toISOString()));   // der Vermerk prüft das Recht am Büro
    e.nachBefehlen();
    return { ok: true };
  });
  app.post('/api/buero/datei/:name/weg', { preHandler: e.nurAngemeldet }, async (req) => {
    const { n } = art(req);
    await vermerken(req, n, '');
    await e.db.query('delete from kern_buerodatei where name = any($1)', [[n, ...(ABGELEITET[n] ?? [])]]);
    e.nachBefehlen();
    return { ok: true };
  });
  app.get('/api/buero/briefbogen/raender', { preHandler: e.nurAngemeldet }, async () => ({ raender: await briefbogenRaender(e.db) }));
  app.get('/api/buero/datei/:name', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const n = (req.params as { name: string }).name;
    const typ = TYPEN[n]; if (!typ) return reply.code(404).send({ fehler: 'Diese Bürodatei gibt es nicht' });
    const b = await buerodatei(e.db, n);
    if (!b) return reply.code(404).send({ fehler: 'Noch nicht hinterlegt' });
    return reply.header('content-type', typ).header('x-content-type-options', 'nosniff').header('cache-control', 'private, max-age=86400').send(b);
  });
}
