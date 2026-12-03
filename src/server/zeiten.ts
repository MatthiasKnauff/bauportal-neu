// Zeiten auf dem Server: das eigene Arbeitszeitmodell (zeit_person liest sonst nur die Büroleitung – Soll und Urlaub anderer gehen
// niemanden etwas an), das Bundesland des Büros für die Feiertage und der „Puls“ (wie bisher): jede aktive Minute App, Ansicht, Projekt –
// gelesen nur von der Person selbst, für ihre Vorschläge; nach 60 Tagen gelöscht.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import type { Db } from './db';

export function zeitenRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/zeiten/ich', { preHandler: e.nurAngemeldet }, async (req) => {
    const p = (await e.db.query('select soll_woche, tage, arbeitszeit, urlaub, uebertrag, saldo_start, ab, aus from "o_zeit_person" where benutzer = $1 and not geloescht limit 1', [req.benutzer!.id])).rows[0] ?? null;
    const land = (await e.db.query('select bundesland from "o_buero" where id = $1', [BUERO_ID])).rows[0]?.bundesland ?? 'NW';
    return { person: p, land: land || 'NW' };
  });
  app.post('/api/zeiten/puls', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { app?: string; ansicht?: string; projekt?: string };
    const ts = minuteBerlin(new Date());
    await e.db.query(`insert into kern_zeitpuls (benutzer, ts, app, ansicht, projekt) values ($1, $2, $3, $4, $5)
      on conflict (benutzer, ts) do update set app = excluded.app, ansicht = excluded.ansicht, projekt = excluded.projekt`,
    [req.benutzer!.id, ts, String(b.app ?? '').slice(0, 40), String(b.ansicht ?? '').slice(0, 40), /^[0-9a-f-]{36}$/.test(String(b.projekt ?? '')) ? String(b.projekt) : '']);
    if (ts.endsWith('03:00') || Math.random() < 0.002) await e.db.query('delete from kern_zeitpuls where ts < $1', [minuteBerlin(new Date(Date.now() - 60 * 864e5)).slice(0, 10)]);
    return { ok: true };
  });
  app.get('/api/zeiten/puls', { preHandler: e.nurAngemeldet }, async (req) => {
    const tag = String((req.query as { tag?: string }).tag ?? '');
    if (!/^\d{4}-\d\d-\d\d$/.test(tag)) return { pulse: [], jetzt: minuteBerlin(new Date()) };
    const r = await e.db.query('select ts, app, ansicht, projekt from kern_zeitpuls where benutzer = $1 and ts like $2 order by ts', [req.benutzer!.id, `${tag} %`]);
    return { pulse: r.rows.map((x: { ts: string; app: string; ansicht: string; projekt: string }) => ({ m: Number(x.ts.slice(11, 13)) * 60 + Number(x.ts.slice(14, 16)), app: x.app, ansicht: x.ansicht, projekt: x.projekt })), jetzt: minuteBerlin(new Date()) };
  });
}

/** Minute in Berliner Zeit „JJJJ-MM-TT HH:MM“ (die Zeiten des Büros sind Ortszeit). */
export function minuteBerlin(d: Date): string {
  const t = Object.fromEntries(new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${t.year}-${t.month}-${t.day} ${t.hour}:${t.minute}`;
}
