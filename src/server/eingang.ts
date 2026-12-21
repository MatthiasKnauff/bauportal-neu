// Posteingang (wie bisher): je Person die Mails aus dem eigenen Postfach (und dem des Büros, wenn die Verwaltung es ihr zuteilt) lesen,
// den eigenen Projekten zuordnen (module/post/eingang.ts) und als Übersicht ablegen – je Mail ein Eintrag „eingang“, den nur sie sieht.
// Rechnungen, Nachträge, Angebote und Pläne werden gleich zur Aufgabe mit Frist (Prüfpflicht, eine Mail – eine Aufgabe). Gelesen wird
// nach dem Rhythmus der Person (Mein Konto) oder auf Knopfdruck; geschrieben wird nie etwas ins Postfach.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import { eigeneAdressen, letzterTermin, merkmale, strassenKern, namenVon, nurKenntnis, zuordnen, angesprochen, STARK, starkerGrund, type RohMail } from '../module/post/eingang';
import { SYSTEM, type Db } from './db';
import type { Benutzer } from './anmeldung';
import { BUERO, mailAbo, mailsLesen, perApp } from './postfach';
import { vorgangAusfuehren } from './protokoll';
import { ADMIN_ROLLE } from '../kern/rechte';

const tag = 86400000;
const jetztBerlin = () => new Date().toLocaleString('sv', { timeZone: 'Europe/Berlin' }).replace(' ', 'T').slice(0, 16);

/** Die Postfächer, die zur Person gehören (wie bisher): ihr eigenes – eingerichtet unter Mein Konto oder, wenn das Büro es so
 *  eingestellt hat, über die App mit der Adresse aus dem Konto –, das des Büros, wenn zugeteilt, und die gemeinsamen, die ihr zugewiesen sind. */
export async function postfaecherVon(db: Db, uid: string): Promise<string[]> {
  const eigen = (await db.query('select id from o_postfach where inhaber = $1 and not geloescht', [uid])).rows.map((r) => String(r.id));
  const b = (await db.query('select eingang_fuer, eingang_app, absender from o_mailserver where id = $1', [MAILSERVER_ID])).rows[0] as { eingang_fuer?: string; eingang_app?: boolean; absender?: string } | undefined;
  const email = String((await db.query('select email from o_benutzer where id = $1', [uid])).rows[0]?.email ?? '').trim().toLowerCase();
  const buero = String(b?.eingang_fuer ?? '').split(',').includes(uid);
  const gemeinsam = (await db.query("select adresse from o_gemeinsames_postfach where not geloescht and $1 = any(string_to_array(coalesce(fuer, ''), ','))", [uid])).rows
    .map((r) => String(r.adresse ?? '').trim().toLowerCase()).filter((a) => a.includes('@') && !(buero && a === String(b?.absender ?? '').toLowerCase()));
  return [...new Set([...eigen, ...(!eigen.length && b?.eingang_app && email.includes('@') ? [perApp(email)] : []), ...(buero ? [BUERO] : []), ...gemeinsam.map(perApp)])];
}

/** Die eigenen Projekte (aktiv) mit ihren Merkmalen – Firmen aus Beteiligten, Angeboten und Tagesberichten. Eigen sind dieselben wie beim
 *  Sehen (Recht in der Datenbank): Mitglied – oder alle, wenn die Rolle alle Projekte sieht (Administrator:in, Büroleitung). Fehler 10.12.2026:
 *  nur die Mitgliedschaft zählte, Administrator:innen und Büroleitung sind aber nie Mitglied – sie bekamen keine einzige Mail. */
/** SQL-Bedingung „dieses Projekt darf die Person sehen“ (Mitglied, Rolle mit allen Projekten oder Admin) – p: Alias von o_projekt, u/a: Platzhalter für Person und Admin-Rolle. */
export const projektSichtbarSql = (p: string, u: string, a: string): string => `(exists (select 1 from o_projekt_mitglied m where m.projekt = ${p}.id and m.benutzer = ${u} and not m.geloescht)
      or exists (select 1 from o_benutzer b join o_rolle r on r.id = b.rolle and not r.geloescht where b.id = ${u} and (r.alle_projekte or r.id = ${a})))`;
