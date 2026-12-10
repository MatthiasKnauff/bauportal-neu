// Postfächer (28.11.2026): über welches Postfach eine Mail hinausgeht – das Büro (ab Werk) oder das eigene einer Benutzer:in.
// Je Postfach wählbar: ein gängiger Mailserver (SMTP, gesendete Mails per IMAP in „Gesendet“) oder Microsoft 365 mit
// Microsoft-Anmeldung (OAuth, verschickt über Microsoft Graph – ohne gespeichertes Kennwort). Kennwörter, die Anmeldung bei
// Microsoft und das Geheimnis der Büro-App stehen verschlüsselt in der Datenbank (geheimnisSetzen), nie in den Feldern.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes, randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { ImapFlow } from 'imapflow';
import { Eingabefehler, type Werte, istKennung } from '../kern/modell';
import type { Modulregister } from '../kern/modul';
import { MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import { geheimnisLesen, geheimnisSetzen, kennwortAus } from './ablage';
import { SYSTEM, type Db } from './db';
import { pruefeBereich } from './bereich';
import { werteAus } from './druck';
import { Ablehnung, ALLES_GESEHEN, befehlAusfuehren, regelAnmelden } from './protokoll';
import type { RohMail } from '../module/post/eingang';

/** Kennung eines Postfachs: „buero“ oder die Kennung des Objekts „postfach“. */
export type PostfachId = string;
export const BUERO = 'buero';
/** Postfach, das die App des Büros liest (Microsoft 365, Anwendungsberechtigung) – das eigene einer Person bzw. ein gemeinsames: „adr:<Adresse>“. */
export const perApp = (adresse: string): PostfachId => `adr:${adresse.trim().toLowerCase()}`;
const geheim = (pf: PostfachId, was: 'kennwort' | 'm365') => (pf === BUERO ? (was === 'kennwort' ? 'mail.kennwort' : 'mail.m365') : `postfach.${pf}.${was}`);
const APP_GEHEIMNIS = 'm365.geheimnis';
const GRAPH = 'https://graph.microsoft.com';
// Mail.Read für den Posteingang (nur lesen, nur das eigene Postfach) – wer vorher angemeldet war, meldet sich dafür einmal neu an
const SCOPE = 'offline_access https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Mail.Read https://graph.microsoft.com/User.Read';

export interface Mail { to: string; cc?: string; subject: string; text: string; html?: string; headers?: Record<string, string>; attachments?: { filename: string; content: Buffer | string; contentType: string; cid?: string }[] }   // html und cid: gestaltete Mail (Neuigkeiten-Mail)
export interface Sender { von: string | { name: string; address: string }; senden: (m: Mail) => Promise<void>; pruefen: () => Promise<void> }

/** Werte des Postfachs und der Büro-Einstellungen (Absendername, App für Microsoft 365). */
async function laden(db: Db, register: Modulregister, pf: PostfachId): Promise<{ w: Werte; buero: Werte }> {
  const buero = werteAus(register.modell('mailserver')!, (await db.query('select * from o_mailserver where id = $1', [MAILSERVER_ID])).rows[0]);
  if (pf === BUERO) return { w: buero, buero };
  if (pf.startsWith('adr:')) return { w: { art: 'm365app', absender: pf.slice(4) }, buero };
  const z = (await db.query('select * from o_postfach where id = $1 and not geloescht', [pf])).rows[0];
  if (!z) throw new Ablehnung('Dieses Postfach gibt es nicht (mehr)');
  return { w: werteAus(register.modell('postfach')!, z), buero };
}

/** Microsoft-Anmeldung der Büro-App: Mandant, Anwendungs-ID und Geheimnis. */
export async function app(db: Db, buero: Werte): Promise<{ mandant: string; id: string; geheimnis: string }> {
  const geheimnis = await geheimnisLesen(db, APP_GEHEIMNIS);
  if (!buero.m365_mandant || !buero.m365_app || !geheimnis) throw new Ablehnung('Microsoft 365 ist noch nicht eingerichtet (Verwaltung → Mail & Versand: Mandant, Anwendungs-ID, Geheimnis)');
  return { mandant: String(buero.m365_mandant), id: String(buero.m365_app), geheimnis };
}
/** Austausch beim Microsoft-Anmeldedienst (Code → Token, Token erneuern); fetch ist für die Tests austauschbar. */
export async function tokenHolen(a: { mandant: string; id: string; geheimnis: string }, form: Record<string, string>, holen: typeof fetch = fetch): Promise<{ access_token: string; refresh_token?: string }> {
  const r = await holen(`https://login.microsoftonline.com/${encodeURIComponent(a.mandant)}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: a.id, client_secret: a.geheimnis, scope: SCOPE, ...form }).toString() });
  const j = await r.json() as { access_token?: string; refresh_token?: string; error_description?: string };
  if (!r.ok || !j.access_token) throw new Ablehnung(`Microsoft hat die Anmeldung nicht angenommen: ${String(j.error_description ?? r.status).split('\n')[0]}`);
  return { access_token: j.access_token, refresh_token: j.refresh_token };
}
/** Als Anwendung des Büros bei Microsoft Graph anmelden (OneDrive-Sicherung, Konten aus Microsoft 365) – ein Baustein für beide. */
export async function graphToken(db: Db, register: Modulregister, holen: typeof fetch = fetch): Promise<{ access_token: string }> {
  const buero = werteAus(register.modell('mailserver')!, (await db.query('select * from o_mailserver where id = $1', [MAILSERVER_ID])).rows[0] ?? {});
  return tokenHolen(await app(db, buero), { grant_type: 'client_credentials', scope: 'https://graph.microsoft.com/.default' }, holen);
}
/** Die Adresse, unter der man sich bei Microsoft anmeldet (Anmeldung im Browser, zurück an „zurueck“). */
export const anmeldeAdresse = (a: { mandant: string; id: string }, zurueck: string, state: string) =>
  `https://login.microsoftonline.com/${encodeURIComponent(a.mandant)}/oauth2/v2.0/authorize?${new URLSearchParams({ client_id: a.id, response_type: 'code', redirect_uri: zurueck, response_mode: 'query', scope: SCOPE, state, prompt: 'select_account' })}`;

/** Zugang zu Microsoft Graph für ein Postfach: angemeldet (m365, delegiert – „/me“, Anmeldung erneuert sich) oder als App des Büros
 *  (m365app, Anwendungsberechtigung – „/users/<Absender>“, ohne Anmeldung einer Person). */
async function graphZugang(db: Db, pf: PostfachId, w: Werte, buero: Werte, holen: typeof fetch): Promise<{ basis: string; token: () => Promise<string> }> {
  const a = await app(db, buero);
  if (w.art === 'm365app') return { basis: `${GRAPH}/v1.0/users/${encodeURIComponent(String(w.absender ?? ''))}`,
    token: async () => (await tokenHolen(a, { grant_type: 'client_credentials', scope: 'https://graph.microsoft.com/.default' }, holen)).access_token };
  const rt = await geheimnisLesen(db, geheim(pf, 'm365'));
  if (!rt) throw new Ablehnung('Das Postfach ist noch nicht bei Microsoft angemeldet („Mit Microsoft anmelden“)');
  return { basis: `${GRAPH}/v1.0/me`, token: async () => { const t = await tokenHolen(a, { grant_type: 'refresh_token', refresh_token: rt }, holen); if (t.refresh_token && t.refresh_token !== rt) await geheimnisSetzen(db, geheim(pf, 'm365'), t.refresh_token); return t.access_token; } };
}
const istGraph = (w: Werte) => w.art === 'm365' || w.art === 'm365app';
/** Fertige Mail als MIME (für Graph und für „Gesendet“ per IMAP). */
const mime = (von: Sender['von'], m: Mail) => new MailComposer({ from: von, to: m.to, cc: m.cc, subject: m.subject, text: m.text, html: m.html, attachments: m.attachments, headers: m.headers }).compile().build();

/** Wie dieses Postfach verschickt. */
export async function sender(db: Db, register: Modulregister, pf: PostfachId, holen: typeof fetch = fetch): Promise<Sender> {
  const { w, buero } = await laden(db, register, pf);
  const adresse = String(w.absender ?? ''), name = String(buero.absender_name ?? '');
  if (!adresse) throw new Ablehnung(pf === BUERO ? 'Der Absender des Büros fehlt (Verwaltung → Mail & Versand)' : 'Die Adresse des Postfachs fehlt');
  const von = name ? { name, address: adresse } : adresse;
  if (istGraph(w)) {
    const g = await graphZugang(db, pf, w, buero, holen);
    return { von, pruefen: async () => { const r = await holen(`${g.basis}/mailFolders/inbox?$select=id`, { headers: { authorization: `Bearer ${await g.token()}` } });
        if (!r.ok) throw new Ablehnung(`Microsoft 365 kennt das Postfach ${adresse} so nicht (${r.status}) – Anwendungsberechtigungen und Absender prüfen`); },
      senden: async (m) => {   // Graph nimmt die fertige Mail (MIME, Base64) – sie steht dann im Postfach unter „Gesendete Elemente“
        const r = await holen(`${g.basis}/sendMail`, { method: 'POST', headers: { authorization: `Bearer ${await g.token()}`, 'content-type': 'text/plain' }, body: (await mime(von, m)).toString('base64') });
        if (!r.ok) throw new Ablehnung(`Microsoft 365 hat die Mail abgelehnt (${r.status}): ${(await r.text()).slice(0, 200)}`);
      } };
  }
  if (!w.host) throw new Ablehnung(pf === BUERO ? 'Der Mailserver ist noch nicht eingerichtet (Verwaltung → Mail & Versand)' : 'Der Mailserver des Postfachs fehlt');
  const kennwort = (await geheimnisLesen(db, geheim(pf, 'kennwort'))) ?? '';
  const port = Number(w.port || 587), ssl = w.sicherheit === 'ssl';
  const transport = nodemailer.createTransport({ host: String(w.host), port, secure: ssl, requireTLS: !ssl,
    auth: w.benutzer ? { user: String(w.benutzer), pass: kennwort } : undefined, connectionTimeout: 20000 });
  return { von, pruefen: async () => { await transport.verify(); },
    senden: async (m) => {
      await transport.sendMail({ from: von, ...m });
      // wie bei jedem Mailprogramm: eine Kopie unter „Gesendet“ (IMAP) – geht das nicht, ist die Mail trotzdem verschickt
      if (w.imap_host) {
        const c = new ImapFlow({ host: String(w.imap_host), port: Number(w.imap_port || 993), secure: true, auth: { user: String(w.benutzer ?? adresse), pass: kennwort }, logger: false });
        try { await c.connect(); const ziel = (await c.list()).find((x) => x.specialUse === '\\Sent')?.path ?? 'Sent'; await c.append(ziel, await mime(von, m), ['\\Seen']); }
        catch (e) { console.error('Gesendet (IMAP):', (e as Error).message); } finally { await c.logout().catch(() => undefined); }
      }
    } };
}

/** Posteingang: die Mails seit „seit“ aus dem Eingang dieses Postfachs – nur lesen, nichts wird markiert oder verschoben. */
export async function mailsLesen(db: Db, register: Modulregister, pf: PostfachId, seit: Date, holen: typeof fetch = fetch): Promise<RohMail[]> {
  const { w, buero } = await laden(db, register, pf);
  const adresse = String(w.absender ?? '').toLowerCase();
  if (istGraph(w)) {
    const g = await graphZugang(db, pf, w, buero, holen);
    const h = { authorization: `Bearer ${await g.token()}`, prefer: 'outlook.body-content-type="text"' };
    const q = new URLSearchParams({ $filter: `receivedDateTime ge ${seit.toISOString().slice(0, 19)}Z`, $orderby: 'receivedDateTime desc', $top: '100',
      $select: 'id,subject,from,toRecipients,ccRecipients,receivedDateTime,bodyPreview,body,hasAttachments,webLink' });
    const r = await holen(`${g.basis}/mailFolders/inbox/messages?${q}`, { headers: h });
    if (r.status === 401 || r.status === 403) throw new Ablehnung(w.art === 'm365app' ? 'Microsoft 365 lässt die App das Postfach nicht lesen – Anwendungsberechtigung Mail.Read prüfen' : 'Microsoft 365 lässt das Postfach nicht lesen – für den Posteingang einmal neu „Mit Microsoft anmelden“');
    if (!r.ok) throw new Ablehnung(`Microsoft 365 meldet Fehler ${r.status} beim Lesen`);
    type G = { id: string; subject?: string; from?: { emailAddress?: { address?: string; name?: string } }; toRecipients?: { emailAddress?: { address?: string } }[]; ccRecipients?: { emailAddress?: { address?: string } }[]; receivedDateTime?: string; bodyPreview?: string; body?: { content?: string }; hasAttachments?: boolean; webLink?: string };
    const aus: RohMail[] = [];
    for (const x of ((await r.json()) as { value?: G[] }).value ?? []) {
      let anhaenge: string[] = [];
      if (x.hasAttachments && aus.length < 60) {
        try { const z = await holen(`${g.basis}/messages/${encodeURIComponent(x.id)}/attachments?$select=name`, { headers: h }); if (z.ok) anhaenge = (((await z.json()) as { value?: { name?: string }[] }).value ?? []).map((y) => String(y.name ?? '')).slice(0, 12); }
        catch { /* Anhangnamen sind nur Beiwerk */ }
      }
      const an = (l?: { emailAddress?: { address?: string } }[]) => (l ?? []).map((y) => String(y.emailAddress?.address ?? '').toLowerCase()).filter(Boolean).slice(0, 40);
      aus.push({ id: `m:${x.id.slice(-40)}`, postfach: adresse, von: String(x.from?.emailAddress?.address ?? '').toLowerCase(), vonName: String(x.from?.emailAddress?.name ?? ''),
        an: an(x.toRecipients), cc: an(x.ccRecipients), betreff: String(x.subject ?? ''), zeit: String(x.receivedDateTime ?? ''), vorschau: String(x.bodyPreview ?? '').slice(0, 400),
        suchtext: String(x.body?.content ?? x.bodyPreview ?? '').replace(/\s+/g, ' ').slice(0, 5000), anhaenge, link: String(x.webLink ?? ''), quelle: x.id });
    }
    return aus;
  }
  if (!w.imap_host) throw new Ablehnung('Für den Posteingang fehlt der IMAP-Server des Postfachs');
  const kennwort = (await geheimnisLesen(db, geheim(pf, 'kennwort'))) ?? '';
  const c = new ImapFlow({ host: String(w.imap_host), port: Number(w.imap_port || 993), secure: Number(w.imap_port || 993) !== 143, auth: { user: String(w.benutzer ?? adresse), pass: kennwort }, logger: false });
  const aus: RohMail[] = [];
  await c.connect();
  try {
    const sperre = await c.getMailboxLock('INBOX', { readOnly: true });
    try {
      const uids = ((await c.search({ since: seit }, { uid: true })) || []).slice(-80);
      if (uids.length) for await (const m of c.fetch(uids, { envelope: true, bodyStructure: true, internalDate: true }, { uid: true })) {
        const teile: { part?: string; type?: string; disposition?: string; dispositionParameters?: Record<string, string>; parameters?: Record<string, string>; childNodes?: unknown[] }[] = [];
        const lauf = (n: unknown) => { const k = n as (typeof teile)[number]; if (!k) return; if (k.childNodes?.length) k.childNodes.forEach(lauf); else teile.push(k); };
        lauf(m.bodyStructure);
        const text = teile.find((t) => t.type === 'text/plain' && t.disposition !== 'attachment') ?? teile.find((t) => t.type?.startsWith('text/'));
        let inhalt = '';
        if (text) {
          try { const d = await c.download(String(m.uid), text.part ?? '1', { uid: true, maxBytes: 20000 }); const chunks: Buffer[] = []; for await (const x of d.content ?? []) chunks.push(x as Buffer); inhalt = Buffer.concat(chunks).toString('utf8'); }
          catch { /* ohne Text: nur Betreff */ }
          if (text.type === 'text/html') inhalt = inhalt.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
        }
        const e = m.envelope, zeit = (e?.date ?? m.internalDate ?? new Date()) as Date;
        if (zeit < seit) continue;
        const adr = (l?: { address?: string }[]) => (l ?? []).map((y) => String(y.address ?? '').toLowerCase()).filter(Boolean).slice(0, 40);
        aus.push({ id: `i:${adresse}:${String(e?.messageId ?? m.uid).slice(-80)}`, postfach: adresse, von: String(e?.from?.[0]?.address ?? '').toLowerCase(), vonName: String(e?.from?.[0]?.name ?? ''),
          an: adr(e?.to), cc: adr(e?.cc), betreff: String(e?.subject ?? ''), zeit: new Date(zeit).toISOString(), vorschau: inhalt.replace(/\s+/g, ' ').trim().slice(0, 400),
          suchtext: inhalt.replace(/\s+/g, ' ').slice(0, 5000), link: '',
          anhaenge: teile.filter((t) => t.disposition === 'attachment' || t.dispositionParameters?.filename || t.parameters?.name).map((t) => String(t.dispositionParameters?.filename ?? t.parameters?.name ?? '')).filter(Boolean).slice(0, 12) });
      }
    } finally { sperre.release(); }
  } finally { await c.logout().catch(() => undefined); }
  return aus;
}

/** Darf der Benutzer dieses Postfach einrichten? Das Büro, wer „Mail & Versand“ ändern darf, ein eigenes nur der Inhaber (oder die Verwaltung). */
async function darfEinrichten(db: Db, req: FastifyRequest, pf: PostfachId, zugang = false): Promise<void> {
  if (req.benutzer!.admin) return;
  if (pf === BUERO) return pruefeBereich(db, req, zugang ? 'zugaenge' : 'mail', zugang ? 'schreiben' : 'lesen');   // Kennwort/Anmeldung des Büros: Zugänge „neu setzen“
  if (pf !== BUERO && (await db.query('select 1 from o_postfach where id = $1 and inhaber = $2 and not geloescht', [pf, req.benutzer!.id])).rowCount) return;
  throw new Ablehnung('Das darf nur die Verwaltung');
}
const FELDER = ['absender', 'art', 'host', 'port', 'sicherheit', 'benutzer', 'imap_host', 'imap_port'];

/** Über ein eigenes Postfach schreibt nur sein:e Inhaber:in (die Versandstelle des Systems darf alles). */
export function postfachregelnAnmelden(): void {
  regelAnmelden('nachricht', 'postfach', {
    async vor(c, _b, _vorher, werte) {
      if (!werte?.postfach) return;
      const r = (await c.query("select (select inhaber from o_postfach where id = $1 and not geloescht) = bp_ich() or current_setting('bp.system', true) = 'an' as ok", [werte.postfach])).rows[0];
      if (!r?.ok) throw new Ablehnung('Über dieses Postfach kann nur seine Inhaberin bzw. sein Inhaber schreiben');
    },
  });
}

export function postfachRouten(app_: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const { db } = e;
  const meins = async (wer: string) => (await db.query('select id from o_postfach where inhaber = $1 and not geloescht', [wer])).rows[0]?.id as string | undefined;
  const pfAus = (b: unknown) => { const pf = String((b as { postfach?: unknown } | null)?.postfach ?? BUERO); if (pf !== BUERO && !istKennung(pf)) throw new Ablehnung('Unbekanntes Postfach'); return pf; };

  app_.get('/api/postfach/zustand', { preHandler: e.nurAngemeldet }, async (req) => {
    const lage = async (pf: PostfachId) => ({ kennwort: (await geheimnisLesen(db, geheim(pf, 'kennwort'))) !== null, m365: (await geheimnisLesen(db, geheim(pf, 'm365'))) !== null });
    const mein = await meins(req.benutzer!.id);
    return { buero: await lage(BUERO), mein: mein ? { id: mein, ...(await lage(mein)) } : null, appGeheimnis: (await geheimnisLesen(db, APP_GEHEIMNIS)) !== null, nurTest: e.umgebung === 'test' };
  });
  // das eigene Postfach anlegen oder ändern (Mein Konto) – nur die Felder der Verbindung, geprüft wie jede Eingabe
  app_.post('/api/postfach/mein', { preHandler: e.nurAngemeldet }, async (req) => {
    const w = (req.body ?? {}) as Record<string, unknown>, werte: Werte = {};
    for (const k of FELDER) if (k in w) werte[k] = w[k] as Werte[string];
    const da = await meins(req.benutzer!.id), id = da ?? randomUUID();
    await befehlAusfuehren(db, e.register, SYSTEM, { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'postfach', art: da ? 'aendern' : 'anlegen', objektId: id, werte: da ? werte : { inhaber: req.benutzer!.id, ...werte } });
    e.nachBefehlen();
    return { id };
  });
  app_.post('/api/postfach/kennwort', { preHandler: e.nurAngemeldet }, async (req) => {
    const pf = pfAus(req.body); await darfEinrichten(db, req, pf, true);
    await geheimnisSetzen(db, geheim(pf, 'kennwort'), kennwortAus(req.body));
    return { ok: true };
  });
  app_.post('/api/postfach/app-geheimnis', { preHandler: e.nurAngemeldet }, async (req) => {
    await pruefeBereich(e.db, req, 'zugaenge', 'schreiben');
    const k = (req.body as { geheimnis?: unknown } | null)?.geheimnis;
    if (typeof k !== 'string' || !k) throw new Eingabefehler({ geheimnis: 'Bitte das Geheimnis der App eintragen' });
    await geheimnisSetzen(db, APP_GEHEIMNIS, k);
    return { ok: true };
  });
  // Prüfen meldet sich nur an – verschickt wird dabei nichts (auch nicht auf dem Testserver)
  app_.post('/api/postfach/pruefen', { preHandler: e.nurAngemeldet }, async (req) => {
    const pf = pfAus(req.body); await darfEinrichten(db, req, pf);
    try { await (await sender(db, e.register, pf)).pruefen(); } catch (err) { throw new Ablehnung(`Das Postfach nimmt die Anmeldung nicht an: ${(err as Error).message}`); }
    return { ok: true };
  });

  // Mit Microsoft anmelden: der Browser geht zu Microsoft und kommt mit einem Code zurück; gespeichert wird nur die Anmeldung
  const offen = new Map<string, { pf: PostfachId; wer: string; zurueck: string; bis: number }>();
  // Zurück dorthin, wo die Anmeldung begann (Fehler 09.12.2026): nicht BAUPORTAL_URL – die gilt für Links in Mails; zeigte sie auf eine andere
  // Domain (noch das alte Bauportal), schickte Microsoft nach der Anmeldung dorthin. Dieselbe Adresse nennt der Hinweis (location.origin).
  const adresseZurueck = (req: FastifyRequest) => `${String(req.headers['x-forwarded-proto'] ?? req.protocol)}://${String(req.headers['x-forwarded-host'] ?? req.headers.host)}/api/postfach/m365/zurueck`;
  app_.post('/api/postfach/m365/start', { preHandler: e.nurAngemeldet }, async (req) => {
    const pf = pfAus(req.body); await darfEinrichten(db, req, pf, true);
    const { buero } = await laden(db, e.register, pf), a = await app(db, buero), state = randomBytes(24).toString('hex'), zurueck = adresseZurueck(req);
    for (const [k, v] of offen) if (v.bis < Date.now()) offen.delete(k);
    offen.set(state, { pf, wer: req.benutzer!.id, zurueck, bis: Date.now() + 15 * 60000 });
    return { adresse: anmeldeAdresse(a, zurueck, state) };
  });
  app_.get('/api/postfach/m365/zurueck', async (req, reply) => {
    const q = req.query as { code?: string; state?: string; error_description?: string };
    const o = q.state ? offen.get(q.state) : undefined; if (q.state) offen.delete(q.state);
    const seite = (text: string) => reply.type('text/html; charset=utf-8').send(`<!doctype html><meta charset="utf-8"><title>Bauportal</title><p style="font:16px system-ui;margin:2rem">${text.replace(/</g, '&lt;')}</p><script>setTimeout(()=>{try{window.close()}catch{}},2500)</script>`);
    if (!o || o.bis < Date.now() || !q.code) return seite(`Die Anmeldung bei Microsoft hat nicht geklappt${q.error_description ? `: ${q.error_description}` : ''}. Bitte im Bauportal noch einmal „Mit Microsoft anmelden“.`);
    try {
      const { buero } = await laden(db, e.register, o.pf), t = await tokenHolen(await app(db, buero), { grant_type: 'authorization_code', code: q.code, redirect_uri: o.zurueck });
      if (!t.refresh_token) throw new Ablehnung('Microsoft hat keine dauerhafte Anmeldung geliefert (Berechtigung offline_access fehlt)');
      const ich = await (await fetch(`${GRAPH}/v1.0/me`, { headers: { authorization: `Bearer ${t.access_token}` } })).json() as { mail?: string; userPrincipalName?: string };
      await geheimnisSetzen(db, geheim(o.pf, 'm365'), t.refresh_token);
      const konto = String(ich.mail || ich.userPrincipalName || '');
      await befehlAusfuehren(db, e.register, SYSTEM, { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: o.pf === BUERO ? 'mailserver' : 'postfach', art: 'aendern', objektId: o.pf === BUERO ? MAILSERVER_ID : o.pf,
        werte: { m365_konto: konto, art: 'm365' } });
      e.nachBefehlen();
      return seite(`Angemeldet bei Microsoft 365 als ${konto}. Dieses Fenster kann geschlossen werden.`);
    } catch (err) { return seite((err as Error).message); }
  });
}

// ---------- Mailclient (Mock 10.12.2026, MC-4 A / MC-5 A): Text und Anhänge beim Öffnen aus Microsoft 365 – gespeichert bleibt nur die Vorschau
/** Die Adresse eines Postfachs (zum Wiederfinden der Mails, die unter dieser Adresse eingegangen sind). */
export async function adresseVon(db: Db, register: Modulregister, pf: PostfachId): Promise<string> {
  return String((await laden(db, register, pf)).w.absender ?? '').trim().toLowerCase();
}
export interface MailInhalt { text: string; anhaenge: { id: string; name: string; groesse: number }[]; an: string[]; cc: string[] }
async function graphVon(db: Db, register: Modulregister, pf: PostfachId, holen: typeof fetch) {
  const { w, buero } = await laden(db, register, pf);
  if (!istGraph(w)) throw new Ablehnung('Text und Anhänge holt der Mailclient nur aus Microsoft 365 – bei diesem Postfach steht die Vorschau');
  return graphZugang(db, pf, w, buero, holen);
}
/** Eine Mail ganz (als Text) mit den Namen ihrer Anhänge; gelesen = in Outlook als gelesen markieren (nur beim eigenen Postfach). */
export async function mailInhalt(db: Db, register: Modulregister, pf: PostfachId, id: string, gelesen: boolean, holen: typeof fetch = fetch): Promise<MailInhalt> {
  const g = await graphVon(db, register, pf, holen), t = await g.token();
  const h = { authorization: `Bearer ${t}`, prefer: 'outlook.body-content-type="text"' };
  const r = await holen(`${g.basis}/messages/${encodeURIComponent(id)}?$select=body,toRecipients,ccRecipients,hasAttachments`, { headers: h });
  if (r.status === 404) throw new Ablehnung('Die Mail gibt es im Postfach nicht mehr (gelöscht oder verschoben)');
  if (!r.ok) throw new Ablehnung(`Microsoft 365 meldet Fehler ${r.status} beim Öffnen der Mail`);
  type A = { emailAddress?: { address?: string } };
  const x = (await r.json()) as { body?: { content?: string }; toRecipients?: A[]; ccRecipients?: A[]; hasAttachments?: boolean };
  let anhaenge: MailInhalt['anhaenge'] = [];
  if (x.hasAttachments) {
    const z = await holen(`${g.basis}/messages/${encodeURIComponent(id)}/attachments?$select=id,name,size,isInline`, { headers: h });
    if (z.ok) anhaenge = (((await z.json()) as { value?: { id: string; name?: string; size?: number; isInline?: boolean }[] }).value ?? []).filter((a) => !a.isInline).map((a) => ({ id: a.id, name: String(a.name ?? 'Anhang'), groesse: Number(a.size ?? 0) }));
  }
  if (gelesen) await holen(`${g.basis}/messages/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify({ isRead: true }) });
  const adr = (l?: A[]) => (l ?? []).map((y) => String(y.emailAddress?.address ?? '')).filter(Boolean);
  return { text: String(x.body?.content ?? ''), anhaenge, an: adr(x.toRecipients), cc: adr(x.ccRecipients) };
}
/** Ein Anhang im Original. */
export async function mailAnhang(db: Db, register: Modulregister, pf: PostfachId, id: string, anhang: string, holen: typeof fetch = fetch): Promise<{ name: string; typ: string; daten: Buffer }> {
  const g = await graphVon(db, register, pf, holen);
  const r = await holen(`${g.basis}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(anhang)}`, { headers: { authorization: `Bearer ${await g.token()}` } });
  if (!r.ok) throw new Ablehnung(`Microsoft 365 meldet Fehler ${r.status} beim Anhang`);
  const a = (await r.json()) as { name?: string; contentType?: string; contentBytes?: string };
  if (!a.contentBytes) throw new Ablehnung('Dieser Anhang ist keine Datei (z. B. eine angehängte Mail)');
  return { name: String(a.name ?? 'Anhang'), typ: String(a.contentType ?? 'application/octet-stream'), daten: Buffer.from(a.contentBytes, 'base64') };
}
/** „Gesendet“ (MC-5 A): die letzten Mails aus „Gesendete Elemente“ – nur gelesen, nicht gespeichert. */
export async function gesendeteLesen(db: Db, register: Modulregister, pf: PostfachId, holen: typeof fetch = fetch): Promise<{ id: string; an: string; betreff: string; zeit: string; vorschau: string }[]> {
  const g = await graphVon(db, register, pf, holen);
  const q = new URLSearchParams({ $orderby: 'sentDateTime desc', $top: '50', $select: 'id,subject,toRecipients,sentDateTime,bodyPreview' });
  const r = await holen(`${g.basis}/mailFolders/sentitems/messages?${q}`, { headers: { authorization: `Bearer ${await g.token()}` } });
  if (!r.ok) throw new Ablehnung(`Microsoft 365 meldet Fehler ${r.status} beim Lesen von „Gesendet“`);
  type G = { id: string; subject?: string; toRecipients?: { emailAddress?: { address?: string; name?: string } }[]; sentDateTime?: string; bodyPreview?: string };
  return (((await r.json()) as { value?: G[] }).value ?? []).map((x) => ({ id: x.id, an: (x.toRecipients ?? []).map((y) => y.emailAddress?.name || y.emailAddress?.address || '').filter(Boolean).join(', '),
    betreff: String(x.subject ?? ''), zeit: String(x.sentDateTime ?? ''), vorschau: String(x.bodyPreview ?? '').slice(0, 300) }));
}
