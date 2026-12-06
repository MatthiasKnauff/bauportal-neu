// Partnerportal auf dem eigenen Server (Entscheidung 06.12.2026): dasselbe Programm, gestartet mit BAUPORTAL_ROLLE=partnerportal.
// Es hat nur die Partnerseiten und einen Spiegel: Was freigegeben ist, schickt das Bauportal hierher (Zeilen der Freigaben, Projekte,
// Zugänge, Bauzeitenpläne, Gebäude, Striche … und die freigegebenen Dateien); Eingänge (server/partnereingang.ts) holt es ab.
// Dieser Server ruft das Bauportal nie selbst auf – er antwortet nur, und nur mit dem Schlüssel (PARTNERPORTAL_SCHLUESSEL).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import type { Db } from './db';
import { Dienstfehler } from './ablage';
import { pdfAus } from './druck';
import type { Partnerdateien } from './partner';
import type { Kontostelle } from './partnerkonto';

/** Was gespiegelt wird – Tabelle → Schlüsselspalte. Andere Tabellen nimmt der Spiegel nicht an. */
export const SPIEGEL: Record<string, string> = {
  o_buero: 'id', kern_buerodatei: 'name', o_projekt: 'id', o_partner_konto: 'id', o_freigabe: 'id', o_aufgabe: 'id', o_benutzer: 'id',
  o_version: 'id', o_vorgang: 'id', o_verknuepfung: 'id', o_zeitplan: 'id', o_freier_tag: 'id', o_geschoss: 'id', o_raum: 'id',
  o_foto: 'id', kern_vorschau: 'id', o_skizzenstrich: 'id', kern_bild: 'id', o_lv: 'id', o_lv_position: 'id', o_angebot: 'id',
};

/** Schlüssel der Dateien im Spiegel: Original und Vorschau je Projekt und Pfad, 3D-Netz je Version, Bauzeitenplan-PDF je Freigabe. */
const h = (projekt: string, pfad: string) => createHash('sha256').update(`${projekt}|${pfad}`).digest('hex').slice(0, 40);
export const dateiSchluessel = {
  original: (projekt: string, pfad: string) => `o${h(projekt, pfad)}`,
  vorschau: (projekt: string, pfad: string) => `v${h(projekt, pfad)}`,
  netz: (version: string) => `n${version}`,
  plan: (freigabe: string) => `p${freigabe}`,
};
const SCHLUESSEL = /^[onvp][0-9a-f-]{32,40}$/;

const ordner = () => path.join(process.env.DATEN_PFAD ?? '/data', 'partnerportal');
const datei = (s: string) => path.join(ordner(), s);

/** Die Dateien der Partnerseiten aus dem Spiegel. */
export function dateienAusDemSpiegel(): Partnerdateien {
  const da = (s: string) => { if (!existsSync(datei(s))) throw new Dienstfehler('Diese Datei ist (noch) nicht hier', 404); return datei(s); };
  return {
    original: async (projekt, _p, pfad) => createReadStream(da(dateiSchluessel.original(projekt, pfad))) as Readable,
    vorschau: async (projekt, _p, pfad) => readFileSync(da(dateiSchluessel.vorschau(projekt, pfad))),
    netz: (version) => (existsSync(datei(dateiSchluessel.netz(version))) ? datei(dateiSchluessel.netz(version)) : null),
    planPdf: async (freigabe) => readFileSync(da(dateiSchluessel.plan(freigabe))),
    pdf: (html) => pdfAus(html),   // der Druckdienst läuft im Stack des Partnerportals mit
  };
}

/** Eine Tabelle des Spiegels durch die geschickten Zeilen ersetzen (was fehlt, geht; was da ist, wird überschrieben). */
async function ersetzen(db: Db, tabelle: string, zeilen: Record<string, unknown>[]): Promise<void> {
  const pk = SPIEGEL[tabelle]!;
  const spalten = (await db.query('select column_name from information_schema.columns where table_schema = current_schema() and table_name = $1 order by ordinal_position', [tabelle])).rows
    .map((z) => String(z.column_name));
  if (!spalten.length) return;
  const q = (x: string) => `"${x.replace(/"/g, '""')}"`, liste = spalten.map(q).join(', ');
  await db.query(`delete from ${q(tabelle)} where not (${q(pk)}::text = any($1::text[]))`, [zeilen.map((z) => String(z[pk]))]);
  if (!zeilen.length) return;
  await db.query(`insert into ${q(tabelle)} (${liste}) select ${liste} from json_populate_recordset(null::${q(tabelle)}, $1::json)
    on conflict (${q(pk)}) do update set ${spalten.filter((x) => x !== pk).map((x) => `${q(x)} = excluded.${q(x)}`).join(', ')}`, [JSON.stringify(zeilen)]);
}

