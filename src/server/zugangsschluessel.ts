// Schlüssel für Zugänge von außen (Prüf-KI, Telefonanlage): erzeugt einmal, angezeigt genau einmal, gespeichert nur als
// Prüfsumme mit Ablauf im Geheimnis („Prüfsumme|gilt bis“ – ISO-Zeit oder „immer“). Ein neuer Schlüssel ersetzt den alten.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { geheimnisLesen, geheimnisSetzen } from './ablage';
import type { Db } from './db';

const pruefsumme = (t: string) => createHash('sha256').update(t).digest('hex');

/** Neuen Schlüssel „<vorsilbe>_<id>_<Zufall>“ erzeugen und als Prüfsumme unter `name` ablegen; `bis` null = gilt, bis ein neuer kommt. */
export async function schluesselErzeugen(db: Db, name: string, vorsilbe: string, id: string, bis: Date | null): Promise<string> {
  const geheim = randomBytes(24).toString('base64url');
  await geheimnisSetzen(db, name, `${pruefsumme(`${id}_${geheim}`)}|${bis ? bis.toISOString() : 'immer'}`);
  return `${vorsilbe}_${id}_${geheim}`;
}

/** Gilt der Schlüssel (id und Zufall aus dem übergebenen Schlüssel) gegen die Ablage unter `name`? Ohne Ablauf-Angabe nie. */
export async function schluesselGilt(db: Db, name: string, id: string, geheim: string): Promise<boolean> {
  const [summe, bis] = ((await geheimnisLesen(db, name)) ?? '').split('|'), ist = pruefsumme(`${id}_${geheim}`);
  return !!summe && !!bis && (bis === 'immer' || Date.parse(bis) > Date.now()) && summe.length === ist.length && timingSafeEqual(Buffer.from(summe), Buffer.from(ist));
}
