// Dokumente ablegen (PDF, Scan, Foto ins Fenster gezogen): erst lesen – Text und Vorschaubild über den Dateidienst
// (Scans mit Texterkennung, nichts wird dabei gespeichert) –, dann ablegen: das Original in den Projektordner
// (ablage.ts: ablegen; der Testserver behält es im Speicher des Bauportals), das Vorschaubild in die Datenbank,
// das Dokument als Objekt wie alle anderen (Löschen, Rückgängig). Was daraus wird (Rechnung, Angebot …), legt die Oberfläche an.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { zahlenDerZeile } from '../module/ava/rechnungimport';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { Eingabefehler, KENNUNG } from '../kern/modell';
import { alsBenutzer, type Absender, type Db } from './db';
import { ablegen, dateiLesen, dienst, ordnerDesProjekts, originalGanz, originalSenden, type Projektdaten, vorschauAusAblage, vorschauSenden, woerterLesen } from './ablage';
import { lvAusZeilen, zeilenAus } from '../module/ava/lvlesen';
import { Ablehnung, befehlAusfuehren, ALLES_GESEHEN } from './protokoll';
import type { Benutzer } from './anmeldung';
import { heuteIso } from '../kern/datum';
import { dokumentErkennen } from '../kern/dokumenterkennung';
import { ABLAGEROLLEN, } from '../module/dateien/beipackzettel';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { ordnerZurRolle } from './ablage';
import type { PoolClient } from 'pg';

/** Der Ablageordner zu einem Text nach der erkannten Art (wie im Ablegen-Dialog): Rolle der Art, Firma und Gewerk aus den Adressen –
 *  ohne erkannte Art „Eingang“. Gelesen als der Benutzer. */
export async function ordnerNachArt(c: PoolClient, register: Modulregister, projekt: string, text: string): Promise<string> {
  const arten = register.module.flatMap((m) => m.dokumentarten ?? []);
  const p = (await c.query('select id, nummer, name, strasse from o_projekt where id = $1', [projekt])).rows[0] as { id: string; nummer: string | null; name: string | null; strasse: string | null } | undefined;
  const kontakte = (await c.query('select id, name, gewerk from o_kontakt where not geloescht')).rows as { id: string; name: string; gewerk: string | null }[];
  const buero = String((await c.query('select name from o_buero where id = $1', [BUERO_ID])).rows[0]?.name ?? '');
  const e = text.trim() ? dokumentErkennen(text, { arten, projekte: p ? [p] : [], kontakte, ausser: buero ? [buero] : [] }) : null;
  const art = arten.find((a) => a.art === e?.art), firma = kontakte.find((k) => k.id === e?.firma);
  const rolle = ABLAGEROLLEN.find((r) => r.id === art?.rolle) ?? ABLAGEROLLEN.find((r) => r.id === 'eingang')!;
  return ordnerZurRolle(c, rolle, { projekt, art: art?.art, firma: firma?.id ?? null, gewerk: firma?.gewerk ?? null },
    { projekt: String(p?.nummer ?? ''), firma: firma?.name ?? '', gewerk: String(firma?.gewerk ?? ''), datum: e?.datum || heuteIso() });
}
import { endungVon as endung } from '../kern/ablageordner';

