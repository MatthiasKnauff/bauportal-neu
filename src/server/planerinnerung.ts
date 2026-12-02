// Erinnerungen aus dem Bauzeitenplan (module/bauzeitenplan/planerinnerung.ts): alle zehn Minuten werden die gültigen Pläne gerechnet
// und die wartenden Erinnerungen im Postausgang auf den Stand gebracht – neue anlegen, geänderte Termine nachziehen, was nicht mehr
// passt, löschen (nicht nur verwerfen – sonst sammeln sich Erinnerungen aus Versuchen im Plan an). Schon verschickte bleiben, wie sie sind (eine Erinnerung je Firma und Termin). Jede Änderung ist ein Befehl.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { rolleId } from '../kern/rechte';
import { planAus } from '../module/bauzeitenplan/plan';
import { planErinnerungen } from '../module/bauzeitenplan/planerinnerung';
import { POST_EINSTELLUNG_AB_WERK, POST_EINSTELLUNG_ID } from '../module/post/beipackzettel';
import { SYSTEM, tabelle, type Db } from './db';
import { werteAus } from './druck';
import { ALLES_GESEHEN, regelAnmelden, vorgangAusfuehren } from './protokoll';
import { heuteIso } from '../kern/datum';

const QUELLE = 'bzp';   // Quelle der Nachricht: bzp|<Projekt>|<Firma oder „offen“>|<erster Arbeitstag>

/** Ein Durchgang. Gibt die Zahl der Befehle zurück. */
export async function planErinnerungenLauf(db: Db, register: Modulregister, heute = heuteIso()): Promise<number> {
  const e = { ...POST_EINSTELLUNG_AB_WERK, ...Object.fromEntries(Object.entries(werteAus(register.modell('post_einstellung')!, (await db.query('select * from o_post_einstellung where id = $1', [POST_EINSTELLUNG_ID])).rows[0] ?? {})).filter(([, v]) => v != null)) };
  const vorlauf = Math.min(60, Math.max(0, Math.round(Number(e.vorlauf) || 0))), luecke = Math.min(90, Math.max(1, Math.round(Number(e.luecke) || 1)));
  const soll = new Map<string, { betreff: string; text: string; faellig: string; an: string[]; projekt: string }>();
  if (e.plan_erinnern === true) {
    const versionen = (await db.query(`select v.id, v.projekt, p.nummer, p.name from o_version v join o_projekt p on p.id = v.projekt
      where v.bereich = 'bauzeitenplan' and v.gueltig and not v.geloescht and not p.geloescht and coalesce(p.status, '') <> 'archiviert'`)).rows;
    for (const v of versionen) {
      // an die Bauleitung des Projekts – ohne Bauleitung keine Erinnerung (wie bisher)
      const an = [...new Set((await db.query(`select b.email from o_projekt_mitglied m join o_benutzer b on b.id = m.benutzer
        where m.projekt = $1 and not m.geloescht and not b.geloescht and not b.gesperrt and b.rolle = $2`, [v.projekt, rolleId('bauleitung')])).rows
        .map((z) => String(z.email ?? '').trim().toLowerCase()).filter((x) => x.includes('@')))];
      if (!an.length) continue;
      const lies = async (o: string) => (await db.query(`select * from ${tabelle(o)} where version = $1 and not geloescht`, [v.id])).rows.map((z) => ({ id: z.id as string, werte: werteAus(register.modell(o)!, z) }));
      const vorgaenge = await lies('vorgang'), zp = (await lies('zeitplan'))[0]?.werte;
      // Land aus dem Kalender der Version (ohne: bundesweite Feiertage – im Hintergrund wird nicht nach dem Ort gesucht)
      const plan = planAus({ vorgaenge, links: await lies('verknuepfung'), zeitplan: zp, frei: await lies('freier_tag'), land: '', heute });
      const firmen = vorgaenge.map((x) => x.werte.firma).filter(Boolean).map(String);
      const namen = new Map((firmen.length ? (await db.query('select id, name from o_kontakt where id = any($1)', [firmen])).rows : []).map((z) => [String(z.id), String(z.name ?? '')]));
      const w = new Map(vorgaenge.map((x) => [x.id, x.werte]));
      const projekt = [v.nummer, v.name].filter(Boolean).join(' · ');
      for (const r of planErinnerungen(plan, (id) => w.get(id), (id) => namen.get(id) ?? 'Firma', { vorlauf, luecke, heute, projekt }))
        soll.set(`${QUELLE}|${v.projekt}|${r.schluessel}|${r.start}`, { betreff: r.betreff, text: r.text, faellig: r.faellig, an, projekt: String(v.projekt) });
    }
  }
  const bestand = (await db.query("select id, quelle, an, stand, betreff, text, faellig from o_nachricht where quelle like $1 and not geloescht", [`${QUELLE}|%`])).rows
    .map((z) => ({ id: String(z.id), quelle: String(z.quelle), an: String(z.an).trim().toLowerCase(), stand: String(z.stand), betreff: String(z.betreff ?? ''), text: String(z.text ?? ''), faellig: String(z.faellig ?? '').slice(0, 10) }));
  const b = (objektId: string, art: Befehl['art'], werte: Record<string, unknown>): Befehl => ({ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'erinnerung', objekt: 'nachricht', art, objektId, werte } as Befehl);
  const befehle: Befehl[] = [];
  for (const x of bestand.filter((y) => y.stand === 'wartet')) {
    const s = soll.get(x.quelle);
    if (!s || !s.an.includes(x.an)) befehle.push(b(x.id, 'loeschen', {}));
    else if (s.betreff !== x.betreff || s.text !== x.text || s.faellig !== x.faellig) befehle.push(b(x.id, 'aendern', { betreff: s.betreff, text: s.text, faellig: s.faellig }));
  }
  for (const [quelle, s] of soll) for (const an of s.an) {
    if (bestand.some((y) => y.quelle === quelle && y.an === an && y.stand !== 'verworfen')) continue;   // wartet schon oder ist verschickt
    befehle.push(b(randomUUID(), 'anlegen', { an, betreff: s.betreff, text: s.text, faellig: s.faellig, art: 'erinnerung', stand: 'wartet', projekt: s.projekt, quelle }));
  }
  if (befehle.length) await vorgangAusfuehren(db, register, SYSTEM, befehle);
  return befehle.length;
}

