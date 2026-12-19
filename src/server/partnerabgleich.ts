// Abgleich mit dem eigenen Server des Partnerportals (Entscheidung 06.12.2026), von der Seite des Bauportals: Ist unter
// Verwaltung → Partnerportal eine Adresse eingetragen und mit „Verbinden“ ein Schlüssel ausgetauscht (server/partnerschluessel.ts), schickt das
// Bauportal alle 30 Sekunden, was freigegeben ist (Terminpläne, Online-Angebote), und holt die Eingänge ab. Nur das Bauportal
// ruft an – der Server des Partnerportals kann das Bauportal nicht erreichen. Links auf /partner/… leitet das Bauportal dann dorthin.
import { skizzeDatei } from '../module/projekte/freigabe';
import { dateiZiel } from '../kern/skizze';
import { dateiStand } from './ablage';
import { createHash } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { heuteIso } from '../kern/datum';
import { PARTNERPORTAL_ID } from '../module/verwaltung/beipackzettel';
import type { Takt } from './vorfuehren';
import { type Db } from './db';
import { werteAus } from './druck';
import { pdfAus, pdfVon } from './druck';
import { skizzePlan, bauzeitenplanSeite, UNTERLAGEN, unterlageSeite, fotoSchluessel, positionsFotos, vergabeSeite, lvUnterlagenDokumente, lvUnterlageSchluessel, lvUnterlagenListe } from './partner';
import { eingaengeVerarbeiten } from './partnereingang';
import { dateiSchluessel } from './partnerspiegel';
import { mailLinks } from './maildatei';
import { MINDESTLAENGE, neuerAbgleichSchluessel, schluesselHier, schluesselSetzen } from './partnerschluessel';

