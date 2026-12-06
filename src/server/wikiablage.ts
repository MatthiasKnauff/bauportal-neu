// Lesefassung des Wikis in der Ablage (wie bisher die tägliche Wiki-Sicherung): „Büro/Wiki/Wiki des Büros.html“ – neu abgelegt, sobald sich
// etwas geändert hat (stündlich nachgesehen); die vorige Fassung wandert in „_Papierkorb“ daneben. Der Testserver legt nichts ab.
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { nurAdmin } from './bereich';
import { Ablehnung } from './protokoll';
import type { Modulregister } from '../kern/modul';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { wikiLesefassung } from '../module/wiki/lesefassung';
import type { Db } from './db';
import { werteAus } from './druck';
import { WIKI_WURZEL, dienst, zugang } from './ablage';

export const LESEFASSUNG = 'Wiki des Büros.html';

/** Lesefassung ablegen, wenn sie sich geändert hat (immer: auf jeden Fall) – gibt zurück, ob abgelegt wurde */
export async function wikiAblegen(db: Db, register: Modulregister, immer = false): Promise<boolean> {
  const z = await zugang(db).catch(() => null);
  if (!z) return false;   // Ablage nicht eingerichtet
  const zeilen = async (o: string) => (await db.query(`select * from o_${o} where not geloescht`)).rows.map((r) => ({ id: String(r.id), werte: werteAus(register.modell(o)!, r) }));
  const eintraege = await zeilen('wiki_eintrag');
  if (!eintraege.length) return false;
  const namen = new Map((await db.query('select id, name from o_benutzer')).rows.map((r) => [String(r.id), String(r.name ?? '')]));
  const buero = String((await db.query('select name from o_buero where id = $1', [BUERO_ID])).rows[0]?.name ?? '');
  const inhalt = wikiLesefassung(eintraege, await zeilen('wiki_pruefung'), (b) => namen.get(b) ?? '', buero);
  const summe = createHash('sha256').update(inhalt).digest('hex');
  const alt = (await db.query("select wert from kern_meta where schluessel = 'wiki.lesefassung'")).rows[0]?.wert;
  if (!immer && alt === summe) return false;
  await dienst('/schreiben', { zugang: z, pfad: WIKI_WURZEL, name: LESEFASSUNG, inhalt: Buffer.from(inhalt, 'utf8').toString('base64'), papierkorb: `${WIKI_WURZEL}/_Papierkorb` });
  await db.query("insert into kern_meta values ('wiki.lesefassung', $1) on conflict (schluessel) do update set wert = excluded.wert", [summe]);
  return true;
}

export function wikiAblageStarten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  // von Hand (Administrator:innen, z. B. nach einer großen Prüfrunde) – sonst stündlich von selbst
  app.post('/api/wiki/lesefassung', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    if (e.umgebung === 'test') throw new Ablehnung('Testserver: hier wird nichts in der Ablage abgelegt');
    return { abgelegt: await wikiAblegen(e.db, e.register, true) };
  });
  if (e.umgebung === 'test') return;   // der Testserver verändert die Ablage nie
  const lauf = () => void wikiAblegen(e.db, e.register).catch((err) => console.error('Wiki-Lesefassung:', (err as Error).message));
  const erst = setTimeout(lauf, 5 * 60000), takt = setInterval(lauf, 3600000);
  erst.unref(); takt.unref();
  app.addHook('onClose', async () => { clearTimeout(erst); clearInterval(takt); });
}
