// Abgleich mit dem eigenen Server des Partnerportals (Entscheidung 06.12.2026), von der Seite des Bauportals: Ist unter
// Verwaltung → Partnerportal eine Adresse eingetragen und der Schlüssel im Stack gesetzt (PARTNERPORTAL_SCHLUESSEL), schickt das
// Bauportal alle 30 Sekunden, was freigegeben ist, und holt die Eingänge ab (wie früher das Bauherrenportal). Nur das Bauportal
// ruft an – der Server des Partnerportals kann das Bauportal nicht erreichen. Links auf /partner/… leitet das Bauportal dann dorthin.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import type { Modulregister } from '../kern/modul';
import { heuteIso } from '../kern/datum';
import { dateiZiel } from '../kern/skizze';
import { freigabeDateien, tabellenstand } from '../module/projekte/freigabe';
import { PARTNERPORTAL_ID } from '../module/verwaltung/beipackzettel';
import { type Db } from './db';
import { werteAus } from './druck';
import { originalLesen, ordnerDesProjekts, vorschauAusAblage } from './ablage';
import { netzDatei } from './netz';
import { pdfAus } from './druck';
import { bauzeitenplanSeite } from './partner';
import type { Kontostelle } from './partnerkonto';
import { eingaengeVerarbeiten } from './partnereingang';
import { dateiSchluessel } from './partnerspiegel';

