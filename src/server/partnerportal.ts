// Das Partnerportal als eigener Server (BAUPORTAL_ROLLE=partnerportal, Entscheidung 06.12.2026): dasselbe Programm wie das
// Bauportal, aber nur mit den Partnerseiten (Freigaben, Zugänge) und dem Spiegel (server/partnerspiegel.ts). Keine Oberfläche des
// Büros, keine Anmeldung von Mitarbeiter:innen, keine Dienste (Ablage, Druck, KI), keine Mails – Eingänge holt das Bauportal ab.
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import statisch from '@fastify/static';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Modulregister } from '../kern/modul';
import { alsBenutzer, SYSTEM, type Db } from './db';
import { partnerRouten } from './partner';
import { kontostelleHier, partnerkontoRouten } from './partnerkonto';
import { eingangAblegen, type Eingang, type Eingangsstelle } from './partnereingang';
import { dateienAusDemSpiegel, partnerspiegelRouten } from './partnerspiegel';

/** Eigene Adresse für Links (Anmeldelinks, Koppeln): BAUPORTAL_URL aus dem Stack, sonst wie angefragt. */
const adresseVon = (req: FastifyRequest) => process.env.BAUPORTAL_URL?.replace(/\/$/, '') || `${String(req.headers['x-forwarded-proto'] ?? req.protocol)}://${String(req.headers['x-forwarded-host'] ?? req.headers.host)}`;

/** Eingänge bleiben liegen, bis das Bauportal sie abholt. Was die Partner:in sofort wieder sehen muss (ihr eigener Strich auf dem
 *  Plan), steht bis dahin schon im Spiegel – der nächste Abgleich bringt es dann aus dem Bauportal. */
function eingangsstelleHier(db: Db): Eingangsstelle {
  return async (e: Eingang, datei?: Buffer) => {
    await eingangAblegen(db, e, datei);
    if (e.art === 'strich') await alsBenutzer(db, SYSTEM, async (c) => {
      const f = (await c.query('select projekt from o_freigabe where id = $1', [e.freigabe])).rows[0];
      const werte: Record<string, unknown> = { ...e.werte, id: e.id, projekt: f?.projekt ?? null, partner: e.freigabe, von: null };
      const spalten = Object.keys(werte).filter((k) => /^[a-z_]+$/.test(k));
      await c.query(`insert into o_skizzenstrich (${spalten.join(', ')}) values (${spalten.map((_, i) => `$${i + 1}`).join(', ')}) on conflict (id) do nothing`, spalten.map((k) => werte[k]));
      if (e.png && e.werte.bild) await c.query('insert into kern_bild (id, von, bild) values ($1, $2, $3) on conflict (id) do nothing', [e.werte.bild, SYSTEM.id, Buffer.from(e.png, 'base64')]);
    });
    if (e.art === 'strich_weg') await alsBenutzer(db, SYSTEM, (c) => c.query('update o_skizzenstrich set geloescht = true where id = $1 and partner = $2', [e.id, e.freigabe]));
    return true;
  };
}

export async function bauePartnerportal(e: { db: Db; register: Modulregister; version: string; umgebung: string; uiVerzeichnis?: string }): Promise<FastifyInstance> {
  const { db, register } = e;
  const app = Fastify({ trustProxy: true, bodyLimit: 2 * 1024 * 1024 });
  await app.register(cookie);
  app.get('/health', async () => ({ status: 'ok', version: e.version, umgebung: e.umgebung, rolle: 'partnerportal' }));
  const eingang = eingangsstelleHier(db);
  partnerkontoRouten(app, { db, eingang });
  partnerRouten(app, { db, register, eingang, dateien: dateienAusDemSpiegel(), uiVerzeichnis: e.uiVerzeichnis });
  partnerspiegelRouten(app, { db, kontostelle: kontostelleHier(db), adresse: adresseVon });
  // nur die Dateien, die die Partnerseiten brauchen (Einzeichnen, 3D) – keine Oberfläche des Büros
  if (e.uiVerzeichnis && existsSync(e.uiVerzeichnis)) await app.register(statisch, { root: path.join(e.uiVerzeichnis, 'assets'), prefix: '/assets/', index: false,
    setHeaders: (res) => res.header('Cache-Control', 'public, max-age=31536000, immutable') });
  app.get('/', async (_req, reply) => reply.redirect('/partner'));
  return app;
}
