// Personal: Steuer-ID, Sozialversicherungsnummer und IBAN (wie bisher, Entscheidung 03.12.2026) – verschlüsselt im Geheimnisspeicher
// (derselbe Baustein wie das Kennwort des Dateiservers), nie in einem Eintrag, nie im Protokoll der Befehle. Angezeigt verdeckt; Aufdecken
// und Ändern stehen im Einsichtsprotokoll (wer, wen, welches Feld, wann – nie der Wert). Dürfen: wer Personal schreiben darf.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { GEHEIM } from '../module/personal/beipackzettel';
import { geheimnisLesen, geheimnisSetzen } from './ablage';
import { darf, type Db } from './db';
import { Ablehnung, regelAnmelden } from './protokoll';
import { randomUUID } from 'node:crypto';

const name = (uid: string, feld: string) => `personal:${uid}:${feld}`;
/** verdeckt: nur die letzten vier Zeichen */
export const verdeckt = (w: string) => { const k = w.replace(/\s+/g, ''); return k ? `${'•'.repeat(Math.max(0, Math.min(8, k.length - 4)))}${k.slice(-4)}` : ''; };

export function personalRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const pruefen = async (req: FastifyRequest, uid: unknown) => {
    if (!(await darf(e.db, req.benutzer!, 'personal_person', 'schreiben'))) throw new Ablehnung('Diese Angaben sieht nur, wer Personal pflegt');
    const u = String(uid ?? '');
    if (!(await e.db.query('select 1 from "o_benutzer" where id = $1', [u])).rowCount) throw new Ablehnung('Person nicht gefunden');
    return u;
  };
  const protokoll = (wer: string, wen: string, feld: string, was: string) =>
    e.db.query('insert into kern_personal_einsicht (wer, wen, feld, was) values ($1, $2, $3, $4)', [wer, wen, feld, was]);
  // verdeckt, oder mit zeigen=1 im Klartext (steht im Protokoll)
  app.get('/api/personal/geheim', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { benutzer?: string; zeigen?: string }, uid = await pruefen(req, q.benutzer), zeigen = q.zeigen === '1';
    const werte: Record<string, string> = {};
    for (const [f] of GEHEIM) { const w = (await geheimnisLesen(e.db, name(uid, f))) ?? ''; werte[f] = zeigen ? w : verdeckt(w); }
    if (zeigen) await protokoll(req.benutzer!.id, uid, GEHEIM.map(([f]) => f).join(','), 'aufgedeckt');
    return { werte, gezeigt: zeigen };
  });
  app.post('/api/personal/geheim', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { benutzer?: string; feld?: string; wert?: string }, uid = await pruefen(req, b.benutzer);
    if (!GEHEIM.some(([f]) => f === b.feld)) throw new Ablehnung('Unbekanntes Feld');
    const w = String(b.wert ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    await geheimnisSetzen(e.db, name(uid, b.feld!), w);
    await protokoll(req.benutzer!.id, uid, b.feld!, 'geändert');
    return { wert: verdeckt(w) };
  });
  app.get('/api/personal/einsicht', { preHandler: e.nurAngemeldet }, async (req) => {
    const uid = await pruefen(req, (req.query as { benutzer?: string }).benutzer);
    const r = await e.db.query(`select p.zeit, b.name, p.feld, p.was from kern_personal_einsicht p left join "o_benutzer" b on b.id = p.wer where p.wen = $1 order by p.zeit desc limit 30`, [uid]);
    return { eintraege: r.rows };
  });
}

/** Ein Mensch = ein Benutzerkonto (wie bisher, Entscheidung 05.12.2026): wer angelegt wird oder wieder zum Personal gehört, bekommt
 *  im selben Schritt seinen Eintrag unter Personal (Vertrag, Akte) – Rückgängig nimmt beides zurück. Ausgenommen: „gehört nicht zum Personal“. */
export function personalRegelAnmelden(): void {
  regelAnmelden('benutzer', 'personal', {
    async nach(c, b, vorher, werte) {
      const e = { ...(vorher ?? {}), ...(werte ?? {}) };
      if (b.art === 'loeschen' || e.kein_personal === true) return [];
      if (b.art === 'aendern' && !(werte && 'kein_personal' in werte)) return [];
      if ((await c.query('select 1 from "o_personal_person" where benutzer = $1 and not geloescht', [b.objektId])).rowCount) return [];
      return [{ id: randomUUID(), objekt: 'personal_person', art: 'anlegen', objektId: randomUUID(), gesehen: b.gesehen, werte: { benutzer: b.objektId } }];
    },
  });
}
