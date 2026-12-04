// Partnerportal (entschieden 30.11.2026): Freigaben für Bauherr:innen, Fachplaner:innen und Firmen – je Person ein persönlicher Link
// ohne Anmeldung (/partner/<Schlüssel>), mit Ablaufdatum und jederzeit zurückziehbar. Streng getrennt vom übrigen Programm: kein
// Cookie, keine Sitzung, nur Lesen – der Link zeigt genau das, was seine Freigabe nennt. Gelesen wird als System; ob jemand die
// Freigabe anlegen durfte, entschied die Datenbank beim Anlegen (Rechte am Objekt „freigabe“).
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
import { dateiZiel, strichVonAussen } from '../kern/skizze';
import { stricheAuf } from './skizzen';
import { bildPruefen } from './bild';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { SYSTEM, tabelle, type Db } from './db';
import { pdfAus, werteAus } from './druck';
import { Dienstfehler, ordnerDesProjekts, originalLesen, vorschauAusAblage, type Projektdaten } from './ablage';
import { logoDaten } from './buerodatei';
import { ALLES_GESEHEN, vorgangAusfuehren } from './protokoll';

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

/** Geöffnet: höchstens stündlich ein Befehl „zuletzt geöffnet“ (im Protokoll vom System). */
async function geoeffnet(db: Db, register: Modulregister, g: Gefunden, nachBefehlen: () => void): Promise<void> {
  const jetzt = new Date();
  if (g.f.geoeffnet && jetzt.getTime() - new Date(String(g.f.geoeffnet)).getTime() < 3600_000) return;
  await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'partner', objekt: 'freigabe', art: 'aendern', objektId: g.id, werte: { geoeffnet: jetzt.toISOString() } }]);
  nachBefehlen();
}

