// Nachschlagen in großen Katalogen (Positionsdatenbank …): Suche und Blättern direkt am Server, seitenweise –
// die Einträge kommen nie als Ganzes in den lokalen Stand der Geräte. Nur lesen; eingespielt wird über die Updates.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister, Nachschlag } from '../kern/modul';
import type { Werte } from '../kern/modell';
import type { Db, Absender } from './db';
import { Ablehnung } from './protokoll';
import { darf, spalte, tabelle } from './db';
import { bedingungLesen, filterSql } from './nachschlagfilter';

const SEITE = 200, EXPORT = 60000;

/** Suchbegriff → Bedingung: Nummern (nur Ziffern und Punkte) als Anfang der Nummer, sonst Volltext mit Wortanfängen. */
export function suchbedingung(text: string): { art: 'code' | 'text'; wert: string } | null {
  const t = text.trim();
  if (!t) return null;
  if (/^[\d.]+$/.test(t)) return { art: 'code', wert: t };
  const woerter = t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0).slice(0, 8);
  return woerter.length ? { art: 'text', wert: woerter.map((w) => `${w}:*`).join(' & ') } : null;
}

export function nachschlagRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const nachschlag = (name: string) => { const n = e.register.nachschlag(name); if (!n) throw new Ablehnung('Diesen Katalog gibt es nicht'); return n; };

  /** Woher die Einträge kommen: ein Katalog oder ein Verbund (mehrere Kataloge, dazu ein Objekt wie die eigenen Positionen) – als Abfrage
   *  mit denselben Spalten (q: Reihenfolge der Kataloge, id: eindeutig über alle). */
  const quelle = async (n: Nachschlag, wer: Absender, werte: unknown[]): Promise<string> => {
    if (!n.verbund) { werte.push(n.name); return `(select 0 as q, schluessel as id, reihe, pfad, werte, such from kern_nachschlag where name = $${werte.length}) k`; }
    werte.push(n.verbund.kataloge); const k = werte.length;
    werte.push(n.verbund.namen ?? {}); const nm = werte.length;   // erste Ebene umbenannt (z. B. „Positionen“ → „Positionsdatenbank“)
    const erste = `coalesce($${nm}::jsonb->>pfad[1], pfad[1])`;
    let sql = `select array_position($${k}::text[], name) as q, name || ':' || schluessel as id, reihe, array[${erste}] || pfad[2:] as pfad, werte || jsonb_build_object('katalog', ${erste}) as werte, such from kern_nachschlag where name = any($${k}::text[])`;
    const o = n.verbund.objekt, m = o ? e.register.modell(o.name) : undefined;
    if (o && m && await darf(e.db, wer, o.name, 'lesen')) {   // eigene Positionen: gelesen wird, was die Person lesen darf
      const felder = m.felder.filter((f) => n.felder.some((x) => x.name === f.name));
      const json = `jsonb_build_object(${felder.map((f) => `'${f.name}', ${spalte(f.name)}`).join(', ')}, 'katalog', '${o.titel.replace(/'/g, "''")}')`;
      werte.push(o.titel);
      sql += ` union all select ${n.verbund.kataloge.length + 1}, '${o.name}:' || id, 0, array_remove(array[$${werte.length}::text, coalesce(${spalte(o.bereich)}::text, '')], ''), ${json},
        to_tsvector('german', concat_ws(' ', ${n.suche.filter((f) => felder.some((x) => x.name === f)).map(spalte).join(', ')})) from ${tabelle(o.name)} where not geloescht`;
    }
    return `(${sql}) k`;
  };
  /** Bedingung aus Suche, Ast links, Filter (wie in jeder Liste) und bestimmten Nummern. */
  const bedingung = (n: Nachschlag, q: { suche?: string; pfad?: string; codes?: string; bed?: string }, werte: unknown[]) => {
    let pfad: string[] = [], codes: string[] = [];
    try { pfad = q.pfad ? (JSON.parse(q.pfad) as unknown[]).map(String).slice(0, n.gliederung.length) : []; } catch { throw new Ablehnung('Die Gliederung ist nicht lesbar'); }
    // bestimmte Einträge nach Nummer (z. B. die Positionen eines Aufbaus aus dem Baukasten)
    try { codes = q.codes ? (JSON.parse(q.codes) as unknown[]).map(String).slice(0, SEITE) : []; } catch { throw new Ablehnung('Die Nummern sind nicht lesbar'); }
    const such = suchbedingung(String(q.suche ?? ''));
    let wo = 'true';
    if (pfad.length) { werte.push(pfad); wo += ` and pfad[1:${pfad.length}] = $${werte.length}::text[]`; }
    if (codes.length) { werte.push(codes); wo += ` and werte->>'code' = any($${werte.length}::text[])`; }
    if (such?.art === 'code') { werte.push(`${such.wert}%`); wo += ` and werte->>'code' like $${werte.length}`; }
    if (such?.art === 'text') { werte.push(such.wert); wo += ` and such @@ to_tsquery('german', $${werte.length})`; }
    const b = bedingungLesen(q.bed), f = b ? filterSql(b, new Set(n.felder.map((x) => x.name)), werte) : '';
    if (f) wo += ` and ${f}`;
    return wo;
  };
  const abfrage = async (req: FastifyRequest) => {
    const n = nachschlag((req.params as { name: string }).name), werte: unknown[] = [];
    const von = await quelle(n, req.benutzer!, werte);
    return { n, von, wo: bedingung(n, req.query as Record<string, string>, werte), werte };
  };

  app.get('/api/nachschlagen/:name', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { von?: string; anzahl?: string };
    const von = Math.max(0, Number(q.von) || 0), anzahl = Math.min(SEITE, Math.max(1, Number(q.anzahl) || SEITE));
    const a = await abfrage(req);
    const [zeilen, gesamt] = await Promise.all([
      e.db.query(`select id, werte from ${a.von} where ${a.wo} order by q, reihe limit ${anzahl} offset ${von}`, a.werte),
      e.db.query(`select count(*)::int as n from ${a.von} where ${a.wo}`, a.werte),
    ]);
    return { gesamt: gesamt.rows[0].n as number, zeilen: zeilen.rows.map((r: { id: string; werte: Werte }) => ({ id: r.id, werte: r.werte })) };
  });

  // Alles, was Suche, Filter und Ast gerade zeigen (wie bisher der Export der Baudaten) – höchstens EXPORT Einträge
  app.get('/api/nachschlagen/:name/alle', { preHandler: e.nurAngemeldet }, async (req) => {
    const a = await abfrage(req);
    const r = await e.db.query(`select werte from ${a.von} where ${a.wo} order by q, reihe limit ${EXPORT + 1}`, a.werte);
    return { abgeschnitten: r.rows.length > EXPORT, zeilen: r.rows.slice(0, EXPORT).map((x: { werte: Werte }) => x.werte) };
  });

  // Gliederung mit Anzahl je Ast – für den Baum links (im Verbund: die Kataloge zuoberst, in ihrer Reihenfolge)
  app.get('/api/nachschlagen/:name/gliederung', { preHandler: e.nurAngemeldet }, async (req) => {
    const n = nachschlag((req.params as { name: string }).name), werte: unknown[] = [];
    const von = await quelle(n, req.benutzer!, werte);
    const r = await e.db.query(`select pfad, count(*)::int as n, min(q) as q, min(reihe) as r from ${von} group by pfad order by q, r`, werte);
    return { aeste: r.rows.map((x: { pfad: string[]; n: number }) => ({ pfad: x.pfad, anzahl: x.n })) };
  });
}
