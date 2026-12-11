// Fotos zum Tagesbericht: Der Browser schickt das Original und ein Vorschaubild (er verkleinert selbst – der Server
// braucht dafür kein Bildprogramm). Das Original geht in den Projektordner (ablage.ts: ablegen), das Vorschaubild
// in die Datenbank; das Foto selbst ist ein Objekt wie alle anderen (Beschriftung, Löschen, Rückgängig).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { KENNUNG } from '../kern/modell';
import { alsBenutzer, spalte, tabelle, type Db } from './db';
import { ablegen, ordnerZurRolle, originalSenden, platzhalterAus, vorschauSenden, type Projektdaten } from './ablage';
import { ABLAGEROLLEN } from '../module/dateien/beipackzettel';

/** Eine Rolle der Ablage (module/dateien) – die Ordner kommen nur noch aus den Ablageregeln (Entscheidung 07.12.2026). */
export const rolleVon = (id: string) => ABLAGEROLLEN.find((r) => r.id === id)!;
import { Ablehnung, befehlAusfuehren, ALLES_GESEHEN } from './protokoll';
import type { Benutzer } from './anmeldung';

const ARTEN: [string, (b: Buffer) => boolean][] = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/webp', (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'],
  ['image/heic', (b) => b.subarray(4, 8).toString('latin1') === 'ftyp' && /^(heic|heix|hevc|mif1|msf1)/.test(b.subarray(8, 12).toString('latin1'))],
];
const bildart = (b: Buffer) => ARTEN.find(([, passt]) => passt(b))?.[0];
const GRENZE_ORIGINAL = 40 * 1024 * 1024, GRENZE_VORSCHAU = 800 * 1024;

/** bericht: Foto zu einem Tagesbericht; sonst bezug: zu einem anderen Eintrag des Projekts (bezugObjekt, z. B. Abnahme), teil: darin (z. B. Mangel). */
export interface Hochgeladen { projekt: string; bericht?: string; bezugObjekt?: string; bezug?: string; teil?: string; eintrag?: string; name: string; original: Buffer; vorschau: Buffer; beschriftung?: string; kennung?: string; herkunft?: string }

export async function fotoAblegen(db: Db, register: Modulregister, umgebung: string, wer: Benutzer, f: Hochgeladen): Promise<{ id: string; ort: string }> {
  const zu = f.bezug ? register.modell(f.bezugObjekt ?? '') : undefined;
  if (!KENNUNG.test(f.projekt) || (f.bezug ? !KENNUNG.test(f.bezug) || !zu?.projektFeld || (f.teil && !KENNUNG.test(f.teil)) : !KENNUNG.test(f.bericht ?? ''))) throw new Ablehnung('Projekt und Bericht fehlen');
  if (!f.original.length || f.original.length > GRENZE_ORIGINAL) throw new Ablehnung('Das Foto fehlt oder ist größer als 40 MB');
  if (!bildart(f.original)) throw new Ablehnung('Das ist kein Foto, das das Bauportal kennt (JPEG, PNG, WebP, HEIC)');
  if (bildart(f.vorschau) !== 'image/jpeg' || f.vorschau.length > GRENZE_VORSCHAU) throw new Ablehnung('Das Vorschaubild fehlt');
  const name = f.name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/^\.+/, '').trim().slice(0, 120) || 'Foto.jpg';
  // Darf der Benutzer in diesem Projekt Fotos anlegen, und gehört der Bericht dazu? Das entscheidet die Datenbank.
  const z = await alsBenutzer(db, wer, async (c) => {
    if (!(await c.query("select bp_darf('foto', 'schreiben', $1) as d", [f.projekt])).rows[0].d) throw new Ablehnung('Dazu fehlt dir das Recht');
    const ordner = (await c.query('select nummer, ordner from o_projekt where id = $1', [f.projekt])).rows[0] as Projektdaten | undefined;
    if (zu) {   // zu einem anderen Eintrag: den muss es im Projekt geben (gelesen als der Benutzer)
      if (!(await c.query(`select 1 from ${tabelle(zu.name)} where id = $1 and ${spalte(zu.projektFeld!)} = $2 and not geloescht`, [f.bezug, f.projekt])).rows.length) throw new Ablehnung('Den Eintrag gibt es nicht (mehr)');
      // Ordner nach den Ablageregeln (Entscheidung 07.12.2026): LV-Positionen neben das LV ihres Gewerks, sonst in den Fotoordner je Art
      const lvFoto = zu.name === 'lv_position', werte = lvFoto ? (await c.query('select lv from o_lv_position where id = $1', [f.bezug])).rows[0] ?? {} : {};
      const platz = await platzhalterAus(c, register, zu.name, f.bezug!, werte, String(ordner?.nummer ?? ''));
      const unterordner = await ordnerZurRolle(c, rolleVon(lvFoto ? 'fotos_lv' : 'fotos'), { projekt: f.projekt }, { ...platz, art: zu.titelMehrzahl });
      return { unterordner, ordner, reihe: (await c.query('select coalesce(max(reihe), 0) + 1 as n from o_foto where bezug = $1', [f.bezug])).rows[0].n as number };
    }
    const b = (await c.query('select nummer, datum from o_tagesbericht where id = $1 and projekt = $2 and not geloescht', [f.bericht, f.projekt])).rows[0];
    if (!b) throw new Ablehnung('Den Bericht gibt es nicht (mehr)');
    if (f.eintrag && !(await c.query('select 1 from o_bericht_eintrag where id = $1 and bericht = $2 and not geloescht', [f.eintrag, f.bericht])).rows.length) throw new Ablehnung('Den Eintrag gibt es in diesem Bericht nicht (mehr)');
    const unterordner = await ordnerZurRolle(c, rolleVon('fotos_bautagebuch'), { projekt: f.projekt }, { projekt: String(ordner?.nummer ?? ''), datum: String(b.datum), nr: String(Number(b.nummer ?? 0)) });
    return { unterordner, ordner,
      reihe: (await c.query('select coalesce(max(reihe), 0) + 1 as n from o_foto where bericht = $1', [f.bericht])).rows[0].n as number };
  });
  const wo = await ablegen(db, { umgebung, projekt: f.projekt, projektdaten: z.ordner, unterordner: z.unterordner, name, daten: f.original });
  const id = randomUUID();
  await db.query('insert into kern_vorschau (id, bild) values ($1, $2)', [id, f.vorschau]);
  await befehlAusfuehren(db, register, wer, { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'foto', art: 'anlegen', objektId: id, ...(f.herkunft ? { herkunft: f.herkunft } : {}),
    werte: { projekt: f.projekt, bericht: f.bericht || null, eintrag: f.eintrag || null, bezug_objekt: zu ? zu.name : null, bezug: f.bezug || null, teil: f.teil || null, name: wo.schon ? name : wo.pfad.split('/').pop()!.replace(/^[0-9a-f]{16}-/, ''), beschriftung: f.beschriftung ?? '', ort: wo.ort, pfad: wo.pfad, reihe: Number(z.reihe), kennung: f.kennung ?? '' } });
  return { id, ort: wo.ort };
}