async function meineProjekte(db: Db, uid: string) {
  // auch ruhende und abgeschlossene Projekte (11.12.2026: Mails zur Gewährleistung blieben ohne Projekt) – nur archivierte nicht
  const P = (await db.query(`select p.id, p.name, p.nummer, p.strasse, p.ort, coalesce(p.status, 'aktiv') <> 'aktiv' as ruht from o_projekt p
    where not p.geloescht and coalesce(p.status, 'aktiv') <> 'archiviert' and ${projektSichtbarSql('p', '$1', '$2')}`, [uid, ADMIN_ROLLE])).rows;
  // die eigene Büroanschrift steht in jeder Signatur und jedem Rechnungskopf – ein Projekt an derselben Straße erkennt man daran nicht
  const buero = new Set((await db.query("select strasse from o_buero where not geloescht and coalesce(strasse, '') <> ''")).rows.map((r) => strassenKern(String(r.strasse))));
  const eigen = eigeneAdressen((await db.query(`select email as a from o_buero where not geloescht union select email from o_benutzer union select absender from o_mailserver where not geloescht
    union select absender from o_postfach where not geloescht union select adresse from o_gemeinsames_postfach where not geloescht`)).rows.map((r) => String(r.a ?? '')).filter(Boolean));
  return Promise.all(P.map(async (p) => {
    // Wer am Projekt beteiligt ist (11.12.2026 erweitert – vorher fehlten Bauherr:in und Beteiligte des Projekts, die Firmen aus Bauzeitenplan
    // und Rechnungen und alle Adressen, die als Kontaktweg „E-Mail“ stehen, wie sie die Übernahme aus dem alten Bauportal anlegt)
    const firmen = (await db.query(`with beteiligt as (
        select kontakt as id from o_projekt_kontakt where projekt = $1 and not geloescht
        union select a.bieter from o_angebot a join o_lv l on l.id = a.lv where l.projekt = $1 and not a.geloescht
        union select firma from o_bericht_eintrag where projekt = $1 and not geloescht
        union select firma from o_vorgang where projekt = $1 and not geloescht
        union select firma from o_rechnung where projekt = $1 and not geloescht
        union select unnest(array[bauherrschaft, bh_vertreter, bh_ansprech, projektsteuerung, objektplanung, tragwerk, sigeko, bauleitung, nw_waerme, nw_schall, nw_brand, behoerde]) from o_projekt where id = $1)
      select k.name, k.email from o_kontakt k join beteiligt b on b.id = k.id where not k.geloescht and coalesce(k.email, '') <> ''
      union select k.name, w.wert from o_kontakt k join beteiligt b on b.id = k.id join o_kontaktweg w on w.kontakt = k.id and not w.geloescht and w.art = 'email'
        where not k.geloescht and coalesce(w.wert, '') <> ''`, [p.id])).rows;
    const strasse = buero.has(strassenKern(String(p.strasse ?? ''))) ? '' : String(p.strasse ?? '');
    return merkmale({ id: String(p.id), name: String(p.name ?? ''), nummer: String(p.nummer ?? ''), strasse, ort: String(p.ort ?? ''), ruht: p.ruht === true },
      firmen.map((f) => ({ name: String(f.name ?? ''), email: String(f.email ?? '') })), eigen);
  }));
}

/** Was die Zuordnung einer Person weiß: ihre Projekte mit Merkmalen, gelernte Absender, Mailverläufe, ihr Name (für „angesprochen“). */
async function zuordnungsWissen(db: Db, uid: string, name: string) {
  // gelernt wird nur, was eine Person zugeordnet hat (Herkunft des Projekts nicht der Posteingang) oder was die Mail selbst eindeutig sagt
  // (Projektnummer, Bezeichnung, Baustelle) – vorher lernte die Zuordnung aus ihren eigenen Treffern, und ein Fehlgriff zog jede weitere
  // Mail desselben Absenders nach (16.12.2026: Handyrechnung landete Monat für Monat im selben Projekt). Schrieb ein Absender zu mehreren
  // Projekten, lernt sie nichts.
  const gel = new Map<string, Set<string>>();
  for (const r of (await db.query(`select von, projekt from o_eingang where benutzer = $1 and projekt is not null and not geloescht and coalesce(von, '') <> ''
      and (coalesce(_stand->'projekt'->>'herkunft', '') <> 'posteingang' or grund ~ $2)`, [uid, STARK])).rows) {
    const v = String(r.von); (gel.get(v) ?? gel.set(v, new Set()).get(v)!).add(String(r.projekt));
  }
  const gelernt = Object.fromEntries([...gel].filter(([, s]) => s.size === 1).map(([v, s]) => [v, [...s][0]!]));
  // Mailverläufe ebenso nur aus eindeutigen oder von Hand gesetzten Zuordnungen (siehe STARK)
  const verlaeufe: Record<string, string> = Object.fromEntries((await db.query(`select verlauf, projekt from o_eingang where benutzer = $1 and projekt is not null and coalesce(verlauf, '') <> '' and not geloescht
      and (coalesce(_stand->'projekt'->>'herkunft', '') <> 'posteingang' or grund ~ $2) order by zeit`, [uid, STARK])).rows.map((r) => [String(r.verlauf), String(r.projekt)]));
  return { gelernt, verlaeufe, P: await meineProjekte(db, uid), namen: namenVon(name) };
}
/** Für die Mailliste (11.12.2026: Mails ohne Eintrag standen alle unter „ohne Projekt“, auch wenn Nummer oder Name des Projekts im Betreff
 *  stand – zugeordnet wurde nur beim Abruf neuer Mails): das Projekt jeder Mail nach den heutigen Regeln, ohne etwas anzulegen. */
