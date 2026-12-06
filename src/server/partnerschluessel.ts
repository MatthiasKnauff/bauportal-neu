// Schlüssel des Abgleichs Bauportal ↔ eigener Server des Partnerportals (Entscheidung 06.12.2026: „Verbinden“ statt Eintrag im Stack).
// Das Bauportal erzeugt ihn beim Verbinden und übergibt ihn einmal; beide halten ihn in ihrer Datenbank (kern_meta), nie in der
// Oberfläche. Das Partnerportal nimmt nur die erste Verbindung an – eine neue erst nach „Trennen“.
import { randomBytes } from 'node:crypto';
import type { Db } from './db';

const META = 'partnerportal.schluessel';
export const MINDESTLAENGE = 32;
export const neuerAbgleichSchluessel = () => randomBytes(32).toString('base64url');
export async function schluesselHier(db: Db): Promise<string> {
  return String((await db.query('select wert from kern_meta where schluessel = $1', [META])).rows[0]?.wert ?? '');
}
export async function schluesselSetzen(db: Db, s: string | null): Promise<void> {
  if (s) await db.query('insert into kern_meta (schluessel, wert) values ($1, $2) on conflict (schluessel) do update set wert = excluded.wert', [META, s]);
  else await db.query('delete from kern_meta where schluessel = $1', [META]);
}
