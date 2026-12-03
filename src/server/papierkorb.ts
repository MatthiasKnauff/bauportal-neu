// Papierkorb (wie bisher eine Seite für alle Apps): was gelöscht ist, mit allem, was im selben Schritt mitging – wiederherstellen
// geht mit einem Klick (Befehl „wiederherstellen“, Rückgängig wie überall). Jede:r sieht, was sie selbst gelöscht hat, die
// Administration alles. Endgültig gelöscht wird nichts: das Protokoll hält jeden Stand (Entscheidung offen, s. ToDo).
// Ein Schritt = gleiche Person und gleicher Zeitpunkt (ein Vorgang läuft in einer Transaktion – die Zeit ist dieselbe).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { alsBenutzer, spalte, tabelle, type Db } from './db';
import type { PapierkorbSchritt } from '../kern/papierkorb';


export function papierkorbRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/papierkorb', { preHandler: e.nurAngemeldet }, async (req): Promise<{ alle: boolean; schritte: PapierkorbSchritt[] }> => {
    const wer = req.benutzer!, alle = !!wer.admin;
    const zeilen = (await e.db.query(`select seq, zeit, benutzer_id, benutzer_name, objekt, objekt_id from kern_befehl where art = 'loeschen'${alle ? '' : ' and benutzer_id = $1'} order by seq desc limit 5000`, alle ? [] : [wer.id])).rows as
      { seq: string; zeit: Date; benutzer_id: string; benutzer_name: string; objekt: string; objekt_id: string }[];
    // je Eintrag nur das letzte Löschen; ob er noch gelöscht ist und wie er heißt, liest die Datenbank als die Person (Rechte)
    const gesehen = new Set<string>(), letzte = zeilen.filter((z) => { const k = `${z.objekt}|${z.objekt_id}`; if (gesehen.has(k)) return false; gesehen.add(k); return !!e.register.modell(z.objekt); });
    const je = new Map<string, string[]>();
    for (const z of letzte) je.set(z.objekt, [...(je.get(z.objekt) ?? []), z.objekt_id]);
    const info = new Map<string, { name: string; projekt: string | null }>();
    await alsBenutzer(e.db, wer, async (c) => {
      for (const [objekt, ids] of je) {
        const m = e.register.modell(objekt)!, pf = m.projektFeld && m.projektFeld !== 'id' ? m.projektFeld : null;
        const r = (await c.query(`select id, ${spalte(m.anzeigeFeld)} as name${pf ? `, ${spalte(pf)} as projekt` : ''} from ${tabelle(m.name)} where id = any($1) and geloescht`, [ids])).rows;
        for (const x of r) info.set(`${objekt}|${x.id}`, { name: String(x.name ?? ''), projekt: pf ? (x.projekt as string | null) : null });
      }
    });
    const schritte = new Map<string, PapierkorbSchritt>();
    for (const z of letzte) {
      const i = info.get(`${z.objekt}|${z.objekt_id}`); if (!i) continue;
      const k = `${z.benutzer_id}|${z.zeit.toISOString()}`;
      if (!schritte.has(k)) schritte.set(k, { zeit: z.zeit.toISOString(), wer: z.benutzer_name, eintraege: [] });
      schritte.get(k)!.eintraege.push({ objekt: z.objekt, id: z.objekt_id, ...i });
    }
    // im Schritt zuerst, was zuerst gelöscht wurde (meist das Ganze, dann was daran hing)
    return { alle, schritte: [...schritte.values()].slice(0, 300).map((s) => ({ ...s, eintraege: s.eintraege.reverse() })) };
  });
}
