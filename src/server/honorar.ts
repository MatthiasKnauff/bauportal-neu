// Honorar: die Zeiten eines Projekts je Tätigkeit (Leistungsphase) für den Abgleich mit dem Honorar (wie bisher). Die Zeiten selbst
// sieht jede:r nur für sich (Zeiterfassung, eigenFeld) – hier gibt es nur die Summen, und nur für die, die Honorare sehen dürfen.
// Kosten = Stunden × Stundensatz der Person (Arbeitszeitmodell), sonst der des Büros; abgerechnet je Eintrag auf die Einheit aufgerundet.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { HONORAR_EINSTELLUNG_ID } from '../module/honorar/beipackzettel';
import { aufrunden, type Zeitsumme } from '../module/honorar/rechnen';
import { minuten } from '../module/zeiten/rechnen';
import { darf, type Db } from './db';
import { Ablehnung } from './protokoll';
import { rund2 } from '../kern/werttext';

/** Zeiten je Projekt und Tätigkeit (ein Projekt oder alle) – Minuten, Kosten nach Stundensatz der Person bzw. des Büros, abgerechnet je
 *  Eintrag auf die Einheit aufgerundet; dazu die Minuten je Person. Für den Abgleich im Honorar und die Auswertung in Zeiten. */
export async function zeitenSummen(db: Db, projekt: string | null, einheit = 15, satzAuftrag?: number): Promise<Map<string, { je: Record<string, Zeitsumme>; personen: { name: string; min: number }[]; ohneSatz: number }>> {
  const buero = Number((await db.query('select satz from "o_honorar_einstellung" where id = $1', [HONORAR_EINSTELLUNG_ID])).rows[0]?.satz) || 0;
  const satz = new Map((await db.query('select benutzer, satz from "o_zeit_person" where not geloescht')).rows.map((z) => [String(z.benutzer), Number(z.satz) || 0]));
  const namen = new Map((await db.query('select id, name from "o_benutzer"')).rows.map((z) => [String(z.id), String(z.name ?? '')]));
  const aus = new Map<string, { je: Record<string, Zeitsumme>; pers: Map<string, number>; ohneSatz: number }>();
  const zeilen = (await db.query(`select projekt, benutzer, von, bis, art from "o_zeit_eintrag" where projekt is not null and not geloescht${projekt ? ' and projekt = $1' : ''}`, projekt ? [projekt] : [])).rows;
  for (const z of zeilen) {
    const a = minuten(String(z.von)), b = minuten(String(z.bis)); if (a == null || b == null || b <= a) continue;
    const p = aus.get(String(z.projekt)) ?? aus.set(String(z.projekt), { je: {}, pers: new Map(), ohneSatz: 0 }).get(String(z.projekt))!;
    const m = b - a, s = satz.get(String(z.benutzer)) || buero, x = (p.je[String(z.art || 'sonst')] ??= { min: 0, kosten: 0, abrechnung: 0 });
    x.min += m; x.kosten += (m / 60) * s; x.abrechnung += (aufrunden(m, einheit) / 60) * (satzAuftrag || s); if (!s) p.ohneSatz += m;
    const n = namen.get(String(z.benutzer)) ?? '?'; p.pers.set(n, (p.pers.get(n) ?? 0) + m);
  }
  return new Map([...aus].map(([k, p]) => {
    for (const x of Object.values(p.je)) { x.kosten = rund2(x.kosten); x.abrechnung = rund2(x.abrechnung); }
    return [k, { je: p.je, personen: [...p.pers].map(([name, min]) => ({ name, min })).sort((x, y) => y.min - x.min), ohneSatz: p.ohneSatz }];
  }));
}
export const zeitenDesProjekts = async (db: Db, projekt: string, einheit = 15, satzAuftrag?: number) =>
  (await zeitenSummen(db, projekt, einheit, satzAuftrag)).get(projekt) ?? { je: {}, personen: [], ohneSatz: 0 };

export function honorarRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/honorar/zeiten', { preHandler: e.nurAngemeldet }, async (req) => {
    if (!(await darf(e.db, req.benutzer!, 'honorar_auftrag', 'lesen'))) throw new Ablehnung('Honorare sieht nur die Büroleitung');
    const q = req.query as { projekt?: string; einheit?: string; satz?: string };
    if (!q.projekt) throw new Ablehnung('Projekt fehlt');
    return zeitenDesProjekts(e.db, q.projekt, Math.max(1, Math.min(60, Number(q.einheit) || 15)), Number(q.satz) || undefined);
  });
}
