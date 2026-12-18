// Gemeinsam skizzieren (E5, wie bisher): wo die anderen gerade zeigen – ein Zeiger je Person mit Namen, nur der letzten Sekunden –
// und wer gerade mitskizziert (Vermerk in der Werkzeugleiste, wie bisher „Wer gerade mitmarkiert“).
// Die Striche selbst sind Einträge „skizzenstrich“ (über den Abgleich); die Zeiger liegen nur im Speicher des Servers.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { SYSTEM, type Db } from './db';
import { Ablehnung, vorgangAusfuehren } from './protokoll';

const FRISCH = 4000;   // so lange gilt ein Zeiger ohne neue Bewegung
/** entwurf: der Strich, der gerade entsteht (18.12.2026) – die anderen sehen ihn schon beim Zeichnen, nicht erst nach dem Loslassen */
export interface Skizzenzeiger { von: string; name: string; anker: string; x: number; y: number; entwurf?: { form: string; farbe: string; punkte: [number, number][] } }
const ZEIGER = new Map<string, Map<string, Skizzenzeiger & { zeit: number }>>();   // je Ziel, je Person
const DABEI = new Map<string, Map<string, { von: string; name: string; zeit: number }>>();   // wer gerade mitskizziert (je Ziel, je Person) – auch ohne Bewegung

/** Dabei sein ohne Zeiger (PDF-Editor fragt laufend nach) – und wer gerade dabei ist (Randleiste „Zusammenarbeit“ im Editor). */
export function dabeiMelden(ziel: string, wer: { id: string; name: string }): void {
  const da = DABEI.get(ziel) ?? new Map<string, { von: string; name: string; zeit: number }>();
  DABEI.set(ziel, da);
  da.set(wer.id, { von: wer.id, name: wer.name, zeit: Date.now() });
}
export function dabeiAuf(ziel: string): string[] {
  const jetzt = Date.now();
  return [...(DABEI.get(ziel)?.values() ?? [])].filter((z) => jetzt - z.zeit <= FRISCH * 3).map((z) => z.von);
}

/** Einladen (wie bisher): je Person eine Einladung nur für sie – sie sieht sie in jeder App („Mitmachen · Später“) und im PDF-Editor.
 *  Das Programm legt sie an, weil niemand Einträge für eine andere Person schreiben darf; eine noch offene Einladung auf dasselbe Blatt
 *  wird erneuert, nicht verdoppelt. Benutzt von der Webseite und vom PDF-Editor (pdfeditor.ts). */
export async function einladen(e: { db: Db; register: Modulregister; nachBefehlen: () => void }, wer: { id: string; name: string },
  b: { an: unknown; ziel: string; projekt: string | null; name: string }): Promise<{ eingeladen: number }> {
  const ziel = b.ziel.slice(0, 600), name = b.name.slice(0, 200);
  if (!/^(druck|datei):/.test(ziel)) throw new Ablehnung('Worauf skizziert wird, fehlt');
  const an = [...new Set((Array.isArray(b.an) ? b.an : []).map(String))].filter((x) => x !== wer.id);
  if (!an.length) throw new Ablehnung('Bitte jemanden auswählen');
  const da = (await e.db.query('select id from "o_benutzer" where id = any($1) and not geloescht and not gesperrt', [an])).rows.map((z) => String(z.id));
  const offen = (await e.db.query('select id, an from "o_skizze_einladung" where ziel = $1 and an = any($2) and not geloescht and erledigt is not true', [ziel, da])).rows as { id: string; an: string }[];
  const zeit = new Date().toISOString();
  const befehle: Befehl[] = da.map((uid): Befehl => { const alt = offen.find((x) => x.an === uid);
    return { id: randomUUID(), objekt: 'skizze_einladung', art: alt ? 'aendern' as const : 'anlegen' as const, objektId: alt?.id ?? randomUUID(),       werte: alt ? { von: wer.id, zeit, name } : { an: uid, von: wer.id, ziel, projekt: b.projekt, name, zeit, erledigt: false } }; });
  if (befehle.length) { await vorgangAusfuehren(e.db, e.register, { ...SYSTEM, name: wer.name }, befehle); e.nachBefehlen(); }
  return { eingeladen: da.length };
}

