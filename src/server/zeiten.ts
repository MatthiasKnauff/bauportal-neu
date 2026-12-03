// Zeiten auf dem Server: das eigene Arbeitszeitmodell (zeit_person liest sonst nur die Büroleitung – Soll und Urlaub anderer gehen
// niemanden etwas an) und das Bundesland des Büros für die Feiertage.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import type { Db } from './db';

export function zeitenRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/zeiten/ich', { preHandler: e.nurAngemeldet }, async (req) => {
    const p = (await e.db.query('select soll_woche, tage, arbeitszeit, urlaub, uebertrag, saldo_start, ab, aus from "o_zeit_person" where benutzer = $1 and not geloescht limit 1', [req.benutzer!.id])).rows[0] ?? null;
    const land = (await e.db.query('select bundesland from "o_buero" where id = $1', [BUERO_ID])).rows[0]?.bundesland ?? 'NW';
    return { person: p, land: land || 'NW' };
  });
}
