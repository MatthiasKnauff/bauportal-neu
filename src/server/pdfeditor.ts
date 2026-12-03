// PDF-Editor (Wunsch 03.12.2026): Pläne aus dem Bauportal im PDF-Editor für Windows kommentieren – wahlweise dort oder auf der Webseite.
//  – Der Knopf „Im PDF-Editor öffnen“ holt hier einen Schlüssel für genau diese Datei und diese Person (wie Office: signiert, gilt
//    einen Arbeitstag, als Parameter ?t= – für einen Pfadteil ist er zu lang) und öffnet den Link pdfeditor://open?u=<Adresse>. Der Editor sieht nie die Sitzung oder Zugangsdaten.
//  – Unter der Adresse liegen Plan, Striche und Bilder – gleiche Form wie im Partnerportal (/partner/:s/editor/:i), so kann der
//    Editor beide gleich behandeln. Striche legt der Editor als die Person an (Rechte der Datenbank), löschen nur eigene.
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { dateiZiel, strichVonAussen } from '../kern/skizze';
import { istKennung } from '../kern/modell';
import type { Benutzer } from './anmeldung';
import { istAktiv } from './anmeldung';
import { Dienstfehler, dateipfad, meldeDienstfehler, originalLesen, projektordnerVon } from './ablage';
import { geprueft, signieren } from './signatur';
import { befehlAusfuehren } from './protokoll';
import { stricheAuf } from './skizzen';
import type { Db } from './db';

const DAUER = 10 * 3600;   // Sekunden, die ein Schlüssel gilt (ein Arbeitstag, wie Office)
const ZWECK = 'pdfeditor.schluessel';
const PFAD = '/pdfeditor';

interface Schluessel { u: string; n: string; p: string; f: string; e: number; s: string }

export function pdfeditorRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nachBefehlen: () => void; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const { db, register } = e;
  const herkunft = (req: FastifyRequest) => `${req.protocol}://${req.host}`;
  const nicht = (reply: FastifyReply) => reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr) – bitte im Bauportal neu öffnen' });

  // Schlüssel und Link für den Editor (GET ändert nichts)
  app.get('/api/pdfeditor/oeffnen', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { projekt?: string; pfad?: string }, wer = req.benutzer as Benutzer;
    try {
      const pfad = dateipfad(q.pfad);
      if (!/\.pdf$/i.test(pfad) || !istKennung(q.projekt)) throw new Dienstfehler('Nur PDF-Dateien eines Projekts lassen sich im PDF-Editor öffnen', 415);
      await projektordnerVon(db, wer, q.projekt);   // darf das Projekt sehen (sonst Fehler)
      const d: Schluessel = { u: wer.id, n: wer.name, p: String(q.projekt), f: pfad, e: Math.floor(Date.now() / 1000) + DAUER, s: randomBytes(6).toString('hex') };
      const adresse = `${herkunft(req)}${PFAD}?t=${encodeURIComponent(await signieren(db, ZWECK, d))}`;
      return { link: `pdfeditor://open?u=${encodeURIComponent(adresse)}` };
    } catch (err) { return meldeDienstfehler(reply, err); }
  });

  /** Der Schlüssel im Pfad – nur, solange er gilt und die Person aktiv ist. */
  const schluessel = async (req: FastifyRequest): Promise<Schluessel | null> => {
    const d = await geprueft<Schluessel>(db, ZWECK, String((req.query as { t?: string }).t ?? ''));
    return d && d.e * 1000 > Date.now() && (await istAktiv(db, d.u)) ? d : null;
  };
  const ziel = (d: Schluessel) => dateiZiel(d.f);
  const name = (d: Schluessel) => d.f.split('/').pop() ?? 'Plan.pdf';

  app.get(PFAD, async (req, reply) => {
    const d = await schluessel(req), t = `?t=${encodeURIComponent(String((req.query as { t?: string }).t))}`;
    if (!d) return nicht(reply);
    return reply.header('cache-control', 'no-store').send({ name: name(d), wer: d.n, pdf: `${PFAD}/datei${t}`, striche: `${PFAD}/striche${t}`, bild: `${PFAD}/bild${t}` });
  });
  app.get(`${PFAD}/datei`, async (req, reply) => {
    const d = await schluessel(req);
    if (!d) return nicht(reply);
    try {
      const p = (await db.query('select nummer, ordner from o_projekt where id = $1 and not geloescht', [d.p])).rows[0];
      const strom = await originalLesen(db, { projekt: d.p, projektdaten: p, ort: 'ablage', pfad: d.f });
      return reply.header('content-type', 'application/pdf').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(strom);
    } catch (err) { return meldeDienstfehler(reply, err); }
  });
  app.get(`${PFAD}/striche`, async (req, reply) => {
    const d = await schluessel(req);
    if (!d) return nicht(reply);
    return reply.header('cache-control', 'no-store').send({ name: name(d), wer: d.n, striche: await stricheAuf(db, register, d.p, ziel(d), (w) => w.von === d.u) });
  });
  app.post(`${PFAD}/striche`, async (req, reply) => {
    const d = await schluessel(req);
    if (!d) return nicht(reply);
    const st = strichVonAussen((req.body ?? {}) as Record<string, unknown>);
    if (!st) return reply.code(400).send({ fehler: 'Dieser Strich lässt sich nicht speichern' });
    const id = randomUUID();
    await befehlAusfuehren(db, register, { id: d.u, name: d.n }, { id: randomUUID(), herkunft: 'pdfeditor', objekt: 'skizzenstrich', art: 'anlegen', objektId: id,
      werte: { projekt: d.p, ziel: ziel(d), ...st, von: d.u, zeit: new Date().toISOString() } });
    e.nachBefehlen();
    return { id };
  });
  app.delete(`${PFAD}/striche/:id`, async (req, reply) => {
    const d = await schluessel(req), id = (req.params as { id: string }).id;
    if (!d || !istKennung(id)) return nicht(reply);
    const z = (await db.query('select von from o_skizzenstrich where id = $1 and projekt = $2 and ziel = $3 and not geloescht', [id, d.p, ziel(d)])).rows[0];
    if (!z) return { ok: true };   // schon weg (z. B. auf der Webseite gelöscht)
    if (z.von !== d.u) return reply.code(403).send({ fehler: 'Nur eigene Striche lassen sich löschen' });
    await befehlAusfuehren(db, register, { id: d.u, name: d.n }, { id: randomUUID(), herkunft: 'pdfeditor', objekt: 'skizzenstrich', art: 'loeschen', objektId: id });
    e.nachBefehlen();
    return { ok: true };
  });
  // Bilder (Unterschriften, Stempel) auf diesem Plan – nur, wenn ein Strich des Plans darauf zeigt
  app.get(`${PFAD}/bild/:id`, async (req, reply) => {
    const d = await schluessel(req), id = (req.params as { id: string }).id;
    if (!d || !istKennung(id)) return reply.code(404).send();
    const r = (await db.query('select b.bild from kern_bild b where b.id = $1 and exists (select 1 from o_skizzenstrich s where s.bild = $1::text and s.projekt = $2 and s.ziel = $3 and not s.geloescht)', [id, d.p, ziel(d)])).rows[0];
    if (!r) return reply.code(404).send();
    return reply.header('content-type', 'image/png').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(r.bild as Buffer);
  });
}