const MB = 1024 * 1024, GRENZE = 40 * MB;
/** Eine Datei zum Ablegen oder Lesen ist da und höchstens 40 MB groß – sonst die Meldung (eine Stelle für alle Wege). */
export const dateiGroessePruefen = (daten: Buffer, grenze = GRENZE) => { if (!daten.length || daten.length > grenze) throw new Eingabefehler({ inhalt: `Die Datei fehlt oder ist größer als ${grenze / MB} MB` }); };
const ARTEN: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff' };
/** Büro-Dateien (wie bisher beim Versenden): abgelegt im Original, ohne Vorschaubild und ohne Texterkennung. */
// GAEB-Dateien (z. B. Aufmaß X31 oder Rechnung X89 der Firma) liegen wie Word und Excel ohne Vorschaubild im Projekt
const OHNE_VORSCHAU = new Set(['doc', 'docx', 'xls', 'xlsx', 'odt', 'ods', 'rtf', 'txt', 'csv', 'x31', 'x81', 'x82', 'x83', 'x84', 'x85', 'x86', 'x89', 'p81', 'p82', 'p83', 'p84', 'p85', 'p86', 'p89']);
/** Dateiname für den Dateiserver: ohne Zeichen, die Windows nicht mag, höchstens 150 Zeichen vor der Endung. */
export const dateiname = (n: string) => n.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/^\.+/, '').replace(/\s+/g, ' ').trim().slice(0, 160);
const ordnername = (n: string) => n.split(/[\\/]+/).map((t) => t.replace(/[:*?"<>|\x00-\x1f]+/g, '-').replace(/^\.+/, '').trim()).filter(Boolean).join('/');

export interface Abzulegen { id: string; projekt: string; art: string; name: string; unterordner: string; daten: Buffer; vorschau: Buffer; bezugObjekt?: string; bezug?: string; eingang?: string; quelle?: string; zweiteKopie?: boolean; grenze?: number /* Stellschraube: größte Datei in Byte (ab Werk 40 MB) */ }

export async function dokumentAblegen(db: Db, register: Modulregister, umgebung: string, wer: Absender, d: Abzulegen): Promise<{ id: string; ort: string; name: string; schon?: boolean; pfad: string }> {
  if (!KENNUNG.test(d.projekt) || !KENNUNG.test(d.id)) throw new Ablehnung('Projekt fehlt');
  dateiGroessePruefen(d.daten, d.grenze);
  const mitBild = !!ARTEN[endung(d.name)];
  if (!mitBild && !OHNE_VORSCHAU.has(endung(d.name))) throw new Ablehnung('Ablegen geht bei PDF, Bildern (Scan, Foto), Word, Excel, Text und GAEB');
  if (mitBild && (d.vorschau.length > 800 * 1024 || !(d.vorschau[0] === 0xff && d.vorschau[1] === 0xd8))) throw new Ablehnung('Das Vorschaubild fehlt');
  if (d.bezug && !KENNUNG.test(d.bezug)) throw new Ablehnung('Ungültiger Bezug');
  const ordner = await alsBenutzer(db, wer, async (c) => {
    // das System (z. B. eine Datei aus dem Partnerportal) legt ab, was eine erlaubte Freigabe zulässt – die Rechte galten beim Anlegen der Freigabe
    if (!wer.system && !(await c.query("select bp_darf('dokument', 'schreiben', $1) as d", [d.projekt])).rows[0].d) throw new Ablehnung('Dazu fehlt dir das Recht');
    return (await c.query('select nummer, ordner from o_projekt where id = $1 and not geloescht', [d.projekt])).rows[0] as Projektdaten | undefined;
  });
  const wo = await ablegen(db, { umgebung, projekt: d.projekt, projektdaten: ordner, unterordner: ordnername(d.unterordner), name: dateiname(d.name), daten: d.daten, zweiteKopie: d.zweiteKopie });
  if (mitBild) await db.query('insert into kern_vorschau (id, bild) values ($1, $2)', [d.id, d.vorschau]);
  // Verweis auf vorhandenen gleichen Inhalt: der Eintrag heißt, wie gewählt – die Datei liegt unter ihrem Namen
  const name = wo.schon ? dateiname(d.name) : wo.pfad.split('/').pop()!.replace(/^[0-9a-f]{16}-/, '');
  await befehlAusfuehren(db, register, wer, { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'dokument', art: 'anlegen', objektId: d.id,
    werte: { projekt: d.projekt, name, art: d.art, eingang: d.eingang ?? heuteIso(), ort: wo.ort, pfad: wo.pfad, groesse: d.daten.length, bezug_objekt: d.bezugObjekt ?? null, bezug: d.bezug ?? null, quelle: d.quelle?.slice(0, 400) ?? null } });
  return { id: d.id, ort: wo.ort, name, pfad: wo.pfad, ...(wo.schon ? { schon: true } : {}) };
}

export function dokumentRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const { db } = e;
  const dokument = (wer: Benutzer, id: string) => alsBenutzer(db, wer, async (c) =>
    (KENNUNG.test(id) ? (await c.query('select d.projekt, d.ort, d.pfad, d.name, p.nummer, p.ordner from o_dokument d join o_projekt p on p.id = d.projekt where d.id = $1', [id])).rows[0] : undefined) as
      { projekt: string; ort: string; pfad: string; name: string; nummer: string | null; ordner: string | null } | undefined);

  /** Lesen: Text je Seite (Scans mit Texterkennung) und Vorschaubild – gespeichert wird nichts. */
  app.post('/api/dokument/lesen', { preHandler: e.nurAngemeldet, bodyLimit: 60 * 1024 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as { name?: string; inhalt?: string };
    const daten = Buffer.from(String(b.inhalt ?? ''), 'base64'), name = String(b.name ?? '');
    dateiGroessePruefen(daten);
    if (!ARTEN[endung(name)]) return reply.code(415).send({ fehler: 'Ablegen geht bei PDF und Bildern (Scan, Foto)' });
    return await dateiLesen(name, daten);
  });

  /** LV oder Angebot aus einer Datei (PDF, Scan, Foto, Word): Seitenbilder, Zeilen mit Stelle und ein Vorschlag für Titel und Positionen
   *  (module/ava/lvlesen.ts) – gespeichert wird nichts; übernommen wird im Browser, als Befehle wie jede Änderung. */
  app.post('/api/datei/lv', { preHandler: e.nurAngemeldet, bodyLimit: 60 * 1024 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as { name?: string; inhalt?: string };
    const daten = Buffer.from(String(b.inhalt ?? ''), 'base64'), name = String(b.name ?? '');
    dateiGroessePruefen(daten);
    const w = await woerterLesen(name, daten), zeilen = zeilenAus(w.seiten);
    // je Zeile die Zahlen mit ihrer Stelle (Rechnung prüfen im Dokument: geprüfte Werte über den Zahlen der Firma)
    return { seiten: w.seiten.map((s) => ({ bild: s.bild })), ocr: w.ocr, zeilen: zeilen.map(({ woerter, ...z }) => ({ ...z, zahlen: zahlenDerZeile(woerter) })), vorschlag: lvAusZeilen(zeilen, w.seiten.length) };
  });

  /** Eine Datei aus dem Projektordner als Dokument dazunehmen (z. B. Unterlage für die Bieter:innen) – sie bleibt, wo sie ist:
   *  das Dokument verweist nur darauf (Ort „ablage“), in die Datenbank kommt nur das Vorschaubild. Geht auch auf dem Testserver. */
  app.post('/api/dokument/verweis', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as Record<string, string | undefined>;
    const projekt = String(b.projekt ?? ''), pfad = String(b.pfad ?? '').replace(/\\/g, '/').replace(/^\/+/, ''), id = String(b.id ?? '');
    if (!KENNUNG.test(projekt) || !KENNUNG.test(id) || !pfad || pfad.split('/').includes('..')) throw new Ablehnung('Datei oder Projekt fehlt');
    if (b.bezug && !KENNUNG.test(b.bezug)) throw new Ablehnung('Ungültiger Bezug');
    const ordner = await alsBenutzer(db, req.benutzer!, async (c) => {
      if (!(await c.query("select bp_darf('dokument', 'schreiben', $1) as d", [projekt])).rows[0].d) throw new Ablehnung('Dazu fehlt dir das Recht');
      return (await c.query('select nummer, ordner from o_projekt where id = $1 and not geloescht', [projekt])).rows[0] as Projektdaten | undefined;
    });
    const projektordner = await ordnerDesProjekts(db, ordner);
    if (!projektordner) throw new Ablehnung('Auf dem Dateiserver gibt es keinen Ordner, der mit der Projektnummer beginnt – bitte unter Projekte einen Ordner wählen');
    const name = pfad.split('/').pop()!;
    const bild = ARTEN[endung(name)] ? await vorschauAusAblage(db, projektordner, pfad).catch((err) => { console.error('Vorschau aus der Ablage:', pfad, err); return null; }) : null;   // ohne Vorschau abgelegt – der Grund steht im Protokoll des Servers
    if (bild) await db.query('insert into kern_vorschau (id, bild) values ($1, $2) on conflict (id) do nothing', [id, bild]);
    await befehlAusfuehren(db, e.register, req.benutzer!, { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'dokument', art: 'anlegen', objektId: id,
      werte: { projekt, name, art: String(b.art ?? '').slice(0, 120), eingang: heuteIso(), ort: 'ablage', pfad, groesse: Number(b.groesse) > 0 ? Math.round(Number(b.groesse)) : null, bezug_objekt: b.bezug_objekt || null, bezug: b.bezug || null } });
    e.nachBefehlen();
    return { id, name };
  });

  app.post('/api/dokument/ablegen', { preHandler: e.nurAngemeldet, bodyLimit: 60 * 1024 * 1024 }, async (req) => {
    const b = (req.body ?? {}) as Record<string, string | undefined>;
    // ordner_erkennen (z. B. Versand vom Gerät, Entscheidung 07.12.2026): der Ordner nach der erkannten Art wie beim Ablegen, sonst „Eingang“
    const unterordner = b.ordner_erkennen === 'ja' ? await alsBenutzer(db, req.benutzer!, (c) => ordnerNachArt(c, e.register, String(b.projekt ?? ''), String(b.text ?? '')))
      : String(b.unterordner ?? '');
    const r = await dokumentAblegen(db, e.register, e.umgebung, req.benutzer!, { id: String(b.id ?? ''), projekt: String(b.projekt ?? ''), art: String(b.art ?? ''), name: String(b.name ?? ''),
      unterordner, daten: Buffer.from(String(b.inhalt ?? ''), 'base64'), vorschau: Buffer.from(String(b.vorschau ?? ''), 'base64'),
      bezugObjekt: b.bezug_objekt || undefined, bezug: b.bezug || undefined, eingang: /^\d{4}-\d{2}-\d{2}$/.test(String(b.eingang ?? '')) ? b.eingang : undefined, quelle: b.quelle || undefined, zweiteKopie: b.zweite_kopie === 'ja' });
    e.nachBefehlen();
    return r;
  });

  app.get('/api/dokument/vorschau/:id', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    return vorschauSenden(db, reply, id, !!(await dokument(req.benutzer!, id)));
  });
  app.get('/api/dokument/original/:id', { preHandler: e.nurAngemeldet }, async (req, reply) => originalSenden(db, reply, await dokument(req.benutzer!, (req.params as { id: string }).id)));
  /** Elektronische Unterschriften eines PDFs (Inhaber, Aussteller, Zeit, deckt alles ab) – gelesen vom Dateidienst, gespeichert wird nichts. */
  app.get('/api/dokument/signaturen/:id', { preHandler: e.nurAngemeldet }, async (req) => {
    const d = await dokument(req.benutzer!, (req.params as { id: string }).id);
    if (!d || !/\.pdf$/i.test(d.name)) return { signaturen: [] };
    return await (await dienst('/pdf/signaturen', { inhalt: (await originalGanz(db, { projekt: d.projekt, projektdaten: { nummer: d.nummer, ordner: d.ordner }, ort: d.ort, pfad: d.pfad })).toString('base64') }, 120000)).json();
  });
}
