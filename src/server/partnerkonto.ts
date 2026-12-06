// Partnerportal mit Anmeldung (Entscheidung 06.12.2026: „beides“ – die Links je Person bleiben, dauerhafte Partner:innen bekommen ein Konto,
// das Bauherrenportal wird zum Partnerportal). Wie bisher im Bauherrenportal:
//  · Anmeldelink per Mail (vom Büro „Zugang senden …“ oder selbst auf der Anmeldeseite), einmal gültig
//  · wahlweise Kennwort, dann mit zweitem Faktor (Authenticator-App), wenn eingerichtet – der gilt auch beim Anmeldelink
//  · Handy koppeln: am angemeldeten Rechner ein QR-Code, das Handy ist danach angemeldet; umgekehrt meldet das angemeldete Handy einen
//    Rechner per QR-Code an
//  · nach der Anmeldung: alle Freigaben, die dem Konto zugeordnet sind; eine Freigabe mit Konto öffnet sich nur angemeldet (der Link allein reicht dann nicht)
// Sitzung als Cookie nur für /partner; Kennwort, Geheimnis des zweiten Faktors, Sitzungen und Links liegen außerhalb der Einträge (nur Prüfsummen bzw. verschlüsselt).
// Seiten ohne Skript wie das übrige Partnerportal (Formulare, Weiterleitungen, beim Warten auf das Handy ein Neuladen alle 3 Sekunden).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes, randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import type { Modulregister } from '../kern/modul';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { FREIGABE_INHALTE } from '../module/projekte/beipackzettel';
import { htmlText as sicher } from '../kern/xml';
import { datumText as datum, heuteIso } from '../kern/datum';
import { istKennung } from '../kern/modell';
import { SYSTEM, darf, type Db } from './db';
import { geraetName, hash, passt, tokenHash } from './anmeldung';
import { geheimnisLesen, geheimnisLoeschen, geheimnisSetzen } from './ablage';
import { Ablehnung, ALLES_GESEHEN, vorgangAusfuehren } from './protokoll';
import { logoDaten } from './buerodatei';
import { antwort, seite } from './partner';
import { codeStimmt, neuesGeheimnis, otpauth } from './totp';

export const COOKIE = 'bp_partner', QR_COOKIE = 'bp_partner_qr';
const SITZUNG_TAGE = 30, MINUTEN = 60000;
const LAUFZEIT = { anmelden: 30 * MINUTEN, zugang: 7 * 1440 * MINUTEN, code: 10 * MINUTEN, koppeln: 5 * MINUTEN, qr: 5 * MINUTEN };
type Zweck = keyof typeof LAUFZEIT;
const SCHLUESSEL = /^[A-Za-z0-9_-]{24,64}$/;
interface Konto { id: string; name: string; email: string; zweiterFaktor: boolean }
const geheimName = (konto: string, neu = false) => `partner.totp${neu ? '-neu' : ''}.${konto}`;

