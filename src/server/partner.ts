// Partnerportal (entschieden 30.11.2026): Freigaben für Bauherr:innen, Fachplaner:innen und Firmen – je Person ein persönlicher Link
// ohne Anmeldung (/partner/<Schlüssel>), mit Ablaufdatum und jederzeit zurückziehbar. Streng getrennt vom übrigen Programm: kein
// Cookie, keine Sitzung, nur Lesen – der Link zeigt genau das, was seine Freigabe nennt. Ausnahme (06.12.2026): eine Freigabe mit Konto öffnet
// sich nur mit der Anmeldung dieses Kontos (server/partnerkonto.ts). Gelesen wird als System; ob jemand die
// Freigabe anlegen durfte, entschied die Datenbank beim Anlegen (Rechte am Objekt „freigabe“).
// Wie im bisherigen Bauherrenportal (entschieden 06.12.2026) darf ein Link auch an das Büro schreiben und Dateien schicken (je Link
// eingeschaltet): beides kommt als To-do an die Person, die den Link angelegt hat; Dateien landen im Projektordner unter „Partnerportal“.
// Bauzeitenplan (mitlaufend oder fester Stand, Fortschritt, Meilensteine, nur ein Gewerk) – als Seite und als PDF; Pläne, Dokumente
// und Fotos: ausgewählte Dateien aus dem Projektordner zum Ansehen und Herunterladen (Stufe 2).
import type { FastifyInstance, FastifyReply } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import type { Werte } from '../kern/modell';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { STANDARD, planDruck, type Plandaten } from '../module/bauzeitenplan/druck';
import { planAus } from '../module/bauzeitenplan/plan';
import { planJetzt } from '../module/bauzeitenplan/jetzt';
import type { Druckzeile } from '../module/bauzeitenplan/druck';
import { freigabeDateien, freigabeOptionen, planFuerPartner, tabellenstand, type Planquelle, type Tabellenstand } from '../module/projekte/freigabe';
import { dateiZiel } from '../kern/skizze';
import { bildAufPlan, stricheAuf, strichVonDraussen } from './skizzen';
import { createReadStream, readFileSync, existsSync } from 'node:fs';
import type { Readable } from 'node:stream';
import { netzDatei } from './netz';
import path from 'node:path';
import { tabelle, type Db } from './db';
import { pdfAus, werteAus } from './druck';
import { Dienstfehler, ordnerDesProjekts, originalLesen, vorschauAusAblage, type Projektdaten } from './ablage';
import { formteile, grenzeAus } from '../kern/mehrteilig';
import { logoDaten } from './buerodatei';
import { DATEI_GRENZE, heuteGeschickt, type Eingangsstelle } from './partnereingang';
import { angebotHtml, angebotLage, entwurfAusFormular, entwurfAusGaeb, entwurfSpeichern, fehlt, quittungHtml, type Entwurf } from './partnerangebot';

import { datumText as datum, heuteIso } from '../kern/datum';
import { endungVon as endung } from '../kern/ablageordner';
import { htmlText as sicher } from '../kern/xml';
import { istKennung } from '../kern/modell';

const SCHLUESSEL = /^[A-Za-z0-9_-]{24,64}$/;

interface Gefunden { id: string; f: Werte; projektName: string; buero: string; projektdaten: Projektdaten }

/** Die Freigabe zu einem Schlüssel – nur, wenn sie gilt (nicht gelöscht, nicht zurückgezogen, nicht abgelaufen, Projekt nicht archiviert). */
async function freigabeZu(db: Db, register: Modulregister, s: string): Promise<Gefunden | null> {
  if (!SCHLUESSEL.test(s)) return null;
  const z = (await db.query('select * from o_freigabe where schluessel = $1 and not geloescht', [s])).rows[0];
  if (!z) return null;
  const f = werteAus(register.modell('freigabe')!, z), heute = heuteIso();
  if (f.zurueckgezogen === true || (f.gueltig_bis && String(f.gueltig_bis).slice(0, 10) < heute)) return null;
  const p = (await db.query("select nummer, name, ordner from o_projekt where id = $1 and not geloescht and coalesce(status, '') <> 'archiviert'", [f.projekt])).rows[0];
  if (!p) return null;
  const buero = String((await db.query('select name from o_buero where id = $1', [BUERO_ID])).rows[0]?.name ?? '');
  return { id: String(z.id), f, projektName: [p.nummer, p.name].filter(Boolean).join(' · '), buero, projektdaten: p };
}

/** Geöffnet: höchstens stündlich ein Eingang „zuletzt geöffnet“ (wird im Bauportal ein Befehl vom System). */
async function geoeffnet(db: Db, g: Gefunden, eingang: Eingangsstelle): Promise<void> {
  const jetzt = new Date();
  if (g.f.geoeffnet && jetzt.getTime() - new Date(String(g.f.geoeffnet)).getTime() < 3600_000) return;
  if ((await db.query("select 1 from kern_partner_eingang where freigabe = $1 and art = 'geoeffnet' and zeit > now() - interval '1 hour'", [g.id])).rows.length) return;
  await eingang({ art: 'geoeffnet', freigabe: g.id, zeit: jetzt.toISOString() });
}

/** Die Daten des Bauzeitenplans: fester Stand aus der Freigabe, sonst die genannte (oder die gültige) Version, wie sie jetzt ist. */
async function planquelle(db: Db, register: Modulregister, g: Gefunden): Promise<Planquelle | null> {
  if (g.f.art === 'fest' && g.f.stand) { try { return JSON.parse(String(g.f.stand)) as Planquelle; } catch { return null; } }
  const v = String(g.f.ziel || '') || String((await db.query("select id from o_version where projekt = $1 and bereich = 'bauzeitenplan' and gueltig and not geloescht", [g.f.projekt])).rows[0]?.id ?? '');
  if (!v) return null;
  const lies = async (o: string) => (await db.query(`select * from ${tabelle(o)} where version = $1 and projekt = $2 and not geloescht`, [v, g.f.projekt])).rows.map((z) => ({ id: z.id as string, werte: werteAus(register.modell(o)!, z) }));
  return { vorgaenge: await lies('vorgang'), links: await lies('verknuepfung'), zeitplan: (await lies('zeitplan'))[0]?.werte ?? {}, frei: await lies('freier_tag') };
}

