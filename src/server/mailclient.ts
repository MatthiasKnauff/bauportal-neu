// Mailclient in Post & Vorgänge (Mock „Mailclient im Bauportal“, Entscheidungen MC-1 … MC-6 vom 10.12.2026):
// Text und Anhänge holt der Server beim Öffnen aus Microsoft 365 (gespeichert bleibt nur die Vorschau); „Gesendet“ wird nur gelesen;
// Selbstgeschriebenes geht über den Postausgang und bleibt bis „Geht hinaus ab“ zurückholbar (Verzögerung in der Verwaltung, ab Werk 2 Min.).
// Gelesen/ungelesen gilt je Person (Wunsch 10.12.2026): in Outlook wird nur beim eigenen Postfach „gelesen“ gesetzt, nie beim gemeinsamen.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import type { Benutzer } from './anmeldung';
import { alsBenutzer, type Db } from './db';
import { postfaecherVon, projekteZuMails } from './eingang';
import { BUERO, adresseVon, gesendeteLesen, mailAnhang, mailHtmlRoh, mailInhalt, mailsLesen, perApp, type PostfachId } from './postfach';
import { mailHatFremdeBilder, mailHtmlSicher } from '../kern/mailhtml';
import { Ablehnung, befehlAusfuehren } from './protokoll';
import { LINK_TAGE_AB_WERK, linkBlock, mailDateienFuerVersand } from './maildatei';
import { anhangText } from '../module/verwaltung/versand';

const VERZOEGERUNG_MIN = 2;

