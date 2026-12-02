// „Benachrichtigungen abschalten“ ohne Anmeldung (wie bisher bei jeder Benachrichtigung unten, wie bei einem Newsletter):
// jede Benachrichtigungs-Mail trägt einen persönlichen Link und die Kopfzeilen List-Unsubscribe (mit „One-Click“, RFC 8058).
// Der Schlüssel im Link ist eine Signatur über die Kennung der Benutzer:in (signatur.ts) und erlaubt nur genau das:
// abschalten, pausieren (eine Woche, einen Monat) oder wieder anschalten – dieselben Felder wie Mein Konto → Meldungen.
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { SYSTEM, type Db } from './db';
import { ALLES_GESEHEN, befehlAusfuehren } from './protokoll';
import { geprueft, signieren } from './signatur';
import { heuteIso } from '../kern/datum';

const ZWECK = 'mails.abschalten';
const PFAD = '/api/mails/aus/';

/** Der persönliche Link – null, wenn die Adresse des Bauportals nicht bekannt ist (BAUPORTAL_URL). */
export async function abschaltLink(db: Db, benutzer: string): Promise<string | null> {
  const basis = process.env.BAUPORTAL_URL?.replace(/\/$/, '');
  return basis ? `${basis}${PFAD}${await signieren(db, ZWECK, benutzer)}` : null;   // nur die Kennung: der Link bleibt kurz (Pfadteil höchstens 100 Zeichen)
}
/** Fuß und Kopfzeilen einer Benachrichtigung an diese Benutzer:in. */
export async function abschaltTeile(db: Db, benutzer: string): Promise<{ fuss: string; headers: Record<string, string> } | null> {
  const l = await abschaltLink(db, benutzer);
  return l ? { fuss: `\n\n--\nKeine Benachrichtigungen mehr vom Bauportal? Abschalten oder pausieren: ${l}`,
    headers: { 'List-Unsubscribe': `<${l}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : null;
}

const plus = (n: number) => { const d = new Date(`${heuteIso()}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const WAHL: Record<string, { mails: string; mails_bis: string | null; text: string }> = {
  aus: { mails: 'aus', mails_bis: null, text: 'Benachrichtigungen sind abgeschaltet.' },
  woche: { mails: 'aus', mails_bis: '+7', text: 'Benachrichtigungen pausieren bis' },
  monat: { mails: 'aus', mails_bis: '+30', text: 'Benachrichtigungen pausieren bis' },
  an: { mails: '', mails_bis: null, text: 'Benachrichtigungen sind wieder an.' },
};
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const datum = (iso: string) => iso.split('-').reverse().join('.');

function seite(name: string, stand: string, meldung: string): string {
  const knopf = (w: string, t: string, haupt = false) => `<button name="wahl" value="${w}"${haupt ? ' class="haupt"' : ''}>${t}</button>`;
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Benachrichtigungen – Bauportal</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#f8f8f5;color:#1d1d1b;margin:0;display:grid;place-items:center;min-height:100vh}
main{background:#fff;border:1px solid #e3e3dd;border-radius:12px;padding:24px 28px;max-width:460px;margin:16px}h1{font-size:20px;margin:0 0 8px}
p{margin:8px 0;color:#55554f}.stand{color:#1d1d1b;font-weight:600}.ok{background:#eef6ee;border-radius:8px;padding:8px 12px;color:#2e7d32}
form{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}button{font:inherit;padding:8px 14px;border-radius:999px;border:1px solid #d6d6cf;background:#fff;cursor:pointer}
button.haupt{background:#1f4fd8;border-color:#1f4fd8;color:#fff}</style></head><body><main>
<h1>Benachrichtigungen vom Bauportal</h1><p>für ${esc(name)}</p>${meldung ? `<p class="ok">${esc(meldung)}</p>` : ''}<p class="stand">${esc(stand)}</p>
<p>Gemeint sind Erinnerungen und Hinweise, die das Bauportal von sich aus schickt. Was dir jemand ausdrücklich schickt, kommt immer. Genauer einstellen: im Bauportal unter Mein Konto → Meldungen.</p>
<form method="post">${knopf('aus', 'Abschalten', true)}${knopf('woche', 'Eine Woche pausieren')}${knopf('monat', 'Einen Monat pausieren')}${knopf('an', 'Wieder anschalten')}</form>
</main></body></html>`;
}

export function abmeldenRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nachBefehlen: () => void }): void {
  const { db } = e;
  const wer = async (token: string) => {
    const u = await geprueft<string>(db, ZWECK, token);
    const b = typeof u === 'string' && /^[0-9a-f-]{36}$/.test(u) ? (await db.query('select id, name, mails, mails_bis from o_benutzer where id = $1 and not geloescht', [u])).rows[0] : undefined;
    return b as { id: string; name: string; mails: string | null; mails_bis: string | null } | undefined;
  };
  const standText = (b: { mails: string | null; mails_bis: unknown }) => {
    const bis = b.mails_bis ? String(b.mails_bis instanceof Date ? b.mails_bis.toLocaleDateString('sv') : b.mails_bis).slice(0, 10) : '';
    return b.mails !== 'aus' || (bis && bis < heuteIso()) ? 'Zurzeit: Benachrichtigungen per Mail sind an.' : bis ? `Zurzeit: pausiert bis einschließlich ${datum(bis)}.` : 'Zurzeit: Benachrichtigungen per Mail sind aus.';
  };
  app.register(async (inner) => {
    // Formular und „One-Click“ der Mailprogramme kommen als application/x-www-form-urlencoded
    inner.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 1024 }, (_req, body, fertig) => fertig(null, new URLSearchParams(String(body))));
    inner.get(`${PFAD}:schluessel`, async (req, reply) => {
      const b = await wer((req.params as { schluessel: string }).schluessel);
      if (!b) return reply.code(404).type('text/plain; charset=utf-8').send('Dieser Link gilt nicht (mehr).');
      return reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(seite(b.name, standText(b), ''));
    });
    inner.post(`${PFAD}:schluessel`, async (req, reply) => {
      const b = await wer((req.params as { schluessel: string }).schluessel);
      if (!b) return reply.code(404).type('text/plain; charset=utf-8').send('Dieser Link gilt nicht (mehr).');
      const f = req.body instanceof URLSearchParams ? req.body : new URLSearchParams();
      // „List-Unsubscribe=One-Click“ (Mailprogramm) heißt abschalten
      const w = WAHL[f.get('wahl') ?? (f.get('List-Unsubscribe') === 'One-Click' ? 'aus' : '')];
      if (!w) return reply.code(400).type('text/plain; charset=utf-8').send('Unbekannte Wahl.');
      const bis = w.mails_bis ? plus(Number(w.mails_bis.slice(1))) : null;
      await befehlAusfuehren(db, e.register, SYSTEM, { id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'abschalten', objekt: 'benutzer', art: 'aendern', objektId: b.id, werte: { mails: w.mails, mails_bis: bis } });
      e.nachBefehlen();
      const neu = { mails: w.mails, mails_bis: bis };
      return reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(seite(b.name, standText(neu), bis ? `${w.text} ${datum(bis)}.` : w.text));
    });
  });
}