/** Die Daten des Bauzeitenplans: fester Stand aus der Freigabe, sonst die genannte (oder die gültige) Version, wie sie jetzt ist. */
async function planquelle(db: Db, register: Modulregister, g: Gefunden): Promise<Planquelle | null> {
  if (g.f.art === 'fest' && g.f.stand) { try { return JSON.parse(String(g.f.stand)) as Planquelle; } catch { return null; } }
  const v = String(g.f.ziel || '') || String((await db.query("select id from o_version where projekt = $1 and bereich = 'bauzeitenplan' and gueltig and not geloescht", [g.f.projekt])).rows[0]?.id ?? '');
  if (!v) return null;
  const lies = async (o: string) => (await db.query(`select * from ${tabelle(o)} where version = $1 and projekt = $2 and not geloescht`, [v, g.f.projekt])).rows.map((z) => ({ id: z.id as string, werte: werteAus(register.modell(o)!, z) }));
  return { vorgaenge: await lies('vorgang'), links: await lies('verknuepfung'), zeitplan: (await lies('zeitplan'))[0]?.werte ?? {}, frei: await lies('freier_tag') };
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

const seite = (titel: string, innen: string) => `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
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

function antwort(reply: FastifyReply, code: number, html: string, art = 'text/html; charset=utf-8') {
  return reply.code(code).header('content-type', art).header('cache-control', 'no-store').header('x-robots-tag', 'noindex, nofollow')
    .header('referrer-policy', 'no-referrer').header('x-frame-options', 'SAMEORIGIN').header('x-content-type-options', 'nosniff').send(html);
}
const UNGUELTIG = seite('Link gilt nicht', '<p class="leer"><b>Dieser Link gilt nicht (mehr).</b><br>Bitte beim Büro nachfragen – vielleicht ist er abgelaufen oder wurde zurückgezogen.</p>');

const BILD = /\.(pdf|jpe?g|png|webp|gif|tiff?)$/i, ZEIGBAR = /\.(pdf|jpe?g|png|webp|gif)$/i;
const INHALTSART: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

/** Die i-te freigegebene Datei – nur, was die Freigabe nennt, nur aus dem Projektordner. */
async function dateiDer(db: Db, register: Modulregister, s: string, i: string) {
  const g = await freigabeZu(db, register, s);
  if (!g || g.f.inhalt === 'bauzeitenplan' || g.f.inhalt === 'kosten' || g.f.inhalt === 'tagesbericht' || !/^\d{1,4}$/.test(i)) return null;
  const d = freigabeDateien(g.f)[Number(i)], ordner = d ? await ordnerDesProjekts(db, g.projektdaten) : null;
  return d && ordner ? { g, d, ordner } : null;
}

export function partnerRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nachBefehlen: () => void; uiVerzeichnis?: string }): void {
  const { db, register } = e;
  // Pläne zum Scribbeln (Stufe 3): eine eigene kleine Seite (ui: partner.html) mit dem PDF und der Skizze – Striche der Partner:in
  // tragen die Freigabe als Absender; sie sieht auch die Striche des Büros auf diesem Plan.
  const fremd = (req: { headers: Record<string, unknown>; host: string }) => { const o = req.headers.origin; return typeof o === 'string' && new URL(o).host !== req.host; };
  const scribbeln = async (s: string, i: string) => { const x = await dateiDer(db, register, s, i); return x && x.g.f.inhalt === 'plaene' && /\.pdf$/i.test(x.d.name) ? x : null; };
  app.get('/partner/:s/skizze/:i', async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await scribbeln(q.s, q.i);
    const seiteHtml = e.uiVerzeichnis ? path.join(e.uiVerzeichnis, 'partner.html') : '';
    if (!x || !seiteHtml || !existsSync(seiteHtml)) return antwort(reply, 404, UNGUELTIG);
    return antwort(reply, 200, readFileSync(seiteHtml, 'utf8'));
  });
  app.get('/partner/:s/striche/:i', async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await scribbeln(q.s, q.i);
    if (!x) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    const striche = await stricheAuf(db, register, String(x.g.f.projekt), dateiZiel(x.d.pfad), (w) => w.partner === x.g.id);
    return reply.header('cache-control', 'no-store').send({ name: x.d.name, wer: String(x.g.f.name ?? ''), striche });
  });
  app.post('/partner/:s/striche/:i', { bodyLimit: 700 * 1024 }, async (req, reply) => {
    if (fremd(req)) return reply.code(403).send({ fehler: 'Aufruf von fremder Seite abgelehnt' });
    const q = req.params as { s: string; i: string }, x = await scribbeln(q.s, q.i);
    if (!x) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    const b = (req.body ?? {}) as Record<string, unknown>;
    // Foto, Stempel, Unterschrift aus dem PDF-Editor einer Partner:in – wie beim Editor des Büros (pdfeditor.ts) als Bild in kern_bild
    const png = b.form === 'bild' ? bildPruefen(Buffer.from(String(b.png ?? ''), 'base64')) : null, bild = png ? randomUUID() : undefined;
    const st = strichVonAussen(b, bild);
    if (!st) return reply.code(400).send({ fehler: 'Dieser Strich lässt sich nicht speichern' });
    if (png) await db.query('insert into kern_bild (id, von, bild) values ($1, $2, $3)', [bild, SYSTEM.id, png]);
    const id = randomUUID();
    await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'partner', objekt: 'skizzenstrich', art: 'anlegen', objektId: id, werte: {
      projekt: String(x.g.f.projekt), ziel: dateiZiel(x.d.pfad), ...st, von: null, partner: x.g.id, zeit: new Date().toISOString() } }]);
    e.nachBefehlen();
    return { id };
  });
  app.delete('/partner/:s/striche/:i/:id', async (req, reply) => {
    if (fremd(req)) return reply.code(403).send({ fehler: 'Aufruf von fremder Seite abgelehnt' });
    const q = req.params as { s: string; i: string; id: string }, x = await scribbeln(q.s, q.i);
    if (!x || !istKennung(q.id)) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    const z = (await db.query('select partner from o_skizzenstrich where id = $1 and not geloescht', [q.id])).rows[0];
    if (!z || z.partner !== x.g.id) return reply.code(403).send({ fehler: 'Nur eigene Striche lassen sich löschen' });
    await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'partner', objekt: 'skizzenstrich', art: 'loeschen', objektId: q.id }]);
    e.nachBefehlen();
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
    const r = (await db.query('select b.bild from kern_bild b where b.id = $1 and exists (select 1 from o_skizzenstrich s where s.bild = $1::text and s.projekt = $2 and s.ziel = $3 and not s.geloescht)', [q.id, x.g.f.projekt, dateiZiel(x.d.pfad)])).rows[0];
    if (!r) return reply.code(404).send();
    return reply.header('content-type', 'image/png').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(r.bild as Buffer);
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
    await geoeffnet(db, register, g, e.nachBefehlen);
    const logo = await logoDaten(db), s = sicher((req.params as { s: string }).s);
    const kopf = `<header>${logo ? `<img src="${sicher(logo)}" alt="">` : ''}<div><b>${sicher(g.buero)}</b><small>${sicher(g.projektName)}${g.f.gueltig_bis ? ` · gültig bis ${datum(String(g.f.gueltig_bis))}` : ''}</small></div></header>`;
    if (g.f.inhalt === 'kosten' || g.f.inhalt === 'tagesbericht') {   // fester Stand beim Freigeben: Kosten (Zusammenfassung, DIN 276) bzw. die gewählten Teile des Tagesberichts
      const k = tabellenstand(g.f);
      const tab = (t: Tabellenstand['tabellen'][number]) => `${t.titel ? `<h3>${sicher(t.titel)}</h3>` : ''}<table class="kosten"><thead><tr>${t.spalten.map((c) => `<th${c.rechts ? ' class="r"' : ''}>${sicher(c.titel)}</th>`).join('')}</tr></thead>
        <tbody>${t.zeilen.map((z) => `<tr${/^Summe/.test(z.zellen.find((x) => x) ?? '') ? ' class="s"' : ''}>${z.zellen.map((c, i) => `<td${t.spalten[i]?.rechts ? ' class="r"' : ''}>${sicher(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      const was = g.f.inhalt === 'kosten' ? 'Kostenermittlung' : 'Tagesbericht';
      const fotos = k?.fotos?.length ? `<h3>Fotos</h3><div class="dateien">${k.fotos.map((f) => `<div class="datei"><div class="bild"><img src="/partner/${s}/foto/${sicher(f.id)}" alt="" loading="lazy"></div>${f.text ? `<b>${sicher(f.text)}</b>` : ''}</div>`).join('')}</div>` : '';
      return antwort(reply, 200, seite(`${was} ${g.projektName}`, `${kopf}<main><h2>${sicher(k?.titel || was)}</h2>${k?.unter ? `<p>${sicher(k.unter)}</p>` : ''}
        ${k?.tabellen.length ? k.tabellen.map(tab).join('') : fotos ? '' : '<p>Nichts freigegeben.</p>'}${fotos}<p class="h">Stand vom ${datum(String(g.f.erstellt ?? '').slice(0, 10))} – spätere Änderungen sind hier nicht enthalten.</p></main>`));
    }
    if (g.f.inhalt !== 'bauzeitenplan') {   // Pläne, Dokumente und Fotos: die freigegebenen Dateien aus dem Projektordner
      const L = freigabeDateien(g.f);
      const karten = L.map((d, i) => `<div class="datei"><div class="bild">${BILD.test(d.name) ? `<img src="/partner/${s}/vorschau/${i}" alt="" loading="lazy">` : sicher(endung(d.name).toUpperCase() || 'Datei')}</div>
        <b>${sicher(d.name)}</b><div class="k">${g.f.inhalt === 'plaene' && /\.pdf$/i.test(d.name) ? `<a class="knopf" href="/partner/${s}/skizze/${i}">Ansehen &amp; einzeichnen</a>` : ZEIGBAR.test(d.name) ? `<a class="knopf" href="/partner/${s}/datei/${i}" target="_blank" rel="noopener">Ansehen</a>` : ''}<a class="knopf" href="/partner/${s}/datei/${i}?laden=1">Herunterladen</a></div></div>`).join('');
      return antwort(reply, 200, seite(g.projektName, `${kopf}<main><h2>${g.f.inhalt === 'plaene' ? 'Pläne' : 'Dokumente und Fotos'}</h2>${L.length ? `<div class="dateien">${karten}</div>` : '<p>Keine Dateien.</p>'}</main>`));
    }
    // am Handy wie im Bauportal „Jetzt“ (module/bauzeitenplan/jetzt.ts), am großen Bildschirm der Plan
    const d = await plandaten(db, register, g);
    return antwort(reply, 200, seite(`Bauzeitenplan ${g.projektName}`, `${kopf}<main><a class="knopf" href="/partner/${s}/pdf">PDF herunterladen</a>
      <div class="nur-gross"><iframe src="/partner/${s}/plan" title="Bauzeitenplan" loading="lazy"></iframe></div>
      <div class="nur-klein jetzt">${d ? jetztHtml(d.zeilen, d.ende, d.heute, freigabeOptionen(g.f).fortschritt) : '<p>Noch kein Bauzeitenplan.</p>'}</div></main>`));
  });
  app.get('/partner/:s/datei/:i', async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await dateiDer(db, register, q.s, q.i);
    if (!x) return antwort(reply, 404, UNGUELTIG);
    try {
      const strom = await originalLesen(db, { projekt: String(x.g.f.projekt), projektdaten: { ordner: x.ordner }, ort: 'ablage', pfad: x.d.pfad });
      const art = INHALTSART[endung(x.d.name)], laden = (req.query as { laden?: string }).laden;
      return reply.header('content-type', art ?? 'application/octet-stream').header('content-disposition', `${art && !laden ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(x.d.name)}`)
        .header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').header('x-robots-tag', 'noindex, nofollow').send(strom);
    } catch (err) { if (err instanceof Dienstfehler) return antwort(reply, err.status, UNGUELTIG); throw err; }
  });
  app.get('/partner/:s/vorschau/:i', async (req, reply) => {
    const q = req.params as { s: string; i: string }, x = await dateiDer(db, register, q.s, q.i);
    if (!x || !BILD.test(x.d.name)) return reply.code(404).send();
    try { return reply.header('content-type', 'image/jpeg').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(await vorschauAusAblage(db, x.ordner, x.d.pfad, 400)); }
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
    const pdf = await pdfAus(planDruck(d, OPTIONEN).html);
    const name = `Bauzeitenplan ${g!.projektName} ${heuteIso()}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
    return reply.header('content-type', 'application/pdf').header('cache-control', 'no-store').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`).send(pdf);
  });
}
