// Übernahme aus der Datenbank des bisherigen Bauportals (Entscheidung 07.12.2026: „direkt aus der alten DB“): das neue Bauportal
// liest dort nur – mit einem eigenen Benutzer, der nur SELECT darf (im alten Stack angelegt), und zusätzlich in einer Transaktion
// „read only“. Die Zugangsdaten stehen verschlüsselt wie die übrigen Geheimnisse (kern_geheimnis); das Kennwort trägt die
// Administrator:in in Verwaltung → Übernahme ein. Was gelesen wird, übersetzen die Module altava.ts usw. in Befehle der Übernahme.
import pg, { type PoolClient } from 'pg';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { alsBenutzer, type Db } from './db';
import { nurAdmin } from './bereich';
import { merken, type Vorschau, type Zahl } from './uebernahme';
import { geheimnisLesen, geheimnisSetzen } from './ablage';
import { Ablehnung } from './protokoll';
import type { Feld, Wert } from '../kern/modell';
import { tagAus, wertAusText } from '../kern/werttext';

export interface AltDbZugang { host: string; port: number; datenbank: string; benutzer: string; kennwort: string }
/** Lesezugriff auf die alte Datenbank: eine Abfrage, Ergebnis als Zeilen. */
export type AltLesen = <T = Record<string, unknown>>(sql: string, werte?: unknown[]) => Promise<T[]>;

const N = { host: 'altdb.host', port: 'altdb.port', datenbank: 'altdb.datenbank', benutzer: 'altdb.benutzer', kennwort: 'altdb.kennwort' };

export async function altDbZugang(db: Db): Promise<AltDbZugang> {
  const l = async (n: string) => (await geheimnisLesen(db, n)) ?? '';
  return { host: await l(N.host), port: Number(await l(N.port)) || 5432, datenbank: (await l(N.datenbank)) || 'bautagebuch', benutzer: await l(N.benutzer), kennwort: await l(N.kennwort) };
}
export async function altDbZugangSetzen(db: Db, z: Partial<AltDbZugang>): Promise<void> {
  if (z.host !== undefined) await geheimnisSetzen(db, N.host, String(z.host).trim());
  if (z.port !== undefined) await geheimnisSetzen(db, N.port, String(Number(z.port) || 5432));
  if (z.datenbank !== undefined) await geheimnisSetzen(db, N.datenbank, String(z.datenbank).trim());
  if (z.benutzer !== undefined) await geheimnisSetzen(db, N.benutzer, String(z.benutzer).trim());
  if (z.kennwort) await geheimnisSetzen(db, N.kennwort, String(z.kennwort));
}

/** Mit der alten Datenbank verbinden, lesen lassen, wieder trennen – auch bei einem Fehler. Nur lesen: die Sitzung ist read only. */
export async function mitAltDb<T>(z: AltDbZugang, tun: (lesen: AltLesen) => Promise<T>): Promise<T> {
  if (!z.host || !z.benutzer || !z.kennwort) throw new Ablehnung('Erst die Verbindung zur Datenbank des alten Bauportals eintragen (Verwaltung → Übernahme)');
  const c = new pg.Client({ host: z.host, port: z.port, database: z.datenbank, user: z.benutzer, password: z.kennwort, connectionTimeoutMillis: 10000, statement_timeout: 120000 });
  try { await c.connect(); } catch (e) { throw new Ablehnung(`Die Datenbank des alten Bauportals ist nicht erreichbar (${(e as Error).message})`); }
  try {
    await c.query('begin transaction read only');
    const r = await tun(async (sql, werte) => (await c.query(sql, werte as unknown[])).rows as never);
    await c.query('rollback');
    return r;
  } finally { await c.end().catch(() => undefined); }
}

/** Welche Tabellen es in der alten Datenbank gibt (ältere Stände haben nicht jede) – damit eine fehlende Tabelle leer zählt. */
/** Zahl aus einem Wert der alten Datenbank (Komma oder Punkt) – leer oder unlesbar: null. Für alle Bereiche der Übernahme. */
export const altZahl = (w: unknown): number | null => { if (w === null || w === undefined || w === '') return null; const n = Number(String(w).replace(',', '.')); return Number.isFinite(n) ? n : null; };
/** Einträge aus bp_store (Schlüssel wie 'plaene:%') – fehlt die Tabelle, keine. */
export const altStore = async (lesen: AltLesen, da: Set<string>, muster: string) => (da.has('bp_store') ? await lesen<{ key: string; data: string }>('select key, data from bp_store where key like $1', [muster]) : []);
export async function altTabellen(lesen: AltLesen): Promise<Set<string>> {
  return new Set((await lesen<{ t: string }>("select table_name as t from information_schema.tables where table_schema = 'public'")).map((x) => x.t));
}