/** Adresse des Partnerportals (Verwaltung → Partnerportal) – null: es läuft im Bauportal mit. Ohne Schlüssel im Stack kein Abgleich. */
export async function partnerportalAdresse(db: Db): Promise<string | null> {
  const a = String((await db.query('select adresse from o_partnerportal where id = $1 and not geloescht', [PARTNERPORTAL_ID])).rows[0]?.adresse ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+/.test(a) && (process.env.PARTNERPORTAL_SCHLUESSEL ?? '').length >= 24 ? a : null;
}

const anfrage = async (adresse: string, pfad: string, init: RequestInit = {}): Promise<Response> => {
  const r = await fetch(`${adresse}${pfad}`, { ...init, headers: { authorization: `Bearer ${process.env.PARTNERPORTAL_SCHLUESSEL}`, ...(init.body && !(init.body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) }, signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`Partnerportal ${pfad}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
};

/** Die Zugänge beim eigenen Server: jeder Aufruf ein Auftrag dorthin. */
export function kontostelleDort(adresse: string): Kontostelle {
  const auftrag = async (art: string, konto: string) => (await anfrage(adresse, '/abgleich/auftrag', { method: 'POST', body: JSON.stringify({ art, konto }) })).json() as Promise<Record<string, unknown>>;
  return {
    zugang: async (konto) => String((await auftrag('zugang', konto)).adresse),
    stand: async (konto) => { const r = await auftrag('stand', konto); return { kennwort: r.kennwort === true, geraete: Number(r.geraete ?? 0) }; },
    abmelden: async (konto) => { await auftrag('abmelden', konto); },
    zweiterFaktorAus: async (konto) => { await auftrag('zweiter_faktor_aus', konto); },
  };
}

interface Datei { schluessel: string; signatur: string; holen: () => Promise<Buffer> }
const zeilen = async (db: Db, sql: string, werte: unknown[] = []) => (await db.query(`select to_jsonb(t) as z from (${sql}) t`, werte)).rows.map((r) => r.z as Record<string, unknown>);
const sha = (x: string | Buffer) => createHash('sha256').update(x).digest('hex');
const BILD = /\.(pdf|jpe?g|png|webp|gif|tiff?)$/i;

/** Was der Spiegel bekommt: die Zeilen (nur, was die gültigen Freigaben brauchen) und die Dateien. */
async function sammeln(db: Db, register: Modulregister): Promise<{ tabellen: Record<string, Record<string, unknown>[]>; dateien: Datei[] }> {
  const heute = heuteIso(), m = register.modell('freigabe')!;
  const alle = (await db.query("select f.*, p.nummer as p_nummer, p.name as p_name, p.ordner as p_ordner from o_freigabe f join o_projekt p on p.id = f.projekt and not p.geloescht and coalesce(p.status, '') <> 'archiviert' where not f.geloescht")).rows;
  const gelten = alle.filter((z) => { const w = werteAus(m, z); return w.zurueckgezogen !== true && !(w.gueltig_bis && String(w.gueltig_bis).slice(0, 10) < heute); });
  const ids = gelten.map((z) => String(z.id)), projekte = [...new Set(gelten.map((z) => String(z.projekt)))];
  const w = (z: Record<string, unknown>) => werteAus(m, z);
  // Bauzeitenpläne (mitlaufend: die genannte oder gültige Version) und Gebäude (fest: die genannte Version, sonst die gültige)
  const versionen: string[] = [];
  for (const z of gelten) {
    const f = w(z);
    if (f.inhalt === 'bauzeitenplan' && f.art !== 'fest') versionen.push(...(await db.query("select id from o_version where projekt = $1 and bereich = 'bauzeitenplan' and not geloescht and (id::text = $2 or ($2 = '' and gueltig))", [f.projekt, String(f.ziel ?? '')])).rows.map((r) => String(r.id)));
    if (f.inhalt === 'gebaeude') versionen.push(...(await db.query(`select id from o_version where projekt = $1 and bereich = 'gebaeudemodell' and not geloescht and ${f.art === 'fest' && f.ziel ? 'id::text = $2' : 'gueltig and $2 = $2'}`, [f.projekt, String(f.ziel ?? '')])).rows.map((r) => String(r.id)));
  }
  const fotos = gelten.flatMap((z) => (w(z).inhalt === 'tagesbericht' ? tabellenstand(w(z))?.fotos?.map((x) => x.id) ?? [] : []));
  const plaene = gelten.flatMap((z) => (w(z).inhalt === 'plaene' ? freigabeDateien(w(z)).map((d) => ({ projekt: String(z.projekt), ziel: dateiZiel(d.pfad) })) : []));
  const striche = plaene.length ? await zeilen(db, 'select * from o_skizzenstrich where not geloescht and (projekt::text || $2 || ziel) = any($1::text[])', [plaene.map((p) => `${p.projekt}|${p.ziel}`), '|']) : [];
  // Online-Angebote: das Angebot der Bieter:in, ihr LV und dessen Positionen
  const angebote = gelten.filter((z) => w(z).inhalt === 'angebot').map((z) => String(w(z).ziel ?? '')).filter(Boolean);
  const lvs = angebote.length ? (await db.query('select distinct lv from o_angebot where id::text = any($1::text[])', [angebote])).rows.map((r) => String(r.lv)) : [];
  const vonIds = [...new Set(striche.map((s) => s.von).filter(Boolean))] as string[];
  const tabellen: Record<string, Record<string, unknown>[]> = {
    o_buero: await zeilen(db, 'select * from o_buero'),
    kern_buerodatei: await zeilen(db, "select * from kern_buerodatei where name = 'logo'"),
    o_projekt: await zeilen(db, 'select * from o_projekt where id::text = any($1::text[])', [projekte]),
    o_partner_konto: await zeilen(db, 'select * from o_partner_konto where not geloescht'),
    o_freigabe: await zeilen(db, 'select * from o_freigabe where id::text = any($1::text[])', [ids]),
    o_aufgabe: await zeilen(db, 'select * from o_aufgabe where not geloescht and partner::text = any($1::text[])', [ids]),
    // nur Name und Kennung (für „wer hat gezeichnet“) – nichts aus dem Benutzerkonto
    o_benutzer: (await zeilen(db, 'select * from o_benutzer where id::text = any($1::text[])', [vonIds])).map((b) => ({ ...b, email: '', anmeldename: '', beruf: '', kammer: '', kammernr: '' })),
    o_version: await zeilen(db, 'select * from o_version where id::text = any($1::text[])', [versionen]),
    o_vorgang: await zeilen(db, 'select * from o_vorgang where not geloescht and version::text = any($1::text[])', [versionen]),
    o_verknuepfung: await zeilen(db, 'select * from o_verknuepfung where not geloescht and version::text = any($1::text[])', [versionen]),
    o_zeitplan: await zeilen(db, 'select * from o_zeitplan where not geloescht and version::text = any($1::text[])', [versionen]),
    o_freier_tag: await zeilen(db, 'select * from o_freier_tag where not geloescht and version::text = any($1::text[])', [versionen]),
    o_geschoss: await zeilen(db, 'select * from o_geschoss where not geloescht and version::text = any($1::text[])', [versionen]),
    o_raum: await zeilen(db, 'select * from o_raum where not geloescht and version::text = any($1::text[])', [versionen]),
    o_foto: await zeilen(db, 'select * from o_foto where not geloescht and id::text = any($1::text[])', [fotos]),
    kern_vorschau: await zeilen(db, 'select * from kern_vorschau where id::text = any($1::text[])', [fotos]),
    o_skizzenstrich: striche,
    o_angebot: await zeilen(db, 'select * from o_angebot where not geloescht and id::text = any($1::text[])', [angebote]),
    o_lv: await zeilen(db, 'select * from o_lv where not geloescht and id::text = any($1::text[])', [lvs]),
    o_lv_position: await zeilen(db, 'select * from o_lv_position where not geloescht and lv::text = any($1::text[])', [lvs]),
    kern_bild: await zeilen(db, 'select * from kern_bild where id::text = any($1::text[])', [striche.map((s) => String(s.bild ?? '')).filter(Boolean)]),
  };
  // Dateien: Original und Vorschau je freigegebener Datei, 3D-Netze, Bauzeitenpläne als PDF
  const dateien: Datei[] = [];
  for (const z of gelten) {
    const f = w(z), projekt = String(z.projekt), pd = { nummer: z.p_nummer, name: z.p_name, ordner: z.p_ordner } as never;
    if (f.inhalt === 'plaene' || f.inhalt === 'dokumente') {
      for (const d of freigabeDateien(f)) {
        const summe = (await db.query("select summe from kern_datei where projekt = $1 and ort = 'ablage' and pfad = $2", [projekt, d.pfad])).rows[0]?.summe;
        const signatur = summe ? String(summe) : `pfad:${d.pfad}`;
        dateien.push({ schluessel: dateiSchluessel.original(projekt, d.pfad), signatur, holen: async () => {
          const s = await originalLesen(db, { projekt, projektdaten: pd, ort: 'ablage', pfad: d.pfad }), teile: Buffer[] = [];
          for await (const t of s) teile.push(Buffer.from(t as Buffer));
          return Buffer.concat(teile);
        } });
        if (BILD.test(d.name)) dateien.push({ schluessel: dateiSchluessel.vorschau(projekt, d.pfad), signatur, holen: async () => vorschauAusAblage(db, String(await ordnerDesProjekts(db, pd)), d.pfad, 400) });
      }
    }
    if (f.inhalt === 'bauzeitenplan') {
      const html = await bauzeitenplanSeite(db, register, String(z.schluessel));
      if (html) dateien.push({ schluessel: dateiSchluessel.plan(String(z.id)), signatur: sha(html), holen: () => pdfAus(html) });
    }
  }
  for (const v of versionen) if (existsSync(netzDatei(v))) dateien.push({ schluessel: dateiSchluessel.netz(v), signatur: String(statSync(netzDatei(v)).mtimeMs), holen: async () => readFileSync(netzDatei(v)) });
  return { tabellen, dateien: [...new Map(dateien.map((d) => [d.schluessel, d])).values()] };
}

/** Einmal abgleichen: erst die Eingänge holen (und verarbeiten), dann den Stand schicken. Gibt zurück, was geschah. */
export async function partnerAbgleichen(db: Db, register: Modulregister, umgebung: string, nachBefehlen: () => void, log: (err: unknown) => void): Promise<{ eingaenge: number; dateien: number; stand: boolean } | null> {
  const adresse = await partnerportalAdresse(db);
  if (!adresse) return null;
  // 1. Eingänge abholen – erst quittieren, wenn sie hier sicher liegen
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