// ---------- Bausteine ----------
async function kontoZu(db: Db, wo: { id?: string; email?: string }): Promise<Konto | null> {
  const z = (await db.query(`select id, name, email, coalesce(zweiter_faktor, false) as zf from o_partner_konto where not geloescht and not coalesce(gesperrt, false) and ${wo.id ? 'id = $1' : 'lower(email) = lower($1)'}`,
    [wo.id ?? wo.email ?? ''])).rows[0];
  return z ? { id: String(z.id), name: String(z.name ?? ''), email: String(z.email ?? ''), zweiterFaktor: z.zf === true } : null;
}
async function linkAnlegen(db: Db, zweck: Zweck, konto: string | null, geheimnis?: string): Promise<string> {
  const t = randomBytes(32).toString('base64url');
  await db.query('insert into kern_partner_link (token_hash, konto, zweck, bis, geheimnis_hash) values ($1, $2, $3, now() + make_interval(secs => $4), $5)',
    [tokenHash(t), konto, zweck, LAUFZEIT[zweck] / 1000, geheimnis ? tokenHash(geheimnis) : null]);
  await db.query("delete from kern_partner_link where bis < now() - interval '1 day'");   // Abgelaufenes räumt jeder neue Link mit auf
  return t;
}
/** Einen einmaligen Link einlösen – gilt er nicht (mehr), null */
async function einloesen(db: Db, t: string, zweck: Zweck | Zweck[]): Promise<{ konto: string | null; erlaubt: string | null; geheimnis_hash: string | null } | null> {
  if (!SCHLUESSEL.test(t)) return null;
  const z = (await db.query('update kern_partner_link set benutzt = true where token_hash = $1 and zweck = any($2) and not benutzt and bis > now() returning konto, erlaubt, geheimnis_hash',
    [tokenHash(t), [zweck].flat()])).rows[0];
  return z ? { konto: z.konto ? String(z.konto) : null, erlaubt: z.erlaubt ? String(z.erlaubt) : null, geheimnis_hash: z.geheimnis_hash ? String(z.geheimnis_hash) : null } : null;
}
async function sitzungAnlegen(db: Db, register: Modulregister, req: FastifyRequest, reply: FastifyReply, k: Konto, nachBefehlen: () => void): Promise<void> {
  const t = randomBytes(32).toString('base64url');
  await db.query('insert into kern_partner_sitzung (token_hash, konto, geraet) values ($1, $2, $3)', [tokenHash(t), k.id, geraetName(String(req.headers['user-agent'] ?? ''))]);
  reply.setCookie(COOKIE, t, { path: '/partner', httpOnly: true, sameSite: 'lax', secure: req.protocol === 'https', maxAge: SITZUNG_TAGE * 86400 });
  await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'partner_konto', art: 'aendern', objektId: k.id,
    werte: { angemeldet: new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }) } }]);
  nachBefehlen();
}
/** Das Konto der Sitzung dieses Browsers (gesperrte oder gelöschte Konten sind sofort draußen) */
export async function kontoDerSitzung(db: Db, req: FastifyRequest): Promise<Konto | null> {
  const t = req.cookies[COOKIE];
  if (!t) return null;
  const z = (await db.query(`update kern_partner_sitzung set zuletzt = now() where token_hash = $1 and zuletzt > now() - make_interval(days => $2) returning konto`, [tokenHash(t), SITZUNG_TAGE])).rows[0];
  return z ? kontoZu(db, { id: String(z.konto) }) : null;
}
const adresseVon = (req: FastifyRequest) => process.env.BAUPORTAL_URL?.replace(/\/$/, '') || `${String(req.headers['x-forwarded-proto'] ?? req.protocol)}://${String(req.headers['x-forwarded-host'] ?? req.headers.host)}`;
const bueroName = async (db: Db) => String((await db.query('select name from o_buero where id = $1', [BUERO_ID])).rows[0]?.name ?? 'Bauportal');

/** Mail mit Anmeldelink über die zentrale Versandstelle (Mitteilung: gleich) */
async function linkSenden(db: Db, register: Modulregister, req: FastifyRequest, k: Konto, zweck: 'anmelden' | 'zugang', nachBefehlen: () => void): Promise<void> {
  const t = await linkAnlegen(db, zweck, k.id), buero = await bueroName(db), adresse = `${adresseVon(req)}/partner/anmelden/${t}`;
  const gilt = zweck === 'zugang' ? '7 Tage' : '30 Minuten';
  await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'nachricht', art: 'anlegen', objektId: randomUUID(), werte: {
    an: k.email, betreff: zweck === 'zugang' ? `Ihr Zugang zum Partnerportal von ${buero}` : `Anmelden im Partnerportal von ${buero}`, art: 'mitteilung', stand: 'wartet', quelle: `partner_konto|${k.id}`,
    text: `Guten Tag ${k.name},\n\n${zweck === 'zugang' ? `${buero} hat für Sie einen Zugang zum Partnerportal eingerichtet. Dort sehen Sie, was das Büro für Sie freigegeben hat.\n\n` : ''}mit diesem Link melden Sie sich an (einmal gültig, ${gilt}):\n${adresse}\n\nDanach können Sie unter „Mein Zugang“ ein Kennwort festlegen und Ihr Handy koppeln. Haben Sie den Link nicht angefordert, können Sie diese Mail einfach löschen.\n\nMit freundlichen Grüßen\n${buero}` } }]);
  nachBefehlen();
}

// ---------- Begrenzung (je Konto bzw. Adresse und Viertelstunde) ----------
const versuche = new Map<string, number[]>();
const zuOft = (schluessel: string, hoechstens: number, minuten = 15) => {
  const jetzt = Date.now(), l = (versuche.get(schluessel) ?? []).filter((x) => x > jetzt - minuten * MINUTEN);
  l.push(jetzt); versuche.set(schluessel, l);
  return l.length > hoechstens;
};

