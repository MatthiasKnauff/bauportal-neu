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
import { nrRaten, ueberlageHtml } from '../module/bauantrag/formular';
import { alsBenutzer, type Db } from './db';
import { Dienstfehler, dienst, projektdateiLesen } from './ablage';
import { pdfAus, seiteBauen } from './druck';
import { Ablehnung, befehlAusfuehren, ALLES_GESEHEN } from './protokoll';

const GRENZE = 40 * 1024 * 1024;
const ordner = () => path.join(process.env.DATEN_PFAD ?? '/data', 'vordrucke');
const datei = (sha: string) => path.join(ordner(), `${sha}.pdf`);
const SHA = /^[0-9a-f]{64}$/;

export function bauantragRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const fehler = (reply: FastifyReply, err: unknown) => { if (err instanceof Dienstfehler) return reply.code(err.status).send({ fehler: err.message }); throw err; };
  /** Das PDF eines Vordrucks, den man sehen darf. */
  const vordruckLesen = async (req: FastifyRequest, id: string): Promise<{ pdf: Buffer; seiten: [number, number][] }> => {
    if (!KENNUNG.test(id)) throw new Ablehnung('Diesen Vordruck gibt es nicht');
    const r = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query('select datei, seiten from o_vordruck where id = $1 and not geloescht', [id])).rows[0] as { datei?: string; seiten?: string } | undefined);
    if (!r?.datei || !SHA.test(r.datei) || !existsSync(datei(r.datei))) throw new Ablehnung('Diesen Vordruck gibt es nicht');
    let seiten: [number, number][] = [];
    try { seiten = JSON.parse(r.seiten ?? '[]') as [number, number][]; } catch { /* ältere Einträge ohne Seitengrößen: A4 */ }
    return { pdf: readFileSync(datei(r.datei)), seiten };
  };
  const lies = async (req: FastifyRequest) => (await vordruckLesen(req, (req.params as { id: string }).id)).pdf;
  /** Ausgefüllt: Formularfelder setzen und platzierte Werte eindrucken (Seite für Seite darübergelegt). */
  const ausgefuellt = async (req: FastifyRequest, id: string, roh: { werte?: Record<string, unknown>; stempel?: unknown[] }): Promise<Buffer> => {
    const v = await vordruckLesen(req, id);
    const werte = Object.fromEntries(Object.entries(roh.werte ?? {}).filter(([k, w]) => k.length < 300 && (typeof w === 'boolean' || typeof w === 'string')).map(([k, w]) => [k, typeof w === 'string' ? w.slice(0, 4000) : w]));
    const stempel = (Array.isArray(roh.stempel) ? roh.stempel : []).slice(0, 400).flatMap((x) => {
      const s = x as { seite?: unknown; x?: unknown; y?: unknown; text?: unknown; groesse?: unknown };
      const n = Number(s.seite), px = Number(s.x), py = Number(s.y), g = Number(s.groesse);
      return Number.isInteger(n) && n > 0 && px >= 0 && px <= 1 && py >= 0 && py <= 1 && typeof s.text === 'string' && s.text ? [{ seite: n, x: px, y: py, text: s.text.slice(0, 300), groesse: g >= 5 && g <= 30 ? g : 10 }] : [];
    });
    const ueberlagen = stempel.length ? (await pdfAus(ueberlageHtml(v.seiten, stempel))).toString('base64') : undefined;
    return Buffer.from(await (await dienst('/formular/fuellen', { inhalt: v.pdf.toString('base64'), werte, ueberlagen }, 120000)).arrayBuffer());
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
    let felder: unknown[], seiten: unknown[];
    try { ({ felder, seiten } = (await (await dienst('/formular/felder', { inhalt: daten.toString('base64') }, 120000)).json()) as { felder: unknown[]; seiten: unknown[] }); }
    catch (err) { return fehler(reply, err); }
    const sha = createHash('sha256').update(daten).digest('hex');
    mkdirSync(ordner(), { recursive: true });
    if (!existsSync(datei(sha))) writeFileSync(datei(sha), daten);
    const titel = name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim() || 'Vordruck';
    await befehlAusfuehren(e.db, e.register, req.benutzer!, { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'vordruck', art: 'anlegen', objektId: id,
      werte: { land: String(b.land ?? '') || null, nr: nrRaten(name), titel: titel.slice(0, 200), dateiname: name, datei: sha, felder: JSON.stringify(felder), seiten: JSON.stringify(seiten), fassung: new Date().toISOString().slice(0, 10) } });
    e.nachBefehlen();
    return { id, felder: felder.length };
  });

  /** Der leere Vordruck. */
  app.get('/api/vordruck/:id', { preHandler: e.nurAngemeldet }, async (req, reply) =>
    reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store').send(await lies(req)));

  /** Ausgefüllt: die Werte je Feld und die platzierten Texte kommen aus dem Browser (module/bauantrag/formular.ts). */
  app.post('/api/vordruck/:id/ausfuellen', { preHandler: e.nurAngemeldet, bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    try {
      const pdf = await ausgefuellt(req, (req.params as { id: string }).id, (req.body ?? {}) as { werte?: Record<string, unknown>; stempel?: unknown[] });
      return reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store').send(pdf);
    } catch (err) { return fehler(reply, err); }
  });

  /** Antragspaket als ein PDF (wie bisher): Anschreiben mit Anlagenliste (Druckwerk), die ausgefüllten Vordrucke, die Bauvorlagen aus dem
   *  Projektordner (PDFs) – solange der Antrag Entwurf ist, mit dem Aufdruck ENTWURF auf jeder Seite. Abgelegt wird nichts. */
  app.post('/api/bauantrag/paket', { preHandler: e.nurAngemeldet, bodyLimit: 4 * 1024 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as { antrag?: string; vordrucke?: { id: string; werte?: Record<string, unknown>; stempel?: unknown[] }[]; dateien?: string[]; entwurf?: boolean };
    if (!b.antrag || !KENNUNG.test(b.antrag)) throw new Ablehnung('Antrag fehlt');
    try {
      const a = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query('select projekt from o_bauantrag where id = $1 and not geloescht', [b.antrag])).rows[0] as { projekt?: string } | undefined);
      if (!a?.projekt) throw new Ablehnung('Diesen Antrag gibt es nicht');
      const teile: Buffer[] = [await pdfAus((await seiteBauen(e.db, e.register, req.benutzer!, 'bauantrag.anschreiben', b.antrag)).html)];
      for (const v of (b.vordrucke ?? []).slice(0, 30)) {
        try { teile.push(await ausgefuellt(req, v.id, v)); } catch (err) { if (!(err instanceof Ablehnung)) throw err; }
      }
      const fehlen: string[] = [];
      for (const pfad of (b.dateien ?? []).slice(0, 60)) {
        if (!/\.pdf$/i.test(pfad)) { fehlen.push(pfad); continue; }
        try { teile.push(await projektdateiLesen(e.db, req.benutzer!, a.projekt, pfad)); } catch { fehlen.push(pfad); }
      }
      const aufdruck = b.entwurf ? (await pdfAus(ENTWURF)).toString('base64') : undefined;
      const r = await dienst('/pdf/zusammen', { teile: teile.map((t) => t.toString('base64')), aufdruck }, 300000);
      return reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store')
        .header('x-fehlt', encodeURIComponent(fehlen.map((f) => f.split('/').pop()).join(', '))).send(Buffer.from(await r.arrayBuffer()));
    } catch (err) { return fehler(reply, err); }
  });
}

/** Aufdruck „ENTWURF“: eine A4-Seite ohne Hintergrund, schräg und hell – liegt über jeder Seite des Pakets. */
const ENTWURF = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:0}html,body{margin:0;height:297mm;width:210mm;background:transparent}
div{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-35deg);font:700 120px Arial,sans-serif;color:rgba(200,30,30,.18);letter-spacing:12px}</style></head><body><div>ENTWURF</div></body></html>`;
