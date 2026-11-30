// Baudaten → Kataloge einlesen (wie bisher „Import“): GAEB-Datei (X81–X86), sirAdos-Katalogdatei (*.ava, Access – gelesen vom
// Dateidienst) oder ein LV der Ausschreibung werden ein Katalog des Büros. Die Positionen liegen nur am Server (Nachschlag
// „importposition“), der Katalog selbst ist ein Eintrag „importkatalog“ (Befehl). Rechnung in module/kataloge/importieren.ts.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import { KENNUNG, type Werte } from '../kern/modell';
import type { Modulregister } from '../kern/modul';
import { gaebLesen } from '../module/ava/gaeb';
import { lvZeilen } from '../module/ava/lvbaum';
import { ausGaeb, ausLv, katalogEintraege, standAusName, type Rohzeile } from '../module/kataloge/importieren';
import { Dienstfehler, dienst } from './ablage';
import { SYSTEM, alsBenutzer, type Db } from './db';
import { ALLES_GESEHEN, Ablehnung, vorgangAusfuehren } from './protokoll';
import { nachschlagEinspielen } from './updates';
import { allplanZip, standardelemente } from '../module/kataloge/allplan';
import { schichtFamilien } from '../module/kataloge/schichten';
import { alleCodes, vorlageLesen } from '../module/gebaeudemodell/baukasten';

const GRENZE = 200 * 1024 * 1024;

export function baudatenImportRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const darf = (req: FastifyRequest) => alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query("select bp_darf('importkatalog', 'schreiben', null) as d")).rows[0].d as boolean);
  const vorhanden = async (name: string) => (await e.db.query("select id from o_importkatalog where lower(name) = lower($1) and not geloescht", [name])).rows[0]?.id as string | undefined;

  app.post('/api/baudaten/import', { preHandler: e.nurAngemeldet, bodyLimit: Math.ceil(GRENZE * 1.4) }, async (req, reply) => {
    const b = (req.body ?? {}) as { name?: string; art?: 'gaeb' | 'ava' | 'lv'; inhalt?: string; dateiname?: string; lv?: string; lizenz?: string; preisstand?: string };
    if (!(await darf(req))) throw new Ablehnung('Kataloge einlesen darf die Büroleitung');
    const name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name) throw new Ablehnung('Bitte einen Namen für den Katalog angeben');
    const dateiname = String(b.dateiname ?? '').slice(0, 200);
    let zeilen: Rohzeile[], quelle: string, stand = /^\d{4}-\d{2}$/.test(String(b.preisstand ?? '')) ? String(b.preisstand) : '';
    try {
      if (b.art === 'lv') {
        if (!b.lv || !KENNUNG.test(b.lv)) throw new Ablehnung('LV fehlt');
        const pos = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query("select id, to_jsonb(p) - '_stand' as werte from o_lv_position p where lv = $1 and not geloescht and nachtrag is null", [b.lv])).rows as { id: string; werte: Werte }[]);
        if (!pos.length) throw new Ablehnung('Dieses LV hat keine Positionen (oder du darfst es nicht sehen)');
        const w = new Map(pos.map((p) => [p.id, p.werte]));
        zeilen = ausLv(lvZeilen(pos).map((z) => ({ ebene: z.ebene, titel: z.titel, oz: z.oz, werte: w.get(z.id) ?? {} })));
        const lv = (await e.db.query('select nummer, name from o_lv where id = $1', [b.lv])).rows[0] as { nummer?: string; name?: string } | undefined;
        quelle = `LV ${[lv?.nummer, lv?.name].filter(Boolean).join(' ')}`;
        stand ||= new Date().toISOString().slice(0, 7);
      } else {
        const daten = Buffer.from(String(b.inhalt ?? ''), 'base64');
        if (!daten.length || daten.length > GRENZE) throw new Ablehnung('Die Datei fehlt oder ist größer als 200 MB');
        if (b.art === 'ava') {
          const r = (await (await dienst('/katalog/ava', { inhalt: daten.toString('base64'), name: dateiname }, 300000)).json()) as { zeilen: Rohzeile[]; stand: string };
          zeilen = r.zeilen; stand ||= r.stand || standAusName(dateiname);
          quelle = `${/sirados/i.test(dateiname) ? 'sirAdos' : 'Katalogdatei'} ${dateiname}`.trim();
        } else {
          let g;
          try { g = gaebLesen(daten.toString('utf8')); } catch (err) { throw new Ablehnung((err as Error).message); }
          zeilen = ausGaeb(g.posten); stand ||= standAusName(dateiname);
          quelle = `GAEB ${dateiname || `X${g.dp}`}`.trim();
        }
      }
    } catch (err) { if (err instanceof Dienstfehler) return reply.code(err.status).send({ fehler: err.message }); throw err; }
    const eintraege = katalogEintraege(name, zeilen, stand);
    if (!eintraege.length) throw new Ablehnung('Darin stehen keine Positionen');
    // erst der Eintrag (Befehl, prüft die Rechte), dann die Positionen
    const id = (await vorhanden(name)) ?? randomUUID(), neu = !(await vorhanden(name));
    const werte = { name, quelle: quelle.slice(0, 200), anzahl: eintraege.length, eingelesen: new Date().toISOString().slice(0, 10), preisstand: stand || null, ...(b.lizenz ? { lizenz: String(b.lizenz).slice(0, 2000) } : {}) };
    const befehl: Befehl = { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'importkatalog', art: neu ? 'anlegen' : 'aendern', objektId: id, werte } as Befehl;
    await vorgangAusfuehren(e.db, e.register, req.benutzer!, [befehl]);
    await nachschlagEinspielen(e.db, e.register.nachschlag('importposition')!, eintraege, { feld: 'katalog', wert: name });
    e.nachBefehlen();
    return { id, anzahl: eintraege.length, ersetzt: !neu };
  });

  /** Katalog löschen – mit seinen Positionen (nur so, damit keine Positionen ohne Katalog bleiben). */
  app.post('/api/baudaten/import/:id/loeschen', { preHandler: e.nurAngemeldet }, async (req) => {
    const id = (req.params as { id: string }).id;
    if (!KENNUNG.test(id)) throw new Ablehnung('Diesen Katalog gibt es nicht');
    if (!(await darf(req))) throw new Ablehnung('Kataloge löschen darf die Büroleitung');
    const k = (await e.db.query('select name from o_importkatalog where id = $1 and not geloescht', [id])).rows[0] as { name: string } | undefined;
    if (!k) throw new Ablehnung('Diesen Katalog gibt es nicht');
    await e.db.query("delete from kern_nachschlag where name = 'importposition' and werte->>'katalog' = $1", [k.name]);
    await vorgangAusfuehren(e.db, e.register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'importkatalog', art: 'loeschen', objektId: id } as Befehl]);
    e.nachBefehlen();
    return { ok: true };
  });
}

