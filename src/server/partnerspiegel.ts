// Partnerportal auf dem eigenen Server (Entscheidung 06.12.2026): dasselbe Programm, gestartet mit BAUPORTAL_ROLLE=partnerportal.
// Es hat nur die Partnerseiten und einen Spiegel: Was freigegeben ist, schickt das Bauportal hierher (Zeilen der Freigaben, Projekte,
// Bauzeitenpläne, LVs der Online-Angebote und die Bauzeitenpläne als PDF); Eingänge (server/partnereingang.ts) holt es ab.
// Dieser Server ruft das Bauportal nie selbst auf – er antwortet nur, und nur mit dem Schlüssel, den das Bauportal beim Verbinden übergeben hat.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { readdirSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Db } from './db';
import { MINDESTLAENGE, schluesselHier, schluesselSetzen } from './partnerschluessel';
import { Dienstfehler } from './ablage';
import { pdfAus } from './druck';
import { mitsehenSetzen } from './mitsehen';
import { taktSetzen, type Takt } from './vorfuehren';
import { UNTERLAGEN, type LvUnterlage, type Partnerdateien, type Unterlage, FOTO_SCHLUESSEL, LV_UNTERLAGE_SCHLUESSEL, lvUnterlagenListe } from './partner';
import { DATEI_HOECHSTENS } from './maildatei';   // die größte Datei, die als Link hierher kommt

/** Was gespiegelt wird – Tabelle → Schlüsselspalte. Andere Tabellen nimmt der Spiegel nicht an. */
export const SPIEGEL: Record<string, string> = {
  o_buero: 'id', kern_buerodatei: 'name', o_projekt: 'id', o_freigabe: 'id',
  o_version: 'id', o_vorgang: 'id', o_verknuepfung: 'id', o_zeitplan: 'id', o_freier_tag: 'id', o_lv: 'id', o_lv_position: 'id', o_angebot: 'id', o_angebot_preis: 'id',
  o_skizzenstrich: 'id',   // Plan zum Einzeichnen (18.12.2026): die Striche auf den freigegebenen Plänen
};

/** Schlüssel der Dateien im Spiegel: der Bauzeitenplan als PDF je Freigabe, die Unterlagen des Auftrags je Angebot. */
export const dateiSchluessel = { plan: (freigabe: string) => `p${freigabe}`, vergabe: (freigabe: string) => `v${freigabe}`, unterlage: (art: Unterlage, angebot: string) => `u${art}-${angebot}`,
  /** eine Datei aus dem Mailclient, als Link verschickt – sie bleibt, solange der Link gilt (danach fehlt sie in „behalten“ und geht) */
  mail: (id: string) => `m${id}`,
  /** der Plan einer Freigabe „Plan zum Einzeichnen“ */
  skizze: (freigabe: string) => `s${freigabe}` };
// a<LV>: die Liste der Unterlagen eines LV (Name je Datei), a<LV>-<Dokument>: eine davon
const SCHLUESSEL = new RegExp(`^((p|v|m|a|s|u(${UNTERLAGEN.map((u) => u.art).join('|')})-)[0-9a-f-]{36}|[fa][0-9a-f-]{36}-[0-9a-f-]{36})$`);

const ordner = () => path.join(process.env.DATEN_PFAD ?? '/data', 'partnerportal');
const datei = (s: string) => path.join(ordner(), s);

