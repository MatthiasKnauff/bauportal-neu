// Honorar: die Zeiten eines Projekts je Tätigkeit (Leistungsphase) für den Abgleich mit dem Honorar (wie bisher). Die Zeiten selbst
// sieht jede:r nur für sich (Zeiterfassung, eigenFeld) – hier gibt es nur die Summen, und nur für die, die Honorare sehen dürfen.
// Kosten = Stunden × Stundensatz der Person (Arbeitszeitmodell), sonst der des Büros; abgerechnet je Eintrag auf die Einheit aufgerundet.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { HONORAR_EINSTELLUNG_ID } from '../module/honorar/beipackzettel';
import { aufrunden, type Zeitsumme } from '../module/honorar/rechnen';
import { minuten } from '../module/zeiten/rechnen';
import { darf, type Db } from './db';
import { Ablehnung } from './protokoll';

export async function zeitenDesProjekts(db: Db, projekt: string, einheit = 15, satzAuftrag?: number): Promise<{ je: Record<string, Zeitsumme>; personen: { name: string; min: number }[] }> {
  const buero = Number((await db.query('select satz from "o_honorar_einstellung" where id = $1', [HONORAR_EINSTELLUNG_ID])).rows[0]?.satz) || 0;
  const satz = new Map((await db.query('select benutzer, satz from "o_zeit_person" where not geloescht')).rows.map((z) => [String(z.benutzer), Number(z.satz) || 0]));
  const namen = new Map((await db.query('select id, name from "o_benutzer"')).rows.map((z) => [String(z.id), String(z.name ?? '')]));
  const je: Record<string, Zeitsumme> = {}, pers = new Map<string, number>();
  for (const z of (await db.query('select benutzer, von, bis, art from "o_zeit_eintrag" where projekt = $1 and not geloescht', [projekt])).rows) {
    const a = minuten(String(z.von)), b = minuten(String(z.bis)); if (a == null || b == null || b <= a) continue;
    const m = b - a, s = satz.get(String(z.benutzer)) || buero, x = (je[String(z.art || 'sonst')] ??= { min: 0, kosten: 0, abrechnung: 0 });
    x.min += m; x.kosten += (m / 60) * s; x.abrechnung += (aufrunden(m, einheit) / 60) * (satzAuftrag || s);
    const n = namen.get(String(z.benutzer)) ?? '?'; pers.set(n, (pers.get(n) ?? 0) + m);
  }
  for (const x of Object.values(je)) { x.kosten = Math.round(x.kosten * 100) / 100; x.abrechnung = Math.round(x.abrechnung * 100) / 100; }
  return { je, personen: [...pers].map(([name, min]) => ({ name, min })).sort((a, b) => b.min - a.min) };
}

export function honorarRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/honorar/zeiten', { preHandler: e.nurAngemeldet }, async (req) => {
    if (!(await darf(e.db, req.benutzer!, 'honorar_auftrag', 'lesen'))) throw new Ablehnung('Honorare sieht nur die Büroleitung');
    const q = req.query as { projekt?: string; einheit?: string; satz?: string };
    if (!q.projekt) throw new Ablehnung('Projekt fehlt');
    return zeitenDesProjekts(e.db, q.projekt, Math.max(1, Math.min(60, Number(q.einheit) || 15)), Number(q.satz) || undefined);
  });
}
