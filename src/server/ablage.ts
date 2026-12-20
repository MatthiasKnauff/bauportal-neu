// Ablage: Verbindung zum Dateiserver über den Dateidienst (eigener Hilfscontainer, Python).
// Die Originale bleiben auf dem Dateiserver; das Bauportal reicht nur durch, was der Benutzer am Projekt sehen darf.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { PAPIERKORB, ablageordner, projektKuerzel, vorhandenenOrdnerFinden, wahlBezug, type Ablagerolle, type Platzhalter, ordnerName, endungVon } from '../kern/ablageordner';
import { Eingabefehler, istKennung } from '../kern/modell';
import { einsortieren, kuerzel, namenPlan, projektPfad, kuerzelVorschlag, vorlageFinden, vorlagePlan, type Baumeintrag } from '../module/projekte/projektordner';
import { ABLAGE_ID } from '../module/verwaltung/beipackzettel';
import { AKTE_ORDNER } from '../module/personal/beipackzettel';
import type { Modulregister } from '../kern/modul';
import { alsBenutzer, darf, spalte, tabelle, type Absender, type Db, type Verbindung } from './db';

import { pruefeBereich } from './bereich';
import { Ablehnung, vorgangAusfuehren } from './protokoll';
import type { Benutzer } from './anmeldung';
import { heuteIso } from '../kern/datum';
import { MIT_VORSCHAU } from '../module/dateien/vorschauarten';
import { cidEinsetzen, mailHatFremdeBilder, mailHtmlSicher } from '../kern/mailhtml';
import { gleicherInhalt, summeEintragen, summeVon } from './dateisummen';
import { mitProjektnummer, nummerUndName } from '../kern/werttext';
import { AKQUISE_EINSTELLUNG_ID, akquiseOrdnerNamen } from '../module/akquise/beipackzettel';
import type { AblageEintrag } from '../kern/ablageordner';

