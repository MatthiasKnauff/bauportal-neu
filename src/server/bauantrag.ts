// Bauantrag – amtliche Vordrucke (wie bisher): hochladen (das PDF kommt in den Datenordner des Bauportals, Name = Prüfsumme; der
// Dateidienst liest die Formularfelder), ansehen und ausgefüllt holen. Welche Werte in welches Feld kommen, rechnet der Browser
// (module/bauantrag/formular.ts) – er kennt Antrag, Projekt, Adressen und Büro; hier wird nur gefüllt. Der Testserver schreibt dabei
// nicht in die Ablage: die Vordrucke liegen im eigenen Datenordner.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Modulregister } from '../kern/modul';
import { KENNUNG } from '../kern/modell';
import { nrRaten } from '../module/bauantrag/formular';
import { alsBenutzer, type Db } from './db';
import { Dienstfehler, dienst } from './ablage';
import { Ablehnung, befehlAusfuehren, ALLES_GESEHEN } from './protokoll';

const GRENZE = 40 * 1024 * 1024;
const ordner = () => path.join(process.env.DATEN_PFAD ?? '/data', 'vordrucke');
const datei = (sha: string) => path.join(ordner(), `${sha}.pdf`);
const SHA = /^[0-9a-f]{64}$/;

export function bauantragRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const fehler = (reply: FastifyReply, err: unknown) => { if (err instanceof Dienstfehler) return reply.code(err.status).send({ fehler: err.message }); throw err; };
  /** Das PDF eines Vordrucks, den man sehen darf. */
  const lies = async (req: FastifyRequest): Promise<Buffer> => {
    const id = (req.params as { id: string }).id;
    if (!KENNUNG.test(id)) throw new Ablehnung('Diesen Vordruck gibt es nicht');
    const r = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query('select datei from o_vordruck where id = $1 and not geloescht', [id])).rows[0] as { datei?: string } | undefined);
    if (!r?.datei || !SHA.test(r.datei) || !existsSync(datei(r.datei))) throw new Ablehnung('Diesen Vordruck gibt es nicht');
    return readFileSync(datei(r.datei));
  };

  /** Vordruck hochladen: ablegen, Felder lesen, Eintrag anlegen (als Befehl, wie jede Änderung). */
  app.post('/api/vordruck', { preHandler: e.nurAngemeldet, bodyLimit: 60 * 1024 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as { name?: string; inhalt?: string; land?: string; id?: string };
    const daten = Buffer.from(String(b.inhalt ?? ''), 'base64'), name = String(b.name ?? '').slice(0, 200);
    if (!daten.length || daten.length > GRENZE) return reply.code(400).send({ fehler: 'Die Datei fehlt oder ist größer als 40 MB' });
    if (daten.subarray(0, 4).toString() !== '%PDF') return reply.code(415).send({ fehler: 'Ein Vordruck muss ein PDF sein' });
    const id = b.id && KENNUNG.test(b.id) ? b.id : randomUUID();
    const darf = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query("select bp_darf('vordruck', 'schreiben', null) as d")).rows[0].d as boolean);
    if (!darf) throw new Ablehnung('Dazu fehlt dir das Recht');
    let felder: unknown[];
    try { felder = ((await (await dienst('/formular/felder', { inhalt: daten.toString('base64') }, 120000)).json()) as { felder: unknown[] }).felder; }
    catch (err) { return fehler(reply, err); }
    const sha = createHash('sha256').update(daten).digest('hex');
    mkdirSync(ordner(), { recursive: true });
    if (!existsSync(datei(sha))) writeFileSync(datei(sha), daten);
    const titel = name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim() || 'Vordruck';
    await befehlAusfuehren(e.db, e.register, req.benutzer!, { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'vordruck', art: 'anlegen', objektId: id,
      werte: { land: String(b.land ?? '') || null, nr: nrRaten(name), titel: titel.slice(0, 200), dateiname: name, datei: sha, felder: JSON.stringify(felder), fassung: new Date().toISOString().slice(0, 10) } });
    e.nachBefehlen();
    return { id, felder: felder.length };
  });

  /** Der leere Vordruck. */
  app.get('/api/vordruck/:id', { preHandler: e.nurAngemeldet }, async (req, reply) =>
    reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store').send(await lies(req)));

  /** Ausgefüllt: die Werte je Feld kommen aus dem Browser (module/bauantrag/formular.ts). */
  app.post('/api/vordruck/:id/ausfuellen', { preHandler: e.nurAngemeldet, bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    const werte = ((req.body ?? {}) as { werte?: Record<string, unknown> }).werte ?? {};
    const sauber = Object.fromEntries(Object.entries(werte).filter(([k, v]) => k.length < 300 && (typeof v === 'boolean' || typeof v === 'string')).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 4000) : v]));
    try {
      const r = await dienst('/formular/fuellen', { inhalt: (await lies(req)).toString('base64'), werte: sauber }, 120000);
      return reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store').send(Buffer.from(await r.arrayBuffer()));
    } catch (err) { return fehler(reply, err); }
  });
}
