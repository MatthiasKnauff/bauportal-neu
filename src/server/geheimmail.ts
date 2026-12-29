// Mails mit einem Schlüssel, den nur die Empfänger:in kennen darf (Kennwort zurücksetzen, neues Passwort am Bieter-Link): Der Postausgang
// steht allen im Büro offen und liegt auf ihren Geräten – dort steht die Mail deshalb ohne den Link. Der ganze Wortlaut und die Adresse,
// an die er darf, liegen hier; die Versandstelle nimmt beides von hier und leert den Wortlaut, sobald die Mail hinaus ist.
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import type { Werte } from '../kern/modell';
import { SYSTEM, type Db } from './db';
import { vorgangAusfuehren } from './protokoll';

const STATT = '[Der Link steht nur in der Mail selbst.]';

/** Eine solche Mail in den Postausgang legen: `text` baut den Wortlaut um den Link. */
export async function geheimMail(db: Db, register: Modulregister, werte: Werte & { an: string }, link: string, text: (link: string) => string, herkunft?: string): Promise<void> {
  const id = randomUUID();
  await db.query("delete from kern_mail_geheim where bis < now() - interval '30 days'");
  await db.query("insert into kern_mail_geheim (nachricht, an, text, bis) values ($1, $2, $3, now() + interval '1 hour')", [id, werte.an, text(link)]);
  await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), ...(herkunft ? { herkunft } : {}), objekt: 'nachricht', art: 'anlegen', objektId: id, werte: { ...werte, art: 'mitteilung', stand: 'wartet', text: text(STATT) } }]);
}

/** Was von dieser Nachricht wirklich hinausgeht – null: eine gewöhnliche Mail; `grund`, wenn der Link nicht mehr gilt. */
export async function geheimVon(db: Db, nachricht: string): Promise<{ an: string; text: string } | { grund: string } | null> {
  const z = (await db.query('select an, text, bis > now() as gilt from kern_mail_geheim where nachricht = $1', [nachricht])).rows[0] as { an: string; text: string; gilt: boolean } | undefined;
  if (!z) return null;
  return z.gilt && z.text ? { an: z.an, text: z.text } : { grund: 'Der Link in dieser Mail gilt nicht mehr – bitte neu anfordern.' };
}
export async function geheimVerschickt(db: Db, nachricht: string): Promise<void> {
  await db.query("update kern_mail_geheim set text = '' where nachricht = $1", [nachricht]);
}