// ---------- Seiten ----------
const MELDUNG: Record<string, [string, boolean]> = {
  link: ['Wenn die Adresse bei uns bekannt ist, kommt gleich eine Mail mit einem Anmeldelink.', true],
  falsch: ['Adresse, Kennwort oder Code stimmen nicht.', false], oft: ['Zu viele Versuche – bitte in einer Viertelstunde noch einmal.', false],
  abgelaufen: ['Dieser Link gilt nicht (mehr) – bitte einen neuen anfordern.', false], abgemeldet: ['Sie sind abgemeldet.', true],
  kennwort: ['Kennwort gespeichert.', true], kurz: ['Das Kennwort braucht mindestens 10 Zeichen, beide Eingaben gleich.', false],
  zf: ['Zweiter Faktor eingerichtet – ab jetzt fragt die Anmeldung nach dem Code aus der App.', true], zfaus: ['Zweiter Faktor ausgeschaltet.', true],
  code: ['Der Code stimmt nicht – bitte den aktuellen aus der App.', false], gekoppelt: ['Der Rechner ist jetzt angemeldet.', true], alle: ['Alle anderen Geräte sind abgemeldet.', true],
};
const meldung = (m: unknown) => { const x = MELDUNG[String(m ?? '')]; return x ? `<p class="${x[1] ? 'ok' : 'fehler'}" role="status">${sicher(x[0])}</p>` : ''; };
const FORM = `<style>form.an{display:flex;flex-direction:column;gap:8px;max-width:420px;margin:0 0 18px}form.an input{font:inherit;padding:8px;border:1px solid #cfcfc8;border-radius:8px}
form.an button,form.k button{align-self:flex-start;font:inherit;padding:7px 16px;border:1px solid #2f6f4f;border-radius:999px;background:#2f6f4f;color:#fff;cursor:pointer}
form.k{display:inline}form.k button.still{background:#fff;color:#2f6f4f}.box{max-width:760px;background:#fff;border:1px solid #e2e2dc;border-radius:10px;padding:14px 16px;margin:0 0 14px}
.box h2{margin:0 0 10px;font-size:17px}ul.fg{list-style:none;padding:0;margin:0}ul.fg li{padding:8px 0;border-bottom:1px solid #eee}ul.fg a{font-weight:600;color:#1e1e1e}.qr img{width:220px;height:220px}</style>`;
async function rahmen(db: Db, titel: string, innen: string, unter = ''): Promise<string> {
  const logo = await logoDaten(db);
  return seite(titel, `${FORM}<header>${logo ? `<img src="${sicher(logo)}" alt="">` : ''}<div><b>${sicher(await bueroName(db))}</b><small>Partnerportal${unter ? ` · ${sicher(unter)}` : ''}</small></div></header><main>${innen}</main>`);
}
const zurueck = (reply: FastifyReply, pfad: string, m?: string) => reply.code(303).header('location', `${pfad}${m ? `${pfad.includes('?') ? '&' : '?'}m=${m}` : ''}`).send();
const weiterOk = (w: unknown) => (typeof w === 'string' && /^\/partner\/[A-Za-z0-9_-]{24,64}$/.test(w) ? w : '/partner');
const form = (req: FastifyRequest) => (req.body instanceof URLSearchParams ? req.body : new URLSearchParams());

function anmeldeseite(weiter: string): string {
  const w = `<input type="hidden" name="weiter" value="${sicher(weiter)}">`;
  return `<div class="box"><h2>Anmelden</h2>
<form class="an" method="post" action="/partner/anmelden/link"><label for="pa-mail">E-Mail-Adresse</label><input id="pa-mail" name="email" type="email" autocomplete="email" required>${w}<button type="submit">Anmeldelink schicken</button></form>
<details><summary>Mit Kennwort anmelden</summary><form class="an" method="post" action="/partner/anmelden/kennwort"><label for="pk-mail">E-Mail-Adresse</label><input id="pk-mail" name="email" type="email" autocomplete="username" required>
<label for="pk-kw">Kennwort</label><input id="pk-kw" name="kennwort" type="password" autocomplete="current-password" required>
<label for="pk-code">Code aus der App (nur mit zweitem Faktor)</label><input id="pk-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*">${w}<button type="submit">Anmelden</button></form></details>
<details><summary>Mit dem Handy anmelden (QR-Code)</summary><p>Ist Ihr Handy schon angemeldet, können Sie diesen Rechner damit anmelden.</p><p><a class="knopf" href="/partner/qr">QR-Code zeigen</a></p></details></div>
<p class="still">Einen Zugang richtet das Büro ein. Haben Sie nur einen Link bekommen, öffnen Sie einfach diesen Link.</p>`;
}