/** Allplan-Kundenkataloge aus dem Bauteil-Baukasten (module/kataloge/allplan.ts) – zum Herunterladen. */
export function allplanRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/baudaten/allplan.zip', { preHandler: e.nurAngemeldet }, async (_req, reply) => {
    const vorlagen = (await e.db.query("select werte from kern_nachschlag where name = 'bauteilvorlage' order by reihe")).rows.map((r: { werte: Werte }) => r.werte);
    if (!vorlagen.length) throw new Ablehnung('Der Bauteil-Baukasten fehlt noch – Verwaltung → Updates → „Bauteil-Baukasten“ einspielen');
    const codes = [...new Set(vorlagen.flatMap((v) => alleCodes(vorlageLesen(v.aufbau))))];
    const pos = Object.fromEntries((await e.db.query("select werte from kern_nachschlag where name = 'position' and werte->>'code' = any($1::text[])", [codes])).rows.map((r: { werte: Werte }) => [String(r.werte.code), r.werte]));
    if (!Object.keys(pos).length) throw new Ablehnung('Die Positionsdatenbank fehlt noch – Verwaltung → Updates → „Positionsdatenbank“ einspielen');
    const kgNamen = Object.fromEntries(vorlagen.map((v) => [String(v.kg), String(v.gruppe ?? '').replace(/^\d+\s*/, '')]));
    const { zip } = allplanZip(standardelemente(vorlagen, pos), pos, kgNamen, schichtFamilien(vorlagen, pos));
    return reply.header('content-type', 'application/zip').header('content-disposition', 'attachment; filename="allplan-bauteilkatalog.zip"').header('cache-control', 'private, no-store').send(Buffer.from(zip));
  });
}
