// Passwort am Bieter-Link (Entscheidung 06.12.2026): Jede Bieter:in hat ihren eigenen Link; beim ersten Aufruf legt sie ein Passwort fest
// (mindestens 10 Zeichen – wer zuerst kommt, legt es fest), danach meldet sie sich damit an. Es bleibt immer derselbe Link. Nach 5
// Fehlversuchen ist der Zugang 15 Minuten gesperrt. „Passwort vergessen“ schickt über das Bauportal einen Link zum Neusetzen an die
// hinterlegte Adresse (eine Stunde gültig) – als Ausnahme der Regel „keine Mail ohne Blick aus dem Büro“ (06.12.2026).
// Passwort, Sitzungen und Rücksetz-Schlüssel liegen dort, wo die Seite läuft (eigener Server oder Bauportal), nie im Spiegel.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db';
import { htmlText } from '../kern/xml';

export const MINDESTLAENGE = 10, FEHLVERSUCHE = 5, SPERRE_MIN = 15, RUECKSETZEN_MIN = 60, SITZUNG_TAGE = 30;   // Tabellen: server/db.ts
const sha = (x: string) => createHash('sha256').update(x).digest('hex');
const cookieName = 'bp_bieter';

function hashen(pw: string): string { const salz = randomBytes(16); return `${salz.toString('hex')}:${scryptSync(pw, salz, 32).toString('hex')}`; }
function pruefen(pw: string, gespeichert: string): boolean {
  const [salz, h] = gespeichert.split(':'); if (!salz || !h) return false;
  const a = scryptSync(pw, Buffer.from(salz, 'hex'), 32), b = Buffer.from(h, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
/** Wessen Passwort gilt: ein Link, der zu einem Sammel-Link gehört (mehrere LVs einer Firma, Entscheidung 14.12.2026), teilt dessen
 *  Passwort und Anmeldung – sonst der Link selbst. */
/** Der Sammel-Link, zu dem ein Link gehört (oder keiner) – auch für den Weg zurück zur Übersicht (partner.ts) */
export async function sammelLinkVon(db: Db, freigabe: string): Promise<{ id: string; schluessel: string } | null> {
  const z = (await db.query(`select id, schluessel from o_freigabe where inhalt = 'angebote' and not geloescht and zurueckgezogen is not true
    and $1::text = any(string_to_array(ziel, ',')) limit 1`, [freigabe])).rows[0];
  return z ? { id: String(z.id), schluessel: String(z.schluessel) } : null;
}
const schluessel = async (db: Db, freigabe: string): Promise<string> => (await sammelLinkVon(db, freigabe))?.id ?? freigabe;
const zeile = async (db: Db, freigabe: string) => (await db.query('select * from kern_partner_passwort where freigabe = $1', [freigabe])).rows[0] as
  { hash: string; fehl: number; gesperrt_bis: Date | null; zurueck_hash: string | null; zurueck_bis: Date | null; zurueck_zuletzt: Date | null } | undefined;

/** Wie es um den Zugang steht: angemeldet, Passwort noch festzulegen oder anmelden. */
export async function zugang(db: Db, req: FastifyRequest, link: string): Promise<'drin' | 'festlegen' | 'anmelden'> {
  const freigabe = await schluessel(db, link);
  if (!(await zeile(db, freigabe))) return 'festlegen';
  const t = cookieAus(req, freigabe);
  if (t && (await db.query('select 1 from kern_partner_anmeldung where token_hash = $1 and freigabe = $2 and bis > now()', [sha(t), freigabe])).rows.length) return 'drin';
  return 'anmelden';
}
// je Passwort ein Cookie für alle Partnerseiten – so gilt die Anmeldung am Sammel-Link auch auf den Seiten seiner LVs
const cookieVon = (freigabe: string) => `${cookieName}_${freigabe.replace(/-/g, '').slice(0, 16)}`;
const cookieAus = (req: FastifyRequest, freigabe: string) => { const m = new RegExp(`(?:^|;\\s*)${cookieVon(freigabe)}=([^;]+)`).exec(String(req.headers.cookie ?? '')); return m ? decodeURIComponent(m[1]!) : ''; };
async function anmelden(db: Db, reply: FastifyReply, freigabe: string): Promise<void> {
  // Secure, wenn die Anfrage über https kam (auch hinter dem Proxy)
  const req = reply.request, https = String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0]!.trim() === 'https';
  const t = randomBytes(24).toString('base64url');
  await db.query("insert into kern_partner_anmeldung (token_hash, freigabe, bis) values ($1, $2, now() + interval '30 days')", [sha(t), freigabe]);
  await db.query('delete from kern_partner_anmeldung where bis < now()');
  reply.header('set-cookie', `${cookieVon(freigabe)}=${t}; Path=/partner; Max-Age=${SITZUNG_TAGE * 86400}; HttpOnly; SameSite=Lax${https ? '; Secure' : ''}`);
}

/** Passwort festlegen (beim ersten Aufruf oder mit gültigem Rücksetz-Schlüssel). Gibt den Grund zurück, wenn es nicht geht. */
export async function festlegen(db: Db, reply: FastifyReply, link: string, pw: string, wdh: string, zurueck = ''): Promise<string | null> {
  const freigabe = await schluessel(db, link);
  if (pw.length < MINDESTLAENGE) return 'kurz';
  if (pw !== wdh) return 'ungleich';
  const z = await zeile(db, freigabe);
  if (z && !(zurueck && z.zurueck_hash && z.zurueck_bis && z.zurueck_bis > new Date() && timingSafeEqual(Buffer.from(sha(zurueck)), Buffer.from(z.zurueck_hash)))) return 'schon';
  await db.query(`insert into kern_partner_passwort (freigabe, hash) values ($1, $2) on conflict (freigabe) do update set hash = excluded.hash, fehl = 0, gesperrt_bis = null,
    zurueck_hash = null, zurueck_bis = null`, [freigabe, hashen(pw)]);
  await db.query('delete from kern_partner_anmeldung where freigabe = $1', [freigabe]);   // neues Passwort: alte Anmeldungen gelten nicht mehr
  await anmelden(db, reply, freigabe);
  return null;
}
/** Anmelden mit dem Passwort; nach FEHLVERSUCHE Fehlern SPERRE_MIN Minuten gesperrt. */
export async function passwortPruefen(db: Db, reply: FastifyReply, link: string, pw: string): Promise<string | null> {
  const freigabe = await schluessel(db, link);
  const z = await zeile(db, freigabe); if (!z) return 'festlegen';
  if (z.gesperrt_bis && z.gesperrt_bis > new Date()) return 'gesperrt';
  if (!pruefen(pw, z.hash)) {
    const fehl = z.fehl + 1, sperren = fehl >= FEHLVERSUCHE;
    await db.query(`update kern_partner_passwort set fehl = $2, gesperrt_bis = ${sperren ? `now() + interval '${SPERRE_MIN} minutes'` : 'gesperrt_bis'} where freigabe = $1`, [freigabe, sperren ? 0 : fehl]);
    return sperren ? 'gesperrt' : 'falsch';
  }
  await db.query('update kern_partner_passwort set fehl = 0, gesperrt_bis = null where freigabe = $1', [freigabe]);
  await anmelden(db, reply, freigabe);
  return null;
}
/** „Passwort vergessen“: einen Rücksetz-Schlüssel anlegen (höchstens einer je 5 Minuten) – null: gerade erst angefordert. */
export async function zuruecksetzenAnfordern(db: Db, link: string): Promise<string | null> {
  const freigabe = await schluessel(db, link);
  const z = await zeile(db, freigabe); if (!z) return null;
  if (z.zurueck_zuletzt && Date.now() - z.zurueck_zuletzt.getTime() < 5 * 60_000) return null;
  const t = randomBytes(24).toString('base64url');
  await db.query(`update kern_partner_passwort set zurueck_hash = $2, zurueck_bis = now() + interval '${RUECKSETZEN_MIN} minutes', zurueck_zuletzt = now() where freigabe = $1`, [freigabe, sha(t)]);
  return t;
}
/** Gilt der Rücksetz-Schlüssel (noch)? */
export async function zuruecksetzenGilt(db: Db, link: string, t: string): Promise<boolean> {
  const freigabe = await schluessel(db, link);
  const z = await zeile(db, freigabe);
  return !!(t && z?.zurueck_hash && z.zurueck_bis && z.zurueck_bis > new Date() && timingSafeEqual(Buffer.from(sha(t)), Buffer.from(z.zurueck_hash)));
}

const MELDUNG: Record<string, string> = { kurz: `Das Passwort braucht mindestens ${MINDESTLAENGE} Zeichen.`, ungleich: 'Die beiden Eingaben stimmen nicht überein.',
  schon: 'Für diesen Link ist schon ein Passwort festgelegt – bitte anmelden.', falsch: 'Das Passwort stimmt nicht.',
  gesperrt: `Zu viele Fehlversuche – der Zugang ist ${SPERRE_MIN} Minuten gesperrt. Oder „Passwort vergessen“.`, vergessen: 'Wenn eine E-Mail-Adresse hinterlegt ist, kommt gleich ein Link zum Neusetzen (eine Stunde gültig).',
  abgelaufen: 'Dieser Link zum Neusetzen gilt nicht mehr – bitte noch einmal „Passwort vergessen“.' };
/** Die Seiten dazu (im Rahmen der Partnerseiten): festlegen, anmelden, neu setzen. */
export function zugangHtml(art: 'festlegen' | 'anmelden' | 'neu', s: string, meldung: string, zurueck = ''): string {
  const m = MELDUNG[meldung] ? `<p class="hinweis">${htmlText(MELDUNG[meldung]!)}</p>` : '';
  const pfad = `/partner/${encodeURIComponent(s)}`;
  if (art === 'anmelden') return `<section class="zugang"><h1>Anmelden</h1>${m}<form method="post" action="${pfad}/anmelden">
    <label>Passwort <input type="password" name="passwort" autocomplete="current-password" required autofocus></label><button class="knopf haupt">Anmelden</button></form>
    <form method="post" action="${pfad}/vergessen"><button class="knopf-link">Passwort vergessen</button></form></section>`;
  return `<section class="zugang"><h1>${art === 'festlegen' ? 'Passwort festlegen' : 'Neues Passwort'}</h1>
    <p>${art === 'festlegen' ? 'Dieser Link gilt nur für Sie. Legen Sie beim ersten Aufruf ein Passwort fest – danach öffnen Sie die Seite immer mit diesem Link und Ihrem Passwort.' : 'Legen Sie ein neues Passwort fest. Danach öffnen Sie die Seite wie bisher mit dem ursprünglichen Link.'}</p>${m}
    <form method="post" action="${pfad}/passwort">${zurueck ? `<input type="hidden" name="zurueck" value="${htmlText(zurueck)}">` : ''}
    <label>Passwort (mindestens ${MINDESTLAENGE} Zeichen) <input type="password" name="passwort" autocomplete="new-password" minlength="${MINDESTLAENGE}" required autofocus></label>
    <label>Noch einmal <input type="password" name="wiederholen" autocomplete="new-password" minlength="${MINDESTLAENGE}" required></label><button class="knopf haupt">Festlegen</button></form></section>`;
}
