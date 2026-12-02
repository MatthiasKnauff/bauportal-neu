// Signierte Schlüssel für Links ohne Anmeldung (Office-Bearbeitung, „Benachrichtigungen abschalten“ in Mails): Inhalt base64url,
// dahinter eine HMAC-SHA256-Signatur mit einem Geheimnis je Zweck, das beim ersten Gebrauch entsteht und nur in der Datenbank liegt.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { geheimnisLesen, geheimnisSetzen } from './ablage';
import type { Db } from './db';

export const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

async function geheim(db: Db, zweck: string): Promise<Buffer> {
  let s = await geheimnisLesen(db, zweck);
  if (!s) { await geheimnisSetzen(db, zweck, randomBytes(32).toString('hex')); s = (await geheimnisLesen(db, zweck))!; }
  return Buffer.from(s);
}
/** „<Inhalt>.<Signatur>“ */
export async function signieren(db: Db, zweck: string, daten: unknown): Promise<string> {
  const roh = b64(JSON.stringify(daten));
  return `${roh}.${b64(createHmac('sha256', await geheim(db, zweck)).update(roh).digest())}`;
}
/** Der Inhalt, wenn die Signatur stimmt – sonst null. */
export async function geprueft<T>(db: Db, zweck: string, token: string): Promise<T | null> {
  const [roh, sig] = String(token ?? '').split('.');
  if (!roh || !sig) return null;
  const soll = Buffer.from(b64(createHmac('sha256', await geheim(db, zweck)).update(roh).digest())), ist = Buffer.from(sig);
  if (soll.length !== ist.length || !timingSafeEqual(soll, ist)) return null;
  try { return JSON.parse(Buffer.from(roh, 'base64url').toString()) as T; } catch { return null; }
}