export function planErinnerungRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  let laeuft = false;
  const lauf = async () => {
    if (laeuft) return 0; laeuft = true;
    try { const n = await planErinnerungenLauf(e.db, e.register); if (n) e.nachBefehlen(); return n; } finally { laeuft = false; }
  };
  // Ändert sich ein Plan (Leistung gelöscht, verschoben, Version nicht mehr gültig …), gleich danach abgleichen – nicht erst nach zehn Minuten
  let bald: ReturnType<typeof setTimeout> | undefined;
  const gleich = () => { clearTimeout(bald); bald = setTimeout(() => { lauf().catch((err) => console.error('Erinnerungen aus dem Bauzeitenplan:', err)); }, 2000); };
  for (const o of ['vorgang', 'verknuepfung', 'zeitplan', 'freier_tag', 'version', 'projekt', 'projekt_mitglied']) regelAnmelden(o, 'planerinnerung', { async nach() { gleich(); return []; } });
  const takt = setInterval(() => { lauf().catch((err) => console.error('Erinnerungen aus dem Bauzeitenplan:', err)); }, 10 * 60000);
  const erst = setTimeout(() => { lauf().catch((err) => console.error('Erinnerungen aus dem Bauzeitenplan:', err)); }, 30000);
  app.addHook('onClose', async () => { clearInterval(takt); clearTimeout(erst); clearTimeout(bald); });
  // gleich jetzt (z. B. nach dem Ändern der Einstellungen) – für alle, die angemeldet sind; es entsteht nur, was ohnehin entstünde
  app.post('/api/post/planerinnerungen', { preHandler: e.nurAngemeldet }, async () => ({ befehle: await lauf() }));
}
