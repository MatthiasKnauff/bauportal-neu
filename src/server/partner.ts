// Partnerportal (Neuanfang 06.12.2026): je Person ein persönlicher Link (/partner/<Schlüssel>) ohne Anmeldung, mit Ablaufdatum und
// jederzeit zurückziehbar – nur zwei Inhalte: der Terminplan (Bauzeitenplan) für die Bauherr:in und das Online-Angebot für die Bieter:innen
// (server/partnerangebot.ts). Läuft im Bauportal mit oder auf dem eigenen Server (server/partnerportal.ts); was die Partner:in tut, wird
// ein Eingang (server/partnereingang.ts). Gelesen wird als System; ob jemand die Freigabe anlegen durfte, entschied die Datenbank.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { skizzeDatei } from '../module/projekte/freigabe';
import { dateiZiel, strichVonAussen } from '../kern/skizze';
import { stricheAuf } from './skizzen';
import { pdfVon, seiteBauen } from './druck';
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import QRCode from 'qrcode';
import type { Modulregister } from '../kern/modul';
import { istKennung, type Werte } from '../kern/modell';
import { STANDARD, planDruck, type Plandaten } from '../module/bauzeitenplan/druck';
import { planAus } from '../module/bauzeitenplan/plan';
import { planJetzt } from '../module/bauzeitenplan/jetzt';
import type { Druckzeile } from '../module/bauzeitenplan/druck';
import { freigabeOptionen, planFuerPartner, type Planquelle } from '../module/projekte/freigabe';
import { tabelle, type Db, SYSTEM } from './db';
import { pdfAus, werteAus } from './druck';
import { originalGanz, type Projektdaten } from './ablage';
import { formular } from '../kern/mehrteilig';
import { logoDaten, bueroName } from './buerodatei';
import { heuteGeschickt, type Eingangsstelle } from './partnereingang';
import { siehtMit } from './mitsehen';
import { GAEB_MENGE, auftragPreise, ausFormular, eingereicht, gaebAnlage, einreichenMerken, nachtraegeVon, nachtragAusFormular, nachtragHtml, rechnungHtml } from './partnerauftrag';
import { FRAGE_LAENGE, FRAGE_MELDUNGEN, fragenHtml, fragenVon } from './partnerfrage';
import { lvAlsX83 } from '../module/ava/gaeb';
import { ANGEBOT_SKRIPT, angebotZu, auftragHtml, angebotHtml, angebotLage, vorschauLage, entwurfAusFormular, entwurfAusGaeb, entwurfSpeichern, fehlt, quittungHtml, zeichnenHtml, type Entwurf, type Lage } from './partnerangebot';
import { datumText as datum, heuteIso, zeitBerlin, datumKurz } from '../kern/datum';
import { endungVon as endung } from '../kern/ablageordner';
import { htmlText as sicher } from '../kern/xml';
import { festlegen, passwortPruefen, sammelLinkVon, zugang, zugangHtml, zuruecksetzenAnfordern, zuruecksetzenGilt } from './partnerpasswort';
import { jsonAus, projektTitel } from '../kern/werttext';
import { MAILDATEI, mailLinkDatei } from './maildatei';

const SCHLUESSEL = /^[A-Za-z0-9_-]{24,64}$/;
const MIT_PASSWORT = new Set(['angebot', 'angebote', 'vergabe']);

interface Gefunden { id: string; f: Werte; projektName: string; buero: string; projektdaten: Projektdaten; land: string }

/** Die Freigabe zu einem Schlüssel – nur, wenn sie gilt (nicht gelöscht, nicht zurückgezogen, nicht abgelaufen, Projekt nicht archiviert). */
async function freigabeZu(db: Db, register: Modulregister, s: string): Promise<Gefunden | null> {
  if (!SCHLUESSEL.test(s)) return null;
  const z = (await db.query('select * from o_freigabe where schluessel = $1 and not geloescht', [s])).rows[0];
  if (!z) return null;
  const f = werteAus(register.modell('freigabe')!, z), heute = heuteIso();
  // nach dem Zuschlag gilt der Link der beauftragten Firma weiter (Unterlagen des Auftrags) – „gültig bis“ war die Angebotsfrist
  const beauftragt = f.inhalt === 'angebot' && await istBeauftragt(db, String(f.ziel ?? ''));
  if (f.zurueckgezogen === true || (!beauftragt && f.gueltig_bis && String(f.gueltig_bis).slice(0, 10) < heute)) return null;
  const p = (await db.query("select nummer, name, ordner, bundesland from o_projekt where id = $1 and not geloescht and coalesce(status, '') <> 'archiviert'", [f.projekt])).rows[0];
  if (!p) return null;
  const buero = await bueroName(db);
  return { id: String(z.id), f, projektName: projektTitel(p, ' · '), buero, projektdaten: p, land: String(p.bundesland ?? '') };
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
  if (g.f.art === 'fest' && g.f.stand) return jsonAus<Planquelle | null>(g.f.stand, null);
  const v = String(g.f.ziel || '') || String((await db.query("select id from o_version where projekt = $1 and bereich = 'bauzeitenplan' and gueltig and not geloescht", [g.f.projekt])).rows[0]?.id ?? '');
  if (!v) return null;
  const lies = async (o: string) => (await db.query(`select * from ${tabelle(o)} where version = $1 and projekt = $2 and not geloescht`, [v, g.f.projekt])).rows.map((z) => ({ id: z.id as string, werte: werteAus(register.modell(o)!, z) }));
  return { vorgaenge: await lies('vorgang'), links: await lies('verknuepfung'), zeitplan: (await lies('zeitplan'))[0]?.werte ?? {}, frei: await lies('freier_tag') };
}

