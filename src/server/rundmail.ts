// Neuigkeiten-Mail (Verwaltung → Neuigkeiten-Mail, wie im bisherigen Bauportal seit 30.11.2026): Senden legt eine Nachricht im
// Postausgang an (quelle „rundmail|<Kennung>“) – nichts geht an der zentralen Versandstelle vorbei. Das gestaltete HTML entsteht erst
// beim Versand aus dem dann aktuellen Stand der Mail (rundmailFuerVersand, Bilder aus dem Baustein Bild, Logo des Büros).
// „Test an mich“ geht an die eigene Adresse und lässt die Mail Entwurf; die echte Sendung setzt sie auf „verschickt“.
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { FARBE, fehltNoch, mailAnhaenge, mailHtml, mailText, meldungenLesen, type Rundmail } from '../kern/rundmail';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { ortszeit } from '../module/verwaltung/versand';
import { bilderDaten } from './bild';
import { tabelle, type Db } from './db';
import { werteAus } from './druck';
import { logoDaten } from './buerodatei';
import { nurAdmin } from './bereich';
import { Ablehnung, ALLES_GESEHEN, vorgangAusfuehren } from './protokoll';

async function laden(db: Db, register: Modulregister, id: string): Promise<{ r: Rundmail; an: string; von: string; adresse: string } | null> {
  const z = (await db.query(`select * from ${tabelle('rundmail')} where id = $1 and not geloescht`, [id])).rows[0];
  if (!z) return null;
  const w = werteAus(register.modell('rundmail')!, z);
  return { r: { betreff: String(w.betreff ?? ''), einleitung: String(w.einleitung ?? ''), meldungen: meldungenLesen(w.meldungen) }, an: String(w.an ?? ''), von: String(w.von ?? ''), adresse: String(w.adresse ?? '') };
}
const nameVon = async (db: Db, id: string) => (id ? String((await db.query('select name from o_benutzer where id = $1', [id])).rows[0]?.name ?? '') : '');
const bueroName = async (db: Db, register: Modulregister) => String(werteAus(register.modell('buero')!, (await db.query(`select * from ${tabelle('buero')} where id = $1`, [BUERO_ID])).rows[0]).name ?? '');

/** HTML und eingebettete Bilder für den Versand – null, wenn es die Mail nicht mehr gibt (dann geht nur der Text). */
export async function rundmailFuerVersand(db: Db, register: Modulregister, id: string): Promise<{ html: string; anhaenge: { filename: string; content: Buffer; contentType: string; cid: string }[] } | null> {
  const x = await laden(db, register, id);
  if (!x) return null;
  const bilder = await bilderDaten(db, x.r.meldungen.map((m) => m.bild).filter(Boolean));
  const html = mailHtml(x.r, { buero: await bueroName(db, register), farbe: FARBE, logo: await logoDaten(db), wer: await nameVon(db, x.von),
    adresse: process.env.BAUPORTAL_URL || x.adresse, bild: (b) => bilder.get(b) ?? '' });
  const a = mailAnhaenge(html);
  return { html: a.html, anhaenge: a.anhaenge.map((y) => ({ filename: y.filename, content: Buffer.from(y.b64, 'base64'), contentType: y.contentType, cid: y.cid })) };
}

export function rundmailRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const { db } = e;
  app.post('/api/rundmail/senden', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const q = (req.body ?? {}) as { id?: string; test?: boolean };
    const x = await laden(db, e.register, String(q.id ?? ''));
    if (!x) throw new Ablehnung('Diese Mail gibt es nicht (mehr)');
    const ich = req.benutzer!;
    const an = q.test ? String((await db.query('select email from o_benutzer where id = $1', [ich.id])).rows[0]?.email ?? '') : x.an;
    if (q.test && !an.includes('@')) throw new Ablehnung('Für dich ist keine E-Mail-Adresse eingetragen (Mein Konto)');
    const fehlt = fehltNoch(x.r, an);
    if (fehlt) throw new Ablehnung(fehlt);
    const adresse = process.env.BAUPORTAL_URL?.replace(/\/$/, '') || `${String(req.headers['x-forwarded-proto'] ?? req.protocol)}://${String(req.headers['x-forwarded-host'] ?? req.headers.host)}`;
    const jetzt = ortszeit(new Date());
    const id = String(q.id);
    await vorgangAusfuehren(db, e.register, ich, [
      { id: randomUUID(), objekt: 'rundmail', art: 'aendern', objektId: id, gesehen: ALLES_GESEHEN,
        werte: q.test ? { adresse } : { adresse, stand: 'verschickt', verschickt_am: `${jetzt.tag} ${jetzt.uhr}` } },
      { id: randomUUID(), objekt: 'nachricht', art: 'anlegen', objektId: randomUUID(), gesehen: ALLES_GESEHEN,
        werte: { an, betreff: `${q.test ? '[Test] ' : ''}${x.r.betreff || 'Neu im Bauportal'}`, text: mailText(x.r, ich.name, adresse), art: 'mitteilung', stand: 'wartet', quelle: `rundmail|${id}` } }]);
    e.nachBefehlen();
    return { an };
  });
}