export function fotoRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const { db } = e;
  /** Das Foto, wie der Benutzer es sehen darf. */
  const foto = (wer: Benutzer, id: string) => alsBenutzer(db, wer, async (c) =>
    (KENNUNG.test(id) ? (await c.query('select f.projekt, f.ort, f.pfad, f.name, p.nummer, p.ordner from o_foto f join o_projekt p on p.id = f.projekt where f.id = $1', [id])).rows[0] : undefined) as { projekt: string; ort: string; pfad: string; name: string; nummer: string | null; ordner: string | null } | undefined);

  // Ein Foto als Ganzes (11.12.2026, statt Base64 in JSON – am iPhone dauerte das Umwandeln großer Fotos lange): erst das Vorschaubild,
  // dann das Original; wie lang das Vorschaubild ist und woran das Foto hängt, steht in der Adresse.
  app.post('/api/foto', { preHandler: e.nurAngemeldet, bodyLimit: 60 * 1024 * 1024 }, async (req) => {
    const b = (req.query ?? {}) as { projekt?: string; bericht?: string; bezug_objekt?: string; bezug?: string; teil?: string; eintrag?: string; name?: string; vorschau?: string };
    if (b.eintrag && !KENNUNG.test(String(b.eintrag))) throw new Ablehnung('Eintrag unbekannt');
    const roh = req.body, n = Number(b.vorschau);
    if (!Buffer.isBuffer(roh) || !Number.isInteger(n) || n <= 0 || n >= roh.length) throw new Ablehnung('Das Foto ist nicht vollständig angekommen');
    const r = await fotoAblegen(db, e.register, e.umgebung, req.benutzer!, { projekt: String(b.projekt ?? ''), bericht: b.bericht ? String(b.bericht) : undefined, bezugObjekt: b.bezug_objekt ? String(b.bezug_objekt) : undefined, bezug: b.bezug ? String(b.bezug) : undefined, teil: b.teil ? String(b.teil) : undefined, eintrag: b.eintrag ? String(b.eintrag) : undefined, name: String(b.name ?? ''),
      original: roh.subarray(n), vorschau: roh.subarray(0, n) });
    e.nachBefehlen();
    return r;
  });

  app.get('/api/foto/vorschau/:id', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    return vorschauSenden(db, reply, id, !!(await foto(req.benutzer!, id)));
  });
  app.get('/api/foto/original/:id', { preHandler: e.nurAngemeldet }, async (req, reply) => originalSenden(db, reply, await foto(req.benutzer!, (req.params as { id: string }).id)));
}