async function plandaten(db: Db, register: Modulregister, g: Gefunden): Promise<Plandaten | null> {
  const q = await planquelle(db, register, g);
  if (!q) return null;
  const heute = heuteIso();
  const plan = planFuerPartner(planAus({ ...q, land: q.land ?? g.land, heute }), freigabeOptionen(g.f));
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

/** skript: ein kleines eigenes Skript (Unterschrift zeichnen, gewählte Dateien zeigen) – nur mit Nonce erlaubt, sonst bleibt die Seite ohne Skript. */
export const seite = (titel: string, innen: string, skript = '') => { const nonce = skript ? randomBytes(16).toString('base64') : '';
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-src 'self'${nonce ? `; script-src 'nonce-${nonce}'; connect-src 'self'` : ''}"><title>${sicher(titel)}</title>
<style>body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#1e1e1e;background:#f6f6f3}
header{display:flex;gap:14px;align-items:center;padding:12px 18px;background:#fff;border-bottom:1px solid #e2e2dc}header img{max-height:38px;max-width:150px}
header div{flex:1;min-width:0}header b{display:block;font-size:17px}header small{color:#666}
main{padding:14px 18px}.knopf{display:inline-block;padding:7px 14px;border:1px solid #cfcfc8;border-radius:999px;background:#fff;color:inherit;text-decoration:none}
iframe{width:100%;height:calc(100vh - 140px);border:1px solid #e2e2dc;background:#fff;margin-top:10px}
.jetzt h3{margin:18px 0 6px;font-size:15px}.jetzt h3 span{color:#888;font-weight:400}.jk{display:block;background:#fff;border:1px solid #e2e2dc;border-left:4px solid #bbb;border-radius:8px;padding:8px 10px;margin:0 0 6px}
.jk b{display:block;font-weight:600}.jk small{color:#666}.jk .l{position:relative;display:block;height:6px;background:#eee;border-radius:3px;margin-top:6px;overflow:hidden}.jk .l i{position:absolute;top:0;bottom:0;left:0;background:#4a8a4a}
.jkopf{display:flex;flex-wrap:wrap;gap:4px 14px;color:#555;font-size:14px;margin:8px 0 4px}details summary{cursor:pointer;font-weight:600;margin:18px 0 6px}details summary::marker{font-size:2em}
table.kosten{width:100%;max-width:760px;border-collapse:collapse;background:#fff;border:1px solid #e2e2dc;margin:0 0 16px}table.kosten th,table.kosten td{padding:6px 10px;border-bottom:1px solid #eee;text-align:left}table.kosten .r{text-align:right;white-space:nowrap}table.kosten tr.s td{font-weight:700}.h{color:#666;font-size:13px}
.ok{color:#2f6f4f;font-weight:600}.fehler{color:#a33;font-weight:600}
.sammel-lvs{list-style:none;padding:0;margin:12px 0 0;display:grid;gap:8px}.sammel-lvs li{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.sammel-lvs span{color:#666}.sammel-zurueck{margin:0 0 12px}.sammel-zurueck a{display:inline-block;font:inherit;padding:8px 16px;border:1px solid #2f6f4f;border-radius:999px;background:#fff;color:#2f6f4f;text-decoration:none}.sammel-zurueck a:hover{background:#eef6f1}.zugang{max-width:420px;margin:30px auto;background:#fff;border:1px solid #e2e2dc;border-radius:10px;padding:16px 18px}.zugang h1{margin:0 0 10px;font-size:20px}.zugang form{display:flex;flex-direction:column;gap:10px;margin:0 0 10px}.zugang label{display:flex;flex-direction:column;gap:4px;font-size:14px}.zugang input{font:inherit;padding:8px 10px;border:1px solid #cfcfc8;border-radius:8px}.zugang .haupt{align-self:flex-start;font:inherit;padding:7px 16px;border:1px solid #2f6f4f;border-radius:999px;background:#2f6f4f;color:#fff;cursor:pointer}.zugang .hinweis{background:#fff4d6;color:#5b4300;padding:8px 10px;border-radius:8px}.knopf-link{border:0;background:none;color:#2f6f4f;text-decoration:underline;cursor:pointer;font:inherit;padding:0}
table.lv td{vertical-align:top}.pfotos{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0}.unterlagen-lv{margin-top:12px}.unterlagen-lv ul{margin:4px 0 0;padding-left:20px}.unterlagen-lv li{margin:2px 0}.pfotos img{height:90px;max-width:160px;object-fit:cover;border:1px solid #cfcfc8;border-radius:6px;display:block}.pfotos img.lv-skizze{height:auto;max-height:180px;max-width:180px;object-fit:contain;border:0;border-radius:0}table.lv tr.titel{cursor:pointer}table.lv .klapp{display:inline-block;width:1em;color:#444;font-size:2.1em;line-height:.5;vertical-align:middle}table.lv .kt{font-weight:600}table.kosten textarea{display:block;width:100%;box-sizing:border-box;margin-top:4px;font:inherit;font-size:13px;padding:4px 6px;border:1px solid #cfcfc8;border-radius:6px}table.kosten .lt{margin:4px 0 0;font-size:13px;color:#444}table.lv .lt{margin:4px 0 0;font-size:13px;color:#444;line-height:1.4}table.lv .lt:empty{display:none}table.lv tr.titel td{background:#f3f3f0}table.lv tr.rot td{background:#fbebeb}table.lv tr.nachfrage td{background:#fff6d6}p.hinweis.nachfrage{background:#fff6d6;border:1px solid #e6c65c;border-radius:8px;padding:8px 12px}input.z{width:96px;text-align:right;font:inherit;padding:4px 6px;border:1px solid #cfcfc8;border-radius:6px}input.e{width:60px;font:inherit;padding:4px 6px;border:1px solid #cfcfc8;border-radius:6px}table.lv input[type=text]:not(.z){width:100%;font:inherit;padding:4px 6px;border:1px solid #cfcfc8;border-radius:6px;box-sizing:border-box}.kond{display:flex;gap:16px;flex-wrap:wrap}.summe{font-size:16px}.knoepfe button,form.gaeb button,button.zweit{font:inherit;padding:8px 16px;border:1px solid #2f6f4f;border-radius:999px;background:#2f6f4f;color:#fff;cursor:pointer}button.zweit{background:#fff;color:#2f6f4f}textarea#pa-bem{display:block;width:100%;max-width:760px;min-height:70px;font:inherit;padding:8px;border:1px solid #cfcfc8;border-radius:8px;box-sizing:border-box}
@media (max-width:760px){.nur-gross{display:none}}
h2,h3,h4,td,p{overflow-wrap:anywhere}
:where(input:not([type=file]):not([type=checkbox]):not([type=radio]),select,textarea){font:inherit;padding:6px 8px;border:1px solid #cfcfc8;border-radius:8px;background:#fff;color:inherit;box-sizing:border-box;max-width:100%}.angebot .kond input:not(.z),.angebot .kond select{min-width:200px}table.kosten td input[type=text]:not(.z):not(.e){width:100%}
@media (max-width:760px){body{font-size:16px}main .angebot .kond label,main table.kosten textarea{font-size:inherit}
table.karten,table.karten tbody{display:block}table.karten thead{display:none}table.karten tr:not([hidden]){display:flex;flex-wrap:wrap;border-bottom:1px solid #e2e2dc;padding:4px 0}
table.karten td{border:0;padding:4px 8px;flex:1 1 100%;min-width:0;box-sizing:border-box}table.karten td:empty{display:none}table.karten td[data-t]{flex:1 1 auto}table.karten td[data-t]::before{content:attr(data-t);display:block;font-size:13px;color:#666}
table.karten input.z{width:88px}table.karten.lv td:first-child{flex:0 0 auto}table.karten.lv td:nth-child(2){flex:1 1 calc(100% - 110px)}}@media (min-width:761px){.nur-klein{display:none}}
.angebot{max-width:1080px;margin:0 auto}.titelkarte{background:linear-gradient(135deg,#eef5f0,#fff);border:1px solid #d6e5da;border-radius:14px;padding:16px 18px;margin:0 0 14px}.titelkarte h2{margin:0 0 4px}h3.schritt{display:flex;align-items:center;gap:10px;font-size:17px;margin:0 0 10px}h3.schritt .nr{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#2f6f4f;color:#fff;font-size:14px;font-weight:700;flex:none}.dateiwahl{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0}.dateiwahl.klein{margin:0 0 10px}.knopf.haupt{background:#2f6f4f;border-color:#2f6f4f;color:#fff;font-weight:600}.block.abgeben{border-color:#2f6f4f;box-shadow:0 2px 10px rgba(47,111,79,.12)}.unterschreiben{display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start}.unterschreiben .zeichnen-form{flex:1 1 360px}.angebot h2{margin:6px 0 2px;font-size:21px}.block{background:#fff;border:1px solid #e2e2dc;border-radius:12px;padding:14px 16px;margin:0 0 14px}
.block h3{margin:0 0 8px;font-size:16px}.angebot table.kosten.lv{max-width:none;border:0;margin:0}.angebot .knoepfe{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 4px}
.angebot button{font:inherit;padding:8px 16px;border-radius:999px;border:1px solid #2f6f4f;background:#2f6f4f;color:#fff;cursor:pointer}.angebot button.zweit{background:#fff;color:inherit;border-color:#cfcfc8}
.angebot textarea{width:100%;min-height:70px;box-sizing:border-box;font:inherit;padding:6px 8px;border:1px solid #cfcfc8;border-radius:8px}.angebot .kond{display:flex;flex-wrap:wrap;gap:8px 18px}
.angebot .kond label{display:flex;flex-direction:column;gap:3px;font-size:14px}.zwei{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media (max-width:760px){.zwei{grid-template-columns:1fr}}
.ablage{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:110px;border:2px dashed #b9c9bd;border-radius:10px;background:#f7faf7;text-align:center;padding:12px;color:#555}
.ablage:focus-within,.ablage.drueber{border-color:#2f6f4f;background:#eef6ef}.ablage input{position:absolute;inset:0;opacity:0;cursor:pointer}.ablage b{color:#1e1e1e}.ablage .gewaehlt{font-size:13px;color:#2f6f4f}
.zeichnen-voll{position:fixed;inset:0;display:flex;flex-direction:column;gap:8px;padding:calc(8px + env(safe-area-inset-top,0px)) calc(10px + env(safe-area-inset-right,0px)) calc(8px + env(safe-area-inset-bottom,0px)) calc(10px + env(safe-area-inset-left,0px));background:#f6f6f3;box-sizing:border-box}
.zeichnen-voll .h{margin:0;font-size:14px}.zeichnen-platz{flex:1;min-height:140px;position:relative}.zeichnen-voll .unterschrift{border:1px solid #cfcfc8;border-radius:10px;padding:8px 10px;background:#fff;margin-bottom:6px}.unterschrift-bild{max-width:100%;max-height:120px;display:block}.unterschrift-name{font-size:13px;color:#555}.zeichnen-platz canvas.zeichnen{position:absolute;inset:0;width:100%;height:100%}
.fragen{list-style:none;padding:0;margin:0 0 10px}.fragen li{border-left:3px solid #cfcfc8;padding:2px 10px;margin:8px 0}.fragen p{margin:2px 0}.fragen small{color:#666}
.zeichnen-linie{position:absolute;left:8%;right:8%;bottom:26%;border-bottom:1px dashed #9aa;pointer-events:none}
.zeichnen-unten{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.zeichnen-unten input{flex:1 1 180px;font:inherit;padding:10px;border:1px solid #cfcfc8;border-radius:8px}
.zeichnen-drehen{display:none}
@media (orientation:portrait) and (max-width:600px){.zeichnen-voll .zeichnen-platz,.zeichnen-voll .zeichnen-unten{display:none}.zeichnen-drehen{display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;font-size:18px;color:#444}.zeichnen-drehen span{font-size:64px;line-height:1;display:inline-block;animation:drehen 2.4s ease-in-out infinite}}
@keyframes drehen{0%,30%{transform:rotate(0)}60%,100%{transform:rotate(-90deg)}}
@media (orientation:landscape) and (max-height:600px){.zeichnen-voll{display:grid;grid-template-columns:minmax(0,1fr) 210px;grid-template-rows:auto minmax(0,1fr);column-gap:10px}.zeichnen-voll>.h,.zeichnen-voll>.fehler{grid-column:1/3}.zeichnen-voll .zeichnen-platz{grid-column:1;grid-row:2;min-height:0}.zeichnen-voll .zeichnen-unten{grid-column:2;grid-row:2;flex-direction:column;align-items:stretch;justify-content:flex-end}.zeichnen-voll .zeichnen-unten input{flex:none}}
canvas.zeichnen{display:block;width:100%;height:170px;border:1px solid #cfcfc8;border-radius:10px;background:#fff;touch-action:none}.handyqr{display:flex;gap:12px;align-items:center}.handyqr svg{width:120px;height:120px;flex:none}
.summe{font-size:16px}
.mitsehen-hinweis{display:none;margin:0 0 10px;padding:8px 12px;border-radius:8px;background:#fff4d6;color:#7a5200;font-weight:600}body.mitsehen .mitsehen-hinweis{display:block}
body.mitsehen #pa-angebot{outline:3px solid #e0a100;outline-offset:6px;border-radius:4px;animation:mitsehen 1.2s ease-in-out infinite}@keyframes mitsehen{50%{outline-color:transparent}}</style>${nonce ? `<script nonce="${nonce}">${skript}</script>` : ''}</head><body>${innen}</body></html>`; };

const kurzTag = (iso: string) => `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(`${iso}T12:00:00`).getDay()]} ${datumKurz(iso)}`;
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

/** Woher die Partnerseiten ihre PDFs nehmen: im Bauportal vom Druckdienst, auf dem eigenen Server des Partnerportals den Bauzeitenplan
 *  aus dem, was das Bauportal dorthin geschickt hat (server/partnerspiegel.ts), die Quittung vom Druckdienst dort. */
/** Unterlagen des Auftrags auf der Seite der beauftragten Firma (Wunsch: Bieter-Seite nach dem Zuschlag) */
export const UNTERLAGEN = [{ art: 'lv', titel: 'Auftrags-LV', ausdruck: 'ava.angebot_lv' }, { art: 'besprechung', titel: 'Protokoll der Angebotsbesprechung', ausdruck: 'ava.besprechung' },
  { art: 'vertrag', titel: 'Bauvertrag', ausdruck: 'ava.bauvertrag' }] as const;
export type Unterlage = (typeof UNTERLAGEN)[number]['art'];
/** Der Eintrag, aus dem eine Unterlage gedruckt wird: das Angebot selbst, seine Angebotsbesprechung, sein Bauvertrag (null: gibt es nicht). */
export async function unterlageZiel(db: Db, art: Unterlage, angebot: string): Promise<string | null> {
  if (art === 'lv') return angebot;
  // Angebotsbesprechung hängt am Angebot, der Bauvertrag am Auftrag (LV) des Angebots
  const sql = art === 'besprechung' ? 'select id from o_besprechung where angebot::text = $1 and not geloescht order by datum desc nulls last, id limit 1'
    : 'select v.id from o_bauvertrag v join o_angebot a on a.lv = v.lv where a.id::text = $1 and not v.geloescht order by v.datum desc nulls last, v.id limit 1';
  return (await db.query(sql, [angebot])).rows[0]?.id ?? null;
}
/** Die Unterlage als fertige Druckseite (null: gibt es nicht) – PDF daraus mit pdfVon. */
export async function unterlageSeite(db: Db, register: Modulregister, art: Unterlage, angebot: string): Promise<Awaited<ReturnType<typeof seiteBauen>> | null> {
  const ziel = await unterlageZiel(db, art, angebot);
  return ziel ? seiteBauen(db, register, SYSTEM, UNTERLAGEN.find((u) => u.art === art)!.ausdruck, ziel) : null;
}
/** Der Vergabevorschlag eines LV als fertige Druckseite (Freigabe durch die Bauherr:in, 08.12.2026) – null: das LV gibt es nicht. */
export async function vergabeSeite(db: Db, register: Modulregister, lv: string): Promise<Awaited<ReturnType<typeof seiteBauen>> | null> {
  if (!(await db.query('select 1 from o_lv where id::text = $1 and not geloescht', [lv])).rows.length) return null;
  return seiteBauen(db, register, SYSTEM, 'ava.vergabevorschlag', lv);
}
/** Was die Bauherr:in zum Vergabevorschlag zuletzt gesagt hat (freigegeben oder Rückfrage) – aus den Eingängen dieses Links. */
interface Vergabeantwort { name: string; frei: boolean; text: string; zeit: string }
async function vergabeAntwort(db: Db, freigabe: string): Promise<Vergabeantwort | null> {
  return ((await db.query("select daten from kern_partner_eingang where freigabe = $1 and art = 'vergabe' order by zeit desc limit 1", [freigabe])).rows[0]?.daten as Vergabeantwort | undefined) ?? null;
}
/** Die Seite „Vergabevorschlag freigeben“: PDF ansehen, mit Namen freigeben oder eine Rückfrage stellen; danach steht dort, was gesagt wurde. */
/** Kostenstand für die Bauherr:in (wie bisher „Teilen → Bauherr:in“): Titel, Hinweis zu Stufe und Genauigkeit, Kostengruppen der 1. Ebene
 *  und Summen – ein fester Stand aus der Freigabe („stand“), ohne Anmeldung; Drucken über den Browser. */
export function kostenHtml(f: Werte): string {
  let k: { titel?: string; text?: string; zeilen?: [string, string][] } = {};
  try { k = JSON.parse(String(f.stand ?? '{}')); } catch { k = {}; }
  const z = (k.zeilen ?? []).map(([a, b]) => `<tr${/^Summe/.test(a) ? ' class="s"' : ''}><td>${sicher(a)}</td><td class="r">${sicher(b)}</td></tr>`).join('');
  return `<section class="block"><h3>${sicher(k.titel ?? 'Kosten')}</h3>${k.text ? `<p>${sicher(k.text)}</p>` : ''}
    <table class="kosten"><thead><tr><th>Kostengruppe</th><th class="r">Betrag</th></tr></thead><tbody>${z || '<tr><td colspan="2">Noch keine Kosten.</td></tr>'}</tbody></table>
    <p class="h">Stand vom ${sicher(datum(String(f.erstellt ?? '').slice(0, 10)))}. Alle Beträge in Euro, gerundet.</p>
    <button type="button" class="knopf" onclick="print()">Drucken</button></section>`;
}

function vergabeHtml(s: string, f: Werte, a: Vergabeantwort | null, m: string): string {
  const titel = sicher(String((jsonAus<{ titel?: string }>(f.stand, {})).titel ?? ''));
  const stand = a?.frei ? `<p class="hinweis"><b>Freigegeben am ${sicher(zeitBerlin(a.zeit, true))} durch ${sicher(a.name)}.</b> Vielen Dank – das Büro ist benachrichtigt.</p>`
    : a ? `<p class="hinweis">Ihre Rückfrage vom ${sicher(zeitBerlin(a.zeit, true))} ist beim Büro angekommen. Sie können die Vergabe weiterhin freigeben.</p>` : '';
  const fehlt = m === 'name' ? '<p class="hinweis">Bitte Ihren Namen eintragen und das Häkchen setzen.</p>' : m === 'text' ? '<p class="hinweis">Bitte die Rückfrage eintragen.</p>' : '';
  return `<div class="angebot"><h2>Vergabevorschlag${titel ? ` · ${titel}` : ''}</h2>
    <section class="block"><h3>Der Vorschlag des Büros</h3><p>Im PDF stehen die eingegangenen Angebote nach Rang, die vorgeschlagene Firma und die Begründung.</p>
      <div class="knoepfe"><a class="knopf" href="/partner/${s}/vergabe.pdf">Vergabevorschlag ansehen (PDF)</a></div></section>
    ${stand}${fehlt}${a?.frei ? '' : `<section class="block"><h3>Vergabe freigeben</h3>
      <form method="post" action="/partner/${s}/vergabe"><input type="hidden" name="aktion" value="frei">
        <p><label for="vg-name">Ihr Name</label><br><input id="vg-name" name="name" maxlength="120" value="${sicher(String(f.name ?? ''))}" required></p>
        <p><label><input type="checkbox" name="ja" value="1" required> Ich habe den Vergabevorschlag gelesen und gebe die Vergabe wie vorgeschlagen frei.</label></p>
        <div class="knoepfe"><button class="knopf haupt">Vergabe freigeben</button></div></form></section>
    <section class="block"><h3>Rückfrage statt Freigabe</h3>
      <form method="post" action="/partner/${s}/vergabe"><input type="hidden" name="aktion" value="frage">
        <p><label for="vg-text">Was möchten Sie vorher klären?</label><textarea id="vg-text" name="text" maxlength="4000" required></textarea></p>
        <div class="knoepfe"><button class="knopf">Rückfrage senden</button></div></form></section>`}</div>`;
}
/** Ist das Angebot beauftragt? (Dann zeigt die Seite den Auftrag, und die Angebotsfrist gilt nicht mehr.) */
export async function istBeauftragt(db: Db, angebot: string): Promise<boolean> {
  return !!(await db.query('select 1 from o_angebot where id::text = $1 and not geloescht and beauftragt', [angebot])).rows.length;
}
export interface Partnerdateien {
  /** der Bauzeitenplan einer Freigabe als PDF (html: die Seite, wie sie gerade aussieht) */
  planPdf(freigabe: string, html: string): Promise<Buffer>;
  /** eine Unterlage des Auftrags als PDF (null: gibt es nicht) */
  unterlage(freigabe: string, angebot: string, art: Unterlage): Promise<Buffer | null>;
  /** welche Unterlagen es gibt */
  unterlagen(freigabe: string, angebot: string): Promise<Unterlage[]>;
  /** der Vergabevorschlag einer Freigabe als PDF (null: gibt es nicht) */
  vergabe(freigabe: string, lv: string): Promise<Buffer | null>;
  /** eine Druckseite als PDF (Quittung des Online-Angebots) */
  pdf(html: string): Promise<Buffer>;
  /** Fotos an den Positionen eines LV (Wunsch 07.12.2026: auch im Online-Angebot): je Position die Schlüssel ihrer Bilder */
  fotos(positionen: string[]): Promise<Record<string, string[]>>;
  /** ein Foto (JPG, PNG, WebP) – null: gibt es nicht */
  foto(schluessel: string): Promise<Buffer | null>;
  /** eine Datei, die aus dem Mailclient als Link verschickt wurde (server/maildatei.ts) – null: gibt es nicht oder abgelaufen */
  mailDatei(id: string): Promise<Buffer | null>;
  /** die Unterlagen für die Bieter:innen an einem LV (Versand & Rücklauf → Dateien des LV) – im Online-Angebot zum Herunterladen */
  lvUnterlagen(lv: string): Promise<LvUnterlage[]>;
  /** eine davon – null: gibt es nicht */
  lvUnterlage(lv: string, schluessel: string): Promise<{ name: string; daten: Buffer } | null>;
  /** der Plan einer Freigabe „Plan zum Einzeichnen“ (18.12.2026) – aus dem Projektordner bzw. dem Spiegel; null: nicht da */
  skizze(freigabe: string, projekt: string, pfad: string): Promise<Buffer | null>;
}
export interface LvUnterlage { schluessel: string; name: string }
/** Unterlage an einem LV: LV und Dokument im Schlüssel; die Liste je LV steht im Spiegel unter „a<LV>“ */
export const LV_UNTERLAGE_SCHLUESSEL = /^a([0-9a-f-]{36})-([0-9a-f-]{36})$/;
export const lvUnterlageSchluessel = (lv: string, dokument: string) => `a${lv}-${dokument}`;
export const lvUnterlagenListe = (lv: string) => `a${lv}`;
/** Die Unterlagen für die Bieter:innen an LVs (Wunsch 15.12.2026: im Online-Angebot als Links): abgelegte Dokumente mit Bezug zum LV. */
export async function lvUnterlagenDokumente(db: Db, lvs: string[]): Promise<{ id: string; lv: string; name: string; groesse: number; holen: () => Promise<Buffer> }[]> {
  if (!lvs.length) return [];
  const z = (await db.query("select d.id, d.bezug, d.projekt, d.ort, d.pfad, d.name, d.groesse, p.nummer, p.ordner from o_dokument d join o_projekt p on p.id = d.projekt where d.bezug_objekt = 'lv' and d.bezug::text = any($1::text[]) and d.art = 'Unterlage für die Bieter:innen' and not d.geloescht order by d.name", [lvs])).rows as
    { id: string; bezug: string; projekt: string; ort: string; pfad: string; name: string; groesse: number; nummer: string | null; ordner: string | null }[];
  return z.map((d) => ({ id: String(d.id), lv: String(d.bezug), name: String(d.name ?? 'Unterlage'), groesse: Number(d.groesse ?? 0), holen: () => originalGanz(db, { projekt: d.projekt, projektdaten: d, ort: d.ort, pfad: d.pfad }) }));
}
/** Foto an einer LV-Position (Online-Angebot): Position und Dokument stehen im Schlüssel – so findet die Seite sie ohne eigene Tabelle */
export const FOTO_SCHLUESSEL = /^f([0-9a-f-]{36})-([0-9a-f-]{36})$/;
export const fotoSchluessel = (position: string, dokument: string) => `f${position}-${dokument}`;
/** Die Fotos an LV-Positionen: abgelegte Bilder (Dokumente mit Bezug zur Position), nichts aus dem Papierkorb. */
export async function positionsFotos(db: Db, positionen: string[]): Promise<{ id: string; position: string; groesse: number; holen: () => Promise<Buffer> }[]> {
  if (!positionen.length) return [];
  const z = (await db.query("select d.id, d.bezug, d.projekt, d.ort, d.pfad, d.name, d.groesse, p.nummer, p.ordner from o_dokument d join o_projekt p on p.id = d.projekt where d.bezug_objekt = 'lv_position' and d.bezug::text = any($1::text[]) and not d.geloescht and lower(d.name) ~ '\\.(jpe?g|png|webp)$' order by d.eingang, d.name", [positionen])).rows as
    { id: string; bezug: string; projekt: string; ort: string; pfad: string; name: string; groesse: number; nummer: string | null; ordner: string | null }[];
  return z.map((d) => ({ id: String(d.id), position: String(d.bezug), groesse: Number(d.groesse ?? 0), holen: () => originalGanz(db, { projekt: d.projekt, projektdaten: d, ort: d.ort, pfad: d.pfad }) }));
}
export function dateienHier(db: Db, register: Modulregister): Partnerdateien {
  return { planPdf: (_freigabe, html) => pdfAus(html), pdf: (html) => pdfAus(html),
    vergabe: async (_f, lv) => { const s = await vergabeSeite(db, register, lv); return s ? pdfVon(s) : null; },
    unterlage: async (_f, angebot, art) => { const s = await unterlageSeite(db, register, art, angebot); return s ? pdfVon(s) : null; },
    unterlagen: async (_f, angebot) => { const aus: Unterlage[] = []; for (const u of UNTERLAGEN) if (await unterlageZiel(db, u.art, angebot)) aus.push(u.art); return aus; },
    fotos: async (positionen) => { const aus: Record<string, string[]> = {};
      for (const d of await positionsFotos(db, positionen)) (aus[d.position] ??= []).push(fotoSchluessel(d.position, d.id));
      return aus; },
    foto: async (k) => { const m = FOTO_SCHLUESSEL.exec(k), d = m ? (await positionsFotos(db, [m[1]!])).find((x) => x.id === m[2]) : undefined; return d ? d.holen() : null; },
    mailDatei: (id) => mailLinkDatei(db, id),
    lvUnterlagen: async (lv) => (await lvUnterlagenDokumente(db, [lv])).map((d) => ({ schluessel: lvUnterlageSchluessel(lv, d.id), name: d.name })),
    lvUnterlage: async (lv, k) => { const d = (await lvUnterlagenDokumente(db, [lv])).find((x) => lvUnterlageSchluessel(lv, x.id) === k); return d ? { name: d.name, daten: await d.holen() } : null; },
    skizze: (_f, projekt, pfad) => skizzePlan(db, projekt, pfad) };
}
/** Der Plan einer Freigabe „Plan zum Einzeichnen“ aus dem Projektordner (gelesen als System – den Zugriff hat der Schlüssel im Link entschieden). */
export async function skizzePlan(db: Db, projekt: string, pfad: string): Promise<Buffer | null> {
  const p = (await db.query('select nummer, ordner from o_projekt where id = $1 and not geloescht', [projekt])).rows[0];
  return p ? originalGanz(db, { projekt, projektdaten: p, ort: 'ablage', pfad }) : null;
}

/** Dateien zum Online-Angebot (unterschriebene Seite, Unterlagen wie Datenblätter): PDF oder Foto, bis 20 MB je Sendung,
 *  je Link und Tag höchstens JE_TAG – erkannt am Inhalt, nicht nur an der Endung. */
const ERLAUBT: Record<string, (b: Buffer) => boolean> = {
  pdf: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-', jpg: (b) => b[0] === 0xff && b[1] === 0xd8, jpeg: (b) => b[0] === 0xff && b[1] === 0xd8,
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) };
/** Unterschrift am Handy: der Link aus dem QR-Code gilt 30 Minuten und einmal – er ersetzt dort die Anmeldung mit dem Passwort. */
const ZEICHNEN = new Map<string, { freigabe: string; s: string; bis: number }>();
export function zeichnenLink(freigabe: string, s: string): string {
  const jetzt = Date.now();
  for (const [k, v] of ZEICHNEN) if (v.bis < jetzt) ZEICHNEN.delete(k);
  const t = randomBytes(18).toString('base64url');
  ZEICHNEN.set(t, { freigabe, s, bis: jetzt + 30 * 60000 });
  return t;
}
export const JE_TAG = 20;

/** Ein PDF zum Herunterladen – nie zwischengespeichert. */
/** Eine Datei zum Herunterladen (Name bleibt, Art: PDF am Inhalt erkannt, sonst als Datei – nie vom Browser geraten) */
const dateiSenden = (reply: FastifyReply, name: string, daten: Buffer) => reply.header('content-type', daten.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : 'application/octet-stream')
  .header('x-content-type-options', 'nosniff').header('cache-control', 'no-store').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`).send(daten);
const pdfSenden = (reply: FastifyReply, name: string, pdf: Buffer) => dateiSenden(reply, name, pdf);
/** Sammel-Link (14.12.2026): die Links seiner LVs, die noch gelten – mit LV, Abgabe und ob schon abgegeben. */
async function sammelLvs(db: Db, f: Werte): Promise<{ schluessel: string; lv: string; abgabe: string; eingang: string; vorschau?: string }[]> {
  const ids = String(f.ziel ?? '').split(',').filter(Boolean);
  if (!ids.length) return [];
  return (await db.query(`select f.schluessel, l.nummer, l.name, l.abgabe, a.eingang from o_freigabe f join o_angebot a on a.id::text = f.ziel join o_lv l on l.id = a.lv
    where f.id::text = any($1) and not f.geloescht and f.zurueckgezogen is not true and not a.geloescht and not l.geloescht order by l.nummer, l.name`, [ids])).rows
    .map((z) => ({ schluessel: String(z.schluessel), lv: [z.nummer, z.name].filter(Boolean).join(' · '), abgabe: z.abgabe ? String(z.abgabe).slice(0, 10) : '', eingang: z.eingang ? String(z.eingang).slice(0, 10) : '' }));
}
/** Die Seite des Sammel-Links: je LV eine Zeile, jedes LV wird auf seiner Seite einzeln abgegeben. */
function sammelHtml(lvs: Awaited<ReturnType<typeof sammelLvs>>): string {
  return `<section class="block"><h1>Ihre Angebotsanfrage</h1><p>Für jedes Leistungsverzeichnis geben Sie Ihr Angebot einzeln ab – öffnen, Preise eintragen, „Jetzt bin ich fertig“.</p>
    <ul class="sammel-lvs">${lvs.map((x) => `<li><a class="knopf" href="${x.vorschau ?? `/partner/${encodeURIComponent(x.schluessel)}`}">${sicher(x.lv)}</a>
      <span>${x.eingang ? `abgegeben am ${datum(x.eingang)}` : x.abgabe ? `Abgabe bis ${datum(x.abgabe)}` : 'offen'}</span></li>`).join('')}</ul></section>`;
}
/** Gehört ein LV-Link zu einem Sammel-Link, führt oben ein Link zurück zur Übersicht. */
async function zurSammlung(db: Db, freigabe: string): Promise<string> {
  const z = await sammelLinkVon(db, freigabe);
  return z ? `<p class="sammel-zurueck"><a href="/partner/${encodeURIComponent(z.schluessel)}">← alle Leistungsverzeichnisse</a></p>` : '';
}

export function partnerRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; eingang: Eingangsstelle; dateien: Partnerdateien; uiVerzeichnis?: string }): void {
  const { db, register } = e;
  // ---------- Plan zum Einzeichnen (18.12.2026, wieder): eigene kleine Seite (partner.html, ui/partner.tsx) mit dem PDF und der Zeichenebene –
  // Striche der externen Person tragen die Freigabe und den Namen, den sie beim Öffnen einträgt; sie sieht auch die Striche des Büros und
  // löscht nur eigene. Alles geht als Eingang ans Bauportal (auf dem eigenen Server des Partnerportals: abgeholt alle 30 Sekunden).
  const skizzeZu = async (s: string) => { const g = await freigabeZu(db, register, s); const d = g && g.f.inhalt === 'skizze' ? skizzeDatei(g.f) : null; return g && d ? { g, d } : null; };
  app.get('/partner/:s/striche', async (req, reply) => {
    const x = await skizzeZu((req.params as { s: string }).s);
    if (!x) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    const striche = await stricheAuf(db, register, String(x.g.f.projekt), dateiZiel(x.d.pfad), (w) => w.partner === x.g.id);
    return reply.header('cache-control', 'no-store').send({ name: x.d.name, wer: String(x.g.f.name ?? ''), buero: x.g.buero, projekt: x.g.projektName, bis: x.g.f.gueltig_bis ?? null, striche });
  });
  app.get('/partner/:s/datei', async (req, reply) => {
    const x = await skizzeZu((req.params as { s: string }).s);
    const pdf = x ? await e.dateien.skizze(x.g.id, String(x.g.f.projekt), x.d.pfad).catch(() => null) : null;
    if (!x || !pdf) return antwort(reply, 404, UNGUELTIG);
    // ?laden=1: zum Herunterladen (Entscheidung 18.12.2026: Externe dürfen den Plan herunterladen), sonst für die Ansicht
    return (req.query as { laden?: string }).laden ? dateiSenden(reply, x.d.name, pdf) : reply.header('content-type', 'application/pdf').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(pdf);
  });
  app.post('/partner/:s/striche', { bodyLimit: 700 * 1024 }, async (req, reply) => {
    const x = await skizzeZu((req.params as { s: string }).s);
    if (!x) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    const b = (req.body ?? {}) as Record<string, unknown>, st = strichVonAussen(b), name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!st) return reply.code(400).send({ fehler: 'Dieser Strich lässt sich nicht speichern' });
    if (!name) return reply.code(400).send({ fehler: 'Bitte zuerst Ihren Namen eintragen' });
    const id = randomUUID();
    if (!(await e.eingang({ art: 'strich', freigabe: x.g.id, id, werte: { ziel: dateiZiel(x.d.pfad), ...st, partner_name: name, zeit: new Date().toISOString() } })))
      return reply.code(503).send({ fehler: 'Der Strich ließ sich gerade nicht speichern' });
    return { id };
  });
  app.delete('/partner/:s/striche/:id', async (req, reply) => {
    const q = req.params as { s: string; id: string }, x = await skizzeZu(q.s);
    if (!x || !istKennung(q.id)) return reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr)' });
    const z = (await db.query('select partner from o_skizzenstrich where id = $1 and not geloescht', [q.id])).rows[0];
    if (!z || z.partner !== x.g.id) return reply.code(403).send({ fehler: 'Nur eigene Striche lassen sich löschen' });
    if (!(await e.eingang({ art: 'strich_weg', freigabe: x.g.id, id: q.id }))) return reply.code(503).send({ fehler: 'Der Strich ließ sich gerade nicht löschen' });
    return { ok: true };
  });
  // Online-Angebot: speichern, „Jetzt bin ich fertig“, um Verlängerung bitten, GAEB-Datei einlesen – jeder Stand wird ein Eingang
  app.register(async (inner) => {
    inner.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 2 * 1024 * 1024 }, (_req, body, fertig) => fertig(null, new URLSearchParams(String(body))));
    inner.addContentTypeParser('multipart/form-data', { parseAs: 'buffer', bodyLimit: 20 * 1024 * 1024 }, (_req, body, fertig) => fertig(null, body));
    const hin = (reply: FastifyReply, s: string, m: string) => reply.code(303).header('location', `/partner/${encodeURIComponent(s)}?m=${encodeURIComponent(m)}${FRAGE_MELDUNGEN.has(m) ? '#fragen' : ''}`).send();
    // Online-Angebot nur nach Anmeldung mit dem Passwort des Links (06.12.2026) – sonst zurück auf die Seite (Passwort festlegen / anmelden)
    const lage = async (req: FastifyRequest, s: string) => { const g = await freigabeZu(db, register, s); if (!g || g.f.inhalt !== 'angebot' || (await zugang(db, req, g.id)) !== 'drin') return null;
      const l = await angebotLage(db, register, g); return l ? { g, l } : null; };
    // mit Passwort: das Online-Angebot und die Freigabe der Vergabe durch die Bauherr:in
    const angebotLink = async (s: string) => { const g = await freigabeZu(db, register, s); return g && MIT_PASSWORT.has(String(g.f.inhalt)) ? g : null; };
    const feld = (req: FastifyRequest, n: string) => (req.body instanceof URLSearchParams ? req.body.get(n) ?? '' : '');
    inner.post('/partner/:s/passwort', async (req, reply) => {
      const s = (req.params as { s: string }).s, g = await angebotLink(s);
      if (!g) return antwort(reply, 404, UNGUELTIG);
      const zurueck = feld(req, 'zurueck'), grund = await festlegen(db, reply, g.id, feld(req, 'passwort'), feld(req, 'wiederholen'), zurueck);
      if (grund && zurueck) return reply.code(303).header('location', `/partner/${encodeURIComponent(s)}/neu/${encodeURIComponent(zurueck)}?m=${grund}`).send();
      return hin(reply, s, grund ?? '');
    });
    inner.post('/partner/:s/anmelden', async (req, reply) => {
      const s = (req.params as { s: string }).s, g = await angebotLink(s);
      if (!g) return antwort(reply, 404, UNGUELTIG);
      return hin(reply, s, (await passwortPruefen(db, reply, g.id, feld(req, 'passwort'))) ?? '');
    });
    // „Passwort vergessen“: der Link zum Neusetzen geht über das Bauportal an die hinterlegte Adresse (Eingang, beim nächsten Abgleich)
    inner.post('/partner/:s/vergessen', async (req, reply) => {
      const s = (req.params as { s: string }).s, g = await angebotLink(s);
      if (!g) return antwort(reply, 404, UNGUELTIG);
      const t = await zuruecksetzenAnfordern(db, g.id);
      const basis = (process.env.BAUPORTAL_URL || `${req.protocol}://${req.headers.host ?? ''}`).replace(/\/+$/, '');
      if (t) await e.eingang({ art: 'zuruecksetzen', freigabe: g.id, link: `${basis}/partner/${encodeURIComponent(s)}/neu/${t}` });
      return hin(reply, s, 'vergessen');
    });
    // die Unterschrift geht erst mit „Jetzt bin ich fertig“ an das Büro (Wunsch 07.12.2026) – vorher bleibt sie hier am Entwurf
    const melden = async (g: Gefunden, e2: Entwurf) => { await entwurfSpeichern(db, g.id, e2);
      await e.eingang({ art: 'angebot', freigabe: g.id, daten: (e2.fertig ? e2 : { ...e2, unterschrift: null }) as unknown as Record<string, unknown> }); };
    inner.post('/partner/:s/angebot', async (req, reply) => {
      const s = (req.params as { s: string }).s, x = await lage(req, s);
      if (!x) return hin(reply, s, '');
      const b = req.body instanceof URLSearchParams ? req.body : new URLSearchParams(), aktion = b.get('aktion') ?? 'speichern';
      if (aktion === 'verlaengerung') { await e.eingang({ art: 'verlaengerung', freigabe: x.g.id }); return hin(reply, s, 'verlaengerung'); }
      // beim Mitsehen schickt das Skript jede Eingabe gleich (Live-Mitsehen, server/mitsehen.ts) – ohne Weiterleitung auf die Seite
      const live = req.headers['x-live'] === '1' && siehtMit(x.g.id);
      if (angebotZu(x.l)) return live ? reply.code(204).send() : hin(reply, s, 'zu');
      const neu = { ...entwurfAusFormular(x.l, b), geaendert: new Date().toISOString() };
      if (live) { if (aktion !== 'speichern' || x.l.entwurf.fertig) return reply.code(204).send(); await melden(x.g, neu); return reply.code(204).send(); }
      if (aktion === 'fertig') {
        if (fehlt({ ...x.l, entwurf: neu }).length) { await melden(x.g, neu); return hin(reply, s, 'fehlt'); }
        neu.fertig = new Date().toISOString();
      }
      await melden(x.g, neu);
      return hin(reply, s, aktion === 'fertig' ? 'fertig' : 'gespeichert');
    });
    // Vergabevorschlag: freigeben (mit Namen und Häkchen) oder Rückfrage – beides ein Eingang, im Bauportal Freigabe am LV bzw. To-do
    inner.post('/partner/:s/vergabe', async (req, reply) => {
      const s = (req.params as { s: string }).s, g = await freigabeZu(db, register, s);
      if (!g || g.f.inhalt !== 'vergabe' || (await zugang(db, req, g.id)) !== 'drin') return hin(reply, s, '');
      if ((await vergabeAntwort(db, g.id))?.frei) return hin(reply, s, '');
      const frei = feld(req, 'aktion') === 'frei', name = feld(req, 'name').trim().slice(0, 120), text = feld(req, 'text').trim().slice(0, 4000);
      if (frei && (!name || feld(req, 'ja') !== '1')) return hin(reply, s, 'name');
      if (!frei && !text) return hin(reply, s, 'text');
      await e.eingang({ art: 'vergabe', freigabe: g.id, name: frei ? name : String(g.f.name ?? ''), frei, text, zeit: new Date().toISOString() });
      return hin(reply, s, '');
    });
    inner.post('/partner/:s/angebot/gaeb', async (req, reply) => {
      const s = (req.params as { s: string }).s, x = await lage(req, s);
      if (!x) return hin(reply, s, '');
      if (x.l.entwurf.fertig) return hin(reply, s, 'zu');
      const { teile: T } = formular(req.headers['content-type'], req.body);
      const d = T.find((t) => t.feld === 'datei' && t.name);
      if (!d || !d.daten.length) return hin(reply, s, 'gaeb_fehler');
      try {
        const r = entwurfAusGaeb(x.l, d.daten);
        if (!r.treffer) return hin(reply, s, 'gaeb_leer');
        await melden(x.g, { ...r.entwurf, geaendert: new Date().toISOString() });
        return hin(reply, s, 'gaeb');
      } catch { return hin(reply, s, 'gaeb_fehler'); }
    });
    // Rechnung der beauftragten Firma: Mengen, Rechnung und Anlagen (Wunsch: Bieter-Seite nach dem Zuschlag)
    inner.post('/partner/:s/rechnung', async (req, reply) => {
      const s = (req.params as { s: string }).s, x = await lage(req, s);
      if (!x || !(await istBeauftragt(db, x.l.angebot))) return hin(reply, s, '');
      const { teile: T, text: feld } = formular(req.headers['content-type'], req.body);
      const d = T.filter((t) => t.feld === 'datei' && t.name && t.daten.length);
      // GAEB X31/X89 der Firma: ihre Mengen gelten vor dem Formular, die Datei liegt danach wie die anderen Anlagen bei der Rechnung
      const istGaeb = (n: string) => GAEB_MENGE.split(',').includes(`.${endung(n).toLowerCase()}`);
      const gaeb = d.filter((t) => istGaeb(t.name!)).map((t) => gaebAnlage(t.daten));
      if (gaeb.some((g) => !g) || d.some((t) => !istGaeb(t.name!) && !ERLAUBT[endung(t.name!).toLowerCase()]?.(t.daten))) return hin(reply, s, 'datei_art');
      const { r, fehler } = ausFormular(x.l, await auftragPreise(db, x.l.angebot), feld, gaeb.flatMap((g) => g!));
      if (fehler) return hin(reply, s, `rechnung_${fehler}`);
      if ((await heuteGeschickt(db, x.g.id)) + d.length > JE_TAG) return hin(reply, s, 'genug');
      await e.eingang({ art: 'rechnung', freigabe: x.g.id, rechnung: r });
      const titel = `Anlagen zur ${r.art === 'schluss' ? 'Schlussrechnung' : 'Abschlagsrechnung'} ${r.nummer}`;
      for (const t of d) await e.eingang({ art: 'datei', freigabe: x.g.id, name: t.name!, text: titel, sammeln: true, zu: { objekt: 'rechnung', id: r.id } }, t.daten);
      await einreichenMerken(db, x.g.id, 'rechnung', { ...r, anlagen: d.map((t) => t.name!) });
      return hin(reply, s, 'rechnung');
    });
    // Nachtrag der beauftragten Firma: Bezeichnung, Grund, Begründung, Positionen mit Preis, Anlagen
    inner.post('/partner/:s/nachtrag', async (req, reply) => {
      const s = (req.params as { s: string }).s, x = await lage(req, s);
      if (!x || !(await istBeauftragt(db, x.l.angebot))) return hin(reply, s, '');
      const { teile: T, text } = formular(req.headers['content-type'], req.body);
      const { n, fehler } = nachtragAusFormular(text);
      if (fehler) return hin(reply, s, fehler);
      const d = T.filter((t) => t.feld === 'datei' && t.name && t.daten.length);
      if (d.some((t) => !ERLAUBT[endung(t.name!).toLowerCase()]?.(t.daten))) return hin(reply, s, 'datei_art');
      if ((await heuteGeschickt(db, x.g.id)) + d.length > JE_TAG) return hin(reply, s, 'genug');
      await e.eingang({ art: 'nachtrag', freigabe: x.g.id, nachtrag: n });
      for (const t of d) await e.eingang({ art: 'datei', freigabe: x.g.id, name: t.name!, text: `Anlagen zum Nachtrag „${n.name}“`, sammeln: true, zu: { objekt: 'nachtrag', id: n.id } }, t.daten);
      await einreichenMerken(db, x.g.id, 'nachtrag', { ...n, anlagen: d.map((t) => t.name!) });
      return hin(reply, s, 'nachtrag');
    });
    // Bieterfrage (09.12.2026): bis zur Abgabe – im Bauportal eine Bieterfrage mit Absender und Datum; zählt zu den Eingängen des Tages
    inner.post('/partner/:s/frage', async (req, reply) => {
      const s = (req.params as { s: string }).s, x = await lage(req, s);
      if (!x) return hin(reply, s, '');
      if (angebotZu(x.l)) return hin(reply, s, 'zu');
      const text = feld(req, 'frage').trim().slice(0, FRAGE_LAENGE);
      if (!text) return hin(reply, s, 'frage_leer');
      if ((await heuteGeschickt(db, x.g.id)) >= JE_TAG) return hin(reply, s, 'genug');
      const f = { id: randomUUID(), text, zeit: new Date().toISOString() };
      await e.eingang({ art: 'frage', freigabe: x.g.id, frage: f });
      await einreichenMerken(db, x.g.id, 'frage', f);
      return hin(reply, s, 'frage');
    });
    // Dateien: die unterschriebene erste oder letzte Seite oder Unterlagen (Datenblätter …) – kommen im Bauportal in den Projektordner unter „Partnerportal“
    inner.post('/partner/:s/datei', async (req, reply) => {
      const s = (req.params as { s: string }).s, x = await lage(req, s);
      if (!x) return hin(reply, s, '');
      const { teile: T } = formular(req.headers['content-type'], req.body);
      const zweck = T.find((t) => t.feld === 'zweck')?.daten.toString('utf8') === 'unterschrift' ? 'unterschrift' : 'unterlage';
      const d = T.filter((t) => t.feld === 'datei' && t.name && t.daten.length);
      if (!d.length || d.some((t) => !ERLAUBT[endung(t.name!).toLowerCase()]?.(t.daten))) return hin(reply, s, 'datei_art');
      if ((await heuteGeschickt(db, x.g.id)) + d.length > JE_TAG) return hin(reply, s, 'genug');
      const text = zweck === 'unterschrift' ? 'Unterschriebene Seite des Online-Angebots' : await istBeauftragt(db, x.l.angebot) ? 'Unterlagen zum Auftrag' : 'Unterlagen zum Online-Angebot';
      for (const t of d) await e.eingang({ art: 'datei', freigabe: x.g.id, name: t.name!, text, sammeln: zweck === 'unterlage' }, t.daten);
      return hin(reply, s, zweck === 'unterschrift' ? 'unterschrift' : 'unterlagen');
    });
    // Unterschrift gezeichnet (am Handy über den QR-Code oder gleich auf der Seite): kommt als Bild wie eine unterschriebene Seite
    inner.post('/partner/:s/zeichnen/:t', async (req, reply) => {
      const { s, t } = req.params as { s: string; t: string }, z = ZEICHNEN.get(t), g = z && z.s === s && z.bis > Date.now() ? await freigabeZu(db, register, s) : null;
      if (!g || g.id !== z!.freigabe) return antwort(reply, 410, seite('Link abgelaufen', '<main class="angebot"><section class="block"><h3>Dieser Link ist abgelaufen.</h3><p>Bitte auf der Angebotsseite einen neuen QR-Code öffnen.</p></section></main>'));
      const bild = feld(req, 'bild').replace(/^data:image\/png;base64,/, ''), name = feld(req, 'name').trim().slice(0, 120), b = Buffer.from(bild, 'base64');
      if (!ERLAUBT.png!(b) || b.length > 2 * 1024 * 1024 || !name) return antwort(reply, 400, seite('Unterschrift', zeichnenHtml(sicher(s), sicher(t), 'leer'), ANGEBOT_SKRIPT));
      if ((await heuteGeschickt(db, g.id)) >= JE_TAG) return antwort(reply, 429, seite('Unterschrift', zeichnenHtml(sicher(s), sicher(t), 'genug'), ANGEBOT_SKRIPT));
      // an den Entwurf (hier oder am Handy gezeichnet) – sichtbar in der Karte „Unterschrift“, ins Angebots-PDF erst mit „Jetzt bin ich fertig“
      const l = await angebotLage(db, register, g);
      if (!l || l.entwurf.fertig) return antwort(reply, 410, seite('Unterschrift', '<main class="angebot"><section class="block"><h3>Das Angebot ist schon abgegeben.</h3></section></main>'));
      ZEICHNEN.delete(t);
      await entwurfSpeichern(db, g.id, { ...l.entwurf, unterschrift: { bild: b.toString('base64'), name, zeit: new Date().toISOString() } });
      // auf der Angebotsseite gezeichnet: zurück dorthin, die Unterschrift steht dann in der Karte; am Handy: „Danke“
      if (feld(req, 'zurueck') === '1') return hin(reply, s, 'unterschrift');
      return antwort(reply, 200, seite('Unterschrift', zeichnenHtml(s, '', 'danke')));
    });
  });
  // eine Datei aus dem Mailclient, als Link verschickt (12.12.2026): ohne Anmeldung, solange der Link gilt – die Kennung ist der Schlüssel
  app.get('/partner/d/:id/:name', async (req, reply) => {
    const { id, name } = req.params as { id: string; name: string };
    const b = MAILDATEI.test(id) ? await e.dateien.mailDatei(id) : null;
    if (!b) return antwort(reply, 404, seite('Link abgelaufen', '<p>Diese Datei gibt es hier nicht (mehr) – der Link ist abgelaufen. Bitte fragen Sie beim Absender nach.</p>'));
    const n = name.replace(/[\u0000-\u001f"\\/]+/g, '').slice(0, 180) || 'Datei';
    return reply.header('content-type', 'application/octet-stream').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff')
      .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(n)}`).send(b);
  });
  app.get('/partner/:s/unterlage/:art', async (req, reply) => {
    const { s, art } = req.params as { s: string; art: string }, u = UNTERLAGEN.find((x) => x.art === art);
    const g = u ? await freigabeZu(db, register, s) : null;
    const angebot = g && g.f.inhalt === 'angebot' && (await zugang(db, req, g.id)) === 'drin' ? String(g.f.ziel ?? '') : '';
    const pdf = angebot && await istBeauftragt(db, angebot) ? await e.dateien.unterlage(g!.id, angebot, u!.art) : null;
    if (!pdf) return antwort(reply, 404, UNGUELTIG);
    const name = `${u!.titel} ${g!.projektName}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
    return pdfSenden(reply, name, pdf);
  });
  // Foto an einer Position des LV – nur angemeldet am Link, und nur Fotos dieses LV
  app.get('/partner/:s/foto/:k', async (req, reply) => {
    const { s, k } = req.params as { s: string; k: string }, m = FOTO_SCHLUESSEL.exec(k), g = m ? await freigabeZu(db, register, s) : null;
    const l = g && g.f.inhalt === 'angebot' && (await zugang(db, req, g.id)) === 'drin' ? await angebotLage(db, register, g) : null;
    return fotoSenden(reply, l && l.positionen.some((p) => p.id === m![1]) ? await e.dateien.foto(k) : null);
  });
  // Unterlagen zur Ausschreibung (Wunsch 15.12.2026): die Dateien, die das Büro dem LV beim Versand beigelegt hat – nur angemeldet am Link, nur die dieses LV
  app.get('/partner/:s/unterlagen/:k', async (req, reply) => {
    const { s, k } = req.params as { s: string; k: string }, m = LV_UNTERLAGE_SCHLUESSEL.exec(k), g = m ? await freigabeZu(db, register, s) : null;
    const l = g && g.f.inhalt === 'angebot' && (await zugang(db, req, g.id)) === 'drin' ? await angebotLage(db, register, g) : null;
    const d = l && m![1] === l.lvId ? await e.dateien.lvUnterlage(l.lvId, k) : null;
    return d ? dateiSenden(reply, d.name, d.daten) : antwort(reply, 404, UNGUELTIG);
  });
  /** Das Angebot hinter dem Link, wenn die Firma angemeldet ist – sonst nichts */
  const angebotOffen = async (req: FastifyRequest) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    const l = g && g.f.inhalt === 'angebot' && (await zugang(db, req, g.id)) === 'drin' ? await angebotLage(db, register, g) : null;
    return g && l ? { g, l } : null;
  };
  // Datei für die Angebotssoftware der Bieter:in (Wunsch 10.12.2026): das LV als GAEB X83 – derselbe Weg wie beim Versand
  app.get('/partner/:s/x83', async (req, reply) => {
    const x = await angebotOffen(req);
    if (!x) return antwort(reply, 404, UNGUELTIG);
    return x83Senden(reply, x.l, x.g.projektName);
  });
  app.get('/partner/:s/quittung', async (req, reply) => {
    const x = await angebotOffen(req);
    if (!x) return antwort(reply, 404, UNGUELTIG);
    return quittungSenden(reply, x.l, e.dateien, String(x.g.f.name ?? ''), x.g.buero);
  });
  // sieht das Büro gerade mit? (fragt das Skript der Angebotsseite alle paar Sekunden)
  app.get('/partner/:s/live', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    if (!g || g.f.inhalt !== 'angebot' || (await zugang(db, req, g.id)) !== 'drin') return reply.code(404).send({ mitsehen: false });
    return reply.header('cache-control', 'no-store').send({ mitsehen: siehtMit(g.id) });
  });
  app.get('/partner/:s', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    if (!g) return antwort(reply, 404, UNGUELTIG);
    await geoeffnet(db, g, e.eingang);
    const logo = await logoDaten(db), s = sicher((req.params as { s: string }).s);
    const kopf = `<header>${logo ? `<img src="${sicher(logo)}" alt="">` : ''}<div><b>${sicher(g.buero)}</b><small>${sicher(g.projektName)}${g.f.gueltig_bis ? ` · gültig bis ${datum(String(g.f.gueltig_bis))}` : ''}</small></div></header>`;
    if (g.f.inhalt === 'angebot') {   // Online-Angebot: Preise eintragen, GAEB einlesen, Quittung, „Jetzt bin ich fertig“
      const z = await zugang(db, req, g.id), m = String((req.query as { m?: string }).m ?? '');
      if (z !== 'drin') return antwort(reply, 200, seite(`Angebot ${g.projektName}`, `${kopf}<main>${zugangHtml(z, (req.params as { s: string }).s, m)}</main>`));
      const l = await angebotLage(db, register, g);
      if (!l) return antwort(reply, 404, UNGUELTIG);
      // nach dem Zuschlag: die Seite des Auftrags statt des Angebots
      if (await istBeauftragt(db, l.angebot)) {
        const da = new Set(await e.dateien.unterlagen(g.id, l.angebot));
        const kopfA = `<header>${logo ? `<img src="${sicher(logo)}" alt="">` : ''}<div><b>${sicher(g.buero)}</b><small>${sicher(g.projektName)}</small></div></header>`;
        const preise = await auftragPreise(db, l.angebot);
        return antwort(reply, 200, seite(`Auftrag ${g.projektName}`, `${kopfA}<main>${auftragHtml(l, s, UNTERLAGEN.filter((u) => da.has(u.art)), m, rechnungHtml(l, s, preise, await eingereicht(db, g.id)) + nachtragHtml(s, await nachtraegeVon(db, g.id)))}</main>`, ANGEBOT_SKRIPT));
      }
      // QR-Code: dieselbe Adresse, über die die Seite gerade aufgerufen ist (hinter dem Proxy: trustProxy) – nicht die eingestellte
      // Adresse des Portals, die z. B. vor dem Umzug noch auf eine Adresse zeigt, die es noch nicht gibt (Fehler 07.12.2026)
      const t = zeichnenLink(g.id, (req.params as { s: string }).s), basis = `${req.protocol}://${req.host}`;
      const qr = await QRCode.toString(`${basis}/partner/${s}/zeichnen/${t}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
      return antwort(reply, 200, seite(`Angebot ${g.projektName}`, `${kopf}<main>${await zurSammlung(db, g.id)}${angebotHtml(l, `/partner/${s}`, g.f, FRAGE_MELDUNGEN.has(m) ? '' : m, { t, qr }, await e.dateien.fotos(l.positionen.map((p) => p.id)), fragenHtml(s, await fragenVon(db, g.id), !angebotZu(l), m), await e.dateien.lvUnterlagen(l.lvId))}</main>`, ANGEBOT_SKRIPT));
    }
    if (g.f.inhalt === 'angebote') {   // Sammel-Link: mehrere LVs einer Firma (14.12.2026) – mit dem Passwort des Links, das auch auf den LV-Seiten gilt
      const z = await zugang(db, req, g.id), m = String((req.query as { m?: string }).m ?? '');
      return antwort(reply, 200, seite(`Angebot ${g.projektName}`, `${kopf}<main>${z !== 'drin' ? zugangHtml(z, (req.params as { s: string }).s, m) : sammelHtml(await sammelLvs(db, g.f))}</main>`));
    }
    if (g.f.inhalt === 'vergabe') {   // Freigabe der Vergabe durch die Bauherr:in – wie das Online-Angebot nur mit dem Passwort des Links
      const z = await zugang(db, req, g.id), m = String((req.query as { m?: string }).m ?? '');
      return antwort(reply, 200, seite(`Vergabevorschlag ${g.projektName}`, `${kopf}<main>${z !== 'drin' ? zugangHtml(z, (req.params as { s: string }).s, m) : vergabeHtml(s, g.f, await vergabeAntwort(db, g.id), m)}</main>`));
    }
    if (g.f.inhalt === 'skizze') {   // Plan zum Einzeichnen: die kleine Seite der Oberfläche (partner.html)
      const html = e.uiVerzeichnis ? path.join(e.uiVerzeichnis, 'partner.html') : '';
      return html && existsSync(html) && skizzeDatei(g.f) ? antwort(reply, 200, readFileSync(html, 'utf8')) : antwort(reply, 404, UNGUELTIG);
    }
    if (g.f.inhalt === 'kosten') return antwort(reply, 200, seite(`Kosten ${g.projektName}`, `${kopf}<main>${kostenHtml(g.f)}</main>`));   // fester Kostenstand (19.12.2026)
    if (g.f.inhalt !== 'bauzeitenplan') return antwort(reply, 404, UNGUELTIG);   // sonst nur Terminplan (Neuanfang 06.12.2026)
    // am Handy wie im Bauportal „Jetzt“ (module/bauzeitenplan/jetzt.ts), am großen Bildschirm der Plan
    const d = await plandaten(db, register, g);
    return antwort(reply, 200, seite(`Bauzeitenplan ${g.projektName}`, `${kopf}<main><a class="knopf" href="/partner/${s}/pdf">PDF herunterladen</a>
      <div class="nur-gross"><iframe src="/partner/${s}/plan" title="Bauzeitenplan" loading="lazy"></iframe></div>
      <div class="nur-klein jetzt">${d ? jetztHtml(d.zeilen, d.ende, d.heute, freigabeOptionen(g.f).fortschritt) : '<p>Noch kein Bauzeitenplan.</p>'}</div></main>`));
  });
  // Unterschrift am Handy: Seite aus dem QR-Code (ohne Passwort – der Link gilt 30 Minuten und einmal)
  app.get('/partner/:s/zeichnen/:t', async (req, reply) => {
    const { s, t } = req.params as { s: string; t: string }, z = ZEICHNEN.get(t);
    if (!z || z.s !== s || z.bis < Date.now()) return antwort(reply, 410, seite('Link abgelaufen', '<main class="angebot"><section class="block"><h3>Dieser Link ist abgelaufen.</h3><p>Bitte auf der Angebotsseite einen neuen QR-Code öffnen.</p></section></main>'));
    return antwort(reply, 200, seite('Unterschrift', zeichnenHtml(sicher(s), sicher(t), ''), ANGEBOT_SKRIPT));
  });
  // Link zum Neusetzen des Passworts (aus der Mail „Passwort vergessen“, eine Stunde gültig)
  app.get('/partner/:s/neu/:t', async (req, reply) => {
    const { s, t } = req.params as { s: string; t: string }, g = await freigabeZu(db, register, s);
    if (!g || !MIT_PASSWORT.has(String(g.f.inhalt))) return antwort(reply, 404, UNGUELTIG);
    const gilt = await zuruecksetzenGilt(db, g.id, t);
    return antwort(reply, 200, seite(`Angebot ${g.projektName}`, `<main>${gilt ? zugangHtml('neu', s, String((req.query as { m?: string }).m ?? ''), t) : zugangHtml('anmelden', s, 'abgelaufen')}</main>`));
  });
  app.get('/partner/:s/vergabe.pdf', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    if (!g || g.f.inhalt !== 'vergabe' || (await zugang(db, req, g.id)) !== 'drin') return antwort(reply, 404, UNGUELTIG);
    const pdf = await e.dateien.vergabe(g.id, String(g.f.ziel ?? ''));
    if (!pdf) return antwort(reply, 404, UNGUELTIG);
    return pdfSenden(reply, `Vergabevorschlag ${g.projektName}.pdf`.replace(/[\\/:*?"<>|]+/g, '-'), pdf);
  });
  /** die Freigabe zum Link mit den Daten ihres Bauzeitenplans – null, wenn sie keinen zeigt */
  const planZu = async (req: FastifyRequest) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    const d = g && g.f.inhalt === 'bauzeitenplan' ? await plandaten(db, register, g) : null;
    return { g, d };
  };
  app.get('/partner/:s/plan', async (req, reply) => {
    const { d } = await planZu(req);
    if (!d) return antwort(reply, 404, UNGUELTIG);
    return antwort(reply, 200, planDruck(d, OPTIONEN).html);
  });
  app.get('/partner/:s/pdf', async (req, reply) => {
    const { g, d } = await planZu(req);
    if (!d) return antwort(reply, 404, UNGUELTIG);
    const pdf = await e.dateien.planPdf(g!.id, planDruck(d, OPTIONEN).html);
    const name = `Bauzeitenplan ${g!.projektName} ${heuteIso()}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
    return pdfSenden(reply, name, pdf);
  });
}

/** Bieteransicht fürs Büro (Wunsch 09.12.2026, Knopf im Versand): die Angebotsseite eines LV so, wie die Bieter:innen sie öffnen –
 *  mit Kopf, Positionen, Fotos und Feldern, aber ohne Link und ohne Speichern (alle Eingaben gesperrt). Nur angemeldet im Bauportal;
 *  das LV muss man lesen dürfen (Rechte in der Datenbank). */
/** Foto, X83 und Quittung des Online-Angebots – für den Link der Bieter:in und die Bieteransicht des Büros gleich. */
function fotoSenden(reply: FastifyReply, bild: Buffer | null): FastifyReply {
  if (!bild) return antwort(reply, 404, UNGUELTIG);
  const art = bild[0] === 0xff ? 'image/jpeg' : bild[0] === 0x89 ? 'image/png' : 'image/webp';
  return reply.header('content-type', art).header('cache-control', 'private, max-age=3600').header('x-content-type-options', 'nosniff').send(bild);
}
function x83Senden(reply: FastifyReply, l: Lage, projektName: string): FastifyReply {
  const x = lvAlsX83(l.lv, l.positionen.map((q) => ({ id: q.id, werte: q.w })), projektName);
  return reply.header('content-type', 'application/xml; charset=utf-8').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(x.name)}`).send(x.xml);
}
async function quittungSenden(reply: FastifyReply, l: Lage, dateien: Partnerdateien, bieter: string, buero: string): Promise<FastifyReply> {
  const pdf = await dateien.pdf(quittungHtml(l, bieter, buero));
  return pdfSenden(reply, `Angebot ${String(l.lv.nummer ?? '')} ${String(l.lv.name ?? '')} ${heuteIso()}.pdf`.replace(/[\\/:*?"<>|]+/g, '-'), pdf);
}
export function bieteransichtRoute(app: FastifyInstance, e: { db: Db; register: Modulregister; dateien: Partnerdateien; darfLesen: (req: FastifyRequest, lv: string) => Promise<boolean>;
  nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  // mehrere LVs im gemeinsamen Versand (14.12.2026): die Übersicht des Sammel-Links, je LV zu seiner Vorschau
  app.get('/api/bieteransicht/sammel/:lvs', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const ids = (req.params as { lvs: string }).lvs.split(',').filter(Boolean), lvs: Awaited<ReturnType<typeof sammelLvs>> = [];
    let projekt = '';
    for (const id of ids) {
      if (!(await e.darfLesen(req, id))) continue;
      const z = (await e.db.query('select l.nummer, l.name, l.abgabe, p.name as projekt from o_lv l join o_projekt p on p.id = l.projekt where l.id::text = $1 and not l.geloescht', [id])).rows[0];
      if (!z) continue;
      projekt = String(z.projekt ?? '');
      lvs.push({ schluessel: '', lv: [z.nummer, z.name].filter(Boolean).join(' · '), abgabe: z.abgabe ? String(z.abgabe).slice(0, 10) : '', eingang: '', vorschau: `/api/bieteransicht/${encodeURIComponent(id)}?sammel=${ids.map(encodeURIComponent).join(',')}` });
    }
    if (!lvs.length) return antwort(reply, 404, UNGUELTIG);
    const buero = await bueroName(e.db), logo = await logoDaten(e.db);
    const kopf = `<header>${logo ? `<img src="${sicher(logo)}" alt="">` : ''}<div><b>${sicher(buero)}</b><small>${sicher(projekt)}</small></div></header>`;
    const hinweis = '<p class="fehler" style="margin:0 0 12px">Vorschau fürs Büro: So sieht eine Firma mit mehreren LVs ihren Link nach dem Anmelden.</p>';
    return antwort(reply, 200, seite(`Bieteransicht ${projekt}`, `${kopf}<main>${hinweis}${sammelHtml(lvs)}</main>`));
  });
  app.get('/api/bieteransicht/:lv', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const lv = (req.params as { lv: string }).lv;
    if (!(await e.darfLesen(req, lv))) return antwort(reply, 404, UNGUELTIG);
    const l = await vorschauLage(e.db, e.register, lv);
    if (!l) return antwort(reply, 404, UNGUELTIG);
    const buero = await bueroName(e.db);
    const projekt = String((await e.db.query('select name from o_projekt where id::text = $1', [String(l.lv.projekt ?? '')])).rows[0]?.name ?? '');
    const logo = await logoDaten(e.db);
    const kopf = `<header>${logo ? `<img src="${sicher(logo)}" alt="">` : ''}<div><b>${sicher(buero)}</b><small>${sicher(projekt)}${l.lv.abgabe ? ` · gültig bis ${datum(String(l.lv.abgabe))}` : ''}</small></div></header>`;
    const hinweis = '<p class="fehler" style="margin:0 0 12px">Vorschau fürs Büro: So sieht die Bieter:in die Seite nach dem Öffnen ihres Links (und dem Festlegen ihres Passworts). Eingaben sind hier gesperrt.</p>';
    // mit allem, was die Bieter:in sieht – auch dem Feld zum Unterschreiben (Fehler 10.12.2026: ohne Handy-Link fehlte es in der Vorschau)
    // QR-Code wie bei der Bieter:in (16.12.2026) – in der Vorschau auf eine Beispieladresse ohne Funktion
    const vorschauQr = `${await QRCode.toString(`${req.protocol}://${req.host}/partner/vorschau`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })}<p class="h">Beispiel – bei der Bieter:in führt der QR-Code zum Unterschreiben am Handy.</p>`;
    const innen = angebotHtml(l, `/api/bieteransicht/${encodeURIComponent(lv)}`, { gueltig_bis: l.lv.abgabe ?? '' }, '', { t: 'vorschau', qr: vorschauQr }, await e.dateien.fotos(l.positionen.map((p) => p.id)), fragenHtml('vorschau', [], true), await e.dateien.lvUnterlagen(l.lvId));
    // aus der Übersicht mehrerer LVs geöffnet: oben zurück, wie beim Sammel-Link der Bieter:in
    const sammel = String((req.query as { sammel?: string }).sammel ?? '').split(',').filter((x) => /^[\w-]+$/.test(x));
    const zurueck = sammel.length > 1 ? `<p class="sammel-zurueck"><a href="/api/bieteransicht/sammel/${sammel.map(encodeURIComponent).join(',')}">← alle Leistungsverzeichnisse</a></p>` : '';
    return antwort(reply, 200, seite(`Bieteransicht ${projekt}`, `${kopf}<main>${hinweis}${zurueck}<fieldset disabled style="border:0;margin:0;padding:0;min-width:0">${innen}</fieldset></main>`, ANGEBOT_SKRIPT));
  });
  // was die Seite verlinkt, auch hier (Fehler 10.12.2026: die Bieteransicht verwies auf „/partner/vorschau/x83“ – Download „x83.htm, keine Datei“)
  const lage = async (req: FastifyRequest) => { const lv = (req.params as { lv: string }).lv; return (await e.darfLesen(req, lv)) ? vorschauLage(e.db, e.register, lv) : null; };
  const projektVon = async (l: Lage) => String((await e.db.query('select name from o_projekt where id::text = $1', [String(l.lv.projekt ?? '')])).rows[0]?.name ?? '');
  app.get('/api/bieteransicht/:lv/x83', { preHandler: e.nurAngemeldet }, async (req, reply) => { const l = await lage(req); return l ? x83Senden(reply, l, await projektVon(l)) : antwort(reply, 404, UNGUELTIG); });
  app.get('/api/bieteransicht/:lv/quittung', { preHandler: e.nurAngemeldet }, async (req, reply) => { const l = await lage(req);
    return l ? quittungSenden(reply, l, e.dateien, '(Bieter:in)', await bueroName(e.db)) : antwort(reply, 404, UNGUELTIG); });
  app.get('/api/bieteransicht/:lv/unterlagen/:k', { preHandler: e.nurAngemeldet }, async (req, reply) => { const l = await lage(req), k = (req.params as { k: string }).k, m = LV_UNTERLAGE_SCHLUESSEL.exec(k);
    const d = l && m && m[1] === l.lvId ? await e.dateien.lvUnterlage(l.lvId, k) : null; return d ? dateiSenden(reply, d.name, d.daten) : antwort(reply, 404, UNGUELTIG); });
  app.get('/api/bieteransicht/:lv/foto/:k', { preHandler: e.nurAngemeldet }, async (req, reply) => { const l = await lage(req), m = FOTO_SCHLUESSEL.exec((req.params as { k: string }).k);
    return fotoSenden(reply, l && m && l.positionen.some((p) => p.id === m[1]) ? await e.dateien.foto((req.params as { k: string }).k) : null); });
}