async function uebersicht(db: Db, k: Konto): Promise<string> {
  const heute = heuteIso();
  const r = (await db.query(`select f.name, f.inhalt, f.schluessel, f.gueltig_bis, p.nummer, p.name as projekt from o_freigabe f join o_projekt p on p.id = f.projekt
    where f.konto = $1 and not f.geloescht and not coalesce(f.zurueckgezogen, false) and (f.gueltig_bis is null or f.gueltig_bis::text >= $2)
      and not p.geloescht and coalesce(p.status, '') <> 'archiviert' order by p.nummer, p.name, f.erstellt desc`, [k.id, heute])).rows;
  const titel = (i: string) => FREIGABE_INHALTE.find((x) => x.wert === i)?.titel ?? i;
  const gruppen = new Map<string, typeof r>();
  for (const z of r) { const n = [z.nummer, z.projekt].filter(Boolean).join(' '); (gruppen.get(n) ?? gruppen.set(n, []).get(n)!).push(z); }
  const liste = [...gruppen.entries()].map(([p, l]) => `<div class="box"><h2>${sicher(p)}</h2><ul class="fg">${l.map((z) => `<li><a href="/partner/${sicher(z.schluessel)}">${sicher(titel(String(z.inhalt)))}</a>${z.gueltig_bis ? ` <small class="still">bis ${datum(String(z.gueltig_bis))}</small>` : ''}</li>`).join('')}</ul></div>`).join('');
  return `${liste || '<div class="box"><p>Zurzeit ist nichts für Sie freigegeben.</p></div>'}
<div class="box"><h2>Mein Zugang</h2><p>Angemeldet als ${sicher(k.name)} (${sicher(k.email)}).</p>
<p><a class="knopf" href="/partner/konto">Kennwort, zweiter Faktor, Handy koppeln …</a> <form class="k" method="post" action="/partner/abmelden"><button type="submit" class="still">Abmelden</button></form></p></div>`;
}

async function kontoseite(db: Db, k: Konto, req: FastifyRequest): Promise<string> {
  const kennwort = !!(await db.query('select 1 from kern_partner_kennwort where konto = $1', [k.id])).rowCount;
  const geraete = (await db.query('select geraet, zuletzt from kern_partner_sitzung where konto = $1 and zuletzt > now() - make_interval(days => $2) order by zuletzt desc', [k.id, SITZUNG_TAGE])).rows;
  // Handy koppeln: QR-Code mit einem Link, der das Handy einmal anmeldet (5 Minuten)
  const kt = await linkAnlegen(db, 'koppeln', k.id), kl = `${adresseVon(req)}/partner/k/${kt}`, qr = await QRCode.toDataURL(kl, { margin: 1, width: 220 });
  return `<p><a href="/partner">← zur Übersicht</a></p>
<div class="box"><h2>Kennwort</h2><p>${kennwort ? 'Ein Kennwort ist festgelegt.' : 'Noch kein Kennwort – Sie melden sich mit dem Link per Mail an.'}</p>
<form class="an" method="post" action="/partner/konto/kennwort"><input type="text" name="email" value="${sicher(k.email)}" autocomplete="username" hidden>
<label for="kw1">Neues Kennwort (mindestens 10 Zeichen)</label><input id="kw1" name="neu" type="password" autocomplete="new-password" minlength="10" required>
<label for="kw2">Noch einmal</label><input id="kw2" name="neu2" type="password" autocomplete="new-password" minlength="10" required><button type="submit">Kennwort speichern</button></form></div>
<div class="box"><h2>Zweiter Faktor</h2>${k.zweiterFaktor
    ? `<p>Eingerichtet: Bei jeder Anmeldung fragt das Portal nach dem Code aus Ihrer Authenticator-App.</p><form class="an" method="post" action="/partner/konto/zf/aus"><label for="zf-aus">Zum Ausschalten den aktuellen Code</label><input id="zf-aus" name="code" inputmode="numeric" autocomplete="one-time-code" required><button type="submit">Ausschalten</button></form>`
    : '<p>Mit einer Authenticator-App (z. B. Microsoft oder Google Authenticator) – dann reicht ein gestohlenes Kennwort oder eine abgefangene Mail allein nicht.</p><p><a class="knopf" href="/partner/konto/zf">Einrichten …</a></p>'}</div>
<div class="box"><h2>Handy koppeln</h2><p>Diesen QR-Code mit der Kamera des Handys scannen – das Handy ist dann angemeldet (der Code gilt 5 Minuten und einmal).</p><p class="qr"><img src="${qr}" alt="QR-Code zum Koppeln"></p><details><summary>Scannt die Kamera nicht?</summary><p>Diesen Link auf dem Handy öffnen (z. B. per Nachricht an sich selbst): <a class="koppeln" href="${sicher(kl)}">${sicher(kl)}</a></p></details></div>
<div class="box"><h2>Angemeldete Geräte (${geraete.length})</h2><ul>${geraete.map((g) => `<li>${sicher(g.geraet || 'Gerät')} – zuletzt ${sicher(new Date(g.zuletzt).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }))}</li>`).join('')}</ul>
<form class="k" method="post" action="/partner/abmelden/andere"><button type="submit" class="still">Alle anderen Geräte abmelden</button></form></div>`;
}