export function partnerspiegelRouten(app: FastifyInstance, e: { db: Db; kontostelle: Kontostelle; adresse: (req: FastifyRequest) => string }): void {
  const { db } = e;
  mkdirSync(ordner(), { recursive: true });
  const schluessel = process.env.PARTNERPORTAL_SCHLUESSEL ?? '';
  const erlaubt = (req: FastifyRequest) => {
    const a = Buffer.from(String(req.headers.authorization ?? '')), b = Buffer.from(`Bearer ${schluessel}`);
    return schluessel.length >= 24 && a.length === b.length && timingSafeEqual(a, b);
  };
  const nein = (reply: FastifyReply) => reply.code(schluessel.length >= 24 ? 401 : 503).send({ fehler: schluessel ? 'Schlüssel stimmt nicht' : 'Kein Schlüssel für den Abgleich eingestellt' });
  app.register(async (inner) => {
    inner.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 120 * 1024 * 1024 }, (_req, body, fertig) => fertig(null, body));
    inner.addHook('onRequest', async (req, reply) => { if (!erlaubt(req)) return nein(reply); });

    /** Was hier liegt: Prüfsumme der Tabellen und je Datei ihre Signatur */
    inner.get('/abgleich/stand', async () => {
      const r = (await db.query("select wert from kern_meta where schluessel = 'partnerportal.stand'")).rows[0];
      const d = (await db.query('select schluessel, signatur from kern_partner_datei')).rows;
      return { hash: r ? String(r.wert) : '', dateien: Object.fromEntries(d.map((z) => [String(z.schluessel), String(z.signatur)])) };
    });
    inner.post('/abgleich/stand', { bodyLimit: 200 * 1024 * 1024 }, async (req, reply) => {
      const b = req.body as { hash?: string; tabellen?: Record<string, Record<string, unknown>[]> };
      if (!b?.hash || !b.tabellen || Object.keys(b.tabellen).some((t) => !SPIEGEL[t])) return reply.code(400).send({ fehler: 'Unbekannte Tabelle' });
      const c = await db.connect();
      try {
        await c.query('begin');
        await c.query("select set_config('bp.system', 'an', true)");   // der Spiegel schreibt als System (wie die Grundausstattung)
        for (const [t, zeilen] of Object.entries(b.tabellen)) await ersetzen(c as unknown as Db, t, zeilen);
        await c.query("insert into kern_meta (schluessel, wert) values ('partnerportal.stand', $1) on conflict (schluessel) do update set wert = excluded.wert", [b.hash]);
        await c.query('commit');
      } catch (err) { await c.query('rollback'); throw err; } finally { c.release(); }
      return { ok: true };
    });
    inner.put('/abgleich/datei/:s', async (req, reply) => {
      const s = (req.params as { s: string }).s, signatur = String((req.query as { signatur?: string }).signatur ?? '');
      if (!SCHLUESSEL.test(s) || !signatur || !Buffer.isBuffer(req.body)) return reply.code(400).send({ fehler: 'Datei fehlt' });
      writeFileSync(datei(s), req.body);
      await db.query('insert into kern_partner_datei (schluessel, signatur) values ($1, $2) on conflict (schluessel) do update set signatur = excluded.signatur', [s, signatur]);
      return { ok: true };
    });
    /** Nur diese Dateien bleiben – alle anderen (nicht mehr freigegeben) gehen. */
    inner.post('/abgleich/dateien', async (req) => {
      const behalten = new Set(((req.body ?? {}) as { behalten?: string[] }).behalten ?? []);
      const weg = (await db.query('select schluessel from kern_partner_datei')).rows.map((z) => String(z.schluessel)).filter((s) => !behalten.has(s));
      for (const s of weg) { rmSync(datei(s), { force: true }); await db.query('delete from kern_partner_datei where schluessel = $1', [s]); }
      return { weg: weg.length };
    });
    /** Eingänge zum Abholen (mit Datei) – bis zur Quittung bleiben sie hier */
    inner.get('/abgleich/eingang', async () => {
      const z = (await db.query('select id, zeit, daten, datei from kern_partner_eingang where verarbeitet is null order by zeit, id limit 10')).rows;
      return z.map((x) => ({ id: String(x.id), zeit: x.zeit, daten: x.daten, datei: x.datei ? (x.datei as Buffer).toString('base64') : null }));
    });
    inner.post('/abgleich/quittung', async (req) => {
      const ids = (((req.body ?? {}) as { ids?: string[] }).ids ?? []).filter((x) => /^[0-9a-f-]{36}$/.test(x));
      await db.query('update kern_partner_eingang set verarbeitet = now(), datei = null where id = any($1::uuid[])', [ids]);
      return { ok: true };
    });
    /** Aufträge des Büros an einen Zugang (Kennwörter, Sitzungen und zweite Faktoren liegen nur hier) */
    inner.post('/abgleich/auftrag', async (req, reply) => {
      const b = (req.body ?? {}) as { art?: string; konto?: string };
      const konto = String(b.konto ?? '');
      if (!/^[0-9a-f-]{36}$/.test(konto)) return reply.code(400).send({ fehler: 'Konto fehlt' });
      switch (b.art) {
        case 'zugang': return { adresse: await e.kontostelle.zugang(konto, e.adresse(req)) };
        case 'stand': return e.kontostelle.stand(konto);
        case 'abmelden': await e.kontostelle.abmelden(konto); return { ok: true };
        case 'zweiter_faktor_aus': await e.kontostelle.zweiterFaktorAus(konto); return { ok: true };
        default: return reply.code(400).send({ fehler: 'Unbekannter Auftrag' });
      }
    });
  });
}
