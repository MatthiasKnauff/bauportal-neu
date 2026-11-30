// Partnerportal (entschieden 30.11.2026): Freigaben für Bauherr:innen, Fachplaner:innen und Firmen – je Person ein persönlicher Link
// ohne Anmeldung (/partner/<Schlüssel>), mit Ablaufdatum und jederzeit zurückziehbar. Streng getrennt vom übrigen Programm: kein
// Cookie, keine Sitzung, nur Lesen – der Link zeigt genau das, was seine Freigabe nennt. Gelesen wird als System; ob jemand die
// Freigabe anlegen durfte, entschied die Datenbank beim Anlegen (Rechte am Objekt „freigabe“).
// Stufe 1: Bauzeitenplan (mitlaufend oder fester Stand, Fortschritt, Meilensteine, nur ein Gewerk) – als Seite und als PDF.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import type { Werte } from '../kern/modell';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { STANDARD, planDruck, type Plandaten } from '../module/bauzeitenplan/druck';
import { planAus } from '../module/bauzeitenplan/plan';
import { freigabeOptionen, planFuerPartner, type Planquelle } from '../module/projekte/freigabe';
import { SYSTEM, tabelle, type Db } from './db';
import { pdfAus, werteAus } from './druck';
import { logoDaten } from './logo';
import { ALLES_GESEHEN, vorgangAusfuehren } from './protokoll';

const SCHLUESSEL = /^[A-Za-z0-9_-]{24,64}$/;
const sicher = (t: string) => t.replace(/[&<>"']/g, (z) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z]!);
const datum = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : '');

interface Gefunden { id: string; f: Werte; projektName: string; buero: string }

/** Die Freigabe zu einem Schlüssel – nur, wenn sie gilt (nicht gelöscht, nicht zurückgezogen, nicht abgelaufen, Projekt nicht archiviert). */
async function freigabeZu(db: Db, register: Modulregister, s: string): Promise<Gefunden | null> {
  if (!SCHLUESSEL.test(s)) return null;
  const z = (await db.query('select * from o_freigabe where schluessel = $1 and not geloescht', [s])).rows[0];
  if (!z) return null;
  const f = werteAus(register.modell('freigabe')!, z), heute = new Date().toLocaleDateString('sv');
  if (f.zurueckgezogen === true || (f.gueltig_bis && String(f.gueltig_bis).slice(0, 10) < heute)) return null;
  const p = (await db.query("select nummer, name from o_projekt where id = $1 and not geloescht and coalesce(status, '') <> 'archiviert'", [f.projekt])).rows[0];
  if (!p) return null;
  const buero = String((await db.query('select name from o_buero where id = $1', [BUERO_ID])).rows[0]?.name ?? '');
  return { id: String(z.id), f, projektName: [p.nummer, p.name].filter(Boolean).join(' · '), buero };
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
  const heute = new Date().toLocaleDateString('sv');
  const plan = planFuerPartner(planAus({ ...q, land: '', heute }), freigabeOptionen(g.f));
  return { titel: `Bauzeitenplan ${g.projektName}`, unter: g.f.art === 'fest' ? `Stand vom ${datum(String(g.f.erstellt ?? ''))}` : `Stand ${datum(heute)}`, buero: g.buero,
    zeilen: plan.zeilen, links: plan.links, kal: plan.kal, ende: plan.erg.endeDatum, heute };
}
const OPTIONEN = { ...STANDARD, format: 'A3', quer: true, pfeile: 'keine' as const };

const seite = (titel: string, innen: string) => `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-src 'self'"><title>${sicher(titel)}</title>
<style>body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#1e1e1e;background:#f6f6f3}
header{display:flex;gap:14px;align-items:center;padding:12px 18px;background:#fff;border-bottom:1px solid #e2e2dc}header img{max-height:38px;max-width:150px}
header div{flex:1;min-width:0}header b{display:block;font-size:17px}header small{color:#666}
main{padding:14px 18px}.knopf{display:inline-block;padding:7px 14px;border:1px solid #cfcfc8;border-radius:999px;background:#fff;color:inherit;text-decoration:none}
iframe{width:100%;height:calc(100vh - 140px);border:1px solid #e2e2dc;background:#fff;margin-top:10px}.leer{max-width:520px;margin:60px auto;text-align:center;color:#555}</style></head><body>${innen}</body></html>`;

function antwort(reply: FastifyReply, code: number, html: string, art = 'text/html; charset=utf-8') {
  return reply.code(code).header('content-type', art).header('cache-control', 'no-store').header('x-robots-tag', 'noindex, nofollow')
    .header('referrer-policy', 'no-referrer').header('x-frame-options', 'SAMEORIGIN').header('x-content-type-options', 'nosniff').send(html);
}
const UNGUELTIG = seite('Link gilt nicht', '<p class="leer"><b>Dieser Link gilt nicht (mehr).</b><br>Bitte beim Büro nachfragen – vielleicht ist er abgelaufen oder wurde zurückgezogen.</p>');

export function partnerRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nachBefehlen: () => void }): void {
  const { db, register } = e;
  app.get('/partner/:s', async (req, reply) => {
    const g = await freigabeZu(db, register, (req.params as { s: string }).s);
    if (!g) return antwort(reply, 404, UNGUELTIG);
    await geoeffnet(db, register, g, e.nachBefehlen);
    const logo = await logoDaten(db), s = sicher((req.params as { s: string }).s);
    const kopf = `<header>${logo ? `<img src="${sicher(logo)}" alt="">` : ''}<div><b>${sicher(g.buero)}</b><small>${sicher(g.projektName)}${g.f.gueltig_bis ? ` · gültig bis ${datum(String(g.f.gueltig_bis))}` : ''}</small></div></header>`;
    if (g.f.inhalt !== 'bauzeitenplan') return antwort(reply, 200, seite(g.projektName, `${kopf}<p class="leer">Diese Freigabe kommt mit dem nächsten Ausbau des Partnerportals.</p>`));
    return antwort(reply, 200, seite(`Bauzeitenplan ${g.projektName}`, `${kopf}<main><a class="knopf" href="/partner/${s}/pdf">PDF herunterladen</a>
      <iframe src="/partner/${s}/plan" title="Bauzeitenplan"></iframe></main>`));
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
    const name = `Bauzeitenplan ${g!.projektName} ${new Date().toLocaleDateString('sv')}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
    return reply.header('content-type', 'application/pdf').header('cache-control', 'no-store').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`).send(pdf);
  });
}