export function skizzeRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nachBefehlen: () => void; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.post('/api/skizze/einladen', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { an?: unknown; ziel?: unknown; projekt?: unknown; name?: unknown };
    return einladen(e, req.benutzer!, { an: b.an, ziel: String(b.ziel ?? ''), projekt: String(b.projekt ?? '') || null, name: String(b.name ?? '') });
  });
  // eigene offene Einladungen auf dieses Blatt – und zurückziehen (Wunsch 18.12.2026). Die Einladung gehört der eingeladenen Person
  // (nur sie sieht sie), deshalb über das Programm – erlaubt nur, wer eingeladen hat.
  app.get('/api/skizze/einladungen', { preHandler: e.nurAngemeldet }, async (req) => {
    const ziel = String((req.query as { ziel?: unknown }).ziel ?? '').slice(0, 600);
    const r = await e.db.query(`select x.id, x.an, coalesce(b.name, '') as name from "o_skizze_einladung" x left join "o_benutzer" b on b.id = x.an
      where x.ziel = $1 and x.von = $2 and not x.geloescht and x.erledigt is not true order by b.name`, [ziel, req.benutzer!.id]);
    return { einladungen: r.rows.map((z) => ({ id: String(z.id), an: String(z.an), name: String(z.name) })) };
  });
  app.post('/api/skizze/zurueckziehen', { preHandler: e.nurAngemeldet }, async (req) => {
    const id = String((req.body as { id?: unknown } | undefined)?.id ?? '');
    const r = await e.db.query('select von from "o_skizze_einladung" where id = $1 and not geloescht', [id]);
    if (!r.rowCount) return { ok: true };   // schon weg (angenommen, später, zurückgezogen)
    if (String(r.rows[0].von) !== req.benutzer!.id) throw new Ablehnung('Zurückziehen kann nur, wer eingeladen hat');
    await vorgangAusfuehren(e.db, e.register, { ...SYSTEM, name: req.benutzer!.name }, [{ id: randomUUID(), objekt: 'skizze_einladung', art: 'loeschen', objektId: id }]);
    e.nachBefehlen();
    return { ok: true };
  });
  // eigenen Zeiger setzen (oder mit leerem Anker zurücknehmen) – Antwort: die Zeiger der anderen auf diesem Ziel
  app.post('/api/skizze/zeiger', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { ziel?: unknown; anker?: unknown; x?: unknown; y?: unknown; entwurf?: { form?: unknown; farbe?: unknown; punkte?: unknown } };
    const ziel = String(b.ziel ?? '').slice(0, 600);
    if (!/^(druck|datei):/.test(ziel)) throw new Ablehnung('Worauf gezeigt wird, fehlt');
    const wer = req.benutzer!, jetzt = Date.now();
    const hier = ZEIGER.get(ziel) ?? new Map();
    ZEIGER.set(ziel, hier);
    const anker = String(b.anker ?? '').slice(0, 300), x = Number(b.x), y = Number(b.y);
    const e0 = b.entwurf, pk = Array.isArray(e0?.punkte) ? (e0!.punkte as unknown[]).slice(-600).filter((q): q is [number, number] => Array.isArray(q) && q.length === 2 && q.every((n) => Number.isFinite(Number(n)))).map(([a, c]) => [Number(a), Number(c)] as [number, number]) : [];
    const entwurf = e0 && pk.length && /^[a-z]{2,10}$/.test(String(e0.form)) && /^#[0-9a-f]{6}$/i.test(String(e0.farbe)) ? { form: String(e0.form), farbe: String(e0.farbe), punkte: pk } : undefined;
    if (anker && Number.isFinite(x) && Number.isFinite(y)) hier.set(wer.id, { von: wer.id, name: wer.name, anker, x, y, zeit: jetzt, ...(entwurf ? { entwurf } : {}) });
    else if (b.anker === '') hier.delete(wer.id);
    for (const [k, z] of hier) if (jetzt - z.zeit > FRISCH) hier.delete(k);
    if (!hier.size) ZEIGER.delete(ziel);
    // dabei ist, wer in den letzten Sekunden gefragt hat; wer aufhört (leerer Anker), ist gleich weg
    const da = DABEI.get(ziel) ?? new Map<string, { von: string; name: string; zeit: number }>();
    DABEI.set(ziel, da);
    if (b.anker === '') da.delete(wer.id); else da.set(wer.id, { von: wer.id, name: wer.name, zeit: jetzt });
    for (const [k, z] of da) if (jetzt - z.zeit > FRISCH) da.delete(k);
    if (!da.size) DABEI.delete(ziel);
    return { zeiger: [...hier.values()].filter((z) => z.von !== wer.id).map(({ zeit: _, ...z }) => z),
      dabei: [...da.values()].filter((z) => z.von !== wer.id).map(({ von, name }) => ({ von, name })) };
  });
}
