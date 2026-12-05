// Widgets für den Desktop (Wunsch 05.12.2026): „Zu tun“ und „Meine To-dos“ in der Widget-Leiste von Windows 11 (Bauportal als App aus
// Edge installiert, manifest „widgets“, public/sw.js) und im kleinen Fenster immer im Vordergrund. Dieselbe Rechnung wie „Alles offen“
// (server/offenmelden.ts → module/post/quellen.ts), mit den Rechten der Person; abhaken wie in der Liste (To-do aus einem Vorschlag
// erledigt den Vorschlag mit) – ein Befehl im Protokoll wie überall.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { heuteIso } from '../kern/datum';
import type { Db } from './db';
import { Ablehnung, ALLES_GESEHEN, vorgangAusfuehren } from './protokoll';
import { offenVon } from './offenmelden';
import { naechste, OFFEN_WORT, type OffenPunkt } from '../module/post/offen';
import { erledigen, teilen } from '../module/post/todo';

const tag = (iso: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.` : '');

export function widgetRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const punkte = async (req: FastifyRequest) => offenVon(e.db, e.register, { id: req.benutzer!.id, name: req.benutzer!.name }, { mitBudget: false });
  app.get('/api/widget/:art', { preHandler: e.nurAngemeldet }, async (req) => {
    const art = (req.params as { art: string }).art === 'todos' ? 'todos' : 'zutun', heute = heuteIso();
    const alle = await punkte(req), { todos, vorschlaege } = teilen(alle, []);
    const liste = art === 'todos' ? naechste(todos, heute, 8) : naechste([...todos, ...vorschlaege], heute, 8);
    const zahl = (art === 'todos' ? todos : alle).filter((x) => x.art !== 'warte').length;
    const faellig = (art === 'todos' ? todos : alle).filter((x) => x.art !== 'warte' && x.faellig && x.faellig <= heute).length;
    return { titel: art === 'todos' ? 'Meine To-dos' : 'Zu tun', zahl, faellig, unter: `${faellig ? `${faellig} fällig · ` : ''}${zahl} offen`, url: '/?app=post&ansicht=offen',
      punkte: liste.map((x: OffenPunkt) => ({ key: x.key, titel: x.titel, art: OFFEN_WORT[x.herkunft ?? x.art], datum: tag(x.faellig), rot: !!x.faellig && x.faellig < heute, haken: !!x.haken })) };
  });
  app.post('/api/widget/haken', { preHandler: e.nurAngemeldet }, async (req) => {
    const key = String((req.body as { key?: unknown } | undefined)?.key ?? '');
    const x = (await punkte(req)).find((y) => y.key === key);
    if (!x?.haken) throw new Ablehnung('Diesen Punkt gibt es nicht mehr – im Bauportal nachsehen');
    const h = x.haken;
    const vorlagen = h.objekt === 'aufgabe'
      ? erledigen({ id: h.id, werte: (await e.db.query('select herkunft from o_aufgabe where id = $1', [h.id])).rows[0] ?? {} })
      : [{ objekt: h.objekt, art: 'aendern' as const, objektId: h.id, werte: h.werte ?? { erledigt: true } }];
    await vorgangAusfuehren(e.db, e.register, { id: req.benutzer!.id, name: req.benutzer!.name }, vorlagen.map((v) => ({ ...v, id: randomUUID(), gesehen: ALLES_GESEHEN }) as Befehl));
    e.nachBefehlen();
    return { ok: true };
  });
}
