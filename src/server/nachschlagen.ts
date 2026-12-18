// Nachschlagen in großen Katalogen (Positionsdatenbank …): Suche und Blättern direkt am Server, seitenweise –
// die Einträge kommen nie als Ganzes in den lokalen Stand der Geräte. Nur lesen; eingespielt wird über die Updates.
import { STOFFZUSCHLAG } from '../module/kataloge/umrechnung';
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

/** Ähnliche Einträge (Schätzpreise, 18.12.2026): irgendeines der Wörter ab drei Buchstaben oder mit Ziffern – sortiert wird nach Übereinstimmung. */
export function aehnlichAbfrage(text: string): string | null {
  const w = [...new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((x) => x.length >= 3 || /\d/.test(x)))].slice(0, 12);
  return w.length ? w.join(' | ') : null;
}

export function nachschlagRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const nachschlag = (name: string) => { const n = e.register.nachschlag(name); if (!n) throw new Ablehnung('Diesen Katalog gibt es nicht'); return n; };

  /** Woher die Einträge kommen: ein Katalog oder ein Verbund (mehrere Kataloge, dazu ein Objekt wie die eigenen Positionen) – als Abfrage
   *  mit denselben Spalten (q: Reihenfolge der Kataloge, id: eindeutig über alle). */
  const quelle = async (n: Nachschlag, wer: Absender, werte: unknown[]): Promise<string> => roh(n, wer, werte);
  /** Abgeleitet je Eintrag (wie bisher in den Katalogen): „favorit“ – Favorit des Büros – und „bau“ – Neubau/Altbau aus den Stichworten.
   *  Als Ausdrücke dort, wo sie gebraucht werden (Filter, Reihenfolge, Ausgabe der gezeigten Einträge) – keine Spalten in der Abfrage,
   *  sonst rechnet die Datenbank sie für alle Einträge. Die Favoriten kommen vorher als (kurze) Liste in die Parameter. */
  const abgeleitetVon = async (n: Nachschlag) => {
    let fav: string | undefined, bau: string | undefined;
    if (n.favoriten) {
      // als Liste im Text (kein Parameter: nicht jede Abfrage braucht sie, und ein ungenutzter Parameter wäre ein Fehler)
      const l = (await e.db.query(`select distinct ${spalte('schluessel')} as s from ${tabelle(n.favoriten)} where not geloescht and ${spalte('nachschlag')} = $1`, [n.name])).rows.map((r: { s: string }) => `'${String(r.s).replace(/'/g, "''")}'`);
      fav = l.length ? `(id = any(array[${l.join(',')}]::text[]))` : 'false';
    }
    if (n.neubauAltbau && /^[a-z_][a-z0-9_]*$/.test(n.neubauAltbau)) {
      const t = `lower(coalesce(werte->>'${n.neubauAltbau}', ''))`;
      bau = `(case when ${t} ~ '(altbau|denkmal)' then case when ${t} like '%neubau%' then 'Neubau und Altbau' else 'Altbau' end else 'Neubau' end)`;
    }
    return { fav, bau };
  };
  type Abgeleitet = Awaited<ReturnType<typeof abgeleitetVon>>;
  /** Die Werte, wie sie hinausgehen – mit den abgeleiteten. */
  const ausgabe = (x: Abgeleitet) => `werte${x.fav ? ` || jsonb_build_object('favorit', ${x.fav})` : ''}${x.bau ? ` || jsonb_build_object('bau', ${x.bau})` : ''}`;
  /** Filter auf abgeleitete Felder gehen auf ihren Ausdruck. */
  // „gewerk“ (Filterzeile der Kataloge, 08.12.2026): Bereich und Untergruppe zusammen – „Mauer“ trifft „012 Mauerarbeiten“ wie „012.02 Außenwände“
  const GEWERK = `(coalesce(werte->>'bereich', '') || ' ' || coalesce(werte->>'gruppe', ''))`;
  const abgeleitet = (x: Abgeleitet) => (f: string) => (f === 'gewerk' ? GEWERK : f === 'bau' ? x.bau : f === 'favorit' && x.fav ? `(case when ${x.fav} then 'true' else 'false' end)` : undefined);
  /** Reihenfolge: nach einer Spalte (Klick auf den Kopf, am Server – die Liste kommt seitenweise), sonst Favoriten zuerst, dann wie im Katalog. */
  const reihenfolge = (n: Nachschlag, q: { sort?: string; ab?: string }, x: Abgeleitet): string => {
    const f = n.felder.find((x) => x.name === q.sort);
    if (f && /^[a-z_][a-z0-9_]*$/.test(f.name)) {   // Feldname aus dem Beipackzettel – kein Parameter, damit die Zählung dieselben Parameter hat
      const ausdruck = f.name === 'bau' && x.bau ? x.bau : f.name === 'favorit' && x.fav && x.fav !== 'false' ? x.fav : f.art === 'zahl' ? `(case when werte->>'${f.name}' ~ '^-?[0-9.]+$' then (werte->>'${f.name}')::numeric end)` : `lower(werte->>'${f.name}')`;
      return `${ausdruck} ${q.ab === '1' ? 'desc' : 'asc'} nulls last, q, reihe`;
    }
    return x.fav && x.fav !== 'false' ? `${x.fav} desc, q, reihe` : 'q, reihe';   // ohne Favoriten: wie im Katalog (eine Konstante ginge in „order by“ nicht)
  };
  const roh = async (n: Nachschlag, wer: Absender, werte: unknown[]): Promise<string> => {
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
  const bedingung = (n: Nachschlag, q: { suche?: string; pfad?: string; codes?: string; ids?: string; bed?: string; fav?: string }, werte: unknown[], x: Abgeleitet) => {
    let pfad: string[] = [], codes: string[] = [], ids: string[] = [];
    try { pfad = q.pfad ? (JSON.parse(q.pfad) as unknown[]).map(String).slice(0, n.gliederung.length) : []; } catch { throw new Ablehnung('Die Gliederung ist nicht lesbar'); }
    // bestimmte Einträge nach Nummer (z. B. die Positionen eines Aufbaus aus dem Baukasten)
    try { codes = q.codes ? (JSON.parse(q.codes) as unknown[]).map(String).slice(0, SEITE) : []; } catch { throw new Ablehnung('Die Nummern sind nicht lesbar'); }
    // bestimmte Einträge nach Kennung (z. B. die Quelle einer LV-Position, Quellverweis 09.12.2026)
    try { ids = q.ids ? (JSON.parse(q.ids) as unknown[]).map(String).slice(0, SEITE) : []; } catch { throw new Ablehnung('Die Kennungen sind nicht lesbar'); }
    const such = suchbedingung(String(q.suche ?? ''));
    let wo = 'true';
    if (pfad.length) { werte.push(pfad); wo += ` and pfad[1:${pfad.length}] = $${werte.length}::text[]`; }
    if (codes.length) { werte.push(codes); wo += ` and werte->>'code' = any($${werte.length}::text[])`; }
    if (ids.length) { werte.push(ids); wo += ` and id::text = any($${werte.length}::text[])`; }
    if (such?.art === 'code') { werte.push(`${such.wert}%`); wo += ` and werte->>'code' like $${werte.length}`; }
    if (such?.art === 'text') { werte.push(such.wert); wo += ` and such @@ to_tsquery('german', $${werte.length})`; }
    if (x.fav && q.fav === '1') wo += ` and ${x.fav}`;   // nur die Favoriten (links „★ Favoriten“)
    const b = bedingungLesen(q.bed), f = b ? filterSql(b, new Set([...n.felder.map((f) => f.name), ...(n.felder.some((f) => f.name === 'bereich' || f.name === 'gruppe') ? ['gewerk'] : [])]), werte, 'werte', abgeleitet(x)) : '';
    if (f) wo += ` and ${f}`;
    return wo;
  };
  const abfrage = async (req: FastifyRequest) => {
    const n = nachschlag((req.params as { name: string }).name), werte: unknown[] = [];
    const von = await quelle(n, req.benutzer!, werte), x = await abgeleitetVon(n);
    let wo = bedingung(n, req.query as Record<string, string>, werte, x), reihe = reihenfolge(n, req.query as Record<string, string>, x);
    const t = aehnlichAbfrage(String((req.query as { aehnlich?: string }).aehnlich ?? ''));
    if (t) { werte.push(t); const q = `to_tsquery('german', $${werte.length})`; wo += ` and such @@ ${q}`; reihe = `ts_rank(such, ${q}) desc, ${reihe}`; }
    return { n, von, wo, werte, x, reihe };
  };

  app.get('/api/nachschlagen/:name', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { von?: string; anzahl?: string };
    const von = Math.max(0, Number(q.von) || 0), anzahl = Math.min(SEITE, Math.max(1, Number(q.anzahl) || SEITE));
    const a = await abfrage(req);
    const [zeilen, gesamt] = await Promise.all([
      // erst die Seite, dann die abgeleiteten Werte – sonst rechnet die Datenbank sie vor dem Sortieren für alle Einträge
      e.db.query(`select id, ${ausgabe(a.x)} as werte from (select * from ${a.von} where ${a.wo} order by ${a.reihe} limit ${anzahl} offset ${von}) k order by ${a.reihe}`, a.werte),
      e.db.query(`select count(*)::int as n from ${a.von} where ${a.wo}`, a.werte),
    ]);
    return { gesamt: gesamt.rows[0].n as number, zeilen: zeilen.rows.map((r: { id: string; werte: Werte }) => ({ id: r.id, werte: r.werte })) };
  });

  // Alles, was Suche, Filter und Ast gerade zeigen (wie bisher der Export der Kataloge) – höchstens EXPORT Einträge
  app.get('/api/nachschlagen/:name/alle', { preHandler: e.nurAngemeldet }, async (req) => {
    const a = await abfrage(req);
    const r = await e.db.query(`select ${ausgabe(a.x)} as werte from (select * from ${a.von} where ${a.wo} order by ${a.reihe} limit ${EXPORT + 1}) k order by ${a.reihe}`, a.werte);
    return { abgeschnitten: r.rows.length > EXPORT, zeilen: r.rows.slice(0, EXPORT).map((x: { werte: Werte }) => x.werte) };
  });

  // Verrechnungslöhne (Entscheidung 05.12.2026): je Gewerk die Zahl der Positionen und der Lohn, mit dem der Katalog gerechnet hat (Median aus
  // Preis, Zeitansatz, Stoff und Gerät) – zum Eintragen der Löhne des Büros
  app.get('/api/nachschlagen/:name/loehne', { preHandler: e.nurAngemeldet }, async (req) => {
    const n = nachschlag((req.params as { name: string }).name), werte: unknown[] = [];
    const von = await quelle(n, req.benutzer!, werte);
    const zahl = (f: string) => `nullif(werte->>'${f}', '')::numeric`;
    const r = await e.db.query(`select werte->>'gewerk' as gewerk, count(*)::int as n,
        round(percentile_cont(0.5) within group (order by (${zahl('ep_mittel')} - (coalesce(${zahl('stoff')}, 0) + coalesce(${zahl('geraet')}, 0)) * ${1 + STOFFZUSCHLAG}) / ${zahl('stunden')})::numeric, 2)::float as lohn
      from ${von} where coalesce(werte->>'gewerk', '') <> '' and ${zahl('stunden')} > 0 and ${zahl('ep_mittel')} > 0 group by 1 order by 1`, werte);
    return { loehne: r.rows as { gewerk: string; n: number; lohn: number }[] };
  });

  // Gliederung mit Anzahl je Ast – für den Baum links (im Verbund: die Kataloge zuoberst, in ihrer Reihenfolge)
  app.get('/api/nachschlagen/:name/gliederung', { preHandler: e.nurAngemeldet }, async (req) => {
    const n = nachschlag((req.params as { name: string }).name), werte: unknown[] = [];
    const von = await quelle(n, req.benutzer!, werte);
    const r = await e.db.query(`select pfad, count(*)::int as n, min(q) as q, min(reihe) as r from ${von} group by pfad order by q, r`, werte);
    // dazu für links: wie viele Favoriten, wie viele Neubau/Altbau (wie bisher die Zahlen neben den Einträgen)
    const x = await abgeleitetVon(n);
    const fav = x.fav ? (await e.db.query(`select count(*)::int as n from ${von} where ${x.fav}`, werte)).rows[0].n as number : undefined;
    const bau = x.bau ? Object.fromEntries((await e.db.query(`select ${x.bau} as b, count(*)::int as n from ${von} group by 1`, werte)).rows.map((x: { b: string; n: number }) => [x.b, x.n])) : undefined;
    return { aeste: r.rows.map((x: { pfad: string[]; n: number }) => ({ pfad: x.pfad, anzahl: x.n })), favoriten: fav, bau };
  });
}
