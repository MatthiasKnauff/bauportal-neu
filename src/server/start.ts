// Start des Programms: Datenbank verbinden, Schema und Grundausstattung herstellen, Server hochfahren.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { register } from '../module';
import { schemaAnlegen, verbinden, warteAufDb } from './db';
import { baueServer } from './server';
import { bauePartnerportal } from './partnerportal';
import { grundausstattung } from './grundausstattung';
import { notfallzugang } from './anmeldung';
import { einrichtungAusUmgebung } from './einrichtungumgebung';

const hier = path.dirname(fileURLToPath(import.meta.url));
const db = verbinden(process.env.DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/bp_dev');
await warteAufDb(db);
await schemaAnlegen(db, register);
// eigener Server des Partnerportals: nur Partnerseiten und Spiegel – keine Grundausstattung (die Zeilen kommen vom Bauportal)
const partnerportal = process.env.BAUPORTAL_ROLLE === 'partnerportal';
if (!partnerportal) {
  await grundausstattung(db, register);
  const notfall = await notfallzugang(db, register, process.env.NOTFALL_ANMELDENAME, process.env.NOTFALL_KENNWORT, process.env.NOTFALL_VORLAEUFIG === '1');
  if (notfall) console.warn(notfall);
  for (const z of await einrichtungAusUmgebung(db, register, process.env)) console.warn(z);
}
const uiVerzeichnis = process.env.UI_DIR ?? path.join(hier, 'ui');
const app = partnerportal ? await bauePartnerportal({ db, register, version: process.env.APP_VERSION ?? 'dev', umgebung: process.env.APP_ENV ?? 'dev', uiVerzeichnis }) : await baueServer({
  db,
  register,
  version: process.env.APP_VERSION ?? 'dev',
  stand: process.env.APP_STAND ?? '',
  umgebung: process.env.APP_ENV ?? 'dev',
  uiVerzeichnis,
});
const port = Number(process.env.PORT ?? 8000);
await app.listen({ host: '0.0.0.0', port });
console.log(`${partnerportal ? 'Partnerportal' : 'Bauportal'} läuft auf Port ${port} (${process.env.APP_ENV ?? 'dev'}, ${process.env.APP_VERSION ?? 'dev'})`);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, async () => { await app.close(); await db.end(); process.exit(0); });
}
