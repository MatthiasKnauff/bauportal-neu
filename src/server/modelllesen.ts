// Was LV, Terminplan und Wärmeschutz beim Nachziehen aus der Datenbank brauchen (lvfolgen.ts, planfolgen.ts, waermefolgen.ts) – die gemeinsamen Abfragen an einer
// Stelle: Zeilen in der Form der Module, die gültige Version, ob von selbst gefolgt wird, die Positionen des Katalogs und die Herkunft eines Felds.
import type { Werte } from '../kern/modell';
import type { Verbindung } from './db';

type Abfrage = Pick<Verbindung, 'query'>;
export type Eintrag = { id: string; werte: Werte };

/** Zeilen einer Abfrage als { id, werte } – so rechnen die Module damit. */
export const eintraege = async (c: Abfrage, sql: string, werte: unknown[] = []): Promise<Eintrag[]> => (await c.query(sql, werte)).rows.map((z: Werte) => ({ id: String(z.id), werte: z }));

/** Die gültige Version eines Bereichs – ist keine als gültig gesetzt, die erste. */
export const gueltigeVersion = async (c: Abfrage, projekt: string, bereich: 'gebaeudemodell' | 'bauzeitenplan'): Promise<string | undefined> =>
  (await eintraege(c, 'select id from o_version where projekt = $1 and bereich = $2 and not geloescht order by gueltig desc nulls last, id limit 1', [projekt, bereich]))[0]?.id;

/** Einstellung „folgt dem Gebäudemodell“, wie sie für ein LV oder einen Plan ohne eigene Angabe gilt: vom Projekt, sonst vom Büro; undefined, wenn es das Projekt nicht (mehr) gibt. */
export async function folgtModellVon(c: Abfrage, projekt: string): Promise<string | null | undefined> {
  const z = (await c.query('select p.lv_folgt_modell as projekt, (select b.lv_folgt_modell from o_buero b limit 1) as buero from o_projekt p where p.id = $1 and not p.geloescht', [projekt])).rows[0] as { projekt: string | null; buero: string | null } | undefined;
  return z && (z.projekt || z.buero || null);
}

/** Positionen des Katalogs nach ihrem Code – ohne Codes leer. */
export const katalogPositionen = async (c: Abfrage, codes: string[]): Promise<Record<string, Werte>> => (codes.length
  ? Object.fromEntries((await c.query("select werte from kern_nachschlag where name = 'position' and werte->>'code' = any($1::text[])", [codes])).rows.map((r: { werte: Werte }) => [String(r.werte.code), r.werte])) : {});

/** Woher der Wert eines Felds kommt (von Hand, aus dem Gebäudemodell …), aus dem Stand der gespeicherten Zeile. */
export const herkunftVon = (z: Eintrag, feld: string): string | undefined => (z.werte._stand as unknown as Record<string, { herkunft?: string }> | null)?.[feld]?.herkunft;