export async function projekteZuMails(db: Db, wer: Pick<Benutzer, 'id'>, mails: RohMail[]): Promise<Map<string, { projekt: string; grund: string }>> {
  const u = (await db.query('select name from o_benutzer where id = $1', [wer.id])).rows[0] as { name?: string } | undefined;
  const { gelernt, verlaeufe, P, namen } = await zuordnungsWissen(db, wer.id, String(u?.name ?? ''));
  const aus = new Map<string, { projekt: string; grund: string }>();
  for (const m of [...mails].sort((a, b) => a.zeit.localeCompare(b.zeit))) {
    const z = zuordnen(m, P, namen, gelernt, verlaeufe);
    if (z?.projekt) { aus.set(m.id, { projekt: z.projekt, grund: z.grund }); if (m.verlauf && starkerGrund(z.grund)) verlaeufe[m.verlauf] = z.projekt; }
  }
  return aus;
}

export interface Abruf { neu: number; fehler: string[]; bericht?: Pruefzeile[] }
/** Eine Mail im Prüf-Posteingang (Wunsch 10.12.2026): ob sie im Widget steht – und wenn nicht, warum nicht. */
export interface Pruefzeile { zeit: string; von: string; betreff: string; postfach: string; stand: 'neu' | 'da' | 'selbst' | 'kopie' | 'ohne_projekt'; projekt?: string | null }
/** zeitraum: so viele Tage zurück statt ab dem letzten Lesen (verpasste Mails nachholen); nurSehen: nichts anlegen, nur den Bericht. */
export interface Abrufweise { tage?: number; nurSehen?: boolean }
/** Alle Postfächer der Person lesen, zuordnen, ablegen. */
export async function abrufen(db: Db, register: Modulregister, wer: Pick<Benutzer, 'id'>, holen: typeof fetch = fetch, weise: Abrufweise = {}): Promise<Abruf> {
  const u = (await db.query('select name, email, eingang_stand from o_benutzer where id = $1', [wer.id])).rows[0] as { name?: string; email?: string; eingang_stand?: string } | undefined;
  if (!u) return { neu: 0, fehler: [] };
  const seit = weise.tage ? new Date(Date.now() - Math.min(31, Math.max(1, weise.tage)) * tag)
    : new Date(Math.max(Date.parse(u.eingang_stand ?? '') || 0, Date.now() - 3 * tag) - 3600000);   // eine Stunde Überlappung – doppelte erkennt die Kennung
  const bericht: Pruefzeile[] = [];
  const merke = (m: RohMail, stand: Pruefzeile['stand'], projekt?: string | null) => { if (weise.nurSehen) bericht.push({ zeit: m.zeit, von: m.vonName || m.von, betreff: m.betreff, postfach: m.postfach, stand, projekt: projekt ?? null }); };
  const pf = await postfaecherVon(db, wer.id), fehler: string[] = [], mails: RohMail[] = [];
  for (const p of pf) { try { mails.push(...await mailsLesen(db, register, p, seit, holen)); } catch (e) { fehler.push((e as Error).message); } }
  const ich = new Set([String(u.email ?? '').toLowerCase(), ...(await db.query('select absender from o_postfach where inhaber = $1 and not geloescht', [wer.id])).rows.map((r) => String(r.absender ?? '').toLowerCase())].filter((x) => x.includes('@')));
  const bekannt = new Set((await db.query('select mail_id from o_eingang where benutzer = $1 and not geloescht', [wer.id])).rows.map((r) => String(r.mail_id)));
  const { gelernt, verlaeufe, P, namen } = await zuordnungsWissen(db, wer.id, String(u.name ?? ''));
  // schon im Bauportal gelesen (ohne Eintrag, kern_mail_gelesen) – der neue Eintrag übernimmt das
  const schonGelesen = new Set((await db.query('select mail_id from kern_mail_gelesen where benutzer = $1', [wer.id])).rows.map((z) => String(z.mail_id)));
  const befehle: Befehl[] = [], gesehen = new Set<string>();
  for (const m of mails.sort((a, b) => a.zeit.localeCompare(b.zeit))) {
    if (gesehen.has(m.id)) continue;
    gesehen.add(m.id);
    if (bekannt.has(m.id)) { merke(m, 'da'); continue; }
    if (m.vomBauportal || ich.has(m.von) || m.von === m.postfach) { merke(m, 'selbst'); continue; }   // auch, was das Bauportal selbst verschickt hat   // selbst geschickt (auch die Kopie im Büro-Postfach)
    if (nurKenntnis(m, new Set([...ich, m.postfach])) && !angesprochen(m.suchtext || m.vorschau, namen)) { merke(m, 'kopie'); continue; }   // nur in CC
    const z = zuordnen(m, P, namen, gelernt, verlaeufe); if (!z) { merke(m, 'ohne_projekt'); continue; }
    if (m.verlauf && z.projekt && starkerGrund(z.grund)) verlaeufe[m.verlauf] = z.projekt;
    if (weise.nurSehen) { merke(m, 'neu', z.projekt); continue; }
    const id = randomUUID();
    befehle.push({ id: randomUUID(), herkunft: 'posteingang', objekt: 'eingang', art: 'anlegen', objektId: id, werte: {
      benutzer: wer.id, betreff: m.betreff.slice(0, 300) || '(ohne Betreff)', von_name: m.vonName.slice(0, 160), von: m.von.slice(0, 200) || null, zeit: m.zeit.slice(0, 25),
      art: z.art, projekt: z.projekt, grund: z.grund, vorschau: m.vorschau.slice(0, 400), anhaenge: m.anhaenge.join(', ').slice(0, 400) || null,
      link: m.link.slice(0, 1000) || null, postfach: m.postfach, mail_id: m.id, quelle_id: m.quelle ?? null, verlauf: m.verlauf ?? null, erledigt: false, ...(schonGelesen.has(m.id) ? { gelesen: true } : {}) } });
  }
  if (!pf.length || fehler.length === pf.length) return { neu: 0, fehler: pf.length ? fehler : ['Für dich ist noch kein Postfach eingerichtet (Mein Konto → Postfach)'] };
  if (weise.nurSehen) return { neu: 0, fehler, bericht: bericht.sort((x, y) => y.zeit.localeCompare(x.zeit)) };
  if (weise.tage && !befehle.length) return { neu: 0, fehler };   // nachgeholt, nichts dazu – der Stand des regelmäßigen Lesens bleibt
  befehle.push({ id: randomUUID(), herkunft: 'posteingang', objekt: 'benutzer', art: 'aendern', objektId: wer.id, werte: { eingang_stand: new Date().toISOString() } });
  await vorgangAusfuehren(db, register, SYSTEM, befehle);
  return { neu: befehle.filter((b) => b.objekt === 'eingang').length, fehler };
}

