// Papierkorb (wie bisher eine Seite für alle Apps): was gelöscht ist, mit allem, was im selben Schritt mitging – wiederherstellen
// geht mit einem Klick (Befehl „wiederherstellen“, Rückgängig wie überall). Jede:r sieht, was sie selbst gelöscht hat, die
// Administration alles. Endgültig gelöscht wird nach einer Frist (Entscheidung 04.12.2026: 30 Tage, im Büro einstellbar, 0 = nie):
// dann gehen der Eintrag und seine Befehle im Protokoll – danach lässt er sich nicht mehr wiederherstellen.
// Ein Schritt = gleiche Person und gleicher Zeitpunkt (ein Vorgang läuft in einer Transaktion – die Zeit ist dieselbe).
import { minuteBerlin } from '../kern/datum';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { alsBenutzer, spalte, tabelle, type Db } from './db';
import { kopfVon, type PapierkorbEintrag, type PapierkorbSchritt } from '../kern/papierkorb';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';

/** Frist des Papierkorbs in Tagen (Büro; leer: 30, 0: nie endgültig löschen). */
export async function papierkorbTage(db: Db): Promise<number> {
  const t = (await db.query('select papierkorb_tage from o_buero where id = $1', [BUERO_ID])).rows[0]?.papierkorb_tage as number | null | undefined;
  return t == null ? 30 : Math.max(0, Math.floor(Number(t)));
}

/** Endgültig löschen, was länger als die Frist im Papierkorb liegt: die Zeile und alle ihre Befehle (letzter Befehl „löschen“ vor der Frist). */
export async function papierkorbLeeren(db: Db, register: Modulregister, jetzt = new Date()): Promise<number> {
  const tage = await papierkorbTage(db);
  if (!tage) return 0;
  const grenze = new Date(jetzt.getTime() - tage * 86400000);
  let n = 0;
  for (const m of register.alleModelle) {
    const ids = (await db.query(`select o.id from ${tabelle(m.name)} o where o.geloescht and (select max(b.zeit) from kern_befehl b where b.objekt = $1 and b.objekt_id = o.id) < $2`, [m.name, grenze])).rows.map((r) => r.id as string);
    n += await endgueltigLoeschen(db, m.name, ids);
  }
  return n;
}

/** Endgültig löschen: Zeilen, die gelöscht sind, und alle ihre Befehle im Protokoll – danach nicht mehr wiederherzustellen.
 *  Für die Frist (nachts) und „Papierkorb leeren …“ (Administration, wie bisher). Nicht Gelöschtes bleibt unberührt. */
export async function endgueltigLoeschen(db: Db, objekt: string, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const t = tabelle(objekt), c = await db.connect();
  try {
    await c.query('begin');
    const weg = (await c.query(`delete from ${t} where id = any($1) and geloescht returning id`, [ids])).rows.map((r) => r.id as string);
    if (weg.length) await c.query('delete from kern_befehl where objekt = $1 and objekt_id = any($2)', [objekt, weg]);
    await c.query('commit');
    return weg.length;
  } catch (err) { await c.query('rollback'); throw err; } finally { c.release(); }
}

export function papierkorbRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  // einmal am Tag um 3 Uhr (Berlin) endgültig löschen, was über der Frist liegt
  let zuletzt = '';
  const takt = setInterval(() => {
    const jetzt = minuteBerlin(new Date()), tag = jetzt.slice(0, 10);
    if (jetzt.slice(11, 13) !== '03' || zuletzt === tag) return;
    zuletzt = tag;
    void papierkorbLeeren(e.db, e.register).then((n) => { if (n) console.log(`Papierkorb: ${n} Einträge endgültig gelöscht`); }, (err) => console.error('Papierkorb:', err));
  }, 10 * 60000);
  takt.unref();
  app.addHook('onClose', async () => { clearInterval(takt); });

  // „Papierkorb leeren …“ (wie bisher, nur die Administration): die gezeigten Einträge endgültig – die Oberfläche fragt vorher
  app.post('/api/papierkorb/leeren', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    if (!req.benutzer!.admin) return reply.code(403).send({ fehler: 'Den Papierkorb leeren darf nur die Administration' });
    const b = (req.body ?? {}) as { eintraege?: { objekt?: string; id?: string }[] }, je = new Map<string, string[]>();
    for (const x of b.eintraege ?? []) if (x.objekt && x.id && e.register.modell(x.objekt)) je.set(x.objekt, [...(je.get(x.objekt) ?? []), x.id]);
    let n = 0;
    for (const [objekt, ids] of je) n += await endgueltigLoeschen(e.db, objekt, ids);
    return { geloescht: n };
  });

  app.get('/api/papierkorb', { preHandler: e.nurAngemeldet }, async (req): Promise<{ alle: boolean; tage: number; schritte: PapierkorbSchritt[] }> => {
    const wer = req.benutzer!, alle = !!wer.admin;
    // die jüngsten Schritte, bis 5.000 Einträge zusammen sind – jeder Schritt ganz: Sonst käme ein großes LV beim Wiederherstellen nur zum Teil zurück
    const zeilen = (await e.db.query(`with schritt as (select benutzer_id, zeit, max(seq) as letzter, count(*) as n from kern_befehl where art = 'loeschen'${alle ? '' : ' and benutzer_id = $1'} group by benutzer_id, zeit),
        gezeigt as (select benutzer_id, zeit from (select *, sum(n) over (order by letzter desc) - n as davor from schritt) s where davor < 5000)
      select b.seq, b.zeit, b.benutzer_id, b.benutzer_name, b.objekt, b.objekt_id from kern_befehl b join gezeigt g on g.zeit = b.zeit and g.benutzer_id is not distinct from b.benutzer_id
      where b.art = 'loeschen' order by b.seq desc`, alle ? [] : [wer.id])).rows as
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
    const schritte = new Map<string, Omit<PapierkorbSchritt, 'kopf'>>();
    for (const z of letzte) {
      const i = info.get(`${z.objekt}|${z.objekt_id}`); if (!i) continue;
      const k = `${z.benutzer_id}|${z.zeit.toISOString()}`;
      if (!schritte.has(k)) schritte.set(k, { zeit: z.zeit.toISOString(), wer: z.benutzer_name, eintraege: [] });
      schritte.get(k)!.eintraege.push({ objekt: z.objekt, id: z.objekt_id, ...i });
    }
    const gehoertZu = (objekt: string) => e.register.modell(objekt)!.felder.filter((f) => f.art === 'verweis' && f.ziel && (f.eltern || f.name === e.register.modell(objekt)!.projektFeld)).map((f) => f.ziel!);
    return { alle, tage: await papierkorbTage(e.db), schritte: [...schritte.values()].slice(0, 300).map((s) => ({ ...s, kopf: kopfVon<PapierkorbEintrag>(s.eintraege, gehoertZu) })) };
  });
}
