// Windows-Meldungen auch bei geschlossenem Browser (Entscheidung 05.12.2026: einstellbar, ab Werk aus): Web-Push. Der Browser meldet sich
// beim Push-Dienst seines Herstellers an (Edge: Microsoft, Chrome: Google) und gibt uns eine Adresse; dorthin schickt die zentrale
// Versandstelle eine verschlüsselte Kurzmeldung (Betreff und erste Zeile), zugleich mit der Mail an die Benutzer:in. Der Inhalt ist
// Ende-zu-Ende verschlüsselt (RFC 8291), der Dienst sieht nur, dass etwas kommt. Ein und aus unter Verwaltung → Mailserver
// („Windows-Meldungen über Web-Push“), je Gerät unter Verwaltung → Meldungen. Der Testserver schickt nichts hinaus.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import webpush from 'web-push';
import { MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import type { Db } from './db';
import { geheimnisLesen, geheimnisSetzen } from './ablage';
import { Ablehnung } from './protokoll';

const NAME = 'webpush_vapid';
let merk: { publicKey: string; privateKey: string } | null = null;
/** Die Schlüssel des Servers (VAPID): einmal erzeugt, verschlüsselt im Geheimnisspeicher. */
async function schluessel(db: Db): Promise<{ publicKey: string; privateKey: string }> {
  if (merk) return merk;
  const da = await geheimnisLesen(db, NAME);
  if (da) return (merk = JSON.parse(da) as { publicKey: string; privateKey: string });
  const neu = webpush.generateVAPIDKeys();
  await geheimnisSetzen(db, NAME, JSON.stringify(neu));
  return (merk = neu);
}
export const pushAn = async (db: Db): Promise<boolean> => (await db.query('select web_push from o_mailserver where id = $1', [MAILSERVER_ID])).rows[0]?.web_push === true;

/** Eine Kurzmeldung an alle Geräte einer Benutzer:in; abgelaufene Anmeldungen (404/410) fallen weg. */
export async function pushSenden(db: Db, benutzer: string, titel: string, text: string, pfad = '/'): Promise<number> {
  const k = await schluessel(db);
  const abos = (await db.query('select endpunkt, p256dh, auth from kern_push where benutzer = $1', [benutzer])).rows as { endpunkt: string; p256dh: string; auth: string }[];
  let n = 0;
  for (const a of abos) {
    try {
      await webpush.sendNotification({ endpoint: a.endpunkt, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify({ titel: titel.slice(0, 120), text: text.slice(0, 240), pfad }),
        { vapidDetails: { subject: 'mailto:bauportal@localhost', publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 24 * 3600 });
      n++;
    } catch (e) {
      const s = (e as { statusCode?: number }).statusCode;
      if (s === 404 || s === 410) await db.query('delete from kern_push where endpunkt = $1', [a.endpunkt]);
    }
  }
  return n;
}

export function webpushRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<void> }): void {
  // ob das Büro Web-Push zulässt, und der öffentliche Schlüssel für die Anmeldung im Browser
  app.get('/api/push', { preHandler: e.nurAngemeldet }, async (req) => {
    const an = await pushAn(e.db);
    const da = (await e.db.query('select count(*)::int as n from kern_push where benutzer = $1', [req.benutzer!.id])).rows[0].n as number;
    return { an, schluessel: an ? (await schluessel(e.db)).publicKey : null, geraete: da };
  });
  app.post('/api/push/abo', { preHandler: e.nurAngemeldet }, async (req) => {
    if (!(await pushAn(e.db))) throw new Ablehnung('Web-Push ist im Büro ausgeschaltet');
    const b = (req.body ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
    const ep = String(b.endpoint ?? ''), p = String(b.keys?.p256dh ?? ''), au = String(b.keys?.auth ?? '');
    if (!/^https:\/\//.test(ep) || ep.length > 1000 || !p || !au) throw new Ablehnung('Die Anmeldung des Browsers ist nicht lesbar');
    await e.db.query(`insert into kern_push (endpunkt, benutzer, p256dh, auth) values ($1, $2, $3, $4)
      on conflict (endpunkt) do update set benutzer = excluded.benutzer, p256dh = excluded.p256dh, auth = excluded.auth`, [ep, req.benutzer!.id, p, au]);
    return { ok: true };
  });
  app.post('/api/push/ende', { preHandler: e.nurAngemeldet }, async (req) => {
    const ep = String(((req.body ?? {}) as { endpoint?: unknown }).endpoint ?? '');
    await e.db.query('delete from kern_push where endpunkt = $1 and benutzer = $2', [ep, req.benutzer!.id]);
    return { ok: true };
  });
}
