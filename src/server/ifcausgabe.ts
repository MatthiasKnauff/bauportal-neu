// Das Gebäudemodell als IFC ausgeben (Konzept: „IFC-Schnittstelle für Import und Export“; Plan-Dokument, Phase 6): Was dasteht, stellt das Gerät
// zusammen (module/gebaeudemodell/ifcausgabe.ts), geschrieben wird im IFC-Dienst – in den eingelesenen Plan oder als neue Datei mit den
// Körpern aus dem 3D-Netz. Die eingelesenen Pläne liegen dafür gepackt im Speicher des Bauportals (Datenordner), je Datei einmal, benannt nach
// der Prüfsumme, die auch ihr Beleg trägt; fehlt eine (vor dem 25.12.2026 eingelesen), genügt es, sie noch einmal einzulesen.
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { KENNUNG } from '../kern/modell';
import type { IfcModell } from '../module/gebaeudemodell/ifcausgabe';
import { alsBenutzer, type Db } from './db';
import { netzDatei } from './netz';
import { Ablehnung } from './protokoll';
import { IFC_BELEG } from '../module/gebaeudewissen/planhaus';

const planDatei = (pruefsumme: string) => path.join(process.env.DATEN_PFAD ?? '/data', 'ifc', `${pruefsumme}.ifc.gz`);
const istDa = (pfad: string) => access(pfad).then(() => true, () => false);

/** Legt eine eingelesene Datei ab – nach der Übernahme, damit nur bleibt, was im Gebäudemodell steht. */
export async function planAblegen(pruefsumme: string, ifc: Buffer): Promise<void> {
  const ziel = planDatei(pruefsumme);
  if (await istDa(ziel)) return;
  await mkdir(path.dirname(ziel), { recursive: true });
  await writeFile(`${ziel}.neu`, await promisify(gzip)(ifc));
  await rename(`${ziel}.neu`, ziel);
}

export function ifcausgabeRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const belege = (wer: NonNullable<FastifyRequest['benutzer']>, wo: string, wert: string) => alsBenutzer(e.db, wer, async (c) =>
    (await c.query(`select id, kennung from o_beleg where ${wo} = $1 and not geloescht and kennung like $2`, [wert, `${IFC_BELEG}%`])).rows as { id: string; kennung: string }[]);
  // welche eingelesenen Pläne eines Projekts als Datei da sind (nach ihren Belegen)
  app.get('/api/gebaeudemodell/ifc/plaene/:projekt', { preHandler: e.nurAngemeldet }, async (req) => {
    const projekt = (req.params as { projekt: string }).projekt;
    if (!KENNUNG.test(projekt)) throw new Ablehnung('Das Projekt fehlt');
    const da: string[] = [];
    for (const b of await belege(req.benutzer!, 'projekt', projekt)) if (await istDa(planDatei(b.kennung.slice(IFC_BELEG.length)))) da.push(b.id);
    return da;
  });
  app.post('/api/gebaeudemodell/ifc/ausgeben', { preHandler: e.nurAngemeldet, bodyLimit: 60 * 1024 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as { version?: string; plan?: string | null; schichten?: boolean; name?: string; modell?: IfcModell };
    if (!KENNUNG.test(b.version ?? '') || !b.modell) throw new Ablehnung('Die Version fehlt');
    const sichtbar = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query('select 1 from o_version where id = $1 and not geloescht', [b.version])).rowCount);
    if (!sichtbar) throw new Ablehnung('Diese Version gibt es nicht');
    const name = `${String(b.name ?? '').replace(/[^\p{L}\p{N} ._()-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Gebäudemodell'}.ifc`;
    const form = new FormData();
    form.set('modell', new Blob([JSON.stringify({ ...b.modell, datei: name })]), 'modell.json');
    form.set('schichten', b.schichten === false ? 'false' : 'true');
    if (b.plan) {
      const beleg = KENNUNG.test(b.plan) ? (await belege(req.benutzer!, 'id', b.plan))[0] : undefined, datei = beleg && await readFile(planDatei(beleg.kennung.slice(IFC_BELEG.length))).catch(() => null);
      if (!datei) throw new Ablehnung('Die Plandatei liegt nicht vor – bitte den Plan noch einmal einlesen');
      form.set('plan', new Blob([new Uint8Array(datei)]), 'plan.ifc.gz');
    }
    const netz = await readFile(netzDatei(b.version!)).catch(() => null);   // ohne Plan gibt es keins
    if (netz) form.set('netz', new Blob([new Uint8Array(netz)]), 'netz.json.gz');
    let r: Response;
    try { r = await fetch(`${process.env.IFCDIENST_URL ?? 'http://ifcdienst:8000'}/ausgeben`, { method: 'POST', headers: { 'x-schluessel': process.env.DIENST_SCHLUESSEL ?? '' }, body: form, signal: AbortSignal.timeout(10 * 60000) }); }
    catch { throw new Ablehnung('Der IFC-Dienst des Bauportals antwortet nicht'); }
    if (!r.ok) throw new Error(`IFC-Dienst: ${r.status} ${(await r.text()).slice(0, 300)}`);
    return reply.header('content-type', 'application/x-step').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`).send(Buffer.from(await r.arrayBuffer()));
  });
}