export function mailclientRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const { db, register } = e;
  /** Die Postfächer der Person mit Adresse; eigen = nur sie liest es (dort darf „gelesen“ auch in Outlook gesetzt werden). */
  const postfaecher = async (wer: Benutzer) => {
    const email = String((await db.query('select email from o_benutzer where id = $1', [wer.id])).rows[0]?.email ?? '').trim().toLowerCase();
    const eigene = new Set((await db.query('select id from o_postfach where inhaber = $1 and not geloescht', [wer.id])).rows.map((r) => String(r.id)));
    const aus: { id: PostfachId; adresse: string; eigen: boolean; senden: boolean }[] = [];
    for (const id of await postfaecherVon(db, wer.id)) {
      const adresse = await adresseVon(db, register, id).catch(() => '');
      // senden über den Postausgang: das Büro (leer) oder ein eigenes Postfach – ein gemeinsames liest das Bauportal nur
      aus.push({ id, adresse, eigen: eigene.has(id) || (id === perApp(email) && !!email), senden: id === BUERO || eigene.has(id) });
    }
    return aus.sort((a, b) => Number(b.id === BUERO) - Number(a.id === BUERO));   // MC-2 A: das allgemeine Postfach vorn
  };
  const meins = async (wer: Benutzer, id: unknown) => {
    const p = (await postfaecher(wer)).find((x) => x.id === String(id ?? ''));
    if (!p) throw new Ablehnung('Dieses Postfach liest du nicht');
    return p;
  };
  /** Eine eigene Mail aus dem Posteingang des Bauportals mit ihrem Postfach. */
  const eingang = async (wer: Benutzer, id: unknown) => {
    const m = await alsBenutzer(db, wer, async (c) => (await c.query('select id, postfach, quelle_id, vorschau, gelesen from o_eingang where id::text = $1 and benutzer = $2 and not geloescht', [String(id ?? ''), wer.id])).rows[0]);
    if (!m) throw new Ablehnung('Diese Mail gibt es nicht (mehr)');
    const p = (await postfaecher(wer)).find((x) => x.adresse === String(m.postfach ?? '').toLowerCase());
    return { m, p };
  };

  const gelesenSetzen = async (benutzer: string, mail: unknown, ja: boolean) => {
    const id = String(mail ?? '').slice(0, 200);
    if (!id) return;
    if (ja) await db.query('insert into kern_mail_gelesen (benutzer, mail_id) values ($1, $2) on conflict do nothing', [benutzer, id]);
    else await db.query('delete from kern_mail_gelesen where benutzer = $1 and mail_id = $2', [benutzer, id]);
  };
  /** Gelesen/ungelesen einer Mail ohne Eintrag (je Person, nur im Bauportal) */
  app.post('/api/mail/gelesen', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { mail?: string; gelesen?: boolean };
    await gelesenSetzen(req.benutzer!.id, b.mail, b.gelesen === true);
    return { ok: true };
  });

  app.get('/api/mail/postfaecher', { preHandler: e.nurAngemeldet }, async (req) => ({ postfaecher: await postfaecher(req.benutzer!) }));

  /** Der ganze Posteingang eines Postfachs (Wunsch 10.12.2026 – bisher standen dort nur die Mails, die das Bauportal einem Projekt
   *  zugeordnet hatte): die Mails der letzten 30 Tage direkt aus dem Postfach, welche schon einen Eintrag im Posteingang des Bauportals haben, sieht die Oberfläche an der Kennung (mail_id). */
  app.get('/api/mail/posteingang', { preHandler: e.nurAngemeldet }, async (req) => {
    const p = await meins(req.benutzer!, (req.query as { pf?: string }).pf);
    const roh = await mailsLesen(db, register, p.id, new Date(Date.now() - 30 * 86400000));
    // gelesen sagt das Bauportal selbst, je Person – nicht der Mailserver (11.12.2026)
    const gelesen = new Set((await db.query('select mail_id from kern_mail_gelesen where benutzer = $1 and mail_id = any($2)', [req.benutzer!.id, roh.map((m) => m.id)])).rows.map((z) => String(z.mail_id)));
    const zu = await projekteZuMails(db, req.benutzer!, roh);
    return { mails: roh.map((m) => ({ id: m.id, gelesen: gelesen.has(m.id), verlauf: m.verlauf ?? null, projekt: zu.get(m.id)?.projekt ?? null, grund: zu.get(m.id)?.grund ?? null, quelle: m.quelle ?? null, von: m.von, vonName: m.vonName, betreff: m.betreff, zeit: m.zeit, vorschau: m.vorschau.slice(0, 400),
      anhaenge: m.anhaenge.join(', ').slice(0, 400), link: m.link.slice(0, 1000), postfach: m.postfach })) };
  });

  // eine Mail lesen: aus dem Posteingang des Bauportals (id) oder direkt aus einem Ordner des Postfachs (pf + mid: Gesendet, Posteingang ohne Eintrag)
  app.get('/api/mail/inhalt', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { id?: string; pf?: string; mid?: string; mail?: string };
    // beim Öffnen gelesen – außer die Person setzt „gelesen“ nur über den Knopf (Mein Konto → Posteingang, 17.12.2026)
    const vonSelbst = (await db.query('select mail_gelesen from o_benutzer where id = $1', [req.benutzer!.id])).rows[0]?.mail_gelesen !== 'knopf';
    if (q.pf) {
      const p = await meins(req.benutzer!, q.pf), i = await mailInhalt(db, register, p.id, String(q.mid ?? ''), false);
      if (q.mail && vonSelbst) await gelesenSetzen(req.benutzer!.id, q.mail, true);
      return { ...i, nurVorschau: false };
    }
    const wer = req.benutzer!, { m, p } = await eingang(wer, q.id);
    if (!m.gelesen && vonSelbst) {
      await befehlAusfuehren(db, register, wer, { id: randomUUID(), herkunft: 'mailclient', objekt: 'eingang', art: 'aendern', objektId: m.id, werte: { gelesen: true } });
      e.nachBefehlen();
    }
    if (!m.quelle_id || !p) return { text: String(m.vorschau ?? ''), nurVorschau: true, anhaenge: [], an: [], cc: [] };
    return { ...(await mailInhalt(db, register, p.id, String(m.quelle_id), p.eigen)), nurVorschau: false };
  });
  // dieselbe Mail als HTML (Wunsch 11.12.2026) – entschärft; Bilder von fremden Servern nur mit bilder=1 (nach Klick)
  app.get('/api/mail/html', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { id?: string; pf?: string; mid?: string; bilder?: string };
    const ziel = q.pf ? { pf: (await meins(req.benutzer!, q.pf)).id, mid: String(q.mid ?? '') } : await (async () => { const { m, p } = await eingang(req.benutzer!, q.id); return p && m.quelle_id ? { pf: p.id, mid: String(m.quelle_id) } : null; })();
    if (!ziel) return { html: '', fremdeBilder: false };
    const roh = await mailHtmlRoh(db, register, ziel.pf, ziel.mid);
    return { html: roh ? mailHtmlSicher(roh, q.bilder === '1') : '', fremdeBilder: mailHatFremdeBilder(roh) };
  });
  app.get('/api/mail/anhang', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { id?: string; a?: string; pf?: string; mid?: string };
    const ziel = q.pf ? { pf: (await meins(req.benutzer!, q.pf)).id, mid: String(q.mid ?? '') } : await (async () => { const { m, p } = await eingang(req.benutzer!, q.id);
      if (!p || !m.quelle_id) throw new Ablehnung('Zu dieser Mail gibt es nur die Vorschau'); return { pf: p.id, mid: String(m.quelle_id) }; })();
    const a = await mailAnhang(db, register, ziel.pf, ziel.mid, String(q.a ?? ''));
    return reply.header('content-type', a.typ).header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(a.name)}`).send(a.daten);
  });
  app.get('/api/mail/gesendet', { preHandler: e.nurAngemeldet }, async (req) => ({ mails: await gesendeteLesen(db, register, (await meins(req.benutzer!, (req.query as { pf?: string }).pf)).id) }));

  /** Senden (MC-3 C): eine Nachricht im Postausgang, die erst nach der eingestellten Verzögerung hinausgeht – bis dahin zurückholbar. */
  app.post('/api/mail/senden', { preHandler: e.nurAngemeldet }, async (req) => {
    const wer = req.benutzer!, b = (req.body ?? {}) as { an?: unknown; cc?: unknown; betreff?: unknown; text?: unknown; html?: unknown; von?: unknown; projekt?: unknown; bezug?: unknown; anhaenge?: unknown; links?: unknown; linkBasis?: unknown };
    const von = String(b.von ?? BUERO), p = await meins(wer, von);
    if (!p.senden) throw new Ablehnung('Über dieses Postfach schickt das Bauportal nicht – bitte das Büro oder dein eigenes Postfach wählen');
    const min = Number((await db.query('select verzoegerung from o_mailserver where id = $1', [MAILSERVER_ID])).rows[0]?.verzoegerung);
    const ab = new Date(Date.now() + (Number.isFinite(min) && min >= 0 ? min : VERZOEGERUNG_MIN) * 60000).toISOString().slice(0, 19) + 'Z';
    // angehängte Dateien (server/maildatei.ts): als Anhang mit der Mail, als Link übers Partnerportal – der Link steht schon im Text
    const liste = (x: unknown) => (Array.isArray(x) ? x.map(String).slice(0, 50) : []);
    const tage = Number((await db.query('select link_tage from o_mailserver where id = $1', [MAILSERVER_ID])).rows[0]?.link_tage);
    const anhaenge = liste(b.anhaenge), links = (Array.isArray(b.links) ? b.links : []).map((x) => String((x as { id?: unknown })?.id ?? '')).slice(0, 50);
    const gilt = Number.isFinite(tage) && tage > 0 ? Math.round(tage) : LINK_TAGE_AB_WERK;
    const dateien = await mailDateienFuerVersand(db, wer, anhaenge, links, gilt);
    // die Links unter den Text – zum Partnerportal (bzw. zum Bauportal selbst, solange es keins gibt), so lange gültig wie eingestellt
    const basis = String(b.linkBasis ?? '').replace(/\/+$/, '');
    if (links.length && !/^https?:\/\/[^\s/]+$/.test(basis)) throw new Ablehnung('Für die Links fehlt die Adresse des Partnerportals');
    const block = links.length ? linkBlock(links.map((id) => ({ id, ...dateien.get(id)! })), basis, gilt) : null;
    const text = String(b.text ?? '') + (block ? `\n\n${block.text}` : ''), html = b.html ? String(b.html).slice(0, 2000000) + (block ? block.html : '') : null;
    const id = randomUUID();
    await befehlAusfuehren(db, register, wer, { id: randomUUID(), objekt: 'nachricht', art: 'anlegen', objektId: id, werte: {
      an: String(b.an ?? '').trim(), cc: String(b.cc ?? '').trim(), betreff: String(b.betreff ?? '').trim(), text, html, art: 'mitteilung', stand: 'wartet', senden_ab: ab,
      postfach: von === BUERO ? null : von, projekt: b.projekt ? String(b.projekt) : null, quelle: b.bezug ? `eingang|${String(b.bezug)}` : 'mailclient',
      ...(anhaenge.length ? { anhaenge: anhaenge.map((x) => anhangText({ art: 'maildatei', id: x, name: dateien.get(x)!.name })).join('\n') } : {}) } });
    e.nachBefehlen();
    return { id, ab };
  });
}
