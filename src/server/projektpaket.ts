// Projektpaket (Entscheidung 07.12.2026): ein einzelnes Projekt aus der Datenbank sichern, endgültig löschen und später wieder einspielen –
// nur Administrator:innen. Das Paket enthält alle Einträge, die zum Projekt gehören (jedes Objekt mit Projektfeld, auch gelöschte), und
// das Protokoll des Projekts. Endgültig gelöscht wird nur, wenn das Paket nach der letzten Änderung am Projekt heruntergeladen wurde.
// Einspielen legt Einträge und Protokoll mit denselben Kennungen wieder an; die Geräte holen das Projekt dann neu. Die Dateien im
// Projektordner bleiben bei alldem, wo sie sind.
import { projektTitel } from '../kern/werttext';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { istKennung } from '../kern/modell';
import { ENTFALLENE_OBJEKTE, tabelle, type Db } from './db';
import { nurAdmin } from './bereich';
import { Ablehnung } from './protokoll';

const FORMAT = 'bauportal-projektpaket';
type Paket = { format: string; version: 1; erstellt: string; projekt: { id: string; nummer: string; name: string }; objekte: Record<string, Record<string, unknown>[]>; befehle: Record<string, unknown>[] };

export function projektpaketRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; rechteVerteilen: () => void }): void {
  const { db, register } = e;
  // was zum Projekt gehört: jedes Objekt mit Projektfeld (das Projekt selbst über „id“)
  const modelle = () => register.alleModelle.filter((m) => m.projektFeld);
  const wo = (m: { projektFeld?: string }) => (m.projektFeld === 'id' ? 'id' : `"${m.projektFeld}"`);
  const merker = (id: string) => `projektpaket:${id}`;
  /** Nur für die Verwaltung: die Kennung des Projekts aus dem Pfad */
  const projektAus = (req: FastifyRequest): string => {
    nurAdmin(req);
    const id = (req.params as { id: string }).id;
    if (!istKennung(id)) throw new Ablehnung('Dieses Projekt gibt es nicht');
    return id;
  };
  const letzteAenderung = async (id: string) => Number((await db.query('select coalesce(max(seq), 0)::bigint as s from kern_befehl where projekt_id = $1 or objekt_id = $1', [id])).rows[0].s);

  app.get('/api/projektpaket/:id', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const id = projektAus(req);
    const p = (await db.query(`select * from ${tabelle('projekt')} where id = $1`, [id])).rows[0] as Record<string, unknown> | undefined;
    if (!p) throw new Ablehnung('Dieses Projekt gibt es nicht');
    const seq = await letzteAenderung(id);
    const objekte: Paket['objekte'] = {};
    for (const m of modelle()) {
      const zeilen = (await db.query(`select * from ${tabelle(m.name)} where ${wo(m)} = $1`, [id])).rows as Record<string, unknown>[];
      if (zeilen.length) objekte[m.name] = zeilen;
    }
    const befehle = (await db.query('select id, zeit, benutzer_id, benutzer_name, objekt, art, objekt_id, werte, ueberschrieben, projekt_id, herkunft, herkunft_felder, fuer_id, beleg from kern_befehl where projekt_id = $1 or objekt_id = $1 order by seq', [id])).rows;
    const paket: Paket = { format: FORMAT, version: 1, erstellt: new Date().toISOString(), projekt: { id, nummer: String(p.nummer ?? ''), name: String(p.name ?? '') }, objekte, befehle };
    await db.query('insert into kern_meta values ($1, $2) on conflict (schluessel) do update set wert = excluded.wert', [merker(id), JSON.stringify({ seq, zeit: paket.erstellt, von: req.benutzer!.name })]);
    const name = `Projekt ${projektTitel(paket.projekt)} ${paket.erstellt.slice(0, 10)}.bauportal`.replace(/[\\/:*?"<>|]+/g, '-');
    return reply.header('content-type', 'application/gzip').header('cache-control', 'no-store')
      .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`).send(gzipSync(JSON.stringify(paket)));
  });

  // Stand: gibt es ein Paket nach der letzten Änderung? (sonst ist „Endgültig löschen“ gesperrt)
  app.get('/api/projektpaket/:id/stand', { preHandler: e.nurAngemeldet }, async (req) => {
    const id = projektAus(req);
    const m = (await db.query('select wert from kern_meta where schluessel = $1', [merker(id)])).rows[0];
    const p = m ? JSON.parse(String(m.wert)) as { seq: number; zeit: string; von: string } : null;
    return { paket: p ? { zeit: p.zeit, von: p.von } : null, aktuell: !!p && p.seq >= await letzteAenderung(id) };
  });

  app.post('/api/projektpaket/:id/loeschen', { preHandler: e.nurAngemeldet }, async (req) => {
    const id = projektAus(req);
    const m = (await db.query('select wert from kern_meta where schluessel = $1', [merker(id)])).rows[0];
    if (!m || (JSON.parse(String(m.wert)) as { seq: number }).seq < await letzteAenderung(id)) throw new Ablehnung('Erst das Projektpaket herunterladen – danach wurde am Projekt noch etwas geändert');
    const c = await db.connect();
    let n = 0;
    try {
      await c.query('begin');
      for (const mo of modelle()) n += (await c.query(`delete from ${tabelle(mo.name)} where ${wo(mo)} = $1`, [id])).rowCount ?? 0;
      await c.query('delete from kern_befehl where projekt_id = $1 or objekt_id = $1', [id]);
      await c.query('delete from kern_meta where schluessel = $1', [merker(id)]);
      await c.query('commit');
    } catch (err) { await c.query('rollback'); throw err; } finally { c.release(); }
    console.log(`Projektpaket: ${req.benutzer!.name} hat das Projekt ${id} endgültig gelöscht (${n} Einträge)`);
    e.rechteVerteilen();   // die Geräte sehen anderes – sie holen ihren Stand neu
    return { eintraege: n };
  });

  app.register(async (inner) => {
    inner.addContentTypeParser('application/gzip', { parseAs: 'buffer', bodyLimit: 300 * 1024 * 1024 }, (_req, body, fertig) => fertig(null, body));
    inner.post('/api/projektpaket/einspielen', { preHandler: e.nurAngemeldet }, async (req) => {
      nurAdmin(req);
      let p: Paket;
      try { p = JSON.parse(gunzipSync(req.body as Buffer).toString('utf8')) as Paket; } catch { throw new Ablehnung('Das ist kein Projektpaket des Bauportals'); }
      if (p.format !== FORMAT || !istKennung(p.projekt?.id)) throw new Ablehnung('Das ist kein Projektpaket des Bauportals');
      if ((await db.query(`select 1 from ${tabelle('projekt')} where id = $1`, [p.projekt.id])).rows.length) throw new Ablehnung('Dieses Projekt ist schon im Bauportal – erst endgültig löschen, dann einspielen');
      const c = await db.connect();
      let n = 0;
      try {
        await c.query('begin');
        await c.query("select set_config('bp.system', 'an', true)");   // Wiederherstellen durch Admin: die Zeilen kommen, wie sie waren (Rechte- und Sperrprüfung aus)
        for (const [name, zeilen] of Object.entries(p.objekte ?? {})) {
          if (ENTFALLENE_OBJEKTE.includes(name)) continue;   // wie bei der Umstellung der Datenbank: Was es nicht mehr gibt, kommt nicht wieder
          const m = register.modell(name);
          if (!m?.projektFeld) throw new Ablehnung(`Im Paket steht etwas, das es hier nicht gibt: ${name}`);
          // nur Spalten, die es (noch) gibt – neue bleiben leer bzw. auf ihrer Vorgabe
          const da = new Set((await c.query('select column_name from information_schema.columns where table_name = $1', [tabelle(name).replace(/"/g, '')])).rows.map((r) => String(r.column_name)));
          for (const z of zeilen) {
            if ((m.projektFeld === 'id' ? z.id : z[m.projektFeld]) !== p.projekt.id) throw new Ablehnung('Das Paket enthält Einträge eines anderen Projekts');
            const sp = Object.keys(z).filter((k) => da.has(k));
            await c.query(`insert into ${tabelle(name)} (${sp.map((k) => `"${k}"`).join(', ')}) values (${sp.map((_, i) => `$${i + 1}`).join(', ')})`, sp.map((k) => (k === '_stand' || (typeof z[k] === 'object' && z[k] !== null && !Array.isArray(z[k])) ? JSON.stringify(z[k]) : z[k])));
            n++;
          }
        }
        // das Protokoll des Projekts – mit neuen Laufnummern, damit die Geräte es als neu bekommen
        for (const b of (p.befehle ?? []).filter((x) => !ENTFALLENE_OBJEKTE.includes(String(x.objekt)))) await c.query(`insert into kern_befehl (id, zeit, benutzer_id, benutzer_name, objekt, art, objekt_id, werte, ueberschrieben, projekt_id, herkunft, herkunft_felder, fuer_id, beleg)
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`, [b.id, b.zeit, b.benutzer_id, b.benutzer_name, b.objekt, b.art, b.objekt_id, b.werte == null ? null : JSON.stringify(b.werte),
          b.ueberschrieben == null ? null : JSON.stringify(b.ueberschrieben), b.projekt_id, b.herkunft, b.herkunft_felder, b.fuer_id, b.beleg ?? null]);
        await c.query('commit');
      } catch (err) { await c.query('rollback'); throw err; } finally { c.release(); }
      console.log(`Projektpaket: ${req.benutzer!.name} hat das Projekt ${p.projekt.id} eingespielt (${n} Einträge)`);
      e.rechteVerteilen();
      return { eintraege: n, projekt: p.projekt };
    });
  });
}