/** Die Dateien der Partnerseiten aus dem Spiegel. */
export function dateienAusDemSpiegel(): Partnerdateien {
  const liste = (lv: string): LvUnterlage[] => { const f = datei(lvUnterlagenListe(lv)); try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as LvUnterlage[] : []; } catch { return []; } };
  const da = (s: string) => { if (!existsSync(datei(s))) throw new Dienstfehler('Diese Datei ist (noch) nicht hier', 404); return datei(s); };
  return {
    planPdf: async (freigabe) => readFileSync(da(dateiSchluessel.plan(freigabe))),
    pdf: (html) => pdfAus(html),   // der Druckdienst läuft im Stack des Partnerportals mit
    vergabe: async (freigabe) => (existsSync(datei(dateiSchluessel.vergabe(freigabe))) ? readFileSync(datei(dateiSchluessel.vergabe(freigabe))) : null),
    unterlage: async (_f, angebot, art) => existsSync(datei(dateiSchluessel.unterlage(art, angebot))) ? readFileSync(datei(dateiSchluessel.unterlage(art, angebot))) : null,
    unterlagen: async (_f, angebot) => UNTERLAGEN.map((u) => u.art).filter((a) => existsSync(datei(dateiSchluessel.unterlage(a, angebot)))),
    fotos: async (positionen) => { const p = new Set(positionen), aus: Record<string, string[]> = {};
      for (const n of existsSync(ordner()) ? readdirSync(ordner()) : []) { const m = FOTO_SCHLUESSEL.exec(n); if (m && p.has(m[1]!)) (aus[m[1]!] ??= []).push(n); }
      return aus; },
    foto: async (k) => (FOTO_SCHLUESSEL.test(k) && existsSync(datei(k)) ? readFileSync(datei(k)) : null),
    mailDatei: async (id) => (existsSync(datei(dateiSchluessel.mail(id))) ? readFileSync(datei(dateiSchluessel.mail(id))) : null),
    lvUnterlagen: async (lv) => liste(lv),
    lvUnterlage: async (lv, k) => { const u = LV_UNTERLAGE_SCHLUESSEL.test(k) ? liste(lv).find((x) => x.schluessel === k) : undefined;
      return u && existsSync(datei(k)) ? { name: u.name, daten: readFileSync(datei(k)) } : null; },
    skizze: async (freigabe) => (existsSync(datei(dateiSchluessel.skizze(freigabe))) ? readFileSync(datei(dateiSchluessel.skizze(freigabe))) : null),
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

export function partnerspiegelRouten(app: FastifyInstance, e: { db: Db }): void {
  const { db } = e;
  mkdirSync(ordner(), { recursive: true });
  let schluessel: string | null = null;   // aus der Datenbank, beim ersten Aufruf gelesen
  const aktuell = async () => (schluessel ??= await schluesselHier(db));
  const erlaubt = async (req: FastifyRequest) => {
    const s = await aktuell(), a = Buffer.from(String(req.headers.authorization ?? '')), b = Buffer.from(`Bearer ${s}`);
    return s.length >= MINDESTLAENGE && a.length === b.length && timingSafeEqual(a, b);
  };
  const nein = async (reply: FastifyReply) => reply.code((await aktuell()) ? 401 : 503).send({ fehler: (await aktuell()) ? 'Schlüssel stimmt nicht' : 'Noch mit keinem Bauportal verbunden' });
  /** Verbinden: nur die erste Verbindung wird angenommen – eine neue erst nach „Trennen“ im verbundenen Bauportal. */
  app.post('/abgleich/verbinden', async (req, reply) => {
    const s = String((req.body as { schluessel?: string } | null)?.schluessel ?? '');
    if (s.length < MINDESTLAENGE) return reply.code(400).send({ fehler: 'Schlüssel fehlt' });
    if (await aktuell()) return reply.code(409).send({ fehler: 'Dieses Partnerportal ist schon mit einem Bauportal verbunden – dort zuerst „Trennen“.' });
    await schluesselSetzen(db, s); schluessel = s;
    return { ok: true };
  });
  app.register(async (inner) => {
    inner.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: DATEI_HOECHSTENS }, (_req, body, fertig) => fertig(null, body));
    inner.addHook('onRequest', async (req, reply) => { if (!(await erlaubt(req))) return nein(reply); });
    /** Trennen (vom verbundenen Bauportal): der Schlüssel ist weg, ein anderes Bauportal kann sich verbinden. */
    inner.post('/abgleich/trennen', async () => { await schluesselSetzen(db, null); schluessel = ''; await db.query("delete from kern_meta where schluessel = 'partnerportal.stand'"); return { ok: true }; });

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
    // Live-Mitsehen: welche Online-Angebote das Büro gerade ansieht (server/mitsehen.ts)
    // Vorführen (server/vorfuehren.ts): Bild und Ton vom Bauportal – die Zuschauerseite liegt hier
    inner.post('/abgleich/vorfuehren/:s', { bodyLimit: 4 * 1024 * 1024 }, async (req) => taktSetzen((req.params as { s: string }).s, (req.body ?? {}) as Takt));
    inner.post('/abgleich/mitsehen', async (req) => { mitsehenSetzen(((req.body ?? {}) as { ids?: string[] }).ids?.map(String).slice(0, 200) ?? []); return { ok: true }; });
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
  });
}
