// Anhänge im Mailclient (Wunsch 12.12.2026): Dateien über einen Knopf oder per Drag & Drop an die Mail. Bis 25 MB gehen sie als Anhang
// mit (auf Wunsch auch als Link), darüber fragt der Mailclient: Link oder Anhang. Ein Link zeigt auf das Partnerportal – dort liegt die
// Datei so lange, wie das Büro es eingestellt hat (Verwaltung → Mail & Versand, „Links zu Dateien gelten“), dann ist sie weg.
// Die Dateien liegen im Speicher des Bauportals (DATEN_PFAD/maildateien), nicht im Projektordner – der Testserver darf ihn nur lesen.
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Db } from './db';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Benutzer } from './anmeldung';
import { Ablehnung } from './protokoll';
import { xmlText as esc } from '../kern/xml';
import { datumText, heuteBerlin, plusTage, tagBerlin } from '../kern/datum';

/** ab hier fragt der Mailclient, ob die Datei als Link geht – größere Anhänge nehmen viele Mailserver nicht an */
export const ANHANG_GRENZE = 25 * 1024 * 1024;
/** größer geht auch als Link nicht */
export const DATEI_HOECHSTENS = 250 * 1024 * 1024;
/** wie lange eine Datei liegen bleibt, die nicht als Link verschickt wurde (Entwurf verworfen, Anhang längst hinaus) */
const OHNE_LINK_TAGE = 14;
export const LINK_TAGE_AB_WERK = 30;
export const MAILDATEI = /^[0-9a-f-]{36}$/;

const ordner = () => path.join(process.env.DATEN_PFAD ?? '/data', 'maildateien');
export const mailDateiPfad = (id: string) => path.join(ordner(), id);

/** Name ohne Pfad und Steuerzeichen – so steht er im Anhang und im Link. */
const nameSauber = (n: string) => n.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f"<>|]+/g, '').trim().slice(0, 180) || 'Datei';

/** Abgelaufenes aufräumen: Links nach ihrem Ablauf, Dateien ohne Link nach OHNE_LINK_TAGE. */
async function aufraeumen(db: Db): Promise<void> {
  const weg = (await db.query(`delete from kern_maildatei where (link_bis is null and angelegt < now() - interval '${OHNE_LINK_TAGE} days') or link_bis < $1::date returning id`, [heuteBerlin()])).rows;
  for (const z of weg) rmSync(mailDateiPfad(String(z.id)), { force: true });
}

/** Die Dateien, die als Link gelten – für den Abgleich mit dem Partnerportal und die Seite im Bauportal selbst. */
export async function mailLinks(db: Db): Promise<{ id: string; groesse: number; holen: () => Promise<Buffer> }[]> {
  return (await db.query('select id, groesse from kern_maildatei where link_bis >= $1::date', [heuteBerlin()])).rows
    .map((z) => ({ id: String(z.id), groesse: Number(z.groesse), holen: async () => readFileSync(mailDateiPfad(String(z.id))) }));
}
/** Eine Datei, solange ihr Link gilt (null: gibt es nicht oder abgelaufen). */
export async function mailLinkDatei(db: Db, id: string): Promise<Buffer | null> {
  if (!MAILDATEI.test(id)) return null;
  const z = (await db.query('select id from kern_maildatei where id = $1 and link_bis >= $2::date', [id, heuteBerlin()])).rows[0];
  return z && existsSync(mailDateiPfad(id)) ? readFileSync(mailDateiPfad(id)) : null;
}

/** Der letzte Tag, an dem ein Link gilt, der heute verschickt wird – so steht er in der Mail und in der Datenbank. */
const letzterTag = (tage: number, heute = new Date()) => plusTage(tagBerlin(heute), Math.max(1, Math.round(tage)));

/** Beim Senden: nur eigene Dateien; die als Link gehen, gelten ab jetzt so viele Tage, wie das Büro es eingestellt hat. Gibt Name und Größe zurück. */
export async function mailDateienFuerVersand(db: Db, wer: Benutzer, anhaenge: string[], links: string[], tage: number): Promise<Map<string, { name: string; groesse: number }>> {
  const ids = [...new Set([...anhaenge, ...links])].filter((x) => MAILDATEI.test(x));
  if (!ids.length) return new Map();
  const z = (await db.query('select id, name, groesse from kern_maildatei where id = any($1::uuid[]) and benutzer = $2', [ids, wer.id])).rows;
  if (z.length !== ids.length) throw new Ablehnung('Eine angehängte Datei gibt es nicht (mehr) – bitte noch einmal anhängen');
  const linkIds = links.filter((x) => MAILDATEI.test(x));
  if (linkIds.length) await db.query(`update kern_maildatei set link_bis = $2::date where id = any($1::uuid[])`, [linkIds, letzterTag(tage)]);
  return new Map(z.map((x) => [String(x.id), { name: String(x.name), groesse: Number(x.groesse) }]));
}
/** Adresse einer Datei im Partnerportal – der Name steht nur der Lesbarkeit wegen mit drin. */
export const mailLinkPfad = (id: string, name: string) => `/partner/d/${id}/${encodeURIComponent(name)}`;
/** Die Links unter der Mail, als Text und als HTML. */
export function linkBlock(l: { id: string; name: string; groesse: number }[], basis: string, tage: number, heute = new Date()): { text: string; html: string } {
  const bis = datumText(letzterTag(tage, heute));
  const mb = (b: number) => `${(b / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;
  const kopf = `Zum Herunterladen (bis ${bis}):`;
  return { text: [kopf, ...l.map((d) => `• ${d.name} (${mb(d.groesse)}): ${basis}${mailLinkPfad(d.id, d.name)}`)].join('\n'),
    html: `<p>${esc(kopf)}</p><ul>${l.map((d) => `<li><a href="${esc(basis + mailLinkPfad(d.id, d.name))}">${esc(d.name)}</a> (${mb(d.groesse)})</li>`).join('')}</ul>` };
}

export function maildateiRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const { db } = e;
  // die Datei im Rohformat (kein Base64 – auch große Dateien gehen so in einem Stück; den Parser dafür hat der Server schon, server/ifc.ts)
  app.post('/api/mail/datei', { preHandler: e.nurAngemeldet, bodyLimit: DATEI_HOECHSTENS }, async (req) => {
    const inhalt = req.body as Buffer, name = nameSauber(String((req.query as { name?: string }).name ?? ''));
    if (!Buffer.isBuffer(inhalt) || !inhalt.length) throw new Ablehnung('Die Datei ist leer');
    await aufraeumen(db);
    const id = randomUUID();
    mkdirSync(ordner(), { recursive: true });   // erst beim ersten Anhang – ohne Mailclient braucht der Server den Ordner nicht
    writeFileSync(mailDateiPfad(id), inhalt);
    await db.query('insert into kern_maildatei (id, name, groesse, benutzer) values ($1, $2, $3, $4)', [id, name, inhalt.length, req.benutzer!.id]);
    return { id, name, groesse: inhalt.length };
  });
}
