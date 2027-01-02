// Zugang für Claude über MCP (02.01.2027): Wer darf über den MCP-Server (server/mcp.ts) lesen? Jede Person verbindet Claude selbst mit
// ihrem Konto – Claude meldet sich als Programm an, die Person stimmt auf einer Seite des Bauportals zu, und Claude bekommt einen
// Schlüssel, der eine Stunde gilt und sich erneuern lässt (OAuth 2.1 mit PKCE, so verlangt es Claude für eigene Connectoren).
// Der Zugang gilt nur für den MCP-Server, nie für die Oberfläche: Mit ihm lässt sich nichts ändern. Er steht unter „Angemeldet“
// (server/anmeldung.ts) und endet dort, mit „Überall abmelden“ und mit einem neuen Kennwort. Gespeichert sind nur Prüfsummen.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ADMIN_ROLLE } from '../kern/rechte';
import { SITZUNG_TAGE, tokenHash, type Benutzer } from './anmeldung';
import type { Db } from './db';

export const MCP_PFAD = '/mcp';
const ZUSTIMMEN = '/api/mcp/zustimmen', TOKEN = '/api/mcp/token', PROGRAMM = '/api/mcp/programm';
/** Diese Stellen ruft Claude von seinen Servern aus auf, ohne Sitzung des Bauportals – die Prüfung „Aufruf von fremder Seite“ schützt
 *  Sitzungen und gilt für sie nicht. Die Zustimmung selbst bleibt geschützt. */
export const mcpVonAussen = (url: string): boolean => [MCP_PFAD, TOKEN, PROGRAMM].includes(url.split('?')[0]!);
export const adresseVon = (req: FastifyRequest): string => `${req.protocol}://${req.host}`;
/** Wohin Claude ohne Schlüssel sehen soll (RFC 9728) – steht in der Antwort 401 des MCP-Servers. */
export const wegweiser = (req: FastifyRequest): string => `Bearer resource_metadata="${adresseVon(req)}/.well-known/oauth-protected-resource"`;

const STUNDE = 3600, CODE_SEKUNDEN = 60;
/** Wohin nach der Zustimmung zurückgeleitet werden darf: zu Claude (Web, Desktop, Handy) und zu Claude Code auf dem eigenen Rechner –
 *  sonst nirgends hin. So kann sich kein fremdes Programm eine Zustimmung holen. */
const ZIELE = new Set(['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']);
function zielErlaubt(ziel: unknown): ziel is string {
  if (typeof ziel !== 'string' || ziel.length > 300) return false;
  if (ZIELE.has(ziel)) return true;
  try { const u = new URL(ziel); return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && u.pathname === '/callback' && !u.search && !u.hash && !u.username; } catch { return false; }
}
/** Dasselbe Ziel? Auf dem eigenen Rechner wechselt der Port je Anmeldung (RFC 8252) – er zählt dort nicht. */
function gleichesZiel(a: string, b: string): boolean {
  if (a === b) return true;
  try { const x = new URL(a), y = new URL(b); return x.protocol === 'http:' && y.protocol === 'http:' && x.hostname === y.hostname && ['localhost', '127.0.0.1'].includes(x.hostname) && x.pathname === y.pathname; } catch { return false; }
}
const s256 = (t: string) => createHash('sha256').update(t).digest('base64url');
const schluessel = () => randomBytes(32).toString('base64url');

/** Ist der Zugang für Claude im Büro eingeschaltet (Verwaltung → Büro, Vorgabe: aus)? */
export const mcpAn = async (db: Db): Promise<boolean> => (await db.query('select mcp_zugang from o_buero limit 1')).rows[0]?.mcp_zugang === true;

export interface McpZugang { id: string; wer: Benutzer; salz: string }
/** Wer hinter einem Schlüssel steht – null, wenn er nicht (mehr) gilt oder die Person gesperrt ist. */
export async function zugangVon(db: Db, kopf: string | undefined): Promise<McpZugang | null> {
  const t = /^Bearer\s+(\S+)$/i.exec(kopf ?? '')?.[1];
  if (!t) return null;
  const z = (await db.query(
    `update kern_mcp_zugang z set zuletzt = now() from o_benutzer b
     where z.token_hash = $1 and z.token_bis > now() and b.id = z.benutzer_id and not b.gesperrt and not b.geloescht
     returning z.id as zugang, z.salz, b.id, b.name, b.anmeldename, b.rolle, (b.rolle = '${ADMIN_ROLLE}') as admin`, [tokenHash(t)])).rows[0] as (Benutzer & { zugang: string; salz: string }) | undefined;
  if (!z) return null;
  const { zugang, salz, ...wer } = z;
  return { id: zugang, wer, salz };
}