export function partnerkontoRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nachBefehlen: () => void; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const { db, register } = e;
  // Eine Freigabe mit Konto öffnet sich nur angemeldet – und nur für dieses Konto (alle Seiten und Dateien unter /partner/<Schlüssel>)
  app.addHook('onRequest', async (req, reply) => {
    const m = /^\/partner\/([A-Za-z0-9_-]{24,64})(?:[/?]|$)/.exec(req.url);
    if (!m) return;
    const f = (await db.query('select konto from o_freigabe where schluessel = $1 and not geloescht', [m[1]])).rows[0];
    if (!f?.konto) return;
    const k = await kontoDerSitzung(db, req);
    if (k?.id === String(f.konto)) return;
    if (req.method === 'GET' && req.url.split('?')[0] === `/partner/${m[1]}`) return zurueck(reply, `/partner?weiter=${encodeURIComponent(`/partner/${m[1]}`)}`);
    return antwort(reply, 403, await rahmen(db, 'Bitte anmelden', '<div class="box"><p>Bitte zuerst <a href="/partner">anmelden</a>.</p></div>'));
  });

  app.get('/partner', async (req, reply) => {
    const q = req.query as { m?: string; weiter?: string }, k = await kontoDerSitzung(db, req);
    if (k && q.weiter) return zurueck(reply, weiterOk(q.weiter));
    return antwort(reply, 200, await rahmen(db, 'Partnerportal', meldung(q.m) + (k ? await uebersicht(db, k) : anmeldeseite(weiterOk(q.weiter))), k?.name));
  });

  app.register(async (inner) => {
    inner.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 16 * 1024 }, (_req, body, fertig) => fertig(null, new URLSearchParams(String(body))));
    // Anmeldelink anfordern: immer dieselbe Antwort (verrät nicht, ob es die Adresse gibt), höchstens 3 je Adresse und Viertelstunde
    inner.post('/partner/anmelden/link', async (req, reply) => {
      const b = form(req), email = String(b.get('email') ?? '').trim().slice(0, 200);
      if (zuOft(`ip|${req.ip}`, 10) || zuOft(`link|${email.toLowerCase()}`, 3)) return zurueck(reply, '/partner', 'oft');
      const k = email.includes('@') ? await kontoZu(db, { email }) : null;
      if (k) await linkSenden(db, register, req, k, 'anmelden', e.nachBefehlen);
      return zurueck(reply, '/partner', 'link');
    });
    inner.post('/partner/anmelden/kennwort', async (req, reply) => {
      const b = form(req), email = String(b.get('email') ?? '').trim().slice(0, 200), weiter = weiterOk(b.get('weiter'));
      if (zuOft(`ip|${req.ip}`, 10) || zuOft(`kw|${email.toLowerCase()}`, 5)) return zurueck(reply, '/partner', 'oft');
      const k = await kontoZu(db, { email });
      const kw = k ? (await db.query('select kennwort from kern_partner_kennwort where konto = $1', [k.id])).rows[0]?.kennwort : null;
      // auch ohne Treffer rechnen: die Antwortzeit verrät nichts
      const ok = await passt(String(b.get('kennwort') ?? ''), kw ?? 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + 'A'.repeat(86) + '==');
      if (!k || !kw || !ok) return zurueck(reply, '/partner', 'falsch');
      if (k.zweiterFaktor) { const g = await geheimnisLesen(db, geheimName(k.id)); if (!g || !codeStimmt(g, b.get('code'))) return zurueck(reply, '/partner', 'falsch'); }
      await sitzungAnlegen(db, register, req, reply, k, e.nachBefehlen);
      return zurueck(reply, weiter);
    });
    // nach dem Anmeldelink mit zweitem Faktor: der Code
    inner.post('/partner/anmelden/code', async (req, reply) => {
      const b = form(req), t = String(b.get('t') ?? '');
      if (zuOft(`ip|${req.ip}`, 10)) return zurueck(reply, '/partner', 'oft');
      const l = await einloesen(db, t, 'code'), k = l?.konto ? await kontoZu(db, { id: l.konto }) : null;
      if (!k) return zurueck(reply, '/partner', 'abgelaufen');
      const g = await geheimnisLesen(db, geheimName(k.id));
      if (!g || !codeStimmt(g, b.get('code'))) { const neu = await linkAnlegen(db, 'code', k.id); return antwort(reply, 200, await rahmen(db, 'Code', meldung('code') + codeForm(neu))); }
      await sitzungAnlegen(db, register, req, reply, k, e.nachBefehlen);
      return zurueck(reply, '/partner');
    });
    inner.post('/partner/abmelden', async (req, reply) => {
      const t = req.cookies[COOKIE];
      if (t) await db.query('delete from kern_partner_sitzung where token_hash = $1', [tokenHash(t)]);
      reply.clearCookie(COOKIE, { path: '/partner' });
      return zurueck(reply, '/partner', 'abgemeldet');
    });
    inner.post('/partner/abmelden/andere', async (req, reply) => {
      const k = await kontoDerSitzung(db, req);
      if (!k) return zurueck(reply, '/partner');
      await db.query('delete from kern_partner_sitzung where konto = $1 and token_hash <> $2', [k.id, tokenHash(req.cookies[COOKIE] ?? '')]);
      return zurueck(reply, '/partner/konto', 'alle');
    });
    inner.post('/partner/konto/kennwort', async (req, reply) => {
      const k = await kontoDerSitzung(db, req), b = form(req);
      if (!k) return zurueck(reply, '/partner');
      const neu = String(b.get('neu') ?? '');
      if (neu.length < 10 || neu !== String(b.get('neu2') ?? '')) return zurueck(reply, '/partner/konto', 'kurz');
      await db.query('insert into kern_partner_kennwort (konto, kennwort) values ($1, $2) on conflict (konto) do update set kennwort = excluded.kennwort, geaendert = now()', [k.id, await hash(neu)]);
      return zurueck(reply, '/partner/konto', 'kennwort');
    });
    inner.post('/partner/konto/zf', async (req, reply) => {
      const k = await kontoDerSitzung(db, req), b = form(req);
      if (!k) return zurueck(reply, '/partner');
      const g = await geheimnisLesen(db, geheimName(k.id, true));
      if (!g || !codeStimmt(g, b.get('code'))) return zurueck(reply, '/partner/konto/zf', 'code');
      await geheimnisSetzen(db, geheimName(k.id), g); await geheimnisLoeschen(db, geheimName(k.id, true));
      await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'partner_konto', art: 'aendern', objektId: k.id, werte: { zweiter_faktor: true } }]);
      e.nachBefehlen();
      return zurueck(reply, '/partner/konto', 'zf');
    });
    inner.post('/partner/konto/zf/aus', async (req, reply) => {
      const k = await kontoDerSitzung(db, req), b = form(req);
      if (!k) return zurueck(reply, '/partner');
      const g = await geheimnisLesen(db, geheimName(k.id));
      if (!g || !codeStimmt(g, b.get('code'))) return zurueck(reply, '/partner/konto', 'code');
      await zweiterFaktorAus(k.id);
      return zurueck(reply, '/partner/konto', 'zfaus');
    });
    // QR am Rechner: das angemeldete Handy erlaubt
    inner.post('/partner/q/:t', async (req, reply) => {
      const k = await kontoDerSitzung(db, req), t = (req.params as { t: string }).t;
      if (!k) return zurueck(reply, '/partner');
      const r = await db.query("update kern_partner_link set erlaubt = $2 where token_hash = $1 and zweck = 'qr' and not benutzt and bis > now() and erlaubt is null", [tokenHash(t), k.id]);
      return antwort(reply, 200, await rahmen(db, 'Rechner anmelden', r.rowCount ? meldung('gekoppelt') : meldung('abgelaufen'), k.name));
    });
  });

  const zweiterFaktorAus = async (konto: string) => {
    await geheimnisLoeschen(db, geheimName(konto)); await geheimnisLoeschen(db, geheimName(konto, true));
    await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'partner_konto', art: 'aendern', objektId: konto, werte: { zweiter_faktor: false } }]);
    e.nachBefehlen();
  };
  const codeForm = (t: string) => `<div class="box"><h2>Code aus der App</h2><form class="an" method="post" action="/partner/anmelden/code"><input type="hidden" name="t" value="${sicher(t)}">
<label for="pc">Code (6 Ziffern)</label><input id="pc" name="code" inputmode="numeric" autocomplete="one-time-code" required autofocus><button type="submit">Anmelden</button></form></div>`;

  // Anmeldelink aus der Mail
  app.get('/partner/anmelden/:t', async (req, reply) => {
    const l = await einloesen(db, (req.params as { t: string }).t, ['anmelden', 'zugang']), k = l?.konto ? await kontoZu(db, { id: l.konto }) : null;
    if (!k) return zurueck(reply, '/partner', 'abgelaufen');
    if (k.zweiterFaktor) return antwort(reply, 200, await rahmen(db, 'Code', codeForm(await linkAnlegen(db, 'code', k.id))));
    await sitzungAnlegen(db, register, req, reply, k, e.nachBefehlen);
    return zurueck(reply, '/partner');
  });
  app.get('/partner/konto', async (req, reply) => {
    const k = await kontoDerSitzung(db, req);
    if (!k) return zurueck(reply, '/partner');
    return antwort(reply, 200, await rahmen(db, 'Mein Zugang', meldung((req.query as { m?: string }).m) + await kontoseite(db, k, req), k.name));
  });
  app.get('/partner/konto/zf', async (req, reply) => {
    const k = await kontoDerSitzung(db, req);
    if (!k) return zurueck(reply, '/partner');
    let g = await geheimnisLesen(db, geheimName(k.id, true));
    if (!g) { g = neuesGeheimnis(); await geheimnisSetzen(db, geheimName(k.id, true), g); }
    const qr = await QRCode.toDataURL(otpauth(g, k.email, await bueroName(db)), { margin: 1, width: 220 });
    return antwort(reply, 200, await rahmen(db, 'Zweiter Faktor', `${meldung((req.query as { m?: string }).m)}<p><a href="/partner/konto">← zurück</a></p><div class="box"><h2>Zweiter Faktor einrichten</h2>
<p>1. Den QR-Code mit der Authenticator-App scannen (oder den Schlüssel von Hand eintragen): <code>${sicher(g.replace(/(.{4})/g, '$1 ').trim())}</code></p><p class="qr"><img src="${qr}" alt="QR-Code für die Authenticator-App"></p>
<form class="an" method="post" action="/partner/konto/zf"><label for="zf">2. Den Code aus der App eintragen</label><input id="zf" name="code" inputmode="numeric" autocomplete="one-time-code" required><button type="submit">Einrichten</button></form></div>`, k.name));
  });
  // Handy koppeln (vom angemeldeten Rechner): das Handy öffnet den Link aus dem QR-Code und ist angemeldet
  app.get('/partner/k/:t', async (req, reply) => {
    const l = await einloesen(db, (req.params as { t: string }).t, 'koppeln'), k = l?.konto ? await kontoZu(db, { id: l.konto }) : null;
    if (!k) return zurueck(reply, '/partner', 'abgelaufen');
    await sitzungAnlegen(db, register, req, reply, k, e.nachBefehlen);
    return zurueck(reply, '/partner');
  });
  // Rechner mit dem Handy anmelden: der Rechner zeigt einen QR-Code und wartet (Neuladen alle 3 Sekunden); nur dieser Browser kann ihn einlösen
  app.get('/partner/qr', async (req, reply) => {
    const geheim = randomBytes(24).toString('base64url'), t = await linkAnlegen(db, 'qr', null, geheim);
    reply.setCookie(QR_COOKIE, geheim, { path: '/partner', httpOnly: true, sameSite: 'lax', secure: req.protocol === 'https', maxAge: 600 });
    return zurueck(reply, `/partner/qr/${t}`);
  });
  app.get('/partner/qr/:t', async (req, reply) => {
    const t = (req.params as { t: string }).t;
    if (!SCHLUESSEL.test(t)) return zurueck(reply, '/partner', 'abgelaufen');
    const z = (await db.query("select erlaubt, geheimnis_hash, bis > now() as gilt, benutzt from kern_partner_link where token_hash = $1 and zweck = 'qr'", [tokenHash(t)])).rows[0];
    if (!z || !z.gilt || z.benutzt || z.geheimnis_hash !== tokenHash(req.cookies[QR_COOKIE] ?? '')) return zurueck(reply, '/partner', 'abgelaufen');
    if (z.erlaubt) {
      const l = await einloesen(db, t, 'qr'), k = l?.erlaubt ? await kontoZu(db, { id: l.erlaubt }) : null;
      if (!k) return zurueck(reply, '/partner', 'abgelaufen');
      reply.clearCookie(QR_COOKIE, { path: '/partner' });
      await sitzungAnlegen(db, register, req, reply, k, e.nachBefehlen);
      return zurueck(reply, '/partner', 'gekoppelt');
    }
    const qr = await QRCode.toDataURL(`${adresseVon(req)}/partner/q/${t}`, { margin: 1, width: 220 });
    return antwort(reply.header('refresh', '3'), 200, await rahmen(db, 'Mit dem Handy anmelden', `<div class="box"><h2>Mit dem Handy anmelden</h2><p>Den QR-Code mit dem angemeldeten Handy scannen und dort „Anmelden“ tippen – diese Seite meldet sich dann von selbst an (5 Minuten).</p>
<p class="qr"><img src="${qr}" alt="QR-Code zum Anmelden"></p><p><a href="/partner">Abbrechen</a></p></div>`));
  });
  app.get('/partner/q/:t', async (req, reply) => {
    const k = await kontoDerSitzung(db, req), t = (req.params as { t: string }).t;
    if (!k) return antwort(reply, 200, await rahmen(db, 'Rechner anmelden', '<div class="box"><p>Dieses Handy ist nicht angemeldet – bitte zuerst hier anmelden, dann den QR-Code noch einmal scannen.</p><p><a class="knopf" href="/partner">Anmelden</a></p></div>'));
    return antwort(reply, 200, await rahmen(db, 'Rechner anmelden', `<div class="box"><h2>Rechner anmelden?</h2><p>Der Rechner, der den QR-Code zeigt, wird mit Ihrem Zugang (${sicher(k.email)}) angemeldet. Nur bestätigen, wenn Sie selbst davor sitzen.</p>
<form class="k" method="post" action="/partner/q/${sicher(SCHLUESSEL.test(t) ? t : '')}"><button type="submit">Anmelden</button></form> <a href="/partner">Abbrechen</a></div>`, k.name));
  });

  // ---------- im Bauportal (Verwaltung → Partner:innen) ----------
  app.post('/api/partner/zugang', { preHandler: e.nurAngemeldet }, async (req) => {
    const id = String(((req.body ?? {}) as { konto?: unknown }).konto ?? '');
    if (!istKennung(id)) throw new Ablehnung('Konto fehlt');
    await pruefeSchreiben(req, id);
    const k = await kontoZu(db, { id });
    if (!k) throw new Ablehnung('Das Konto gibt es nicht oder es ist gesperrt');
    await linkSenden(db, register, req, k, 'zugang', e.nachBefehlen);
    return { an: k.email };
  });
  app.post('/api/partner/stand', { preHandler: e.nurAngemeldet }, async (req) => {
    const id = String(((req.body ?? {}) as { konto?: unknown }).konto ?? '');
    if (!istKennung(id)) throw new Ablehnung('Konto fehlt');
    await pruefeLesen(req, id);
    const kennwort = !!(await db.query('select 1 from kern_partner_kennwort where konto = $1', [id])).rowCount;
    const geraete = Number((await db.query('select count(*)::int as n from kern_partner_sitzung where konto = $1 and zuletzt > now() - make_interval(days => $2)', [id, SITZUNG_TAGE])).rows[0].n);
    return { kennwort, geraete };
  });
  app.post('/api/partner/abmelden', { preHandler: e.nurAngemeldet }, async (req) => {
    const id = String(((req.body ?? {}) as { konto?: unknown }).konto ?? '');
    if (!istKennung(id)) throw new Ablehnung('Konto fehlt');
    await pruefeSchreiben(req, id);
    await db.query('delete from kern_partner_sitzung where konto = $1', [id]);
    return { ok: true };
  });
  // Handy verloren: zweiten Faktor zurücksetzen (meldet überall ab; die Partner:in richtet ihn nach dem nächsten Anmeldelink neu ein)
  app.post('/api/partner/zweiter-faktor-aus', { preHandler: e.nurAngemeldet }, async (req) => {
    const id = String(((req.body ?? {}) as { konto?: unknown }).konto ?? '');
    if (!istKennung(id)) throw new Ablehnung('Konto fehlt');
    await pruefeSchreiben(req, id);
    await db.query('delete from kern_partner_sitzung where konto = $1', [id]);
    await zweiterFaktorAus(id);
    return { ok: true };
  });
  const pruefe = async (req: FastifyRequest, id: string, recht: 'lesen' | 'schreiben') => {
    if (!(await darf(db, req.benutzer!, 'partner_konto', recht))) throw new Ablehnung('Dazu fehlt dir das Recht');
    if (!(await db.query('select 1 from o_partner_konto where id = $1 and not geloescht', [id])).rowCount) throw new Ablehnung('Das Konto gibt es nicht');
  };
  const pruefeSchreiben = (req: FastifyRequest, id: string) => pruefe(req, id, 'schreiben');
  const pruefeLesen = (req: FastifyRequest, id: string) => pruefe(req, id, 'lesen');
}