/** Was aus der alten Datenbank übernommen wird – je Bereich ein Leser, der die Übernahme plant (Vorschau wie überall). */
/** planen: liest, was übernommen wird, und plant die Befehle; danach (wahlweise): läuft nach der bestätigten Übernahme – für Dateien, die
 *  keine Befehle sind (Logo, Briefbogen, Unterschriften). Gelesen wird dafür schon beim Planen: danach ist die alte Datenbank zu. */
export interface AltBereich { id: string; titel: string; tabellen: string[]; planen: (lesen: AltLesen, c: PoolClient, register: Modulregister, db: Db) => Promise<{ je: Record<string, Zahl>; hinweise: string[]; liste: Befehl[]; danach?: () => Promise<void> }> }
const BEREICHE: AltBereich[] = [];
/** Ein Bereich meldet sich an (altava.ts usw.). */
export const altBereich = (b: AltBereich) => { BEREICHE.push(b); };
/** Ein Bereich nach seiner Kennung (für die Route und die Tests). */
export const altBereichVon = (id: string) => BEREICHE.find((x) => x.id === id);

export function altdbRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const { db } = e;
  app.get('/api/altdb/zugang', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const z = await altDbZugang(db);
    return { host: z.host, port: z.port, datenbank: z.datenbank, benutzer: z.benutzer, kennwortGesetzt: !!z.kennwort, bereiche: BEREICHE.map((b) => ({ id: b.id, titel: b.titel })) };
  });
  app.post('/api/altdb/zugang', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const b = (req.body ?? {}) as Partial<AltDbZugang>;
    await altDbZugangSetzen(db, { host: b.host, port: b.port, datenbank: b.datenbank, benutzer: b.benutzer, kennwort: b.kennwort });
    return { ok: true };
  });
  // Verbindung prüfen: je Bereich, wie viele Zeilen die alte Datenbank hat
  app.post('/api/altdb/pruefen', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    return mitAltDb(await altDbZugang(db), async (lesen) => {
      const da = await altTabellen(lesen);
      const je: Record<string, number> = {};
      for (const b of BEREICHE) {
        let n = 0;
        for (const t of b.tabellen) if (da.has(t)) n += Number((await lesen<{ n: string }>(`select count(*) as n from ${t}`))[0]?.n ?? 0);
        je[b.id] = n;
      }
      return { je };
    });
  });
  app.post('/api/altdb/bereich/:id', { preHandler: e.nurAngemeldet }, async (req): Promise<Vorschau> => {
    nurAdmin(req);
    const b = altBereichVon((req.params as { id: string }).id);
    if (!b) throw new Ablehnung('Diesen Bereich gibt es nicht');
    const plan = await mitAltDb(await altDbZugang(db), (lesen) => alsBenutzer(db, req.benutzer!, (c) => b.planen(lesen, c, e.register, db)));
    return merken(req.benutzer!.id, plan, plan.danach, true);
  });
}

/** Ein alter Wert für ein Feld des neuen Modells – gelesen wie beim Eintippen (wertAusText). Passt er nicht (z. B. eine Wahl, die es
 *  hier nicht gibt), fällt er weg statt die Übernahme abzulehnen; Verweise u. ä. kommen nicht aus dem alten Format. Vorher je Bereich
 *  eine eigene Kopie – im Bauantrag wurde dabei aus „12.5“ 125 (alle Punkte als Tausender gelesen). */
export function altWert(f: Feld, v: unknown): Wert | undefined {
  if (v == null || v === '' || !['zahl', 'ja_nein', 'datum', 'auswahl', 'text', 'langtext'].includes(f.art)) return undefined;
  if (typeof v === 'number') return f.art === 'zahl' ? v : altWert(f, String(v));
  const w = wertAusText(f, f.art === 'datum' ? tagAus(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return w === '' || w === null ? undefined : w;
}