/** Gebäude (wie im bisherigen Bauherrenportal): fest die freigegebene Version des Gebäudemodells, mitlaufend die gültige. */
async function gebaeudeVersion(db: Db, g: Gefunden): Promise<{ id: string; name: string } | null> {
  const fest = g.f.art === 'fest' && !!g.f.ziel;
  const r = (await db.query(`select id, name from o_version where projekt = $1 and bereich = 'gebaeudemodell' and not geloescht and ${fest ? 'id = $2' : 'gueltig'}`,
    fest ? [g.f.projekt, g.f.ziel] : [g.f.projekt])).rows[0] as { id: string; name: string | null } | undefined;
  return r ? { id: r.id, name: String(r.name ?? '') } : null;
}

async function plandaten(db: Db, register: Modulregister, g: Gefunden): Promise<Plandaten | null> {
  const q = await planquelle(db, register, g);
  if (!q) return null;
  const heute = heuteIso();
  const plan = planFuerPartner(planAus({ ...q, land: '', heute }), freigabeOptionen(g.f));
  return { titel: `Bauzeitenplan ${g.projektName}`, unter: g.f.art === 'fest' ? `Stand vom ${datum(String(g.f.erstellt ?? ''))}` : `Stand ${datum(heute)}`, buero: g.buero,
    zeilen: plan.zeilen, links: plan.links, kal: plan.kal, ende: plan.erg.endeDatum, heute };
}
const OPTIONEN = { ...STANDARD, format: 'A3', quer: true, pfeile: 'keine' as const };
/** Der Bauzeitenplan einer Freigabe als Druckseite (für das PDF, das das Bauportal dem eigenen Server des Partnerportals schickt). */
export async function bauzeitenplanSeite(db: Db, register: Modulregister, schluessel: string): Promise<string | null> {
  const g = await freigabeZu(db, register, schluessel);
  const d = g && g.f.inhalt === 'bauzeitenplan' ? await plandaten(db, register, g) : null;
  return d ? planDruck(d, OPTIONEN).html : null;
}

export const seite = (titel: string, innen: string) => `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-src 'self'"><title>${sicher(titel)}</title>
<style>body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#1e1e1e;background:#f6f6f3}
header{display:flex;gap:14px;align-items:center;padding:12px 18px;background:#fff;border-bottom:1px solid #e2e2dc}header img{max-height:38px;max-width:150px}
header div{flex:1;min-width:0}header b{display:block;font-size:17px}header small{color:#666}
main{padding:14px 18px}.knopf{display:inline-block;padding:7px 14px;border:1px solid #cfcfc8;border-radius:999px;background:#fff;color:inherit;text-decoration:none}
iframe{width:100%;height:calc(100vh - 140px);border:1px solid #e2e2dc;background:#fff;margin-top:10px}
.dateien{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}.datei{background:#fff;border:1px solid #e2e2dc;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px}
.datei .bild{height:150px;display:flex;align-items:center;justify-content:center;background:#f3f3f0;border-radius:6px;color:#888;font-weight:600}.datei img{max-width:100%;max-height:150px;object-fit:contain}.datei b{overflow-wrap:anywhere;font-weight:600}.datei div.k{display:flex;gap:6px;flex-wrap:wrap}.leer{max-width:520px;margin:60px auto;text-align:center;color:#555}
.jetzt h3{margin:18px 0 6px;font-size:15px}.jetzt h3 span{color:#888;font-weight:400}.jk{display:block;background:#fff;border:1px solid #e2e2dc;border-left:4px solid #bbb;border-radius:8px;padding:8px 10px;margin:0 0 6px}
.jk b{display:block;font-weight:600}.jk small{color:#666}.jk .l{position:relative;display:block;height:6px;background:#eee;border-radius:3px;margin-top:6px;overflow:hidden}.jk .l i{position:absolute;top:0;bottom:0;left:0;background:#4a8a4a}
.jkopf{display:flex;flex-wrap:wrap;gap:4px 14px;color:#555;font-size:14px;margin:8px 0 4px}details summary{cursor:pointer;font-weight:600;margin:18px 0 6px}
table.kosten{width:100%;max-width:760px;border-collapse:collapse;background:#fff;border:1px solid #e2e2dc;margin:0 0 16px}table.kosten th,table.kosten td{padding:6px 10px;border-bottom:1px solid #eee;text-align:left}table.kosten .r{text-align:right;white-space:nowrap}table.kosten tr.s td{font-weight:700}.h{color:#666;font-size:13px}
section.buero{max-width:760px;margin:26px 0 0;padding:14px 16px;background:#fff;border:1px solid #e2e2dc;border-radius:10px}section.buero h2{margin:0 0 10px;font-size:17px}
section.buero form{display:flex;flex-direction:column;gap:8px;margin:0 0 14px}section.buero textarea,section.buero input[type=text]{font:inherit;min-height:90px;padding:8px;border:1px solid #cfcfc8;border-radius:8px}
section.buero button{align-self:flex-start;font:inherit;padding:7px 16px;border:1px solid #2f6f4f;border-radius:999px;background:#2f6f4f;color:#fff;cursor:pointer}
section.buero ul{margin:4px 0 0;padding-left:18px;color:#444}.ok{color:#2f6f4f;font-weight:600}.fehler{color:#a33;font-weight:600}
table.lv td{vertical-align:top}table.lv summary{font-weight:400;margin:0}table.lv tr.titel td{background:#f3f3f0}table.lv tr.rot td{background:#fbebeb}input.z{width:96px;text-align:right;font:inherit;padding:4px 6px;border:1px solid #cfcfc8;border-radius:6px}input.e{width:60px;font:inherit;padding:4px 6px;border:1px solid #cfcfc8;border-radius:6px}table.lv input[type=text]:not(.z){width:100%;font:inherit;padding:4px 6px;border:1px solid #cfcfc8;border-radius:6px;box-sizing:border-box}.kond{display:flex;gap:16px;flex-wrap:wrap}.summe{font-size:16px}.knoepfe button,form.gaeb button,button.zweit{font:inherit;padding:8px 16px;border:1px solid #2f6f4f;border-radius:999px;background:#2f6f4f;color:#fff;cursor:pointer}button.zweit{background:#fff;color:#2f6f4f}textarea#pa-bem{display:block;width:100%;max-width:760px;min-height:70px;font:inherit;padding:8px;border:1px solid #cfcfc8;border-radius:8px;box-sizing:border-box}
@media (max-width:760px){.nur-gross{display:none}}@media (min-width:761px){.nur-klein{display:none}}</style></head><body>${innen}</body></html>`;

