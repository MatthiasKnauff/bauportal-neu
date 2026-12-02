// Prüfsummen der Dateien je Projekt (Dubletten-Schutz, Punkt 44, 02.12.2026): nur in der Datenbank – Projekt, Ort, Pfad,
// Größe, Änderung und SHA-256. Jede Datei, die das Bauportal ablegt (hineingezogen, Foto, Ausdruck, von der KI gelesen),
// kommt beim Ablegen hinein; was am Portal vorbei in den Projektordner kommt, trägt der Abgleich nach (dateiabgleich.ts).
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Db } from './db';

export const summeVon = (daten: Buffer) => createHash('sha256').update(daten).digest('hex');
export const IST_SUMME = /^[0-9a-f]{64}$/;
export type Ort = 'ablage' | 'bauportal';
export interface Dateieintrag { ort: Ort; pfad: string; groesse: number | null; geaendert: string | null; summe: string }

export async function summeEintragen(db: Db, projekt: string, d: Dateieintrag): Promise<void> {
  await db.query(`insert into kern_datei (projekt, ort, pfad, groesse, geaendert, summe) values ($1,$2,$3,$4,$5,$6)
    on conflict (projekt, ort, pfad) do update set groesse = excluded.groesse, geaendert = excluded.geaendert, summe = excluded.summe, gesehen = now()`,
  [projekt, d.ort, d.pfad, d.groesse, d.geaendert, d.summe]);
}

/** Wo dieselbe Datei (gleicher Inhalt) im Projekt schon liegt – ein Original im Speicher des Bauportals, das es nicht mehr
 *  gibt, fällt dabei aus der Liste. */
export async function gleicherInhalt(db: Db, projekt: string, summe: string): Promise<Dateieintrag | undefined> {
  const r = (await db.query('select ort, pfad, groesse, geaendert, summe from kern_datei where projekt = $1 and summe = $2 order by gesehen, pfad', [projekt, summe])).rows as Dateieintrag[];
  for (const x of r) {
    if (x.ort === 'bauportal' && !existsSync(path.join(process.env.DATEN_PFAD ?? '/data', 'originale', projekt, x.pfad))) {
      await db.query('delete from kern_datei where projekt = $1 and ort = $2 and pfad = $3', [projekt, x.ort, x.pfad]); continue;
    }
    return x;
  }
  return undefined;
}
