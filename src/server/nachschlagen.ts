// Nachschlagen in großen Katalogen (Positionsdatenbank …): Suche und Blättern direkt am Server, seitenweise –
// die Einträge kommen nie als Ganzes in den lokalen Stand der Geräte. Nur lesen; eingespielt wird über die Updates.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import type { Werte } from '../kern/modell';
import type { Db } from './db';
import { Ablehnung } from './protokoll';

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

  /** Bedingung aus Suche, Ast links und bestimmten Nummern. */
  const bedingung = (n: { name: string; gliederung: string[] }, q: { suche?: string; pfad?: string; codes?: string }) => {
    let pfad: string[] = [], codes: string[] = [];
    try { pfad = q.pfad ? (JSON.parse(q.pfad) as unknown[]).map(String).slice(0, n.gliederung.length) : []; } catch { throw new Ablehnung('Die Gliederung ist nicht lesbar'); }
    // bestimmte Einträge nach Nummer (z. B. die Positionen eines Aufbaus aus dem Baukasten)
    try { codes = q.codes ? (JSON.parse(q.codes) as unknown[]).map(String).slice(0, SEITE) : []; } catch { throw new Ablehnung('Die Nummern sind nicht lesbar'); }
    const such = suchbedingung(String(q.suche ?? ''));
    const werte: unknown[] = [n.name];
    let wo = 'name = $1';
    if (pfad.length) { werte.push(pfad); wo += ` and pfad[1:${pfad.length}] = $${werte.length}::text[]`; }
    if (codes.length) { werte.push(codes); wo += ` and werte->>'code' = any($${werte.length}::text[])`; }
    if (such?.art === 'code') { werte.push(`${such.wert}%`); wo += ` and werte->>'code' like $${werte.length}`; }
    if (such?.art === 'text') { werte.push(such.wert); wo += ` and such @@ to_tsquery('german', $${werte.length})`; }
    return { wo, werte };
  };

  app.get('/api/nachschlagen/:name', { preHandler: e.nurAngemeldet }, async (req) => {
    const n = nachschlag((req.params as { name: string }).name);
    const q = req.query as { suche?: string; pfad?: string; von?: string; anzahl?: string; codes?: string };
    const von = Math.max(0, Number(q.von) || 0), anzahl = Math.min(SEITE, Math.max(1, Number(q.anzahl) || SEITE));
    const { wo, werte } = bedingung(n, q);
    const [zeilen, gesamt] = await Promise.all([
      e.db.query(`select schluessel, werte from kern_nachschlag where ${wo} order by reihe limit ${anzahl} offset ${von}`, werte),
      e.db.query(`select count(*)::int as n from kern_nachschlag where ${wo}`, werte),
    ]);
    return { gesamt: gesamt.rows[0].n as number, zeilen: zeilen.rows.map((r: { schluessel: string; werte: Werte }) => ({ id: r.schluessel, werte: r.werte })) };
  });

  // Alles, was Suche und Ast gerade zeigen (wie bisher der Export der Baudaten) – höchstens EXPORT Einträge
  app.get('/api/nachschlagen/:name/alle', { preHandler: e.nurAngemeldet }, async (req) => {
    const n = nachschlag((req.params as { name: string }).name);
    const { wo, werte } = bedingung(n, req.query as { suche?: string; pfad?: string });
    const r = await e.db.query(`select werte from kern_nachschlag where ${wo} order by reihe limit ${EXPORT + 1}`, werte);
    return { abgeschnitten: r.rows.length > EXPORT, zeilen: r.rows.slice(0, EXPORT).map((x: { werte: Werte }) => x.werte) };
  });

  // Gliederung mit Anzahl je Ast – für den Baum links
  app.get('/api/nachschlagen/:name/gliederung', { preHandler: e.nurAngemeldet }, async (req) => {
    const n = nachschlag((req.params as { name: string }).name);
    const r = await e.db.query(`select pfad, count(*)::int as n, min(reihe) as r from kern_nachschlag where name = $1 group by pfad order by r`, [n.name]);
    return { aeste: r.rows.map((x: { pfad: string[]; n: number }) => ({ pfad: x.pfad, anzahl: x.n })) };
  });
}