const kurzTag = (iso: string) => `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(`${iso}T12:00:00`).getDay()]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
/** Partnerseite am Handy: der Plan als Liste wie im Bauportal am Handy („Jetzt“) – nur ansehen. */
function jetztHtml(zeilen: Druckzeile[], ende: string, heute: string, fortschritt: boolean): string {
  const j = planJetzt(zeilen, ende, heute);
  if (!j.span) return '<p>Noch keine Leistungen im Plan.</p>';
  const karte = (z: Druckzeile) => { const ms = z.termin.f === z.termin.s;
    return `<span class="jk" style="border-left-color:${sicher(z.farbe)}"><b>${sicher(z.name)}${ms ? ' · Meilenstein' : ''}</b><small>${ms ? kurzTag(z.termin.anfang) : `${kurzTag(z.termin.anfang)} – ${kurzTag(z.termin.ende)} · ${z.dauer} AT`}${z.gewerk ? ` · ${sicher(z.gewerk)}` : ''}</small>${fortschritt && !ms && z.fortschritt ? `<span class="l"><i style="width:${Math.min(100, z.fortschritt)}%"></i></span><small>${Math.min(100, z.fortschritt)} % erledigt</small>` : ''}</span>`; };
  const abschnitt = (titel: string, l: Druckzeile[], leer: string, zu = false) => (zu ? (l.length ? `<details><summary>${titel} <span>${l.length}</span></summary>${l.map(karte).join('')}</details>` : '')
    : `<h3>${titel} <span>${l.length}</span></h3>${l.length ? l.map(karte).join('') : `<p>${leer}</p>`}`);
  return `<p class="jkopf"><span>${datum(j.span.a)} – ${datum(j.span.e)}</span><span>${j.lage}</span>${fortschritt ? `<span>${j.span.pct} % erledigt</span>` : ''}</p>`
    // ohne geteilten Fortschritt lässt sich nicht sagen, was hinterherhängt
    + (fortschritt && j.haengt.length ? abschnitt('Hängt hinterher', j.haengt, '') : '') + abschnitt('Läuft gerade', j.laeuft, 'Heute läuft nichts.')
    + abschnitt('Beginnt in den nächsten 14 Tagen', j.bald, 'In den nächsten zwei Wochen beginnt nichts Neues.') + abschnitt('Danach', j.danach, '', true) + abschnitt('Erledigt / vorbei', j.vorbei, '', true);
}

export function antwort(reply: FastifyReply, code: number, html: string, art = 'text/html; charset=utf-8') {
  return reply.code(code).header('content-type', art).header('cache-control', 'no-store').header('x-robots-tag', 'noindex, nofollow')
    .header('referrer-policy', 'same-origin')   // der Schlüssel im Link geht nie an fremde Seiten; eigene Formulare schicken so ihre Herkunft (Origin) mit
    .header('x-frame-options', 'SAMEORIGIN').header('x-content-type-options', 'nosniff').send(html);
}
export const UNGUELTIG = seite('Link gilt nicht', '<p class="leer"><b>Dieser Link gilt nicht (mehr).</b><br>Bitte beim Büro nachfragen – vielleicht ist er abgelaufen oder wurde zurückgezogen.</p>');

const BILD = /\.(pdf|jpe?g|png|webp|gif|tiff?)$/i, ZEIGBAR = /\.(pdf|jpe?g|png|webp|gif)$/i;
const INHALTSART: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

/** Die i-te freigegebene Datei – nur, was die Freigabe nennt, nur aus dem Projektordner. */
async function dateiDer(db: Db, register: Modulregister, s: string, i: string) {
  const g = await freigabeZu(db, register, s);
  if (!g || !(g.f.inhalt === 'plaene' || g.f.inhalt === 'dokumente') || !/^\d{1,4}$/.test(i)) return null;
  const d = freigabeDateien(g.f)[Number(i)];
  return d ? { g, d } : null;
}

/** Woher die Partnerseiten Dateien nehmen: im Bauportal aus der Ablage (und dem Druckdienst), auf dem eigenen Server des Partnerportals
 *  aus dem, was das Bauportal dorthin geschickt hat (server/partnerspiegel.ts). Wirft Dienstfehler, wenn es die Datei nicht gibt. */
export interface Partnerdateien {
  original(projekt: string, projektdaten: Projektdaten, pfad: string): Promise<Readable>;
  vorschau(projekt: string, projektdaten: Projektdaten, pfad: string): Promise<Buffer>;
  /** das gepackte 3D-Netz einer Version (Pfad), null: keins da */
  netz(version: string): string | null;
  /** der Bauzeitenplan einer Freigabe als PDF (html: die Seite, wie sie gerade aussieht) */
  planPdf(freigabe: string, html: string): Promise<Buffer>;
  /** eine Druckseite als PDF (Quittung des Online-Angebots) */
  pdf(html: string): Promise<Buffer>;
}
const KEIN_ORDNER = 'Für dieses Projekt ist kein Projektordner eingetragen';
export function dateienAusDerAblage(db: Db): Partnerdateien {
  const ordner = async (p: Projektdaten) => { const o = await ordnerDesProjekts(db, p); if (!o) throw new Dienstfehler(KEIN_ORDNER, 404); return o; };
  return {
    original: async (projekt, projektdaten, pfad) => originalLesen(db, { projekt, projektdaten: { ordner: await ordner(projektdaten) }, ort: 'ablage', pfad }),
    vorschau: async (_projekt, projektdaten, pfad) => vorschauAusAblage(db, await ordner(projektdaten), pfad, 400),
    netz: (version) => (existsSync(netzDatei(version)) ? netzDatei(version) : null),
    planPdf: (_freigabe, html) => pdfAus(html),
    pdf: (html) => pdfAus(html),
  };
}

/** Was eine Partner:in schicken darf (je Link eingeschaltet) – Dateien wie bisher nur PDF und Bilder. */
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const SCHICKBAR: Record<string, (b: Buffer) => boolean> = {
  pdf: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-', jpg: (b) => b[0] === 0xff && b[1] === 0xd8, jpeg: (b) => b[0] === 0xff && b[1] === 0xd8,
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  webp: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  // Word und Excel wie bisher im Bauherrenportal: neu ein ZIP-Paket, alt ein OLE-Container
  docx: (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])), xlsx: (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])),
  doc: (b) => b.subarray(0, 8).equals(OLE), xls: (b) => b.subarray(0, 8).equals(OLE) };
const TEXT_GRENZE = 5000;   // Nachricht wie bisher im Bauherrenportal bis 5000 Zeichen
/** Je Link und Tag höchstens so viele Nachrichten und Dateien – jede wird ein To-do (nie zu viele Meldungen). */
export const JE_TAG = 20;
/** Rückmeldung nach dem Abschicken – nur feste Texte (die Kennung steht in der Adresse, ein freier Text ließe sich unterschieben). */
const MELDUNGEN: Record<string, string> = { gesendet: 'Danke – Ihre Nachricht ist beim Büro angekommen.', datei: 'Danke – Ihre Datei ist beim Büro angekommen.',
  leer: 'Bitte eine Nachricht eintragen.', ohne: 'Bitte eine Datei wählen.', gross: 'Die Datei ist größer als 50 MB.', art: 'Bitte nur PDF, Bilder (JPG, PNG, WebP) oder Word- und Excel-Dateien schicken.',
  fehler: 'Die Datei ließ sich gerade nicht ablegen – bitte später noch einmal oder per Mail an das Büro.',
  genug: `Heute sind schon ${JE_TAG} Nachrichten und Dateien angekommen – bitte morgen wieder oder per Mail an das Büro.` };

/** Unter jeder Partnerseite: an das Büro schreiben und Dateien schicken (wenn der Link es erlaubt), darunter das bisher Geschickte. */
async function anDasBuero(db: Db, g: Gefunden, s: string, meldung: string): Promise<string> {
  if (g.f.nachrichten !== true && g.f.hochladen !== true) return '';
  const N = (await db.query("select titel, notiz, faellig from o_aufgabe where partner = $1 and not geloescht order by faellig desc nulls last, id desc limit 30", [g.id])).rows;
  // je Nachricht und je Datei ein To-do – die Liste zeigt sie (ohne den Namen, an den es ging)
  const geschickt = N.map((n) => `<li>${datum(String(n.faellig ?? ''))}: ${sicher(String(n.notiz ?? n.titel ?? '').split('\n')[0]!.slice(0, 120))}</li>`);
  const t = MELDUNGEN[meldung], m = t ? `<p class="${meldung === 'gesendet' || meldung === 'datei' ? 'ok' : 'fehler'}">${t}</p>` : '';
  return `<section class="buero" id="buero"><h2>An das Büro</h2>${m}
    ${g.f.nachrichten === true ? `<form method="post" action="/partner/${s}/nachricht"><label for="pn-text">Nachricht</label><textarea id="pn-text" name="text" maxlength="${TEXT_GRENZE}" required></textarea><button type="submit">Nachricht senden</button></form>` : ''}
    ${g.f.hochladen === true ? `<form method="post" action="/partner/${s}/datei" enctype="multipart/form-data"><label for="pn-datei">Datei wählen (PDF, Bild, Word oder Excel, bis 50 MB)</label><input id="pn-datei" type="file" name="datei" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx" required><input type="text" name="text" maxlength="300" placeholder="Worum geht es? (freiwillig)" aria-label="Worum geht es?"><button type="submit">Datei schicken</button></form>` : ''}
    ${geschickt.length ? `<details><summary>Bisher geschickt (${geschickt.length})</summary><ul>${geschickt.join('')}</ul></details>` : ''}</section>`;
}

export function partnerRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; eingang: Eingangsstelle; dateien: Partnerdateien; uiVerzeichnis?: string }): void {
  const { db, register } = e;
  // Nachricht und Datei an das Büro: Formulare ohne Skript (die Seite erlaubt keins) – urlencoded bzw. multipart, nur hier
  app.register(async (inner) => {
    inner.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 64 * 1024 }, (_req, body, fertig) => fertig(null, new URLSearchParams(String(body))));
    // bis zum Doppelten ganz lesen: dann sagt die Seite „größer als 50 MB“ (bricht der Server früher ab, zeigt der Browser nur einen Verbindungsfehler)
    inner.addContentTypeParser('multipart/form-data', { parseAs: 'buffer', bodyLimit: 2 * DATEI_GRENZE }, (_req, body, fertig) => fertig(null, body));
    const zurueck = (reply: FastifyReply, s: string, meldung: string) => reply.code(303).header('location', `/partner/${encodeURIComponent(s)}?m=${encodeURIComponent(meldung)}#buero`).send();
    // Datei zu groß: die Seite sagt es mit ihrem festen Text (statt einer nackten Fehlerantwort des Servers) – alles andere wie überall
    inner.setErrorHandler((err: Error & { code?: string }, req, reply) => {
      if (err.code === 'FST_ERR_CTP_BODY_TOO_LARGE') return zurueck(reply, (req.params as { s: string }).s, 'gross');
      throw err;
    });
    const heuteSchon = async (g: Gefunden) => (await heuteGeschickt(db, g.id)) >= JE_TAG;
    inner.post('/partner/:s/nachricht', async (req, reply) => {
      const s = (req.params as { s: string }).s, g = await freigabeZu(db, register, s);
      if (!g || g.f.nachrichten !== true) return antwort(reply, 404, UNGUELTIG);
      const text = (req.body instanceof URLSearchParams ? req.body.get('text') ?? '' : '').replace(/\r\n/g, '\n').trim().slice(0, TEXT_GRENZE);
      if (!text) return zurueck(reply, s, 'leer');
      if (await heuteSchon(g)) return zurueck(reply, s, 'genug');
      return zurueck(reply, s, (await e.eingang({ art: 'nachricht', freigabe: g.id, text })) ? 'gesendet' : 'fehler');
    });
    inner.post('/partner/:s/datei', async (req, reply) => {
      const s = (req.params as { s: string }).s, g = await freigabeZu(db, register, s);
      if (!g || g.f.hochladen !== true) return antwort(reply, 404, UNGUELTIG);
      const grenze = grenzeAus(req.headers['content-type']), T = grenze && Buffer.isBuffer(req.body) ? formteile(req.body, grenze) : [];
      const d = T.find((t) => t.feld === 'datei' && t.name), text = (T.find((t) => t.feld === 'text')?.daten.toString('utf8') ?? '').trim().slice(0, 300);
      const art = d?.name ? endung(d.name).toLowerCase() : '';
      if (!d || !d.daten.length) return zurueck(reply, s, 'ohne');
      if (await heuteSchon(g)) return zurueck(reply, s, 'genug');
      if (d.daten.length > DATEI_GRENZE) return zurueck(reply, s, 'gross');
      if (!SCHICKBAR[art] || !SCHICKBAR[art]!(d.daten)) return zurueck(reply, s, 'art');
      if (!(await e.eingang({ art: 'datei', freigabe: g.id, name: d.name!, text }, d.daten))) return zurueck(reply, s, 'fehler');
      return zurueck(reply, s, 'datei');
    });
  });
  // Online-Angebot: speichern, „Jetzt bin ich fertig“, um Verlängerung bitten, GAEB-Datei einlesen – jeder Stand wird ein Eingang
  app.register(async (inner) => {
    inner.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 2 * 1024 * 1024 }, (_req, body, fertig) => fertig(null, new URLSearchParams(String(body))));
    inner.addContentTypeParser('multipart/form-data', { parseAs: 'buffer', bodyLimit: 20 * 1024 * 1024 }, (_req, body, fertig) => fertig(null, body));
    const hin = (reply: FastifyReply, s: string, m: string) => reply.code(303).header('location', `/partner/${encodeURIComponent(s)}?m=${encodeURIComponent(m)}`).send();
    const lage = async (s: string) => { const g = await freigabeZu(db, register, s); if (!g || g.f.inhalt !== 'angebot') return null; const l = await angebotLage(db, register, g); return l ? { g, l } : null; };
    const melden = async (g: Gefunden, e2: Entwurf) => { await entwurfSpeichern(db, g.id, e2); await e.eingang({ art: 'angebot', freigabe: g.id, daten: e2 as unknown as Record<string, unknown> }); };
    inner.post('/partner/:s/angebot', async (req, reply) => {
      const s = (req.params as { s: string }).s, x = await lage(s);
      if (!x) return antwort(reply, 404, UNGUELTIG);
      const b = req.body instanceof URLSearchParams ? req.body : new URLSearchParams(), aktion = b.get('aktion') ?? 'speichern';
      if (aktion === 'verlaengerung') { await e.eingang({ art: 'verlaengerung', freigabe: x.g.id }); return hin(reply, s, 'verlaengerung'); }
      if (x.l.entwurf.fertig) return hin(reply, s, 'zu');
      const neu = { ...entwurfAusFormular(x.l, b), geaendert: new Date().toISOString() };
      if (aktion === 'fertig') {
        if (fehlt({ ...x.l, entwurf: neu }).length) { await melden(x.g, neu); return hin(reply, s, 'fehlt'); }
        neu.fertig = new Date().toISOString();
      }
      await melden(x.g, neu);
      return hin(reply, s, aktion === 'fertig' ? 'fertig' : 'gespeichert');
    });
    inner.post('/partner/:s/angebot/gaeb', async (req, reply) => {
      const s = (req.params as { s: string }).s, x = await lage(s);
      if (!x) return antwort(reply, 404, UNGUELTIG);
      if (x.l.entwurf.fertig) return hin(reply, s, 'zu');
      const grenze = grenzeAus(req.headers['content-type']), T = grenze && Buffer.isBuffer(req.body) ? formteile(req.body, grenze) : [];
      const d = T.find((t) => t.feld === 'datei' && t.name);
      if (!d || !d.daten.length) return hin(reply, s, 'gaeb_fehler');
      try {
        const r = entwurfAusGaeb(x.l, d.daten);
        if (!r.treffer) return hin(reply, s, 'gaeb_leer');
        await melden(x.g, { ...r.entwurf, geaendert: new Date().toISOString() });
        return hin(reply, s, 'gaeb');
      } catch { return hin(reply, s, 'gaeb_fehler'); }
    });
  });
  app.get('/partner/:s/quittung', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    const l = g && g.f.inhalt === 'angebot' ? await angebotLage(db, register, g) : null;
    if (!g || !l) return antwort(reply, 404, UNGUELTIG);
    const pdf = await e.dateien.pdf(quittungHtml(l, String(g.f.name ?? ''), g.buero));
    const name = `Angebot ${String(l.lv.nummer ?? '')} ${String(l.lv.name ?? '')} ${heuteIso()}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
    return reply.header('content-type', 'application/pdf').header('cache-control', 'no-store').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`).send(pdf);
  });
  // Pläne zum Scribbeln (Stufe 3): eine eigene kleine Seite (ui: partner.html) mit dem PDF und der Skizze – Striche der Partner:in
  // tragen die Freigabe als Absender; sie sieht auch die Striche des Büros auf diesem Plan.
  const scribbeln = async (s: string, i: string) => { const x = await dateiDer(db, register, s, i); return x && x.g.f.inhalt === 'plaene' && /\.pdf$/i.test(x.d.name) ? x : null; };
  app.get('/partner/:s/skizze/:i', async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await scribbeln(q.s, q.i);
    const seiteHtml = e.uiVerzeichnis ? path.join(e.uiVerzeichnis, 'partner.html') : '';
    if (!x || !seiteHtml || !existsSync(seiteHtml)) return antwort(reply, 404, UNGUELTIG);
    return antwort(reply, 200, readFileSync(seiteHtml, 'utf8'));
  });
  // Gebäude in 3D: dieselbe kleine Seite (partner.html) zeigt das Netz der Version – nur lesen
  app.get('/partner/:s/gebaeude', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    const seiteHtml = e.uiVerzeichnis ? path.join(e.uiVerzeichnis, 'partner.html') : '';
    if (!g || g.f.inhalt !== 'gebaeude' || !seiteHtml || !existsSync(seiteHtml)) return antwort(reply, 404, UNGUELTIG);
    return antwort(reply, 200, readFileSync(seiteHtml, 'utf8'));
  });
  app.get('/partner/:s/netz', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    const v = g && g.f.inhalt === 'gebaeude' ? await gebaeudeVersion(db, g) : null;
    const netz = v ? e.dateien.netz(v.id) : null;
    if (!netz) return reply.code(404).send({ fehler: 'Für dieses Gebäude gibt es noch keine 3D-Ansicht' });
    return reply.header('content-type', 'application/json').header('content-encoding', 'gzip').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff')
      .send(createReadStream(netz));
  });
  app.get('/partner/:s/striche/:i', async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await scribbeln(q.s, q.i);
    if (!x) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    const striche = await stricheAuf(db, register, String(x.g.f.projekt), dateiZiel(x.d.pfad), (w) => w.partner === x.g.id);
    return reply.header('cache-control', 'no-store').send({ name: x.d.name, wer: String(x.g.f.name ?? ''), striche });
  });
  app.post('/partner/:s/striche/:i', { bodyLimit: 700 * 1024 }, async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await scribbeln(q.s, q.i);
    if (!x) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    // Foto, Stempel, Unterschrift aus dem PDF-Editor einer Partner:in – wie beim Editor des Büros (pdfeditor.ts)
    const b = (req.body ?? {}) as Record<string, unknown>, st = strichVonDraussen(b);
    if (!st) return reply.code(400).send({ fehler: 'Dieser Strich lässt sich nicht speichern' });
    const id = randomUUID();
    if (!(await e.eingang({ art: 'strich', freigabe: x.g.id, id, werte: { ziel: dateiZiel(x.d.pfad), ...st.werte, zeit: new Date().toISOString() }, ...(st.png ? { png: st.png.toString('base64') } : {}) })))
      return reply.code(503).send({ fehler: 'Der Strich ließ sich gerade nicht speichern' });
    return { id };
  });
  app.delete('/partner/:s/striche/:i/:id', async (req, reply) => {
    const q = req.params as { s: string; i: string; id: string }, x = await scribbeln(q.s, q.i);
    if (!x || !istKennung(q.id)) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    const z = (await db.query('select partner from o_skizzenstrich where id = $1 and not geloescht', [q.id])).rows[0];
    if (!z || z.partner !== x.g.id) return reply.code(403).send({ fehler: 'Nur eigene Striche lassen sich löschen' });
    if (!(await e.eingang({ art: 'strich_weg', freigabe: x.g.id, id: q.id }))) return reply.code(503).send({ fehler: 'Der Strich ließ sich gerade nicht löschen' });
    return { ok: true };
  });
  // Für den PDF-Editor (Knopf „Im PDF-Editor öffnen“): wo Plan, Striche und Bilder liegen – dieselben Adressen wie oben
  app.get('/partner/:s/editor/:i', async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await scribbeln(q.s, q.i);
    if (!x) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    const b = `/partner/${encodeURIComponent(q.s)}`;
    return reply.header('cache-control', 'no-store').send({ name: x.d.name, wer: String(x.g.f.name ?? ''), pdf: `${b}/datei/${q.i}`, striche: `${b}/striche/${q.i}`, bild: `${b}/bild/${q.i}` });
  });
  // Bilder (Unterschriften, Stempel) auf diesem Plan – nur, wenn ein Strich des Plans darauf zeigt
  app.get('/partner/:s/bild/:i/:id', async (req, reply) => {
    const q = req.params as { s: string; i: string; id: string }, x = await scribbeln(q.s, q.i);
    if (!x || !istKennung(q.id)) return reply.code(404).send();
    return bildAufPlan(db, reply, q.id, x.g.f.projekt, dateiZiel(x.d.pfad));
  });
  // Tagesbericht: Vorschaubild eines freigegebenen Fotos – nur, wenn es im festen Stand steht und es das Foto noch gibt
  app.get('/partner/:s/foto/:id', async (req, reply) => {
    const q = req.params as { s: string; id: string }, g = await freigabeZu(db, register, q.s);
    if (!g || g.f.inhalt !== 'tagesbericht' || !istKennung(q.id) || !tabellenstand(g.f)?.fotos?.some((f) => f.id === q.id)) return reply.code(404).send();
    const r = (await db.query('select v.bild from kern_vorschau v join o_foto f on f.id = v.id where v.id = $1 and not f.geloescht and f.projekt = $2', [q.id, g.f.projekt])).rows[0];
    if (!r) return reply.code(404).send();
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(r.bild as Buffer);
  });
  app.get('/partner/:s', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    if (!g) return antwort(reply, 404, UNGUELTIG);
    await geoeffnet(db, g, e.eingang);
    const logo = await logoDaten(db), s = sicher((req.params as { s: string }).s);
    const buero = await anDasBuero(db, g, s, String((req.query as { m?: string }).m ?? ''));
    const kopf = `<header>${logo ? `<img src="${sicher(logo)}" alt="">` : ''}<div><b>${sicher(g.buero)}</b><small>${sicher(g.projektName)}${g.f.gueltig_bis ? ` · gültig bis ${datum(String(g.f.gueltig_bis))}` : ''}</small></div></header>`;
    if (g.f.inhalt === 'kosten' || g.f.inhalt === 'tagesbericht') {   // fester Stand beim Freigeben: Kosten (Zusammenfassung, DIN 276) bzw. die gewählten Teile des Tagesberichts
      const k = tabellenstand(g.f);
      const tab = (t: Tabellenstand['tabellen'][number]) => `${t.titel ? `<h3>${sicher(t.titel)}</h3>` : ''}<table class="kosten"><thead><tr>${t.spalten.map((c) => `<th${c.rechts ? ' class="r"' : ''}>${sicher(c.titel)}</th>`).join('')}</tr></thead>
        <tbody>${t.zeilen.map((z) => `<tr${/^Summe/.test(z.zellen.find((x) => x) ?? '') ? ' class="s"' : ''}>${z.zellen.map((c, i) => `<td${t.spalten[i]?.rechts ? ' class="r"' : ''}>${sicher(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      const was = g.f.inhalt === 'kosten' ? 'Kostenermittlung' : 'Tagesbericht';
      const fotos = k?.fotos?.length ? `<h3>Fotos</h3><div class="dateien">${k.fotos.map((f) => `<div class="datei"><div class="bild"><img src="/partner/${s}/foto/${sicher(f.id)}" alt="" loading="lazy"></div>${f.text ? `<b>${sicher(f.text)}</b>` : ''}</div>`).join('')}</div>` : '';
      return antwort(reply, 200, seite(`${was} ${g.projektName}`, `${kopf}<main><h2>${sicher(k?.titel || was)}</h2>${k?.unter ? `<p>${sicher(k.unter)}</p>` : ''}
        ${k?.tabellen.length ? k.tabellen.map(tab).join('') : fotos ? '' : '<p>Nichts freigegeben.</p>'}${fotos}<p class="h">Stand vom ${datum(String(g.f.erstellt ?? '').slice(0, 10))} – spätere Änderungen sind hier nicht enthalten.</p>${buero}</main>`));
    }
    if (g.f.inhalt === 'angebot') {   // Online-Angebot: Preise eintragen, GAEB einlesen, Quittung, „Jetzt bin ich fertig“
      const l = await angebotLage(db, register, g);
      if (!l) return antwort(reply, 404, UNGUELTIG);
      return antwort(reply, 200, seite(`Angebot ${g.projektName}`, `${kopf}<main>${angebotHtml(l, s, g.f, String((req.query as { m?: string }).m ?? ''))}${buero}</main>`));
    }
    if (g.f.inhalt === 'gebaeude') {   // Gebäude: die Geschosse und die 3D-Ansicht (eigene kleine Seite, wie das Einzeichnen)
      const v = await gebaeudeVersion(db, g);
      const gs = v ? (await db.query('select id, name, ebene, hoehe, flaeche from o_geschoss where version = $1 and not geloescht order by ebene', [v.id])).rows as { id: string; name: string | null; ebene: number | null; hoehe: number | null; flaeche: number | null }[] : [];
      const rs = v ? (await db.query('select r.geschoss, r.nummer, r.name, r.flaeche from o_raum r where r.version = $1 and not r.geloescht', [v.id])).rows as { geschoss: string | null; nummer: string | null; name: string | null; flaeche: number | null }[] : [];
      const zahl = (x: number | null, e: string) => (x == null ? '' : `${Number(x).toLocaleString('de-DE', { maximumFractionDigits: 2 })} ${e}`);
      const da = !!v && !!e.dateien.netz(v.id);
      return antwort(reply, 200, seite(`Gebäude ${g.projektName}`, `${kopf}<main><h2>Gebäude${v?.name ? ` <small>· ${sicher(v.name)}</small>` : ''}</h2>
        ${!v ? '<p>Noch kein Gebäudemodell.</p>' : da ? `<p><a class="knopf" href="/partner/${s}/gebaeude">3D-Ansicht öffnen</a></p>` : '<p>Die 3D-Ansicht entsteht aus dem Plan des Büros – sie ist noch nicht da.</p>'}
        ${gs.length ? `<h3>Geschosse</h3><table class="kosten"><thead><tr><th>Geschoss</th><th class="r">Höhe</th><th class="r">Fläche</th></tr></thead><tbody>${gs.map((x) => `<tr><td>${sicher(x.name ?? '')}</td><td class="r">${zahl(x.hoehe, 'm')}</td><td class="r">${zahl(x.flaeche, 'm²')}</td></tr>`).join('')}</tbody></table>` : ''}
        ${rs.length ? `<h3>Räume</h3><table class="kosten"><thead><tr><th>Geschoss</th><th>Nr.</th><th>Raum</th><th class="r">Fläche</th></tr></thead><tbody>${[...rs]
          .sort((a, b) => (gs.findIndex((x) => x.id === a.geschoss) - gs.findIndex((x) => x.id === b.geschoss)) || String(a.nummer ?? '').localeCompare(String(b.nummer ?? ''), 'de', { numeric: true }))
          .map((x) => `<tr><td>${sicher(gs.find((y) => y.id === x.geschoss)?.name ?? '')}</td><td>${sicher(x.nummer ?? '')}</td><td>${sicher(x.name ?? '')}</td><td class="r">${zahl(x.flaeche, 'm²')}</td></tr>`).join('')}</tbody></table>` : ''}
        ${g.f.art === 'fest' ? `<p class="h">Fester Stand vom ${datum(String(g.f.erstellt ?? '').slice(0, 10))} – spätere Versionen sind hier nicht enthalten.</p>` : ''}${buero}</main>`));
    }
    if (g.f.inhalt !== 'bauzeitenplan') {   // Pläne, Dokumente und Fotos: die freigegebenen Dateien aus dem Projektordner
      const L = freigabeDateien(g.f);
      const karten = L.map((d, i) => `<div class="datei"><div class="bild">${BILD.test(d.name) ? `<img src="/partner/${s}/vorschau/${i}" alt="" loading="lazy">` : sicher(endung(d.name).toUpperCase() || 'Datei')}</div>
        <b>${sicher(d.name)}</b><div class="k">${g.f.inhalt === 'plaene' && /\.pdf$/i.test(d.name) ? `<a class="knopf" href="/partner/${s}/skizze/${i}">Ansehen &amp; einzeichnen</a>` : ZEIGBAR.test(d.name) ? `<a class="knopf" href="/partner/${s}/datei/${i}" target="_blank" rel="noopener">Ansehen</a>` : ''}<a class="knopf" href="/partner/${s}/datei/${i}?laden=1">Herunterladen</a></div></div>`).join('');
      return antwort(reply, 200, seite(g.projektName, `${kopf}<main><h2>${g.f.inhalt === 'plaene' ? 'Pläne' : 'Dokumente und Fotos'}</h2>${L.length ? `<div class="dateien">${karten}</div>` : '<p>Keine Dateien.</p>'}${buero}</main>`));
    }
    // am Handy wie im Bauportal „Jetzt“ (module/bauzeitenplan/jetzt.ts), am großen Bildschirm der Plan
    const d = await plandaten(db, register, g);
    return antwort(reply, 200, seite(`Bauzeitenplan ${g.projektName}`, `${kopf}<main><a class="knopf" href="/partner/${s}/pdf">PDF herunterladen</a>
      <div class="nur-gross"><iframe src="/partner/${s}/plan" title="Bauzeitenplan" loading="lazy"></iframe></div>
      <div class="nur-klein jetzt">${d ? jetztHtml(d.zeilen, d.ende, d.heute, freigabeOptionen(g.f).fortschritt) : '<p>Noch kein Bauzeitenplan.</p>'}</div>${buero}</main>`));
  });
  app.get('/partner/:s/datei/:i', async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await dateiDer(db, register, q.s, q.i);
    if (!x) return antwort(reply, 404, UNGUELTIG);
    try {
      const strom = await e.dateien.original(String(x.g.f.projekt), x.g.projektdaten, x.d.pfad);
      const art = INHALTSART[endung(x.d.name)], laden = (req.query as { laden?: string }).laden;
      return reply.header('content-type', art ?? 'application/octet-stream').header('content-disposition', `${art && !laden ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(x.d.name)}`)
        .header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').header('x-robots-tag', 'noindex, nofollow').send(strom);
    } catch (err) { if (err instanceof Dienstfehler) return antwort(reply, err.status, UNGUELTIG); throw err; }
  });
  app.get('/partner/:s/vorschau/:i', async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await dateiDer(db, register, q.s, q.i);
    if (!x || !BILD.test(x.d.name)) return reply.code(404).send();
    try { return reply.header('content-type', 'image/jpeg').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(await e.dateien.vorschau(String(x.g.f.projekt), x.g.projektdaten, x.d.pfad)); }
    catch { return reply.code(404).send(); }
  });
  app.get('/partner/:s/plan', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    const d = g && g.f.inhalt === 'bauzeitenplan' ? await plandaten(db, register, g) : null;
    if (!d) return antwort(reply, 404, UNGUELTIG);
    return antwort(reply, 200, planDruck(d, OPTIONEN).html);
  });
  app.get('/partner/:s/pdf', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    const d = g && g.f.inhalt === 'bauzeitenplan' ? await plandaten(db, register, g) : null;
    if (!d) return antwort(reply, 404, UNGUELTIG);
    const pdf = await e.dateien.planPdf(g!.id, planDruck(d, OPTIONEN).html);
    const name = `Bauzeitenplan ${g!.projektName} ${heuteIso()}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
    return reply.header('content-type', 'application/pdf').header('cache-control', 'no-store').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`).send(pdf);
  });
}
