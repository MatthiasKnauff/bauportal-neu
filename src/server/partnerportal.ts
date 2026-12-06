// Das Partnerportal als eigener Server (BAUPORTAL_ROLLE=partnerportal, Entscheidung 06.12.2026): dasselbe Programm wie das
// Bauportal, aber nur mit den Partnerseiten (Terminplan, Online-Angebot) und dem Spiegel (server/partnerspiegel.ts). Keine Oberfläche
// des Büros, keine Anmeldung, keine Mails – Eingänge holt das Bauportal ab. PDFs (Quittung) macht der Druckdienst im Stack.
import Fastify, { type FastifyInstance } from 'fastify';
import type { Modulregister } from '../kern/modul';
import type { Db } from './db';
import { partnerRouten } from './partner';
import { eingangAblegen, type Eingangsstelle } from './partnereingang';
import { dateienAusDemSpiegel, partnerspiegelRouten } from './partnerspiegel';

/** Eingänge bleiben liegen, bis das Bauportal sie abholt. */
const eingangsstelleHier = (db: Db): Eingangsstelle => async (e, datei) => { await eingangAblegen(db, e, datei); return true; };

export async function bauePartnerportal(e: { db: Db; register: Modulregister; version: string; umgebung: string }): Promise<FastifyInstance> {
  const { db, register } = e;
  const app = Fastify({ trustProxy: true, bodyLimit: 2 * 1024 * 1024 });
  app.get('/health', async () => ({ status: 'ok', version: e.version, umgebung: e.umgebung, rolle: 'partnerportal' }));
  partnerRouten(app, { db, register, eingang: eingangsstelleHier(db), dateien: dateienAusDemSpiegel() });
  partnerspiegelRouten(app, { db });
  return app;
}