// ---------- Geheimnisse: verschlüsselt in der Datenbank, der Schlüssel liegt im Daten-Volume ----------
let schluessel: Buffer | undefined;
function holeSchluessel(): Buffer {
  if (schluessel) return schluessel;
  const ordner = process.env.DATEN_PFAD ?? '/data';
  const datei = path.join(ordner, 'schluessel');
  if (!existsSync(datei)) {
    mkdirSync(ordner, { recursive: true });
    writeFileSync(datei, randomBytes(32), { mode: 0o600, flag: 'wx' });
  }
  return (schluessel = readFileSync(datei));
}
/** Kennwort aus einer Anfrage zum Speichern (Ablage, Postfach, Sicherungsziel) – fehlt es, die Meldung am Feld */
export const kennwortAus = (body: unknown): string => {
  const k = (body as { kennwort?: unknown } | null)?.kennwort;
  if (typeof k !== 'string' || !k) throw new Eingabefehler({ kennwort: 'Bitte das Kennwort eintragen' });
  return k;
};
export async function geheimnisSetzen(db: Db, name: string, wert: string): Promise<void> {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', holeSchluessel(), iv);
  const text = Buffer.concat([iv, c.update(wert, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
  await db.query('insert into kern_geheimnis (name, wert) values ($1,$2) on conflict (name) do update set wert = excluded.wert, geaendert = now()', [name, text]);
}
export async function geheimnisLoeschen(db: Db, name: string): Promise<void> { await db.query('delete from kern_geheimnis where name = $1', [name]); }
export async function geheimnisLesen(db: Db, name: string): Promise<string | null> {
  const r = await db.query('select wert from kern_geheimnis where name = $1', [name]);
  if (!r.rows[0]) return null;
  const roh = Buffer.from(r.rows[0].wert, 'base64');
  const d = createDecipheriv('aes-256-gcm', holeSchluessel(), roh.subarray(0, 12));
  d.setAuthTag(roh.subarray(roh.length - 16));
  return Buffer.concat([d.update(roh.subarray(12, roh.length - 16)), d.final()]).toString('utf8');
}

// ---------- Dateidienst ----------
/** Störung des Dateiservers oder der Ablage mit dem Status der Antwort (immer unter 500) – die zentrale Fehlerbehandlung (server.ts) meldet sie so. */
class Dienstfehler extends Error { constructor(text: string, public status: number) { super(text); } }
export interface Zugang { freigabe: string; benutzer: string; kennwort: string; domaene: string }
export type Eintrag = AblageEintrag;

export async function zugang(db: Db): Promise<Zugang> {
  const z = await zugangWennDa(db);
  if (!z) throw new Dienstfehler('Die Ablage ist noch nicht eingerichtet (Verwaltung → Ablage)', 409);
  return z;
}
/** Der Zugang zur Ablage – null, solange sie nicht eingerichtet ist (für Läufe, die dann einfach nichts tun). */
export async function zugangWennDa(db: Db): Promise<Zugang | null> {
  const z = (await db.query('select freigabe, benutzer, domaene from o_ablage where id = $1', [ABLAGE_ID])).rows[0];
  if (!z?.freigabe) return null;
  return { freigabe: z.freigabe, benutzer: z.benutzer, domaene: z.domaene, kennwort: (await geheimnisLesen(db, 'ablage.kennwort')) ?? '' };
}
/** Dateiliste eines Projektordners (Baustein, wie bisher zwischengespeichert): aus der Datenbank, solange nichts über das Portal darin
 *  geschrieben wurde; sonst bzw. mit neu frisch vom Dateiserver – und gespeichert. Der Abgleich alle 6 Stunden liest sie für alle Projekte neu. */
export async function ordnerListe(db: Db, ordner: string, neu = false): Promise<Record<string, unknown> & { stand: string }> {
  const pfad = sauber(ordner, '');
  if (!neu) {
    const r = (await db.query('select stand, daten from kern_ordnerliste where ordner = $1', [pfad])).rows[0] as { stand: Date; daten: Record<string, unknown> } | undefined;
    if (r && !geschrieben.some((g) => g.zeit >= r.stand.getTime() && (g.pfad === pfad || g.pfad.startsWith(`${pfad}/`)))) return { ...r.daten, stand: r.stand.toISOString() };
  }
  const daten = (await (await dienst('/alle', { zugang: await zugang(db), pfad }, 120000)).json()) as Record<string, unknown>;
  const stand = new Date();
  await db.query(`insert into kern_ordnerliste (ordner, stand, daten) values ($1, $2, $3) on conflict (ordner) do update set stand = excluded.stand, daten = excluded.daten`, [pfad, stand, JSON.stringify(daten)]);
  return { ...daten, stand: stand.toISOString() };
}

/** Entfernung zweier Punkte in Metern (Haversine) */
export const entfernung = ([a, b]: [number, number], [c, d]: [number, number]) => {
  const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(x));
};

/** Was der Dateidienst im Dateisystem ändert – danach gilt die gespeicherte Dateiliste der Ordner darüber nicht mehr. */
const SCHREIBEND = new Set(['/schreiben', '/verschieben', '/ersetzen', '/vorlage', '/aktion']);
const geschrieben: { pfad: string; zeit: number }[] = [];
export async function dienst(pfad: string, body: unknown, zeit = 60000): Promise<Response> {
  if (SCHREIBEND.has(pfad)) { const b = body as { pfad?: string; nach?: string; ziel?: string; pfade?: string[] }; for (const x of [b.pfad, b.nach, b.ziel, ...(b.pfade ?? [])]) if (x) geschrieben.push({ pfad: x, zeit: Date.now() }); geschrieben.splice(0, Math.max(0, geschrieben.length - 500)); }
  let r: Response;
  try {
    r = await fetch(`${process.env.DATEIDIENST_URL ?? 'http://dateidienst:8000'}${pfad}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-schluessel': process.env.DIENST_SCHLUESSEL ?? '' }, body: JSON.stringify(body), signal: AbortSignal.timeout(zeit),
    });
  } catch { throw new Dienstfehler('Der Dateidienst des Bauportals antwortet nicht', 424); }
  if (r.ok) return r;
  const text = ((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? `Dateidienst meldet Fehler ${r.status}`;
  // 5xx vom Dienst heißt: Dateiserver gestört – für die Oberfläche eine Auskunft, kein Ausfall des Bauportals
  throw new Dienstfehler(text, r.status >= 500 ? 424 : r.status === 401 || r.status === 403 ? 424 : r.status);
}
/**
 * Legt eine neue Datei im Projektordner ab – wenn das geht: Ablage eingerichtet, Projekt hat einen Ordner und
 * dieser Server darf dort schreiben (der Testserver nie). Sonst bleibt die Datei im Speicher des Bauportals.
 * Liefert, wo das Original jetzt liegt.
 */
export async function ablegen(db: Db, e: { umgebung: string; projekt: string; projektdaten: Projektdaten | undefined; unterordner: string; name: string; daten: Buffer; ersetzen?: boolean;
  /** Dubletten-Schutz (02.12.2026): liegt derselbe Inhalt schon im Projekt, wird nichts geschrieben – zurück kommt die vorhandene
   *  Datei (schon). Nur mit zweiteKopie (ausdrücklich eingeschaltet) entsteht eine zweite. */
  zweiteKopie?: boolean }): Promise<{ ort: 'ablage' | 'bauportal'; pfad: string; schon?: boolean }> {
  const summe = summeVon(e.daten);
  if (!e.zweiteKopie && !e.ersetzen) { const da = await gleicherInhalt(db, e.projekt, summe); if (da) return { ort: da.ort, pfad: da.pfad, schon: true }; }
  const wo = await schreiben(db, e);
  await summeEintragen(db, e.projekt, { ort: wo.ort, pfad: wo.pfad, groesse: e.daten.length, geaendert: null, summe });
  return wo;
}
/** Den Unterordner einer Regel auf die vorhandenen Ordner des Projekts abbilden (Wunsch 07.12.2026: „Angebote“ ist „A481 Angebote“) – für
 *  das Speichern und für die Anzeige davor (Fehler 10.12.2026: das Fenster „Ablegen“ zeigte „8. Fotos + Bautagebuch (wird angelegt)“ neben
 *  „A481 8. Fotos + Bautagebuch“). Ohne Projektordner oder ohne Ablage bleibt er, wie er ist. */
export async function vorhandenerUnterordner(db: Db, projektdaten: Projektdaten | undefined, unterordner: string, projektordner?: string | null): Promise<string> {
  const po = projektordner === undefined ? await ordnerDesProjekts(db, projektdaten).catch(() => null) : projektordner;
  if (!po) return unterordner;
  // den Projektordner gibt es noch nicht (erste Datei des Projekts): dann ist auch nichts wiederzufinden – der Dateidienst legt ihn beim Schreiben an
  const liste = await ordnerListe(db, po).catch((err: unknown) => { if (err instanceof Dienstfehler && err.status === 404) return { ordner: [] as string[] }; throw err; });
  return vorhandenenOrdnerFinden(unterordner, (liste as { ordner?: string[] }).ordner ?? [], String(projektdaten?.nummer ?? ''));
}
async function schreiben(db: Db, e: { umgebung: string; projekt: string; projektdaten: Projektdaten | undefined; unterordner: string; name: string; daten: Buffer; ersetzen?: boolean }): Promise<{ ort: 'ablage' | 'bauportal'; pfad: string }> {
  const projektordner = e.umgebung === 'test' ? null : await ordnerDesProjekts(db, e.projektdaten);
  if (projektordner) {
    // vorhandene Ordner wiederfinden – neu angelegt wird nur, was es so nicht gibt
    const unterordner = await vorhandenerUnterordner(db, e.projektdaten, e.unterordner, projektordner);
    // ersetzen (Entscheidung E3, 27.11.2026): eine gleichnamige ältere Fassung wandert in den Papierkorb des Projektordners
    const r = (await (await dienst('/schreiben', { zugang: await zugang(db), pfad: sauber(projektordner, unterordner), name: e.name, inhalt: e.daten.toString('base64'),
      ...(e.ersetzen ? { papierkorb: sauber(projektordner, PAPIERKORB) } : {}) }, 300000)).json()) as { name: string };
    return { ort: 'ablage', pfad: sauber(unterordner, r.name) };
  }
  const ordner = path.join(process.env.DATEN_PFAD ?? '/data', 'originale', e.projekt);
  mkdirSync(ordner, { recursive: true });
  const datei = `${randomBytes(8).toString('hex')}-${e.name}`;
  writeFileSync(path.join(ordner, datei), e.daten, { flag: 'wx' });
  return { ort: 'bauportal', pfad: datei };
}

export { PAPIERKORB } from '../kern/ablageordner';

/** Der Ordner zu einer Rolle für dieses Projekt (kern/ablageordner): Verwaltung, gemerkte Wahl des Projekts, ab Werk.
 *  Gelesen als der Benutzer (c) – was er nicht sehen darf, zählt nicht. */
export async function ordnerZurRolle(c: Verbindung, rolle: Ablagerolle, q: { projekt: string | null; art?: string; firma?: string | null; gewerk?: string | null }, p: Platzhalter): Promise<string> {
  const r = (await c.query('select ordner, fest from o_ablageregel where rolle = $1 and not geloescht order by id limit 1', [rolle.id])).rows[0] as { ordner: string | null; fest: boolean | null } | undefined;
  const bezug = wahlBezug(r?.ordner?.trim() ? r.ordner : rolle.ordner, q);
  const wahl = q.projekt && q.art ? (await c.query('select ordner from o_ablagewahl where projekt = $1 and art = $2 and coalesce(bezug, \'\') = $3 and not geloescht order by id limit 1', [q.projekt, q.art, bezug])).rows[0]?.ordner as string | undefined : undefined;
  // {projekt} kommt immer von hier: das Kürzel des Projekts (Nummer, sonst erstes Wort des Namens – Wunsch 15.12.2026)
  const pr = q.projekt ? (await c.query('select nummer, name from o_projekt where id = $1', [q.projekt])).rows[0] as { nummer?: unknown; name?: unknown } | undefined : undefined;
  return ablageordner(rolle, { regel: r ? { ordner: r.ordner ?? '', fest: !!r.fest } : undefined, wahl }, { ...p, projekt: projektKuerzel(pr) }).ordner;
}

/** Platzhalter des Ablageordners aus einem Eintrag: Projektnummer, LV (Nummer Name) mit seinem Gewerk, Firma (Feld firma oder bieter). */
export async function platzhalterAus(c: Verbindung, register: Modulregister, objekt: string, id: string, werte: Record<string, unknown>): Promise<Platzhalter & { firmaId: string | null }> {
  const name = async (ziel: string, wert: unknown) => {
    const m = register.modell(ziel);
    return m && typeof wert === 'string' && wert ? String((await c.query(`select ${spalte(m.anzeigeFeld)} as n from ${tabelle(m.name)} where id = $1`, [wert])).rows[0]?.n ?? '') : '';
  };
  const lvId = objekt === 'lv' ? id : (werte.lv as string | undefined);
  const lv = lvId ? (await c.query('select nummer, name, gewerk from o_lv where id = $1', [lvId])).rows[0] as { nummer: string | null; name: string | null; gewerk: string | null } | undefined : undefined;
  // Firma: das Feld „firma“ bzw. „bieter“, wenn es auf einen Kontakt verweist (im Protokoll der Besprechung ist „bieter“ ein Text)
  const firmaFeld = register.modell(objekt)?.felder.find((f) => (f.name === 'firma' || f.name === 'bieter') && f.art === 'verweis' && f.ziel === 'kontakt');
  const firmaId = firmaFeld ? ((werte[firmaFeld.name] as string | undefined) || null) : null;
  return { lv: lv ? nummerUndName(lv) : '', gewerk: lv ? await name('gewerk', lv.gewerk) : '',
    firma: await name('kontakt', firmaId), datum: heuteIso(), firmaId };
}

/** Text (je Seite, Scans über die Texterkennung) und Vorschaubild einer hochgeladenen Datei – der Dateidienst speichert dabei nichts. */
export async function dateiLesen(name: string, daten: Buffer): Promise<{ seiten: string[]; ocr: boolean; vorschau: string }> {
  return (await (await dienst('/lesen', { name, inhalt: daten.toString('base64') }, 300000)).json()) as { seiten: string[]; ocr: boolean; vorschau: string };
}

/** Wörter mit Stelle je Seite und das Seitenbild (LV oder Angebot aus einer Datei) – der Dateidienst speichert dabei nichts. */
export async function woerterLesen(name: string, daten: Buffer): Promise<{ seiten: { bild: string | null; woerter: [number, number, number, number, string][] }[]; ocr: boolean; ocr_guete?: number }> {
  return (await (await dienst('/woerter', { name, inhalt: daten.toString('base64') }, 600000)).json()) as { seiten: { bild: string | null; woerter: [number, number, number, number, string][] }[]; ocr: boolean; ocr_guete?: number };
}

/** Warum im Projektordner gerade nichts abgelegt werden kann – oder null, wenn es geht. */
export async function ablageHindernis(db: Db, umgebung: string, projektdaten: Projektdaten | undefined): Promise<string | null> {
  if (umgebung === 'test') return 'Der Testserver legt nichts im Projektordner ab – er darf den Dateiserver nur lesen';
  if (!(await db.query('select freigabe from o_ablage where id = $1', [ABLAGE_ID])).rows[0]?.freigabe) return 'Die Ablage ist noch nicht eingerichtet (Verwaltung → Ablage)';
  return (await ordnerDesProjekts(db, projektdaten)) ? null : KEIN_ORDNER;
}

/** Vorschaubild einer Datei im Projektordner (für ein Dokument, das auf eine vorhandene Datei verweist – nichts wird kopiert). */
// ---------- Vorschaubilder der Ablage (PDF: erste Seite, Bilder verkleinert, Office, CAD) – erzeugt vom Dateidienst, nur das Bild kommt in die
// Datenbank (kern_vorschau). Der Schlüssel enthält Pfad, Änderungszeit und Breite: ändert sich die Datei, entsteht ein neues. ----------
const BREITEN = [160, 320, 640];
export const vorschauBreite = (b: unknown): number => BREITEN.find((x) => x >= Number(b ?? 0)) ?? BREITEN.at(-1)!;
export function vorschauKennung(o: { eigen?: boolean; zugang: { freigabe?: string } }, pfad: string, geaendert: string, breite: number): string {
  const h = createHash('sha256').update(`ablage|${o.eigen ? `${o.zugang.freigabe}|` : ''}${pfad}|${geaendert}|${breite}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
async function vorschauErzeugen(db: Db, z: unknown, pfad: string, breite: number, id: string): Promise<Buffer> {
  const bild = Buffer.from(await (await dienst('/vorschau', { zugang: z, pfad, breite }, 60000)).arrayBuffer());
  await db.query('insert into kern_vorschau (id, bild) values ($1, $2) on conflict (id) do nothing', [id, bild]);
  return bild;
}
// Warteschlange: was zu sehen ist, kommt vor die übrigen; höchstens zwei zugleich, damit der Dateidienst nicht überläuft
const vorschauWarten = new Map<string, () => Promise<unknown>>();
let vorschauLaeuft = 0;
function vorschauVormerken(db: Db, z: unknown, pfad: string, breite: number, id: string, vorn = false): void {
  if (vorschauWarten.has(id)) { if (!vorn) return; vorschauWarten.delete(id); }
  const tun = async () => { if ((await db.query('select 1 from kern_vorschau where id = $1', [id])).rowCount) return; await vorschauErzeugen(db, z, pfad, breite, id); };
  if (vorn) { const rest = [...vorschauWarten]; vorschauWarten.clear(); vorschauWarten.set(id, tun); for (const [k, f] of rest) vorschauWarten.set(k, f); } else vorschauWarten.set(id, tun);
  vorschauWeiter();
}
function vorschauWeiter(): void {
  while (vorschauLaeuft < 2 && vorschauWarten.size) {
    const [k, f] = vorschauWarten.entries().next().value!; vorschauWarten.delete(k); vorschauLaeuft++;
    void f().catch(() => undefined).finally(() => { vorschauLaeuft--; vorschauWeiter(); });
  }
}
/** Im Hintergrund (mit dem Abgleich alle sechs Stunden): fehlende Vorschaubilder der Dateien, die zuletzt geändert wurden, für die Kacheln
 *  vorbereiten – so sind sie da, wenn jemand den Ordner öffnet (wie bisher nachts). */
export async function vorschauenVorbereiten(db: Db, ordner: string, dateien: { pfad: string; geaendert: string }[], tage = 60, hoechstens = 200): Promise<number> {
  const z = await zugang(db), grenze = Date.now() - tage * 86400000, breite = vorschauBreite(180);
  const D = dateien.filter((d) => MIT_VORSCHAU.includes(endungVon(d.pfad)) && !d.pfad.startsWith(`${PAPIERKORB}/`) && Date.parse(d.geaendert) >= grenze)
    .sort((a, b) => b.geaendert.localeCompare(a.geaendert)).slice(0, hoechstens);
  const ids = D.map((d) => vorschauKennung({ zugang: z }, sauber(ordner, d.pfad), d.geaendert, breite));
  const da = new Set((await db.query('select id from kern_vorschau where id = any($1::uuid[])', [ids])).rows.map((r) => String(r.id)));
  let n = 0;
  for (let i = 0; i < D.length; i++) if (!da.has(ids[i]!)) { vorschauVormerken(db, z, sauber(ordner, D[i]!.pfad), breite, ids[i]!); n++; }
  return n;
}
export async function vorschauAusAblage(db: Db, projektordner: string, pfad: string, breite = 600): Promise<Buffer> {
  return Buffer.from(await (await dienst('/vorschau', { zugang: await zugang(db), pfad: sauber(projektordner, pfad), breite }, 60000)).arrayBuffer());
}

/** Das Original als Ganzes (für Anhänge, Druck, Prüfungen) – ein Baustein statt der Schleife an jeder Stelle. */
export async function originalGanz(db: Db, e: { projekt: string; projektdaten: Projektdaten | undefined; ort: string; pfad: string }): Promise<Buffer> {
  const teile: Buffer[] = [];
  for await (const t of await originalLesen(db, e)) teile.push(Buffer.from(t as Uint8Array));
  return Buffer.concat(teile);
}
/** Das Original wieder holen – als Strom, von dort, wo es abgelegt wurde. */
export async function originalLesen(db: Db, e: { projekt: string; projektdaten: Projektdaten | undefined; ort: string; pfad: string }): Promise<Readable> {
  if (e.ort === 'ablage') {
    const projektordner = await ordnerDesProjekts(db, e.projektdaten);
    if (!projektordner) throw new Dienstfehler(KEIN_ORDNER, 409);
    return Readable.fromWeb((await dienst('/datei', { zugang: await zugang(db), pfad: sauber(projektordner, e.pfad) })).body as never);
  }
  const datei = path.join(process.env.DATEN_PFAD ?? '/data', 'originale', e.projekt, path.basename(e.pfad));
  if (!existsSync(datei)) throw new Dienstfehler('Das Original liegt nicht mehr im Speicher des Bauportals', 404);
  return createReadStream(datei);
}
/** Eine Datei aus dem Projektordner als Ganzes (z. B. für das Antragspaket) – nur, wenn man das Projekt sehen darf. */
export async function projektdateiLesen(db: Db, wer: Absender, projekt: string, pfad: string): Promise<Buffer> {
  return Buffer.from(await (await dienst('/datei', { zugang: await zugang(db), pfad: sauber(await projektordnerVon(db, wer, projekt), pfad) }, 120000)).arrayBuffer());
}
/** Woran der Projektordner zu erkennen ist: eingetragener Ordner, sonst die Projektnummer. */
export interface Projektdaten { nummer?: unknown; ordner?: unknown }
const KEIN_ORDNER = 'Auf dem Dateiserver gibt es keinen Ordner, der mit der Projektnummer beginnt – bitte unter Projekte einen Ordner wählen';
/** Ordner eines Projekts auf dem Dateiserver (wie bisher): der eingetragene – sonst der vorhandene Ordner, der mit der Projektnummer
 *  beginnt („A999“ → „A999 Bauportal Test“, Unterprojekte im Ordner des Hauptprojekts). null: keiner da oder die Ablage ist nicht
 *  eingerichtet. Gefundenes wird kurz gemerkt (der Dateiserver wird nicht bei jedem Klick gefragt). */
/** Was in einem Ordner der Ablage liegt – null, wenn es ihn nicht gibt. */
async function ordnerIn(z: Zugang, pfad: string): Promise<Eintrag[] | null> {
  try { return ((await (await dienst('/liste', { zugang: z, pfad: sauber(pfad) })).json()) as { eintraege: Eintrag[] }).eintraege; }
  catch (err) { if (err instanceof Dienstfehler && err.status === 404) return null; throw err; }
}
const gefunden = new Map<string, { bis: number; pfad: string | null }>();
export async function ordnerDesProjekts(db: Db, p: Projektdaten | undefined): Promise<string | null> {
  if (!p) return null;
  if (String(p.ordner ?? '').trim()) return String(p.ordner);
  const nummer = String(p.nummer ?? '').trim(), code = kuerzel(nummer);
  if (!code) return null;
  const g = gefunden.get(code);
  if (g && g.bis > Date.now()) return g.pfad;
  if (!(await db.query('select freigabe from o_ablage where id = $1', [ABLAGE_ID])).rows[0]?.freigabe) return null;
  const z = await zugang(db);
  const pfad = await projektPfad(code, '', async (o) => ((await ordnerIn(z, o)) ?? []).filter((x) => x.ordner).map((x) => x.name));
  const da = !!pfad && !pfad.split('/').includes('') && (await ordnerIn(z, pfad)) !== null ? pfad : null;
  gefunden.set(code, { bis: Date.now() + (da ? 10 : 1) * 60000, pfad: da });
  return da;
}
/** Stand einer Datei im Projektordner („Größe|geändert“) aus der Liste ihres Ordners – ohne sie zu lesen (Spiegel des Partnerportals:
 *  nur schicken, was sich geändert hat). null: nicht da. */
export async function dateiStand(db: Db, p: Projektdaten | undefined, pfad: string): Promise<string | null> {
  const ordner = await ordnerDesProjekts(db, p);
  if (!ordner) return null;
  const teile = sauber(pfad).split('/'), name = teile.pop()!;
  const e = ((await ordnerIn(await zugang(db), sauber(ordner, ...teile))) ?? []).find((x) => !x.ordner && x.name === name);
  return e ? `${e.groesse}|${e.geaendert}` : null;
}
/** Ordner des Projekts auf dem Dateiserver – nur, wenn die Person das Projekt sehen darf (das entscheidet die Datenbank). */
export async function projektordnerVon(db: Db, wer: Absender, projekt: unknown): Promise<string> {
  const z = await alsBenutzer(db, wer, async (c) => (await c.query('select nummer, ordner from o_projekt where id = $1 and not geloescht', [istKennung(projekt) ? projekt : null])).rows[0]);
  if (!z) throw new Dienstfehler('Das Projekt gibt es nicht oder du darfst es nicht sehen', 404);
  const ordner = await ordnerDesProjekts(db, z);
  if (!ordner) throw new Dienstfehler(KEIN_ORDNER, 409);
  return ordner;
}
/** Wo Dateien einer Ansicht liegen: Zugang zur Freigabe und Ordner darin. Projekte liegen in der Freigabe der Ablage; „Mein Ordner“
 *  (projekt = „ich“) kann eine eigene Freigabe haben. eigen: der persönliche Ordner (keine gespeicherte Liste, ohne Recht „Dokumente“). */
export interface Ort { zugang: Zugang; ordner: string; eigen?: boolean; akte?: string }
/** Personalakte (wie bisher): „Büro/Personal/<Name>“ in der Ablage, darin die Ordner des Büros (beim ersten Öffnen angelegt). Sehen und
 *  ändern nur, wer Personal pflegt; jedes Öffnen steht im Einsichtsprotokoll (kern_personal_einsicht). */
export const AKTE_WURZEL = 'Büro/Personal';
/** Dateien zu Wiki-Einträgen (wie bisher „02 Wiki“ der Freigabe „Bauportal“): „Büro/Wiki/<Ordner>“ in der Ablage, Ordner aus dem Titel,
 *  beim ersten Öffnen am Eintrag festgehalten (wie bei der Akquise) */
export const WIKI_WURZEL = 'Büro/Wiki';
/** Ordner einer Akquise (wie bisher): „Akquise/<Ordner>“, archiviert „Akquise/_Archiv/<Ordner>“ – Archivieren verschiebt den Ordner mit.
 *  Wie die beiden heißen, steht in den Einstellungen Akquise (Verwaltung → Apps → Akquise). */
export const akquiseOrdner = async (db: Db, a: { name: string; ordner: string; archiviert?: boolean }) => {
  const n = akquiseOrdnerNamen((await db.query('select ordner, archiv from o_akquise_einstellung where id = $1', [AKQUISE_EINSTELLUNG_ID])).rows[0]);
  return sauber(n.ordner, a.archiviert ? n.archiv : '', ordnerName(String(a.ordner || a.name || '')) || 'Akquise');
};
export const MEIN = 'ich';
/** Wurzel der Benutzerordner (wie bisher „ordner_benutzer“, GO 19.11.2026): „\\Server\Freigabe[\Pfad]“ = eigene Freigabe, sonst ein
 *  Pfad in der Ablage; leer = Freigabe „Benutzer“ auf dem Server der Ablage. Angemeldet wird mit den Zugangsdaten der Ablage. */
export async function benutzerWurzel(db: Db): Promise<{ zugang: Zugang; pfad: string; text: string }> {
  const a = await zugang(db), w = String((await db.query('select benutzerordner from o_ablage where id = $1', [ABLAGE_ID])).rows[0]?.benutzerordner ?? '').trim();
  const m = /^[\\/]{2}([^\\/]+)[\\/]+([^\\/]+)(?:[\\/]+(.*))?$/.exec(w);
  if (m) return { zugang: { ...a, freigabe: `\\\\${m[1]}\\${m[2]}` }, pfad: sauber(m[3] ?? ''), text: w };
  if (w) return { zugang: a, pfad: sauber(w), text: `${a.freigabe}\\${w.replace(/\//g, '\\')}` };
  const server = /^[\\/]{2}([^\\/]+)/.exec(a.freigabe)?.[1] ?? '';
  return { zugang: { ...a, freigabe: `\\\\${server}\\Benutzer` }, pfad: '', text: `\\\\${server}\\Benutzer` };
}
/** Der eigene Ordner – sehen und ändern nur die Person selbst (auch Administrator:innen nicht): deshalb nicht am Objekt Benutzer:in. */
export async function meinOrdner(db: Db, wer: Absender): Promise<string> {
  return String((await db.query('select ordner from kern_meinordner where benutzer = $1', [wer.id])).rows[0]?.ordner ?? '');
}
export async function ortVon(db: Db, wer: Absender, projekt: unknown): Promise<Ort> {
  if (projekt === MEIN) {
    const o = await meinOrdner(db, wer);
    if (!o) throw new Dienstfehler('Noch kein eigener Ordner – unter Mein Konto festlegen', 409);
    const w = await benutzerWurzel(db);
    return { zugang: w.zugang, ordner: sauber(w.pfad, o), eigen: true };
  }
  if (typeof projekt === 'string' && projekt.startsWith('akte:')) {
    const uid = projekt.slice(5);
    if (!(await darf(db, wer, 'personal_person', 'schreiben'))) throw new Dienstfehler('Die Personalakte sieht nur, wer Personal pflegt', 403);
    const n = ordnerName(String((await db.query('select name from "o_benutzer" where id = $1', [istKennung(uid) ? uid : null])).rows[0]?.name ?? ''));
    if (!n) throw new Dienstfehler('Die Person gibt es nicht', 404);
    return { zugang: await zugang(db), ordner: sauber(AKTE_WURZEL, n), eigen: true, akte: uid };
  }
  if (typeof projekt === 'string' && projekt.startsWith('wiki:')) {   // Wiki: Dateien unter „Büro/Wiki/<Ordner>“, kein Projekt
    const w = await alsBenutzer(db, wer, async (c) => (await c.query('select titel, text, ordner from "o_wiki_eintrag" where id = $1 and not geloescht', [istKennung(projekt.slice(5)) ? projekt.slice(5) : null])).rows[0]) as { titel: string | null; text: string | null; ordner: string | null } | undefined;
    if (!w) throw new Dienstfehler('Den Wiki-Eintrag gibt es nicht oder du darfst ihn nicht sehen', 404);
    return { zugang: await zugang(db), ordner: sauber(WIKI_WURZEL, ordnerName(String(w.ordner || w.titel || w.text || '').slice(0, 80)) || 'Eintrag'), eigen: true };
  }
  if (typeof projekt === 'string' && projekt.startsWith('akquise:')) {   // Akquise (wie bisher): Dateien unter „Akquise/<Ordner>“, kein Projekt
    const a = await alsBenutzer(db, wer, async (c) => (await c.query('select name, ordner, archiviert from "o_akquise" where id = $1 and not geloescht', [istKennung(projekt.slice(8)) ? projekt.slice(8) : null])).rows[0]) as { name: string; ordner: string; archiviert: boolean } | undefined;
    if (!a) throw new Dienstfehler('Die Akquise gibt es nicht oder du darfst sie nicht sehen', 404);
    return { zugang: await zugang(db), ordner: await akquiseOrdner(db, a), eigen: true };
  }
  return { zugang: await zugang(db), ordner: await projektordnerVon(db, wer, projekt) };
}
/** Einsichtsprotokoll der Personalakte (wie bisher: wer, wen, was – nie ein Inhalt) */
export const akteProtokoll = (db: Db, wer: Absender, o: Ort, was: string) => (o.akte ? db.query('insert into kern_personal_einsicht (wer, wen, feld, was) values ($1, $2, $3, $4)', [wer.id, o.akte, 'akte', was.slice(0, 300)]) : undefined);
/** Vorschaubild aus der Datenbank senden (Foto, Dokument) – wer es sehen darf, hat der Aufrufer geprüft. */
export async function vorschauSenden(db: Db, reply: FastifyReply, id: string, darf: boolean): Promise<FastifyReply> {
  const bild = darf ? (await db.query('select bild from kern_vorschau where id = $1', [id])).rows[0]?.bild as Buffer | undefined : undefined;
  if (!bild) return reply.code(404).send({ fehler: 'Das gibt es nicht (mehr)' });
  return reply.header('content-type', 'image/jpeg').header('cache-control', 'private, max-age=86400').header('x-content-type-options', 'nosniff').send(bild);
}
const DATEIARTEN: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
/** Original senden (Foto, Dokument): im Browser zeigen, was er kann, sonst herunterladen. */
export async function originalSenden(db: Db, reply: FastifyReply, d: { projekt: string; nummer: string | null; ordner: string | null; ort: string; pfad: string; name: string } | undefined): Promise<FastifyReply> {
  if (!d) return reply.code(404).send({ fehler: 'Das gibt es nicht (mehr)' });
  const strom = await originalLesen(db, { projekt: d.projekt, projektdaten: d, ort: d.ort, pfad: d.pfad });
  const art = DATEIARTEN[endungVon(d.name)];
  return reply.header('content-type', art ?? 'application/octet-stream').header('content-disposition', `${art ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.name)}`)
    .header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff').send(strom);
}
export { Dienstfehler };

export const sauber = (...teile: string[]) => teile.flatMap((t) => t.split(/[\\/]+/)).filter(Boolean).join('/');
/** Pfad einer Datei im Projektordner aus einer Anfrage – ohne „..“ und „.“ */
export function dateipfad(p: unknown): string {
  const s = sauber(String(p ?? ''));
  if (!s || s.split('/').some((t) => t === '..' || t === '.')) throw new Dienstfehler('Datei fehlt', 400);
  return s;
}

const ARTEN: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', txt: 'text/plain; charset=utf-8' };

/** Ein Schritt in der Ablage (Pläne & Dateien, Rückgängig, Ablage aufräumen): Pfade relativ zum Ordner des Projekts. */
export type Schritt = { art: 'verschieben' | 'kopieren' | 'umbenennen' | 'ordner' | 'loeschen' | 'wiederherstellen'; projekt: string; pfade?: string[]; ziel?: string; zielProjekt?: string; name?: string };
/** Schritte nacheinander ausführen – zurück kommen ihre Gegenschritte (in umgekehrter Reihenfolge), für Rückgängig. */
export type SchritteAusfuehren = (wer: Benutzer, liste: Schritt[]) => Promise<{ neu: string[]; zurueck: Schritt[] }>;

export function ablageRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): SchritteAusfuehren {
  const { db } = e;
  const nurLesen = e.umgebung === 'test';   // der Testserver verändert die Ablage nie
  const projektordner = (wer: Benutzer, projekt: unknown) => projektordnerVon(db, wer, projekt);
  const ortHolen = (wer: Benutzer, projekt: unknown) => ortVon(db, wer, projekt);

  // Eingangsordner (Scans vom Kopierer): zeigen, Datei holen, nach dem Ablegen in den Unterordner „verarbeitet“ –
  // der Testserver zeigt und liest nur, verschoben wird nur auf der Produktion.
  const eingang = async (req: FastifyRequest) => {
    if (!(await darf(db, req.benutzer!, 'dokument', 'schreiben'))) throw new Ablehnung('Dazu fehlt dir das Recht');
    const z = (await db.query('select eingang, eingang_fertig from o_ablage where id = $1', [ABLAGE_ID])).rows[0];
    if (!z?.eingang) throw new Dienstfehler('Der Eingangsordner ist noch nicht eingerichtet (Verwaltung → Ablage)', 409);
    return { ordner: sauber(z.eingang as string), fertig: sauber(z.eingang as string, (z.eingang_fertig as string) || 'verarbeitet') };
  };
  const dateiImEingang = (q: unknown) => { const n = String((q as { name?: unknown } | null)?.name ?? ''); if (!n || /[\\/]/.test(n)) throw new Ablehnung('Ungültiger Dateiname'); return n; };
  app.get('/api/eingang', { preHandler: e.nurAngemeldet }, async (req) => {
    const o = await eingang(req);
    const r = (await (await dienst('/liste', { zugang: await zugang(db), pfad: o.ordner })).json()) as { eintraege: Eintrag[] };
    return { dateien: r.eintraege.filter((x) => !x.ordner), nurLesen, fertig: o.fertig };
  });
  app.get('/api/eingang/datei', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const o = await eingang(req), name = dateiImEingang(req.query);
    const r = await dienst('/datei', { zugang: await zugang(db), pfad: sauber(o.ordner, name) });
    return reply.header('content-type', 'application/octet-stream').header('cache-control', 'private, no-store').send(Readable.fromWeb(r.body as never));
  });
  app.post('/api/eingang/fertig', { preHandler: e.nurAngemeldet }, async (req) => {
    const o = await eingang(req), name = dateiImEingang(req.body);
    if (nurLesen) return { verschoben: false };
    await dienst('/verschieben', { zugang: await zugang(db), pfad: sauber(o.ordner, name), nach: o.fertig });
    return { verschoben: true };
  });

  app.get('/api/ablage/zustand', { preHandler: e.nurAngemeldet }, async () => {
    const z = (await db.query('select freigabe from o_ablage where id = $1', [ABLAGE_ID])).rows[0];
    return { eingerichtet: !!z?.freigabe, kennwortGesetzt: (await geheimnisLesen(db, 'ablage.kennwort')) !== null, nurLesen };
  });

  // VPN-Tunnel zum Büro (08.12.2026): Stand des Dienstes „tunnel“ über den Dateidienst – an: false, wenn keiner eingerichtet ist
  app.get('/api/ablage/tunnel', { preHandler: e.nurAngemeldet }, async (req) => {
    await pruefeBereich(e.db, req, 'ablage', 'lesen');
    return (await dienst('/tunnel', {}, 10000)).json();
  });

  app.post('/api/ablage/kennwort', { preHandler: e.nurAngemeldet }, async (req) => {
    await pruefeBereich(e.db, req, 'zugaenge', 'schreiben');
    await geheimnisSetzen(db, 'ablage.kennwort', kennwortAus(req.body));
    return { ok: true };
  });

  app.post('/api/ablage/pruefen', { preHandler: e.nurAngemeldet }, async (req) => {
    await pruefeBereich(e.db, req, 'ablage', 'lesen');
    const r = (await (await dienst('/liste', { zugang: await zugang(db), pfad: '' })).json()) as { eintraege: Eintrag[] };
    return { ok: true, ordner: r.eintraege.filter((x) => x.ordner).length, dateien: r.eintraege.filter((x) => !x.ordner).length };
  });

  // Projektordner nach der Projektvorlage des Büros (wie bisher, nach „Anlegen“ eines Projekts): Zustand fürs Fenster und Anlegen.
  // neu (Ordner fehlt) · leer · dateien (nur lose Dateien) – dann wird gefragt; fertig (hat schon Unterordner – bleibt, wird nur
  // zugeordnet) · ohne_vorlage. Angelegt wird nur, was die Vorlage hergibt; verschoben nur lose Dateien in Ordner der Vorlage.
  // wunsch: abweichend vom Vorschlag ein anderer Ort (08.12.2026, „Projektordner anlegen“ → „ändern …“) – nur Pfade in der Freigabe
  // kuerzelWunsch (08.12.2026): Kürzel für Ordner und Dateien der Vorlage – sonst Vorschlag aus Projektnummer oder Ordnername
  const ordnerstand = async (wer: Benutzer, projekt: unknown, wunsch?: unknown, kuerzelWunsch?: unknown) => {
    if (!(await darf(db, wer, 'projekt', 'schreiben'))) throw new Dienstfehler('Dazu fehlt dir das Recht', 403);
    const pr = await alsBenutzer(db, wer, async (c) => (await c.query('select nummer, name, ordner from o_projekt where id = $1 and not geloescht', [istKennung(projekt) ? projekt : null])).rows[0]);
    if (!pr) throw new Dienstfehler('Das Projekt gibt es nicht oder du darfst es nicht sehen', 404);
    const z = await zugang(db);
    const nummer = String(pr.nummer ?? '').trim(), eigen = ordnerName(`${nummer} ${String(pr.name ?? '')}`.trim()) || 'Projekt';
    const anders = wunsch == null || wunsch === '' ? '' : dateipfad(wunsch);
    const pfad = anders || (pr.ordner ? sauber(String(pr.ordner)) : await projektPfad(kuerzelVorschlag(nummer, eigen), eigen,
      async (p) => ((await ordnerIn(z, p)) ?? []).filter((x) => x.ordner).map((x) => x.name)));
    const code = kuerzelWunsch == null ? kuerzelVorschlag(nummer, pfad.split('/').pop() ?? '') : ordnerName(String(kuerzelWunsch)).replace(/\s+/g, '').slice(0, 20);
    const da = await ordnerIn(z, pfad);
    const aus = { pfad, kuerzel: code, testserver: nurLesen, ordner: [] as string[], dateien: [] as { name: string; ziel: string }[], vorlage: '', kopien: [] as [string, string][] };
    if (da?.some((x) => x.ordner)) return { ...aus, zustand: 'fertig' as const, zugeordnet: !!pr.ordner };
    const eingestellt = String((await db.query('select projektvorlage from o_ablage where id = $1', [ABLAGE_ID])).rows[0]?.projektvorlage ?? '').trim();
    const vorlage = eingestellt ? sauber(eingestellt) : vorlageFinden(((await ordnerIn(z, '')) ?? []).filter((x) => x.ordner).map((x) => x.name));
    if (!vorlage) return { ...aus, zustand: 'ohne_vorlage' as const, zugeordnet: !!pr.ordner };
    const baum = ((await (await dienst('/baum', { zugang: z, pfad: vorlage }, 120000)).json()) as { eintraege: Baumeintrag[] }).eintraege;
    const plan = vorlagePlan(baum, code);
    const dateien = (da ?? []).filter((x) => !x.ordner).map((x) => ({ name: x.name, ziel: einsortieren(x.name, plan.ordner) }));
    return { ...aus, vorlage, ordner: plan.ordner, kopien: plan.kopien, dateien, zustand: (!da ? 'neu' : dateien.length ? 'dateien' : 'leer') as 'neu' | 'leer' | 'dateien', zugeordnet: !!pr.ordner };
  };
  app.get('/api/ablage/projektordner', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { projekt?: string; pfad?: string; kuerzel?: string };
    const { kopien: _k, ...s } = await ordnerstand(req.benutzer!, q.projekt, q.pfad, q.kuerzel); return s;
  });
  app.post('/api/ablage/projektordner', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const b = (req.body ?? {}) as { projekt?: string; pfad?: string; kuerzel?: string; zuordnung?: { name?: string; ziel?: string }[] };
    const s = await ordnerstand(req.benutzer!, b.projekt, b.pfad, b.kuerzel);
    // am gewählten Ort gibt es schon einen eingerichteten Ordner: nichts anlegen – er wird nur zugeordnet
    if (b.pfad && s.zustand === 'fertig') return { testserver: nurLesen, pfad: s.pfad, ordner: 0, dateien: 0, einsortiert: 0, fehler: [], vorhanden: true };
    if (s.zustand !== 'neu' && s.zustand !== 'leer' && s.zustand !== 'dateien') return reply.code(409).send({ fehler: 'Der Projektordner ist schon eingerichtet – es wurde nichts geändert.' });
    if (nurLesen) return { testserver: true, pfad: s.pfad, ordner: 0, dateien: 0, einsortiert: 0, fehler: [] };
    const r = (await (await dienst('/vorlage', { zugang: await zugang(db), pfad: s.pfad, vorlage: s.vorlage, ordner: s.ordner, kopien: s.kopien }, 300000)).json()) as { ordner: number; dateien: number; fehler: string[] };
    const lose = new Set(s.dateien.map((d) => d.name)), erlaubt = new Set(s.ordner);
    let einsortiert = 0;
    for (const x of b.zuordnung ?? []) {
      const name = String(x?.name ?? ''), ziel = String(x?.ziel ?? '');
      if (!lose.has(name) || !erlaubt.has(ziel)) continue;   // nur lose Dateien, nur in Ordner der Vorlage – nie ein frei übergebener Pfad
      try { await dienst('/verschieben', { zugang: await zugang(db), pfad: sauber(s.pfad, name), nach: sauber(s.pfad, ziel) }); einsortiert++; }
      catch (err) { if (!(err instanceof Dienstfehler)) throw err; r.fehler.push(`${name}: ${err.message}`); }
    }
    return { testserver: false, pfad: s.pfad, ordner: r.ordner, dateien: r.dateien, einsortiert, fehler: r.fehler };
  });

  // Ordner der ganzen Freigabe durchblättern, um einem Projekt seinen Ordner zuzuordnen – für alle, die Projekte ändern dürfen.
  app.get('/api/ablage/ordner', { preHandler: e.nurAngemeldet }, async (req) => {
    if (!(await darf(db, req.benutzer!, 'projekt', 'schreiben'))) throw new Ablehnung('Dazu fehlt dir das Recht');
    const r = (await (await dienst('/liste', { zugang: await zugang(db), pfad: sauber(String((req.query as { pfad?: string }).pfad ?? '')) })).json()) as { eintraege: Eintrag[] };
    return { ordner: r.eintraege.filter((x) => x.ordner).map((x) => x.name) };
  });

  // der Ordner einer Regel, wie es ihn im Projekt schon gibt (für die Anzeige vor dem Ablegen – dieselbe Abbildung wie beim Speichern)
  app.get('/api/ablage/vorhanden', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { projekt?: string; ordner?: string };
    const z = await alsBenutzer(db, req.benutzer!, async (c) => (await c.query('select nummer, ordner from o_projekt where id = $1 and not geloescht', [istKennung(q.projekt) ? q.projekt : null])).rows[0]);
    if (!z) throw new Dienstfehler('Das Projekt gibt es nicht oder du darfst es nicht sehen', 404);
    return { ordner: await vorhandenerUnterordner(db, z, String(q.ordner ?? '').slice(0, 300)) };
  });
  app.get('/api/ablage/liste', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { projekt?: string; pfad?: string };
    const o = await ortHolen(req.benutzer!, q.projekt);
    return await (await dienst('/liste', { zugang: o.zugang, pfad: sauber(o.ordner, q.pfad ?? '') })).json();
  });

  // „Mein Ordner“ (wie bisher, GO 19.11.2026): jede Person wählt in Mein Konto einen Unterordner der Benutzerordner – kein freier Pfad,
  // also kommt niemand per Pfad in fremde Ordner. Vorgeschlagen: der Ordner mit dem eigenen Namen, wenn es ihn gibt.
  const unterordnerDerWurzel = async () => { const w = await benutzerWurzel(db); return { w, liste: ((await ordnerIn(w.zugang, w.pfad)) ?? []).filter((x) => x.ordner && !x.name.startsWith('.')).map((x) => x.name).sort((a, b) => a.localeCompare(b, 'de')) }; };
  app.get('/api/meinordner', { preHandler: e.nurAngemeldet }, async (req) => {
    const ordner = await meinOrdner(db, req.benutzer!);
    if (!(req.query as { liste?: string }).liste) return { ordner };
    // ohne eingerichtete Ablage gibt es nichts zu wählen – ein Zustand, kein Fehler: die Karte sagt es (19.12.2026, vorher 409 mit roter Meldung)
    if (!(await zugangWennDa(db))) return { ordner, fehler: 'Die Ablage ist noch nicht eingerichtet (Verwaltung → Ablage).' };
    const { w, liste } = await unterordnerDerWurzel(), name = String(req.benutzer!.name ?? '').toLowerCase();
    return { ordner, wurzel: w.text, liste, vorschlag: ordner || liste.find((x) => x.toLowerCase() === name) || liste.find((x) => name.split(/\s+/).some((t) => t.length > 2 && x.toLowerCase() === t)) || '' };
  });
  app.post('/api/meinordner', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const o = ordnerName(String((req.body as { ordner?: unknown } | null)?.ordner ?? '')).slice(0, 120);
    if (o && !(await unterordnerDerWurzel()).liste.includes(o)) return reply.code(400).send({ fehler: 'Diesen Ordner gibt es unter den Benutzerordnern nicht' });
    await db.query('insert into kern_meinordner (benutzer, ordner) values ($1, $2) on conflict (benutzer) do update set ordner = excluded.ordner', [req.benutzer!.id, o]);
    return { ordner: o };
  });

  // Alle Dateien des Projektordners mit Unterordnern (für „Pläne“ und „Alle Dateien“) – wie bisher aus der gespeicherten Liste (sofort da,
  // mit „Stand“); neu=1 liest jetzt neu ein
  app.get('/api/ablage/alle', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { projekt?: string; neu?: string };
    const o = await ortHolen(req.benutzer!, q.projekt);
    // Mein Ordner: immer frisch gelesen (die gespeicherte Liste gilt den Projektordnern der Ablage)
    if (!o.akte && /^(akquise|wiki):/.test(String(q.projekt ?? '')) && !nurLesen) await dienst('/aktion', { zugang: o.zugang, art: 'pfad', ziel: o.ordner });   // Ordner der Akquise anlegen
    if (o.akte) {   // Ordner der Akte beim ersten Öffnen anlegen (nicht am Testserver – der liest nur)
      if (!nurLesen) for (const x of AKTE_ORDNER) await dienst('/aktion', { zugang: o.zugang, art: 'pfad', ziel: sauber(o.ordner, x) });
      await akteProtokoll(db, req.benutzer!, o, 'Akte geöffnet');
    }
    if (o.eigen) return { ...((await (await dienst('/alle', { zugang: o.zugang, pfad: o.ordner }, 120000)).json()) as Record<string, unknown>), stand: new Date().toISOString() };
    return await ordnerListe(db, o.ordner, q.neu === '1');
  });
  // wie bisher: welche Vorschaubilder schon da sind, zeigt die Kachel sofort (da); die übrigen, die gerade zu sehen sind, kommen zuerst dran (Warteschlange, nicht mehr als zwei zugleich) – die
  // Kachel fragt danach mit „da“, welche fertig sind
  app.post('/api/ablage/vorschau/wunsch', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { projekt?: string; breite?: string; dateien?: { pfad: string; geaendert: string }[] };
    const o = await ortHolen(req.benutzer!, b.projekt); if (o.akte) return { ok: true };
    const breite = vorschauBreite(b.breite);
    for (const d of (b.dateien ?? []).slice(0, 60)) if (MIT_VORSCHAU.includes(endungVon(String(d.pfad)))) { const pfad = sauber(o.ordner, String(d.pfad));
      vorschauVormerken(db, o.zugang, pfad, breite, vorschauKennung(o, pfad, String(d.geaendert ?? ''), breite), true); }
    return { ok: true };
  });
  app.post('/api/ablage/vorschau/da', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { projekt?: string; breite?: string; dateien?: { pfad: string; geaendert: string }[] };
    const o = await ortHolen(req.benutzer!, b.projekt); if (o.akte) return { da: [] };
    const breite = vorschauBreite(b.breite), D = (b.dateien ?? []).slice(0, 400);
    const ids = D.map((d) => vorschauKennung(o, sauber(o.ordner, String(d.pfad)), String(d.geaendert ?? ''), breite));
    const da = new Set((await db.query('select id from kern_vorschau where id = any($1::uuid[])', [ids])).rows.map((r) => String(r.id)));
    return { da: D.filter((_, i) => da.has(ids[i]!)).map((d) => d.pfad), offen: vorschauWarten.size };
  });

  app.get('/api/ablage/vorschau', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { projekt?: string; pfad?: string; geaendert?: string; breite?: string };
    const breite = vorschauBreite(q.breite);
    const o = await ortHolen(req.benutzer!, q.projekt);
    if (o.akte) return reply.code(404).send({ fehler: 'In der Personalakte gibt es keine Vorschaubilder' });   // nichts aus der Akte in der Datenbank
    const pfad = sauber(o.ordner, q.pfad ?? ''), id = vorschauKennung(o, pfad, q.geaendert ?? '', breite);
    let bild = (await db.query('select bild from kern_vorschau where id = $1', [id])).rows[0]?.bild as Buffer | undefined;
    if (!bild) bild = await vorschauErzeugen(db, o.zugang, pfad, breite, id);
    return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'private, max-age=604800, immutable').header('X-Content-Type-Options', 'nosniff').send(bild);
  });

  // Skizze „in den Plan übernehmen“ (E3, entschieden 29.11.2026): das PDF mit den Kommentaren neben den Plan –
  // „<Plan> kommentiert am TT.MM.JJJJ.pdf“, kein neuer Planindex; der Plan selbst bleibt, wie er ist
  app.post('/api/ablage/kommentiert', { preHandler: e.nurAngemeldet, bodyLimit: 80 * 1024 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as { projekt?: string; pfad?: string; inhalt?: string };
    const daten = Buffer.from(String(b.inhalt ?? ''), 'base64'), pfad = sauber(String(b.pfad ?? ''));
    if (daten.subarray(0, 5).toString() !== '%PDF-' || !/\.pdf$/i.test(pfad)) return reply.code(400).send({ fehler: 'Übernehmen geht nur mit einem PDF' });
    const ordner = await projektordner(req.benutzer!, b.projekt);
    const hindernis = await ablageHindernis(db, e.umgebung, { ordner });
    if (hindernis) return reply.code(409).send({ fehler: hindernis });
    const teile = pfad.split('/'), datei = teile.pop()!;
    const tag = new Date().toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' });
    const wo = await ablegen(db, { umgebung: e.umgebung, projekt: String(b.projekt), projektdaten: { ordner }, unterordner: teile.join('/'), name: `${datei.replace(/\.pdf$/i, '')} kommentiert am ${tag}.pdf`, daten });
    return { pfad: wo.pfad };
  });

  // Angaben aus einer Datei (wie bisher in den Details): Fotodaten, PDF, Office – gemerkt je Stand der Datei; beim Aufnahmeort die nächste
  // Baustelle (Koordinaten der Projekte nach „PLZ Ort“, wie für den Umkreis)
  // Gespeicherte Mail (.eml) ansehen wie im Postfach (Wunsch 11.12.2026): Kopf, Text, Anhänge; das HTML wie bei den Mails sicher gemacht
  // (Skripte weg, fremde Bilder erst auf Wunsch), eingebettete Bilder (cid) eingesetzt
  app.get('/api/ablage/mail', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { projekt?: string; pfad?: string; bilder?: string };
    const o = await ortHolen(req.benutzer!, q.projekt);
    if (o.akte) return reply.code(404).send({ fehler: 'Mails der Personalakte werden hier nicht gezeigt – bitte herunterladen' });
    const m = (await (await dienst('/mail', { zugang: o.zugang, pfad: sauber(o.ordner, q.pfad ?? '') }, 120000)).json()) as
      { von: string; an: string; cc: string; betreff: string; datum: string; text: string; html: string; bilder: { cid: string; typ: string; daten: string }[]; anhaenge: { name: string; groesse: number }[] };
    const roh = m.html ? cidEinsetzen(m.html, m.bilder) : '';
    return { von: m.von, an: m.an, cc: m.cc, betreff: m.betreff, datum: m.datum, text: m.text, anhaenge: m.anhaenge,
      html: roh ? mailHtmlSicher(roh, q.bilder === '1') : '', fremdeBilder: mailHatFremdeBilder(roh) };
  });
  app.get('/api/ablage/info', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { projekt?: string; pfad?: string; stand?: string };
    const o = await ortHolen(req.benutzer!, q.projekt);
    if (o.akte) return reply.code(404).send({ fehler: 'Angaben aus Dokumenten der Personalakte werden nicht gelesen' });
    const pfad = sauber(o.ordner, q.pfad ?? ''), schluessel = `${o.eigen ? `${o.zugang.freigabe}|` : ''}${pfad}|${q.stand ?? ''}`;
    let info = (await db.query('select info from kern_dateiinfo where schluessel = $1', [schluessel])).rows[0]?.info as { gruppen: unknown[]; gps: [number, number] | null } | undefined;
    if (!info) {
      info = (await (await dienst('/info', { zugang: o.zugang, pfad }, 120000)).json()) as { gruppen: unknown[]; gps: [number, number] | null };
      await db.query('insert into kern_dateiinfo (schluessel, info) values ($1, $2) on conflict (schluessel) do update set info = excluded.info', [schluessel, JSON.stringify(info)]);
    }
    if (!info.gps) return info;
    const orte = (await db.query(`select p.id, coalesce(nullif(p.nummer, '') || ' ', '') || p.name as name, o.lat, o.lon from o_projekt p
      join kern_ort o on o.schluessel = trim(coalesce(p.plz, '') || ' ' || coalesce(p.ort, '')) where not p.geloescht and o.lat is not null`)).rows as { id: string; name: string; lat: number; lon: number }[];
    const m = (o: { lat: number; lon: number }) => entfernung(info!.gps!, [o.lat, o.lon]), n = orte.sort((a, b) => m(a) - m(b))[0];
    return n ? { ...info, naehe: { projekt: n.name, meter: Math.round(m(n)), eigenes: n.id === q.projekt } } : info;
  });

  // Dateien ändern wie bisher in „Alle Dateien“: Kopieren, Verschieben (auch in ein anderes Projekt), Umbenennen, Neuer Ordner, Löschen in
  // den Papierkorb (30 Tage), Wiederherstellen. Jede Aktion gibt die Schritte zurück, mit denen Rückgängig sie umkehrt. Der Testserver
  // ändert die Ablage nie.
  const ordnerVon = (pf: string) => pf.split('/').slice(0, -1).join('/');
  /** Die Dokumente im Bauportal folgen ihrer Datei (Wunsch 07.12.2026): wird eine Datei im Projektordner verschoben, umbenannt, in den
   *  Papierkorb gelegt oder wiederhergestellt, zeigt das Dokument danach auf den neuen Pfad – an der LV-Position verschwindet es mit dem
   *  Papierkorb und kommt mit Rückgängig zurück. Auch ein ganzer Ordner nimmt die Dokumente darin mit. */
  const dokumenteNachziehen = async (wer: Benutzer, projekt: string, paare: [string, string][]) => {
    if (!istKennung(projekt) || !paare.length) return;
    const alt = paare.map(([a]) => a);
    const treffer = await alsBenutzer(db, wer, async (c) => (await c.query(`select id, pfad from "o_dokument" where projekt = $1 and ort = 'ablage' and not geloescht
      and (pfad = any($2) or exists (select 1 from unnest($2::text[]) o where pfad like o || '/%'))`, [projekt, alt])).rows) as { id: string; pfad: string }[];
    const befehle = treffer.flatMap((d) => { const p = paare.find(([a]) => d.pfad === a || d.pfad.startsWith(`${a}/`)); return p ? [{ id: randomUUID(), objekt: 'dokument', art: 'aendern' as const, objektId: d.id, werte: { pfad: p[1] + d.pfad.slice(p[0].length) } }] : []; });
    if (befehle.length) { await vorgangAusfuehren(db, e.register, wer, befehle); e.nachBefehlen(); }
  };
  const ausfuehrenAktion = async (wer: Benutzer, s: Schritt): Promise<{ neu: string[]; zurueck: Schritt[] }> => {
    if (nurLesen) throw new Ablehnung('Der Testserver darf den Dateiserver nur lesen – Dateien ändern geht auf dem Produktivserver');
    const zielP = s.zielProjekt || s.projekt;
    // im eigenen Ordner darf man immer; sobald ein Projekt beteiligt ist, braucht es das Recht „Dokumente schreiben“
    if ((s.projekt !== MEIN || zielP !== MEIN) && !(await darf(db, wer, 'dokument', 'schreiben'))) throw new Ablehnung('Dateien ändern darf, wer Dokumente schreiben darf');
    const q = await ortHolen(wer, s.projekt), zo = zielP === s.projekt ? q : await ortHolen(wer, zielP), quelle = q.ordner, ziel = zo.ordner;
    for (const o of new Set([q, zo])) await akteProtokoll(db, wer, o, `${s.art}: ${(s.pfade ?? []).join(', ') || s.name || ''}`);
    const voll = (o: string, pf: string) => sauber(o, pf), relZiel = (pf: string) => pf.slice(sauber(ziel, '').length + 1);
    const pfade = (s.pfade ?? []).map((x) => sauber(x));
    if (pfade.some((x) => !x || x === PAPIERKORB) && s.art !== 'ordner') throw new Ablehnung('Bitte Dateien oder Ordner wählen');
    const los = async (b: Record<string, unknown>) => ((await (await dienst('/aktion', { zugang: q.zugang, ...b }, 600000)).json()) as { neu: string[] }).neu;
    if (s.art === 'loeschen') {   // in den Papierkorb, mit dem Ordner, aus dem es kam
      const neu: string[] = [];
      for (const x of pfade) neu.push(...(await los({ art: 'verschieben', pfade: [voll(quelle, x)], ziel: voll(quelle, [PAPIERKORB, ordnerVon(x)].filter(Boolean).join('/')) })));
      const rel = neu.map((n) => n.slice(sauber(quelle, '').length + 1));
      await dokumenteNachziehen(wer, s.projekt, rel.map((n, i) => [pfade[i]!, n]));
      return { neu: rel, zurueck: rel.map((n, i) => ({ art: 'verschieben', projekt: s.projekt, pfade: [n], ziel: ordnerVon(pfade[i]!) })) };
    }
    if (s.art === 'wiederherstellen') {
      const neu: string[] = [];
      for (const x of pfade) neu.push(...(await los({ art: 'verschieben', pfade: [voll(quelle, x)], ziel: voll(quelle, ordnerVon(x.slice(PAPIERKORB.length + 1))) })));
      const rel = neu.map((n) => n.slice(sauber(quelle, '').length + 1));
      await dokumenteNachziehen(wer, s.projekt, rel.map((n, i) => [pfade[i]!, n]));
      return { neu: rel, zurueck: rel.map((n) => ({ art: 'loeschen', projekt: s.projekt, pfade: [n] })) };
    }
    if (s.art === 'umbenennen') {
      const neu = (await los({ art: 'umbenennen', pfade: [voll(quelle, pfade[0]!)], name: s.name ?? '' })).map((n) => n.slice(sauber(quelle, '').length + 1));
      if (neu[0]) await dokumenteNachziehen(wer, s.projekt, [[pfade[0]!, neu[0]]]);
      return { neu, zurueck: [{ art: 'umbenennen', projekt: s.projekt, pfade: neu, name: pfade[0]!.split('/').pop() }] };
    }
    if (s.art === 'ordner') {
      const neu = (await los({ art: 'ordner', ziel: voll(quelle, s.ziel ?? ''), name: s.name ?? '' })).map((n) => n.slice(sauber(quelle, '').length + 1));
      return { neu, zurueck: neu.map((n) => ({ art: 'loeschen', projekt: s.projekt, pfade: [n] })) };
    }
    // zwischen zwei Freigaben (Mein Ordner ↔ Projekt): die Freigabe des Ziels geht mit, der Pfad am Ziel gilt in ihr
    const andere = zo.zugang.freigabe !== q.zugang.freigabe ? { zielFreigabe: zo.zugang.freigabe } : {};
    const neu = (await los({ art: s.art, pfade: pfade.map((x) => voll(quelle, x)), ziel: voll(ziel, s.ziel ?? ''), ...andere })).map(relZiel);
    if (s.art === 'verschieben' && zielP === s.projekt) await dokumenteNachziehen(wer, s.projekt, neu.map((n, i) => [pfade[i]!, n]));
    return { neu, zurueck: s.art === 'kopieren' ? [{ art: 'loeschen', projekt: zielP, pfade: neu }]
      : neu.map((n, i) => ({ art: 'verschieben', projekt: zielP, pfade: [n], ziel: ordnerVon(pfade[i]!), zielProjekt: s.projekt })) };
  };
  // Akquise archivieren bzw. zurückholen (wie bisher): der Haken und der Ordner auf dem Dateiserver (nach „Akquise/_Archiv“ und zurück)
  // in einem Schritt – Rückgängig ruft dasselbe umgekehrt. Am Testserver nur der Haken (der Dateiserver wird dort nur gelesen).
  app.post('/api/akquise/archiv', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { id?: string; an?: boolean }, wer = req.benutzer!, an = b.an === true;
    if (!(await darf(db, wer, 'akquise', 'schreiben'))) throw new Ablehnung('Archivieren darf, wer die Akquise schreiben darf');
    const a = await alsBenutzer(db, wer, async (c) => (await c.query('select name, ordner, archiviert from "o_akquise" where id = $1 and not geloescht', [istKennung(b.id) ? b.id : null])).rows[0]) as { name: string; ordner: string; archiviert: boolean } | undefined;
    if (!a) throw new Ablehnung('Die Akquise gibt es nicht');
    if (!!a.archiviert === an) return { ok: true };
    if (!nurLesen) {
      const z = await zugang(db), von = await akquiseOrdner(db, a), nach = await akquiseOrdner(db, { ...a, archiviert: an });
      if (await ordnerIn(z, von)) await dienst('/aktion', { zugang: z, art: 'verschieben', pfade: [von], ziel: nach.split('/').slice(0, -1).join('/') });
    }
    await vorgangAusfuehren(db, e.register, wer, [{ id: randomUUID(), objekt: 'akquise', art: 'aendern', objektId: String(b.id), werte: { archiviert: an } }]);
    e.nachBefehlen();
    return { ok: true };
  });
  // Projekt archivieren bzw. zurückholen (Wunsch 14.12.2026, wie die Akquise): Status und Projektordner in einem Schritt – der Ordner wandert in
  // das Archiv der Ablage (Verwaltung → Ablage, leer: „Archiv“) und beim Zurückholen dorthin, wo er vorher lag. Am Testserver nur der Status.
  app.post('/api/projekt/archiv', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { id?: string; an?: boolean; status?: string }, wer = req.benutzer!, an = b.an === true;
    const p = await alsBenutzer(db, wer, async (c) => (await c.query('select id, nummer, name, ordner, ordner_vorher, status from "o_projekt" where id = $1 and not geloescht', [istKennung(b.id) ? b.id : null])).rows[0]) as Projektdaten & { ordner_vorher: string | null; status: string | null } | undefined;
    if (!p) throw new Ablehnung('Das Projekt gibt es nicht oder du darfst es nicht sehen');
    if (!(await darf(db, wer, 'projekt', 'schreiben', String(b.id)))) throw new Ablehnung('Archivieren darf, wer das Projekt schreiben darf');
    if ((p.status === 'archiviert') === an) return { ok: true };
    const werte: Record<string, string | null> = { status: an ? 'archiviert' : (b.status && b.status !== 'archiviert' ? b.status : 'aktiv') };
    const von = nurLesen ? null : await ordnerDesProjekts(db, p).catch(() => null);
    if (von) {
      const z = await zugang(db);
      if (await ordnerIn(z, von)) {
        const archiv = sauber(String((await db.query('select archiv from o_ablage where id = $1', [ABLAGE_ID])).rows[0]?.archiv ?? '').trim() || 'Archiv');
        const ziel = an ? archiv : (p.ordner_vorher ? p.ordner_vorher.split('/').slice(0, -1).join('/') : '');
        const r = await (await dienst('/aktion', { zugang: z, art: 'verschieben', pfade: [von], ziel })).json() as { neu?: string[] };
        werte.ordner = r.neu?.[0] ?? null;
        werte.ordner_vorher = an ? von : null;
        gefunden.clear();
      }
    }
    await vorgangAusfuehren(db, e.register, wer, [{ id: randomUUID(), objekt: 'projekt', art: 'aendern', objektId: String(b.id), werte }]);
    e.nachBefehlen();
    return { ok: true, ordner: werte.ordner ?? null };
  });
  // Dateien vom Rechner in einen Ordner legen (Drag & Drop oder „Hochladen …“) – Projekt, Mein Ordner, Personalakte; überschrieben wird nie
  app.post('/api/ablage/hochladen', { preHandler: e.nurAngemeldet, bodyLimit: 45 * 1024 * 1024 }, async (req) => {
    const b = (req.body ?? {}) as { projekt?: string; ordner?: string; name?: string; inhalt?: string };
    if (nurLesen) throw new Ablehnung('Der Testserver darf den Dateiserver nur lesen – Ablegen geht auf dem Produktivserver');
    const pr = String(b.projekt ?? '');
    if (pr.startsWith('akquise:') ? !(await darf(db, req.benutzer!, 'akquise', 'schreiben')) : pr.startsWith('wiki:') ? !(await darf(db, req.benutzer!, 'wiki_eintrag', 'schreiben')) : pr !== MEIN && !pr.startsWith('akte:') && !(await darf(db, req.benutzer!, 'dokument', 'schreiben'))) throw new Ablehnung('Ablegen darf, wer Dokumente bzw. die Akquise schreiben darf');
    const o = await ortHolen(req.benutzer!, b.projekt), name = String(b.name ?? '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').trim();
    if (!name) throw new Ablehnung('Dateiname fehlt');
    const r = (await (await dienst('/schreiben', { zugang: o.zugang, pfad: sauber(o.ordner, b.ordner ?? ''), name, inhalt: String(b.inhalt ?? '') }, 300000)).json()) as { name: string };
    await akteProtokoll(db, req.benutzer!, o, `Dokument abgelegt: ${sauber(b.ordner ?? '', r.name)}`);
    return { pfad: sauber(b.ordner ?? '', r.name) };
  });
  const schritteAusfuehren: SchritteAusfuehren = async (wer, liste) => {
    const neu: string[] = [], zurueck: Schritt[] = [];
    for (const s of liste) { const r = await ausfuehrenAktion(wer, s); neu.push(...r.neu); zurueck.unshift(...r.zurueck); }
    return { neu, zurueck };
  };
  // Ordnernamen eines vorhandenen Projektordners angleichen (08.12.2026): Unterordner und Dateien mit dem Kürzel der Vorlage („A000 …“)
  // bekommen das Kürzel des Projekts; der Stammordner heißt wie das Projekt (Projektnummer nur mit dem Schalter des Büros). Erst die
  // Vorschau (GET), umbenannt wird nur auf dem Produktivserver (POST) – gerechnet wird beide Male hier, nie aus übergebenen Pfaden.
  const namenstand = async (wer: Benutzer, projekt: unknown, kuerzelWunsch?: unknown) => {
    if (!(await darf(db, wer, 'projekt', 'schreiben'))) throw new Dienstfehler('Dazu fehlt dir das Recht', 403);
    const pr = await alsBenutzer(db, wer, async (c) => (await c.query('select nummer, name, ordner from o_projekt where id = $1 and not geloescht', [istKennung(projekt) ? projekt : null])).rows[0]);
    if (!pr) throw new Dienstfehler('Das Projekt gibt es nicht oder du darfst es nicht sehen', 404);
    if (!pr.ordner) throw new Ablehnung('Dem Projekt ist noch kein Ordner zugeordnet');
    const z = await zugang(db), pfad = sauber(String(pr.ordner)), nummer = String(pr.nummer ?? '').trim(), alt = pfad.split('/').pop() ?? '';
    const soll = ordnerName((mitProjektnummer() ? `${nummer} ${String(pr.name ?? '')}` : String(pr.name ?? '')).trim());
    const code = kuerzelWunsch == null ? kuerzelVorschlag(mitProjektnummer() ? nummer : '', soll || alt) : ordnerName(String(kuerzelWunsch)).replace(/\s+/g, '').slice(0, 20);
    const baum = ((await (await dienst('/baum', { zugang: z, pfad }, 120000)).json()) as { eintraege: Baumeintrag[] }).eintraege;
    const plan = namenPlan(baum, code);
    // Stammordner: vorgeschlagen (angehakt), wenn er nur wegen der Projektnummer vorn anders heißt; sonst zur Wahl (z. B. nach geändertem Projektnamen)
    const nurNummer = !mitProjektnummer() && !!nummer && alt === ordnerName(`${nummer} ${String(pr.name ?? '')}`.trim());
    return { pfad, kuerzel: code, vorlagenKuerzel: plan.vk, umbenennen: plan.umbenennen, stamm: soll && soll !== alt ? { alt, neu: soll, vorschlag: nurNummer } : null, testserver: nurLesen, z };
  };
  app.get('/api/ablage/ordnernamen', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { projekt?: string; kuerzel?: string };
    const { z: _z, ...s } = await namenstand(req.benutzer!, q.projekt, q.kuerzel); return s;
  });
  app.post('/api/ablage/ordnernamen', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { projekt?: string; kuerzel?: string; inhalt?: boolean; stamm?: boolean }, wer = req.benutzer!;
    const s = await namenstand(wer, b.projekt, b.kuerzel);
    if (nurLesen) return { testserver: true, umbenannt: 0, stamm: false, fehler: [] as string[] };
    const fehler: string[] = []; let umbenannt = 0, stamm = false;
    if (b.inhalt !== false) for (const x of s.umbenennen) {   // tiefste zuerst; Dokumente des Projekts ziehen mit (ausfuehrenAktion)
      try { await ausfuehrenAktion(wer, { art: 'umbenennen', projekt: String(b.projekt), pfade: [x.pfad], name: x.name }); umbenannt++; }
      catch (err) { if (!(err instanceof Dienstfehler) && !(err instanceof Ablehnung)) throw err; fehler.push(`${x.pfad}: ${err.message}`); }
    }
    if (b.stamm && s.stamm) {
      try {
        const neu = ((await (await dienst('/aktion', { zugang: s.z, art: 'umbenennen', pfade: [s.pfad], name: s.stamm.neu }, 600000)).json()) as { neu: string[] }).neu[0];
        if (neu) { await vorgangAusfuehren(db, e.register, wer, [{ id: randomUUID(), objekt: 'projekt', art: 'aendern', objektId: String(b.projekt), werte: { ordner: neu } }]); e.nachBefehlen(); stamm = true; }
      } catch (err) { if (!(err instanceof Dienstfehler)) throw err; fehler.push(`${s.stamm.alt}: ${err.message}`); }
    }
    return { testserver: false, umbenannt, stamm, fehler };
  });

  app.post('/api/ablage/aktion', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { schritte?: Schritt[] } & Partial<Schritt>;
    // Rückgängig/Wiederholen: mehrere Schritte nacheinander
    return schritteAusfuehren(req.benutzer!, b.schritte ?? [b as Schritt]);
  });

  app.get('/api/ablage/datei', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { projekt?: string; pfad?: string; laden?: string };
    const o = await ortHolen(req.benutzer!, q.projekt);
    const r = await dienst('/datei', { zugang: o.zugang, pfad: sauber(o.ordner, q.pfad ?? '') });
    await akteProtokoll(db, req.benutzer!, o, `Dokument geöffnet: ${sauber(q.pfad ?? '')}`);
    const name = sauber(q.pfad ?? '').split('/').pop() ?? 'datei';
    const art = ARTEN[name.split('.').pop()!.toLowerCase()];
    reply.header('Content-Type', art ?? 'application/octet-stream').header('Content-Length', r.headers.get('content-length') ?? undefined)
      .header('Content-Disposition', `${art && !q.laden ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`)
      .header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff');   // im Browser gezeigt werden nur PDF, Bilder und reiner Text
    return reply.send(Readable.fromWeb(r.body as never));
  });
  return schritteAusfuehren;
}