export function eingangRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const laufend = new Set<string>();
  const einmal = async (wer: Benutzer): Promise<Abruf> => {
    if (laufend.has(wer.id)) return { neu: 0, fehler: ['Das Postfach wird gerade gelesen'] };
    laufend.add(wer.id);
    try { const r = await abrufen(e.db, e.register, wer); if (r.neu) e.nachBefehlen(); return r; } finally { laufend.delete(wer.id); }
  };
  app.post('/api/eingang/abrufen', { preHandler: e.nurAngemeldet }, async (req) => einmal(req.benutzer!));
  // Prüf-Posteingang (Wunsch 10.12.2026): die Mails der letzten Tage mit dem Grund, warum eine nicht im Widget steht – und nachholen
  const tageAus = (req: FastifyRequest) => Math.min(31, Math.max(1, Math.round(Number((req.body as { tage?: unknown } | null)?.tage) || 7)));
  app.post('/api/eingang/pruefen', { preHandler: e.nurAngemeldet }, async (req) => abrufen(e.db, e.register, req.benutzer!, fetch, { tage: tageAus(req), nurSehen: true }));
  app.post('/api/eingang/nachholen', { preHandler: e.nurAngemeldet }, async (req) => {
    const wer = req.benutzer!;
    if (laufend.has(wer.id)) return { neu: 0, fehler: ['Das Postfach wird gerade gelesen'] };
    laufend.add(wer.id);
    try { const r = await abrufen(e.db, e.register, wer, fetch, { tage: tageAus(req) }); if (r.neu) e.nachBefehlen(); return r; } finally { laufend.delete(wer.id); }
  });

  // Zuordnungen neu berechnen (16.12.2026, nach der Korrektur „eigene Adressen zählen nicht“): nur, was der Posteingang selbst zugeordnet
  // hat und keine Person angefasst hat – neu nach den heutigen Regeln (Betreff, Anhänge, Vorschau, Absender, Verlauf). Der Server rechnet nur;
  // ausgeführt wird in der Oberfläche als ein Schritt (Rückgängig).
  app.post('/api/eingang/neu-zuordnen', { preHandler: e.nurAngemeldet }, async (req) => {
    const wer = req.benutzer!;
    const u = (await e.db.query('select name from o_benutzer where id = $1', [wer.id])).rows[0] as { name?: string } | undefined;
    const { gelernt, verlaeufe, P, namen } = await zuordnungsWissen(e.db, wer.id, String(u?.name ?? ''));
    const Z = (await e.db.query(`select id, projekt, von, betreff, vorschau, anhaenge, verlauf, postfach, zeit, grund from o_eingang where benutzer = $1 and not geloescht
      and coalesce(_stand->'projekt'->>'herkunft', 'posteingang') = 'posteingang' and coalesce(grund, '') !~ '^von Hand' order by zeit`, [wer.id])).rows;
    const aenderungen: { id: string; projekt: string | null; grund: string }[] = [];
    for (const r of Z) {
      const m: RohMail = { id: String(r.id), postfach: String(r.postfach ?? ''), von: String(r.von ?? '').toLowerCase(), vonName: '', an: [], cc: [], betreff: String(r.betreff ?? ''),
        zeit: String(r.zeit ?? ''), vorschau: String(r.vorschau ?? ''), suchtext: '', anhaenge: String(r.anhaenge ?? '').split(', ').filter(Boolean), link: '', ...(r.verlauf ? { verlauf: String(r.verlauf) } : {}) };
      const z = zuordnen(m, P, namen, gelernt, verlaeufe), neu = z?.projekt ?? null;
      if (neu !== (r.projekt ?? null)) aenderungen.push({ id: String(r.id), projekt: neu, grund: z?.grund ?? 'ohne Projekt (neu berechnet)' });
    }
    return { aenderungen, geprueft: Z.length };
  });

  // Mails sofort (Wunsch 10.12.2026): wer „sofort“ eingestellt hat, für dessen Postfächer bei Microsoft 365 meldet Microsoft jede neue Mail
  // an /api/mail/push – das Bauportal liest dann das Postfach wie sonst auch (dieselbe Zuordnung, dieselben Regeln). Geht das nicht
  // (Postfach nicht bei Microsoft, Bauportal von außen nicht erreichbar), bleibt es beim Lesen alle fünf Minuten.
  const pushUrl = () => { const b = process.env.BAUPORTAL_URL?.replace(/\/+$/, ''); return b?.startsWith('https://') ? `${b}/api/mail/push` : null; };
  const sofortLeute = async () => (await e.db.query("select id, name, anmeldename from o_benutzer where not geloescht and not coalesce(gesperrt, false) and eingang_rhythmus = 'sofort'")).rows
    .map((r) => ({ id: String(r.id), name: String(r.name ?? ''), anmeldename: String(r.anmeldename ?? '') }) as Benutzer);
  const abosPflegen = async () => {
    const url = pushUrl(); if (!url) return;
    const brauchen = new Set<string>();
    for (const l of await sofortLeute()) for (const pf of await postfaecherVon(e.db, l.id)) brauchen.add(pf);
    const da = new Map((await e.db.query('select postfach, abo, geheim, bis from kern_mailabo')).rows.map((r) => [String(r.postfach), r as { abo: string; geheim: string; bis: Date }]));
    for (const [pf] of da) if (!brauchen.has(pf)) await e.db.query('delete from kern_mailabo where postfach = $1', [pf]);   // läuft bei Microsoft von selbst aus
    for (const pf of brauchen) {
      const alt = da.get(pf);
      if (alt && new Date(alt.bis).getTime() - Date.now() > 24 * 3600000) continue;   // noch über einen Tag gültig
      const geheim = alt?.geheim ?? randomUUID();
      try {
        const a = await mailAbo(e.db, e.register, pf, { id: alt?.abo, url, geheim, bis: new Date(Date.now() + 2.5 * 24 * 3600000) });   // Microsoft erlaubt bei Mails knapp drei Tage
        if (a) await e.db.query('insert into kern_mailabo (postfach, abo, geheim, bis) values ($1, $2, $3, $4) on conflict (postfach) do update set abo = excluded.abo, geheim = excluded.geheim, bis = excluded.bis', [pf, a.id, geheim, a.bis]);
      } catch (err) { console.error('Mails sofort:', pf, (err as Error).message); }
    }
  };
  let wartet = new Set<string>(), bald: NodeJS.Timeout | null = null;
  app.post('/api/mail/push', async (req, reply) => {
    const q = req.query as { validationToken?: string };
    if (q.validationToken) return reply.type('text/plain').send(q.validationToken);   // Microsoft prüft die Adresse beim Anlegen des Abos
    const v = ((req.body ?? {}) as { value?: { subscriptionId?: string; clientState?: string }[] }).value ?? [];
    for (const x of v) {
      const z = (await e.db.query('select postfach from kern_mailabo where abo = $1 and geheim = $2', [String(x.subscriptionId ?? ''), String(x.clientState ?? '')])).rows[0];
      if (z) wartet.add(String(z.postfach));
    }
    // gebündelt: mehrere Mails kurz nacheinander lösen ein Lesen aus
    if (wartet.size && !bald) bald = setTimeout(() => { const pfs = wartet; wartet = new Set(); bald = null; void (async () => {
      for (const l of await sofortLeute()) if ((await postfaecherVon(e.db, l.id)).some((pf) => pfs.has(pf))) { try { await einmal(l); } catch (err) { console.error('Mails sofort:', (err as Error).message); } }
    })(); }, 3000);
    return reply.code(202).send();
  });

  // alle fünf Minuten: wessen planmäßiger Abruf fällig ist (Rhythmus und Uhrzeit aus Mein Konto, ab Werk einmal am Tag um 8:00)
  let laeuft = false;
  const takt = setInterval(() => {
    if (laeuft) return; laeuft = true;
    (async () => {
      await abosPflegen().catch((err) => console.error('Mails sofort:', (err as Error).message));
      const jetzt = jetztBerlin();
      // wer überhaupt ein Postfach hat – dieselbe Regel wie beim Lesen (postfaecherVon)
      const leute = (await e.db.query('select b.id, b.name, b.anmeldename, b.eingang_rhythmus, b.eingang_uhrzeit, b.eingang_stand from o_benutzer b where not b.geloescht and not coalesce(b.gesperrt, false)')).rows;
      for (const l of leute) {
        if (!(await postfaecherVon(e.db, String(l.id))).length) continue;
        const t = letzterTermin(String(l.eingang_rhythmus || 'tag'), String(l.eingang_uhrzeit || '08:00'), jetzt);
        const stand = l.eingang_stand ? new Date(String(l.eingang_stand)).toLocaleString('sv', { timeZone: 'Europe/Berlin' }).replace(' ', 'T').slice(0, 16) : '';
        if (!t || (stand && stand >= t)) continue;
        try { await einmal({ id: String(l.id), name: String(l.name ?? ''), anmeldename: String(l.anmeldename ?? '') } as Benutzer); } catch (err) { console.error('Posteingang:', (err as Error).message); }
      }
    })().catch((err) => console.error('Posteingang:', err)).finally(() => { laeuft = false; });
  }, 5 * 60000);
  takt.unref();
  app.addHook('onClose', async () => { clearInterval(takt); if (bald) clearTimeout(bald); });
}