/** Die eingetragene Adresse (Verwaltung → Partnerportal), ohne Schrägstrich am Ende – leer: keine. */
export async function eingetrageneAdresse(db: Db): Promise<string> {
  const a = String((await db.query('select adresse from o_partnerportal where id = $1 and not geloescht', [PARTNERPORTAL_ID])).rows[0]?.adresse ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+/.test(a) ? a : '';
}
let schluessel = '';   // der Schlüssel der Verbindung (aus der Datenbank, bei jedem Blick auf die Adresse neu gelesen)
/** Adresse des Partnerportals – null: es läuft im Bauportal mit (keine Adresse oder noch nicht verbunden). */
export async function partnerportalAdresse(db: Db): Promise<string | null> {
  const a = await eingetrageneAdresse(db);
  schluessel = await schluesselHier(db);
  return a && schluessel.length >= MINDESTLAENGE ? a : null;
}

/** Verbinden: Schlüssel erzeugen, dem Partnerportal einmal übergeben, hier speichern. */
export async function partnerVerbinden(db: Db): Promise<void> {
  const a = await eingetrageneAdresse(db);
  if (!a) throw new Error('Bitte zuerst die Adresse des Partnerportals eintragen.');
  if ((await schluesselHier(db)).length >= MINDESTLAENGE) throw new Error('Schon verbunden – zum Wechseln erst „Trennen“.');
  const s = neuerAbgleichSchluessel();
  const r = await fetch(`${a}/abgleich/verbinden`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ schluessel: s }), signal: AbortSignal.timeout(30_000) })
    .catch((e: Error) => { throw new Error(`Das Partnerportal unter ${a} ist nicht erreichbar (${e.message}).`); });
  if (!r.ok) throw new Error(String(((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? `Das Partnerportal antwortet mit ${r.status}.`));
  await schluesselSetzen(db, s);
}
/** Trennen: dem Partnerportal sagen, dass es frei ist (wenn erreichbar), hier den Schlüssel löschen – danach läuft alles wieder im Bauportal. */
export async function partnerTrennen(db: Db): Promise<void> {
  const a = await eingetrageneAdresse(db), s = await schluesselHier(db);
  if (a && s) await fetch(`${a}/abgleich/trennen`, { method: 'POST', headers: { authorization: `Bearer ${s}` }, signal: AbortSignal.timeout(30_000) }).catch(() => undefined);
  await schluesselSetzen(db, null);
  await db.query("delete from kern_meta where schluessel = 'partnerportal.abgleich'");
}

const anfrage = async (adresse: string, pfad: string, init: RequestInit = {}): Promise<Response> => {
  const r = await fetch(`${adresse}${pfad}`, { ...init, headers: { authorization: `Bearer ${schluessel}`, ...(init.body && !(init.body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) }, signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`Partnerportal ${pfad}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
};

interface Datei { schluessel: string; signatur: string; holen: () => Promise<Buffer> }
const zeilen = async (db: Db, sql: string, werte: unknown[] = []) => (await db.query(`select to_jsonb(t) as z from (${sql}) t`, werte)).rows.map((r) => r.z as Record<string, unknown>);
const sha = (x: string | Buffer) => createHash('sha256').update(x).digest('hex');

/** Was der Spiegel bekommt: die Zeilen (nur, was die gültigen Freigaben brauchen) und die Bauzeitenpläne als PDF. */
async function sammeln(db: Db, register: Modulregister): Promise<{ tabellen: Record<string, Record<string, unknown>[]>; dateien: Datei[] }> {
  const heute = heuteIso(), m = register.modell('freigabe')!;
  const alle = (await db.query("select f.* from o_freigabe f join o_projekt p on p.id = f.projekt and not p.geloescht and coalesce(p.status, '') <> 'archiviert' where not f.geloescht and f.inhalt in ('bauzeitenplan', 'angebot', 'vergabe', 'skizze', 'kosten')")).rows;
  // wie freigabeZu: die Frist gilt nicht mehr, wenn das Angebot beauftragt ist
  const beauftragt = new Set((await db.query('select id::text as id from o_angebot where not geloescht and beauftragt')).rows.map((r) => String(r.id)));
  const gelten = alle.filter((z) => { const w = werteAus(m, z); return w.zurueckgezogen !== true && (beauftragt.has(String(w.ziel ?? '')) || !(w.gueltig_bis && String(w.gueltig_bis).slice(0, 10) < heute)); });
  const ids = gelten.map((z) => String(z.id)), projekte = [...new Set(gelten.map((z) => String(z.projekt)))];
  const w = (z: Record<string, unknown>) => werteAus(m, z);
  // Terminplan mitlaufend: die genannte oder die gültige Version (fest: der Stand steht in der Freigabe)
  const versionen: string[] = [];
  for (const z of gelten) {
    const f = w(z);
    if (f.inhalt === 'bauzeitenplan' && f.art !== 'fest') versionen.push(...(await db.query("select id from o_version where projekt = $1 and bereich = 'bauzeitenplan' and not geloescht and (id::text = $2 or ($2 = '' and gueltig))", [f.projekt, String(f.ziel ?? '')])).rows.map((r) => String(r.id)));
  }
  // Online-Angebote: das Angebot der Bieter:in, ihr LV und dessen Positionen
  const angebote = gelten.filter((z) => w(z).inhalt === 'angebot').map((z) => String(w(z).ziel ?? '')).filter(Boolean);
  const lvs = angebote.length ? (await db.query('select distinct lv from o_angebot where id::text = any($1::text[])', [angebote])).rows.map((r) => String(r.lv)) : [];
  const skizzen = gelten.filter((z) => w(z).inhalt === 'skizze').flatMap((z) => { const d = skizzeDatei(w(z)); return d ? [{ id: String(z.id), projekt: String(z.projekt), pfad: d.pfad }] : []; });
  const tabellen: Record<string, Record<string, unknown>[]> = {
    o_buero: await zeilen(db, 'select * from o_buero'),
    kern_buerodatei: await zeilen(db, "select * from kern_buerodatei where name = 'logo'"),
    o_projekt: await zeilen(db, 'select * from o_projekt where id::text = any($1::text[])', [projekte]),
    o_freigabe: await zeilen(db, 'select * from o_freigabe where id::text = any($1::text[])', [ids]),
    o_version: await zeilen(db, 'select * from o_version where id::text = any($1::text[])', [versionen]),
    o_vorgang: await zeilen(db, 'select * from o_vorgang where not geloescht and version::text = any($1::text[])', [versionen]),
    o_verknuepfung: await zeilen(db, 'select * from o_verknuepfung where not geloescht and version::text = any($1::text[])', [versionen]),
    o_zeitplan: await zeilen(db, 'select * from o_zeitplan where not geloescht and version::text = any($1::text[])', [versionen]),
    o_freier_tag: await zeilen(db, 'select * from o_freier_tag where not geloescht and version::text = any($1::text[])', [versionen]),
    o_angebot: await zeilen(db, 'select * from o_angebot where not geloescht and id::text = any($1::text[])', [angebote]),
    o_lv: await zeilen(db, 'select * from o_lv where not geloescht and id::text = any($1::text[])', [lvs]),
    o_lv_position: await zeilen(db, 'select * from o_lv_position where not geloescht and lv::text = any($1::text[])', [lvs]),
    // die vereinbarten Preise – nur beauftragter Angebote (für die Rechnung der Firma)
    o_angebot_preis: await zeilen(db, 'select * from o_angebot_preis where not geloescht and angebot::text = any($1::text[])', [angebote.filter((a) => beauftragt.has(a))]),
    // Plan zum Einzeichnen (18.12.2026): die Striche auf den freigegebenen Plänen – alle, auch die des Büros
    o_skizzenstrich: skizzen.length ? await zeilen(db, `select * from o_skizzenstrich where not geloescht and (${skizzen.map((_, i) => `(projekt::text = $${2 * i + 1} and ziel = $${2 * i + 2})`).join(' or ')})`,
      skizzen.flatMap((x) => [x.projekt, dateiZiel(x.pfad)])) : [],
  };
  const dateien: Datei[] = [];
  for (const z of gelten) {
    if (w(z).inhalt !== 'bauzeitenplan') continue;
    const html = await bauzeitenplanSeite(db, register, String(z.schluessel));
    if (html) dateien.push({ schluessel: dateiSchluessel.plan(String(z.id)), signatur: sha(html), holen: () => pdfAus(html) });
  }
  // Vergabevorschlag zur Freigabe durch die Bauherr:in: das PDF, wie es jetzt ist
  for (const z of gelten) {
    if (w(z).inhalt !== 'vergabe') continue;
    const s = await vergabeSeite(db, register, String(w(z).ziel ?? ''));
    if (s) dateien.push({ schluessel: dateiSchluessel.vergabe(String(z.id)), signatur: sha(s.html), holen: () => pdfVon(s) });
  }
  // Unterlagen des Auftrags für beauftragte Angebote
  for (const a of angebote.filter((x) => beauftragt.has(x))) for (const u of UNTERLAGEN) {
    const s = await unterlageSeite(db, register, u.art, a);
    if (s) dateien.push({ schluessel: dateiSchluessel.unterlage(u.art, a), signatur: sha(s.html), holen: () => pdfVon(s) });
  }
  // Fotos an den Positionen der ausgeschriebenen LVs (nicht beauftragte Angebote: die Bieter:in soll sehen, was gemeint ist)
  const pos = tabellen.o_lv_position!.map((z) => String(z.id));
  for (const f of await positionsFotos(db, pos)) dateien.push({ schluessel: fotoSchluessel(f.position, f.id), signatur: sha(`${f.id}|${f.groesse}`), holen: f.holen });
  // Unterlagen zur Ausschreibung an den LVs (Wunsch 15.12.2026): die Dateien und je LV die Liste mit ihren Namen
  const beilagen = await lvUnterlagenDokumente(db, tabellen.o_lv!.map((z) => String(z.id)));
  for (const d of beilagen) dateien.push({ schluessel: lvUnterlageSchluessel(d.lv, d.id), signatur: sha(`${d.id}|${d.groesse}`), holen: d.holen });
  for (const lv of new Set(beilagen.map((d) => d.lv))) {
    const json = JSON.stringify(beilagen.filter((d) => d.lv === lv).map((d) => ({ schluessel: lvUnterlageSchluessel(lv, d.id), name: d.name })));
    dateien.push({ schluessel: lvUnterlagenListe(lv), signatur: sha(json), holen: async () => Buffer.from(json) });
  }
  // Plan zum Einzeichnen: der Plan aus dem Projektordner – gelesen nur, wenn er sich geändert hat (Größe und Datum aus der Ordnerliste)
  for (const x of skizzen) {
    const p = (await db.query('select nummer, ordner from o_projekt where id = $1', [x.projekt])).rows[0];
    const stand = await dateiStand(db, p, x.pfad).catch(() => null);
    if (stand) dateien.push({ schluessel: dateiSchluessel.skizze(x.id), signatur: sha(`${x.pfad}|${stand}`), holen: async () => (await skizzePlan(db, x.projekt, x.pfad))! });
  }
  // Dateien aus dem Mailclient, als Link verschickt (server/maildatei.ts) – nur solange der Link gilt
  for (const m of await mailLinks(db)) dateien.push({ schluessel: dateiSchluessel.mail(m.id), signatur: sha(`${m.id}|${m.groesse}`), holen: m.holen });
  return { tabellen, dateien };
}

/** Die Eingänge abholen – erst quittieren, wenn sie hier sicher liegen – und verarbeiten. */
export async function eingaengeHolen(db: Db, register: Modulregister, adresse: string, umgebung: string, nachBefehlen: () => void, log: (err: unknown) => void): Promise<number> {
  let eingaenge = 0;
  for (;;) {
    const l = await (await anfrage(adresse, '/abgleich/eingang')).json() as { id: string; zeit: string; daten: Record<string, unknown>; datei: string | null }[];
    if (!l.length) break;
    for (const x of l) await db.query('insert into kern_partner_eingang (id, zeit, art, freigabe, konto, daten, datei) values ($1, $2, $3, $4, $5, $6, $7) on conflict (id) do nothing',
      [x.id, x.zeit, String(x.daten.art ?? ''), x.daten.freigabe ?? null, x.daten.konto ?? null, JSON.stringify(x.daten), x.datei ? Buffer.from(x.datei, 'base64') : null]);
    await anfrage(adresse, '/abgleich/quittung', { method: 'POST', body: JSON.stringify({ ids: l.map((x) => x.id) }) });
    eingaenge += l.length;
    if (l.length < 10) break;
  }
  if (eingaenge) await eingaengeVerarbeiten(db, register, umgebung, nachBefehlen, log);
  return eingaenge;
}
/** Live-Mitsehen: dem Partnerportal sagen, welche Online-Angebote das Büro gerade ansieht (server/mitsehen.ts). */
export async function mitsehenMelden(adresse: string, ids: string[]): Promise<void> {
  await anfrage(adresse, '/abgleich/mitsehen', { method: 'POST', body: JSON.stringify({ ids }) });
}

/** Vorführen (server/vorfuehren.ts): Bild und Ton an den Partnerportal-Server weiterreichen – er zeigt sie den Zuschauer:innen. */
export async function vorfuehrenMelden(adresse: string, schluessel: string, takt: Takt): Promise<{ zuschauer: string[]; ende: boolean }> {
  return (await (await anfrage(adresse, `/abgleich/vorfuehren/${encodeURIComponent(schluessel)}`, { method: 'POST', body: JSON.stringify(takt) })).json()) as { zuschauer: string[]; ende: boolean };
}

/** Einmal abgleichen: erst die Eingänge holen (und verarbeiten), dann den Stand schicken. Gibt zurück, was geschah. */
export async function partnerAbgleichen(db: Db, register: Modulregister, umgebung: string, nachBefehlen: () => void, log: (err: unknown) => void): Promise<{ eingaenge: number; dateien: number; stand: boolean } | null> {
  const adresse = await partnerportalAdresse(db);
  if (!adresse) return null;
  // 1. Eingänge abholen
  const eingaenge = await eingaengeHolen(db, register, adresse, umgebung, nachBefehlen, log);
  // 2. Stand schicken: Zeilen nur, wenn sich etwas geändert hat; Dateien nur, die dort fehlen oder anders sind
  const { tabellen, dateien } = await sammeln(db, register);
  const dort = await (await anfrage(adresse, '/abgleich/stand')).json() as { hash: string; dateien: Record<string, string> };
  const text = JSON.stringify(tabellen), hash = sha(text);
  if (dort.hash !== hash) await anfrage(adresse, '/abgleich/stand', { method: 'POST', body: JSON.stringify({ hash, tabellen }) });
  let geschickt = 0;
  for (const d of dateien) {
    if (dort.dateien[d.schluessel] === d.signatur) continue;
    try {
      await anfrage(adresse, `/abgleich/datei/${d.schluessel}?signatur=${encodeURIComponent(d.signatur)}`, { method: 'PUT', body: new Uint8Array(await d.holen()), headers: { 'content-type': 'application/octet-stream' } });
      geschickt += 1;
    } catch (err) { log(err); }   // eine Datei, die gerade nicht geht (Ablage), kommt beim nächsten Mal
  }
  await anfrage(adresse, '/abgleich/dateien', { method: 'POST', body: JSON.stringify({ behalten: dateien.map((d) => d.schluessel) }) });
  const ergebnis = { eingaenge, dateien: geschickt, stand: dort.hash !== hash };
  await db.query("insert into kern_meta (schluessel, wert) values ('partnerportal.abgleich', $1) on conflict (schluessel) do update set wert = excluded.wert",
    [JSON.stringify({ zeit: new Date().toISOString(), ...ergebnis, fehler: null })]);
  return ergebnis;
}
