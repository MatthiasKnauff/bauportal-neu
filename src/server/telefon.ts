// Telefonanlage (18.12.2026): Die Adressen als Telefonbuch. Die Anlage (FreePBX „CallerID Lookup“ bzw. CID Superfecta) fragt
// bei jedem Anruf nach dem Namen zur Nummer, die Telefone (Yealink Remote-Telefonbuch) holen das Verzeichnis zum Suchen und Wählen.
// Beide können keinen eigenen Kopf schicken – der Schlüssel steht deshalb in der Adresse; abgefragt werden kann nur aus dem
// Büronetz (Büro & Standort) und nur bei eingeschalteter Anlage. Den Schlüssel erzeugt, wer den Bereich Telefonanlage ändern darf.
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { KENNUNG } from '../kern/modell';
import type { Modulregister } from '../kern/modul';
import { imNetz } from '../kern/netz';
import { nameZurNummer, telefonbuch, vorwahlAus, yealinkVerzeichnis, type KontaktZeile, type WegZeile } from '../kern/telefonbuch';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { pruefeBereich } from './bereich';
import { tabelle, type Db } from './db';
import { Ablehnung, befehlAusfuehren } from './protokoll';
import { schluesselErzeugen, schluesselGilt } from './zugangsschluessel';

declare module 'fastify' { interface FastifyRequest { telefonanlage?: { id: string; vorwahl: string } } }

/** Ortsvorwahl der Anlage – leer: aus dem Telefon des Büros („0201 777861“ → 0201). */
async function vorwahlDerAnlage(db: Db, eigene: unknown): Promise<string> {
  const v = String(eigene ?? '').replace(/\D/g, '');
  if (v) return v.startsWith('0') ? v : `0${v}`;
  return vorwahlAus((await db.query(`select telefon from ${tabelle('buero')} where id = $1`, [BUERO_ID])).rows[0]?.telefon);
}

/** Das Telefonbuch aus allen Adressen (Kontakte, weitere Nummern, Ansprechpartner:innen). */
export async function telefonbuchLaden(db: Db, vorwahl = '') {
  const kontakte = (await db.query(`select id, name, ansprechpartner, telefon, mobil from ${tabelle('kontakt')} where not geloescht`)).rows as KontaktZeile[];
  const wege = (await db.query(`select kontakt, art, wert, bezeichnung, telefon, mobil from ${tabelle('kontaktweg')} where not geloescht and art in ('telefon', 'person')`)).rows as WegZeile[];
  return telefonbuch(kontakte, wege, vorwahl);
}

export function telefonRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  // Schlüssel „bpt_<Anlage>_<Zufall>“ in der Adresse (?schluessel=…) – nur aus dem Büronetz, nur bei eingeschalteter Anlage
  const nurAnlage = async (req: FastifyRequest, reply: FastifyReply) => {
    const m = /^bpt_([0-9a-f-]{36})_([A-Za-z0-9_-]{20,})$/.exec(String((req.query as { schluessel?: unknown }).schluessel ?? ''));
    const netze = String((await e.db.query(`select coalesce(buero_netze, '') as n from ${tabelle('buero')} where id = $1`, [BUERO_ID])).rows[0]?.n ?? '');
    if (!imNetz(req.ip, netze)) return reply.code(403).type('text/plain; charset=utf-8').send('Nur aus dem Büronetz (Verwaltung → Büro & Standort)');
    const a = m ? (await e.db.query(`select id, vorwahl from ${tabelle('telefonanlage')} where id = $1 and aktiv and not geloescht`, [m[1]])).rows[0] : undefined;
    if (!m || !a || !(await schluesselGilt(e.db, `telefon.${m[1]}`, m[1]!, m[2]!)))
      return reply.code(401).type('text/plain; charset=utf-8').send('Schlüssel fehlt oder gilt nicht – in Verwaltung → Telefonanlage einen neuen erzeugen');
    req.telefonanlage = { id: a.id, vorwahl: await vorwahlDerAnlage(e.db, a.vorwahl) };
  };

  // Neuer Schlüssel ersetzt den alten; er gilt, bis ein neuer erzeugt oder die Anlage ausgeschaltet wird
  app.post('/api/telefon/schluessel', { preHandler: e.nurAngemeldet }, async (req) => {
    await pruefeBereich(e.db, req, 'telefon', 'schreiben');
    const id = String((req.body as { anlage?: unknown } | null)?.anlage ?? '');
    if (!KENNUNG.test(id) || !(await e.db.query(`select 1 from ${tabelle('telefonanlage')} where id = $1 and not geloescht`, [id])).rowCount) throw new Ablehnung('Die Anlage gibt es nicht');
    const schluessel = await schluesselErzeugen(e.db, `telefon.${id}`, 'bpt', id, null);
    await befehlAusfuehren(e.db, e.register, req.benutzer!, { id: randomUUID(), objekt: 'telefonanlage', art: 'aendern', objektId: id, werte: { schluessel_am: new Date().toISOString() } });
    e.nachBefehlen();
    return { schluessel };
  });

  // Name zur anrufenden Nummer – als reiner Text (FreePBX übernimmt die Antwort als Namen); leer, wenn niemand passt
  app.get('/api/telefon/name', { preHandler: nurAnlage }, async (req, reply) => {
    const v = req.telefonanlage!.vorwahl;
    return reply.type('text/plain; charset=utf-8').send(nameZurNummer(await telefonbuchLaden(e.db, v), (req.query as { nummer?: unknown }).nummer, v));
  });
  // Verzeichnis für die Yealink-Telefone; „suche“ filtert (am Telefon: …&suche=#SEARCH)
  app.get('/api/telefon/yealink.xml', { preHandler: nurAnlage }, async (req, reply) =>
    reply.type('text/xml; charset=utf-8').send(yealinkVerzeichnis(await telefonbuchLaden(e.db, req.telefonanlage!.vorwahl), String((req.query as { suche?: unknown }).suche ?? ''))));
}
