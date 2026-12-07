// Fortlaufende Nummern für die Adresse im Browser (Entscheidung 07.12.2026, ui/adresse.ts): je Eintrag einmal vergeben, auf Anfrage –
// so steht in der Adresse p-0427 statt einer langen Kennung oder eines Namens. Die Nummer verrät nichts: wer den Eintrag nicht sehen darf,
// sieht ihn auch über die Nummer nicht (die Ansicht fragt wie immer mit den Rechten der Person).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db';
import { Ablehnung } from './protokoll';

const KENNUNG = /^[0-9a-f-]{36}$/, OBJEKT = /^[a-z_]{1,40}$/;

export function nummerRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.post('/api/nummer', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { objekt?: unknown; id?: unknown };
    if (typeof b.objekt !== 'string' || !OBJEKT.test(b.objekt) || typeof b.id !== 'string' || !KENNUNG.test(b.id)) throw new Ablehnung('Unbekannter Eintrag');
    await e.db.query('insert into kern_nummer (objekt, kennung) values ($1, $2) on conflict (kennung) do nothing', [b.objekt, b.id]);
    return { nr: Number((await e.db.query('select nr from kern_nummer where kennung = $1', [b.id])).rows[0].nr) };
  });
  app.get('/api/nummer/:nr', { preHandler: e.nurAngemeldet }, async (req) => {
    const nr = Number((req.params as { nr: string }).nr);
    if (!Number.isSafeInteger(nr) || nr < 1) throw new Ablehnung('Unbekannte Nummer');
    const z = (await e.db.query('select objekt, kennung from kern_nummer where nr = $1', [nr])).rows[0] as { objekt: string; kennung: string } | undefined;
    return z ? { objekt: z.objekt, id: z.kennung } : null;
  });
}