const esc = (t: string) => t.replace(/[&<>"']/g, (z) => `&#${z.charCodeAt(0)};`);
/** Die Seite der Zustimmung – für sich, ohne die Oberfläche: Sie steht zwischen Claude und dem Bauportal und braucht nichts vom Gerät. */
function seite(titel: string, inhalt: string): string {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(titel)} – Bauportal</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#f4f5f7;color:#1c2430;margin:0;padding:24px}main{max-width:560px;margin:8vh auto;background:#fff;border:1px solid #d9dde3;border-radius:10px;padding:24px 28px}
h1{font-size:20px;margin:0 0 12px}ul{padding-left:20px}li{margin:4px 0}.reihe{display:flex;justify-content:space-between;gap:12px;margin-top:20px}
button,a.knopf{font:inherit;padding:8px 18px;border-radius:6px;border:1px solid #b9c0ca;background:#fff;color:inherit;cursor:pointer;text-decoration:none}button.haupt{background:#1f5fae;border-color:#1f5fae;color:#fff}.still{color:#5b6573;font-size:14px}</style></head>
<body><main><h1>${esc(titel)}</h1>${inhalt}</main></body></html>`;
}

export function mcpZugangRouten(app: FastifyInstance, e: { db: Db }): void {
  const { db } = e;
  // Codes der Zustimmung: eine Minute gültig, einmal einlösbar – im Speicher, ein Neustart verwirft sie nur
  const codes = new Map<string, { benutzer: string; programm: string; name: string; ziel: string; probe: string; bis: number }>();
  const html = (reply: FastifyReply, status: number, titel: string, inhalt: string) =>
    reply.code(status).type('text/html; charset=utf-8').header('cache-control', 'no-store').header('content-security-policy', "frame-ancestors 'none'").send(seite(titel, inhalt));
  const fehler = (reply: FastifyReply, error: string, beschreibung: string, status = 400) => reply.code(status).header('cache-control', 'no-store').send({ error, error_description: beschreibung });

  // ---------- Wegweiser für Claude (RFC 9728, RFC 8414) ----------
  const geschuetzt = async (req: FastifyRequest) => ({ resource: `${adresseVon(req)}${MCP_PFAD}`, authorization_servers: [adresseVon(req)], bearer_methods_supported: ['header'], scopes_supported: ['lesen'] });
  app.get('/.well-known/oauth-protected-resource', geschuetzt);
  app.get(`/.well-known/oauth-protected-resource${MCP_PFAD}`, geschuetzt);
  app.get('/.well-known/oauth-authorization-server', async (req) => {
    const o = adresseVon(req);
    return { issuer: o, authorization_endpoint: o + ZUSTIMMEN, token_endpoint: o + TOKEN, registration_endpoint: o + PROGRAMM, response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['lesen'] };
  });

  // ---------- Claude meldet sich als Programm an (RFC 7591) ----------
  app.post(PROGRAMM, { bodyLimit: 8 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as { redirect_uris?: unknown; client_name?: unknown };
    const ziele = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
    if (!ziele.length || ziele.length > 5 || !ziele.every(zielErlaubt)) return fehler(reply, 'invalid_redirect_uri', 'Zurückgeleitet wird nur zu Claude (claude.ai) oder zu Claude Code auf dem eigenen Rechner');
    // wer sich anmeldet und nie einen Zugang bekommt, bleibt nicht liegen
    await db.query("delete from kern_mcp_programm p where p.erstellt < now() - interval '1 day' and not exists (select 1 from kern_mcp_zugang z where z.programm = p.id)");
    const id = randomUUID(), name = String(b.client_name ?? '').replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 60);
    await db.query('insert into kern_mcp_programm (id, name, ziele) values ($1, $2, $3)', [id, name, JSON.stringify(ziele)]);
    return reply.code(201).header('cache-control', 'no-store').send({ client_id: id, client_name: name, redirect_uris: ziele, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] });
  });
  const programm = async (id: unknown, ziel: unknown): Promise<{ id: string; name: string } | null> => {
    if (typeof id !== 'string' || typeof ziel !== 'string' || !zielErlaubt(ziel)) return null;
    const p = (await db.query('select id, name, ziele from kern_mcp_programm where id = $1', [id])).rows[0] as { id: string; name: string; ziele: string[] } | undefined;
    return p && p.ziele.some((z) => gleichesZiel(z, ziel)) ? p : null;
  };

  // ---------- Die Person stimmt zu ----------
  type Anfrage = { response_type?: string; client_id?: string; redirect_uri?: string; code_challenge?: string; code_challenge_method?: string; state?: string };
  const FELDER = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state'] as const;
  /** Prüft die Anfrage; eine Zeichenkette ist der Grund, warum sie nicht gilt. Zurückgeleitet wird erst, wenn Programm und Ziel stimmen. */
  const pruefe = async (q: Anfrage): Promise<{ id: string; name: string } | string> => {
    const p = await programm(q.client_id, q.redirect_uri);
    if (!p) return 'Diese Anfrage kommt von keinem Programm, das hier angemeldet ist. Bitte die Verbindung in Claude neu anlegen.';
    if (q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(q.code_challenge ?? '')) return 'Die Anfrage ist unvollständig (es fehlt der Nachweis, dass Anfrage und Abholung vom selben Programm kommen).';
    return p;
  };
  const zurueck = (reply: FastifyReply, q: Anfrage, mit: Record<string, string>) => {
    const u = new URL(q.redirect_uri!);
    for (const [k, w] of Object.entries({ ...mit, ...(q.state ? { state: q.state } : {}) })) u.searchParams.set(k, w);
    return reply.code(303).header('cache-control', 'no-store').header('location', u.toString()).send();
  };
  app.get(ZUSTIMMEN, async (req, reply) => {
    const q = req.query as Anfrage, p = await pruefe(q);
    if (typeof p === 'string') return html(reply, 400, 'Verbindung nicht möglich', `<p>${esc(p)}</p>`);
    if (!(await mcpAn(db))) return html(reply, 403, 'Zugang für Claude ist ausgeschaltet', '<p>Im Bauportal ist der Zugang für Claude über MCP nicht eingeschaltet. Einschalten kann ihn die Büroleitung unter Verwaltung → Büro.</p>');
    if (!req.benutzer) return html(reply, 401, 'Bitte zuerst anmelden', `<p>Um Claude mit dem Bauportal zu verbinden, melde dich zuerst im Bauportal an und komm dann hierher zurück.</p>
      <div class="reihe"><a class="knopf" href="/" target="_blank" rel="noopener">Bauportal öffnen</a><a class="knopf" href="${esc(req.url)}">Ich bin angemeldet – weiter</a></div>`);
    if (req.benutzer.als) return html(reply, 403, 'Ansicht als …', `<p>Du siehst das Bauportal gerade als ${esc(req.benutzer.als.titel)}. Bitte die Ansicht beenden und die Verbindung dann noch einmal anlegen.</p>`);
    return html(reply, 200, 'Claude mit dem Bauportal verbinden', `
      <p><strong>${esc(p.name || 'Claude')}</strong> möchte im Bauportal lesen – als <strong>${esc(req.benutzer.name)}</strong>. Zurückgeleitet wird zu <strong>${esc(new URL(q.redirect_uri!).host)}</strong>.</p>
      <ul><li>Claude kann nur lesen, was du selbst sehen darfst – ändern kann Claude nichts.</li>
      <li>Namen, Anschriften, Mailadressen, Telefon- und Kontonummern gehen als Nummern hinaus, nie im Klartext.</li>
      <li>Personal und Arbeitszeiten gehen nie hinaus, ebenso Projekte mit „Keine externe KI“.</li>
      <li>Jede Abfrage steht im Protokoll (Verwaltung → KI).</li></ul>
      <p class="still">Beenden kannst du die Verbindung jederzeit unter Mein Konto → Angemeldet.</p>
      <form method="post" action="${ZUSTIMMEN}">${FELDER.map((f) => `<input type="hidden" name="${f}" value="${esc(String(q[f] ?? ''))}">`).join('')}
      <div class="reihe"><button type="submit" name="wahl" value="nein">Abbrechen</button><button type="submit" name="wahl" value="ja" class="haupt">Erlauben</button></div></form>`);
  });

  app.register(async (inner) => {
    // Formular der Zustimmung und die Abholung des Schlüssels kommen als application/x-www-form-urlencoded (RFC 6749)
    inner.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 8 * 1024 }, (_req, body, fertig) => fertig(null, new URLSearchParams(String(body))));
    const formular = (req: FastifyRequest): Record<string, string> => (req.body instanceof URLSearchParams ? Object.fromEntries(req.body) : ((req.body ?? {}) as Record<string, string>));

    inner.post(ZUSTIMMEN, async (req, reply) => {
      const f = formular(req), q = f as Anfrage, p = await pruefe(q);
      if (typeof p === 'string') return html(reply, 400, 'Verbindung nicht möglich', `<p>${esc(p)}</p>`);
      if (!req.benutzer || req.benutzer.als || !(await mcpAn(db))) return html(reply, 403, 'Verbindung nicht möglich', '<p>Bitte im Bauportal anmelden und die Verbindung in Claude noch einmal anlegen.</p>');
      if (f.wahl !== 'ja') return zurueck(reply, q, { error: 'access_denied' });
      for (const [k, c] of codes) if (c.bis < Date.now()) codes.delete(k);
      const code = schluessel();
      codes.set(tokenHash(code), { benutzer: req.benutzer.id, programm: p.id, name: p.name, ziel: q.redirect_uri!, probe: q.code_challenge!, bis: Date.now() + CODE_SEKUNDEN * 1000 });
      return zurueck(reply, q, { code });
    });

    // ---------- Claude holt den Schlüssel ab und erneuert ihn ----------
    inner.post(TOKEN, async (req, reply) => {
      const f = formular(req);
      const neu = async (wie: { anlegen: { benutzer: string; programm: string; name: string } } | { erneuern: string }) => {
        const token = schluessel(), wieder = schluessel();
        if ('anlegen' in wie) await db.query(`insert into kern_mcp_zugang (id, benutzer_id, programm, programm_name, token_hash, token_bis, neu_hash, salz, adresse) values ($1,$2,$3,$4,$5, now() + make_interval(secs => $6), $7, $8, $9)`,
          [randomUUID(), wie.anlegen.benutzer, wie.anlegen.programm, wie.anlegen.name, tokenHash(token), STUNDE, tokenHash(wieder), schluessel(), req.ip.slice(0, 60)]);
        else await db.query('update kern_mcp_zugang set token_hash = $2, token_bis = now() + make_interval(secs => $3), neu_hash = $4, zuletzt = now() where id = $1', [wie.erneuern, tokenHash(token), STUNDE, tokenHash(wieder)]);
        return reply.header('cache-control', 'no-store').send({ access_token: token, token_type: 'Bearer', expires_in: STUNDE, refresh_token: wieder, scope: 'lesen' });
      };
      if (f.grant_type === 'authorization_code') {
        const k = tokenHash(String(f.code ?? '')), c = codes.get(k);
        codes.delete(k);   // einmal einlösbar – auch ein falscher Versuch verbraucht ihn
        if (!c || c.bis < Date.now() || c.programm !== f.client_id || !gleichesZiel(c.ziel, String(f.redirect_uri ?? '')) || s256(String(f.code_verifier ?? '')) !== c.probe) return fehler(reply, 'invalid_grant', 'Der Code gilt nicht (mehr)');
        if (!(await mcpAn(db))) return fehler(reply, 'invalid_grant', 'Der Zugang für Claude ist ausgeschaltet');
        return neu({ anlegen: c });
      }
      if (f.grant_type === 'refresh_token') {
        // gilt wie eine Anmeldung: 30 Tage seit der letzten Nutzung, und nur, solange die Person nicht gesperrt ist
        const z = (await db.query(`select z.id from kern_mcp_zugang z join o_benutzer b on b.id = z.benutzer_id where z.neu_hash = $1 and z.programm = $2 and z.zuletzt > now() - make_interval(days => $3) and not b.gesperrt and not b.geloescht`,
          [tokenHash(String(f.refresh_token ?? '')), String(f.client_id ?? ''), SITZUNG_TAGE])).rows[0] as { id: string } | undefined;
        if (!z || !(await mcpAn(db))) return fehler(reply, 'invalid_grant', 'Die Verbindung gilt nicht mehr – bitte in Claude neu verbinden');
        return neu({ erneuern: z.id });
      }
      return fehler(reply, 'unsupported_grant_type', 'Nur authorization_code und refresh_token');
    });
  });
}
