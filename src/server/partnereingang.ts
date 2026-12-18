// Eingänge aus dem Partnerportal (06.12.2026): Alles, was eine Partner:in tut – „geöffnet“, ein Stand des Online-Angebots, die Bitte um
// Verlängerung, die unterschriebene Seite – wird zuerst ein Eingang (kern_partner_eingang).
// Ein Befehl im Bauportal wird daraus erst hier, beim Verarbeiten. So läuft dasselbe, ob das Partnerportal im Bauportal mitläuft
// oder auf seinem eigenen Server: dort sammeln sich die Eingänge, und das Bauportal holt sie ab (server/partnerabgleich.ts) –
// der Server des Partnerportals schreibt nie selbst ins Bauportal.
import { skizzeDatei } from '../module/projekte/freigabe';
import { dateiZiel } from '../kern/skizze';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import type { Werte } from '../kern/modell';
import { datumPlus, datumText, heuteIso, tagBerlin, zeitBerlin } from '../kern/datum';
import { angebotUebernehmen } from './partnerangebotbuero';
import { angebotLage, quittungHtml } from './partnerangebot';
import { pdfAus } from './druck';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import type { Entwurf } from './partnerangebot';
import type { Eingereicht, NachtragEingereicht } from './partnerauftrag';
import type { FrageEingereicht } from './partnerfrage';
import { naechsterNachtrag } from '../module/ava/rechnung';
import { SYSTEM, alsBenutzer, type Db } from './db';
import { vorgangAusfuehren } from './protokoll';
import { dokumentAblegen } from './dokument';
import { dateiLesen, dienst, originalGanz, ordnerZurRolle, platzhalterAus } from './ablage';
import { rolleVon } from './foto';
import { endungVon as endung } from '../kern/ablageordner';

export type Eingang =
  | { art: 'datei'; freigabe: string; name: string; text: string; sammeln?: boolean; zu?: { objekt: 'rechnung' | 'nachtrag'; id: string } }   // sammeln: Unterlagen – ein offenes To-do je Link, weitere Dateien kommen dazu; zu: Anlage einer eingereichten Rechnung oder eines Nachtrags
  | { art: 'rechnung'; freigabe: string; rechnung: Omit<Eingereicht, 'anlagen'> }   // Rechnung der beauftragten Firma (server/partnerauftrag.ts)
  | { art: 'nachtrag'; freigabe: string; nachtrag: Omit<NachtragEingereicht, 'anlagen'> }   // Nachtrag der beauftragten Firma
  | { art: 'geoeffnet'; freigabe: string; zeit: string }
  | { art: 'angebot'; freigabe: string; daten: Record<string, unknown> }
  | { art: 'verlaengerung'; freigabe: string }
  | { art: 'vergabe'; freigabe: string; name: string; frei: boolean; text: string; zeit: string }   // Bauherr:in zum Vergabevorschlag: freigegeben oder Rückfrage
  | { art: 'frage'; freigabe: string; frage: FrageEingereicht }   // Bieterfrage von der Angebotsseite (09.12.2026)
  | { art: 'zuruecksetzen'; freigabe: string; link: string }   // „Passwort vergessen“ am Bieter-Link: Mail mit dem Link zum Neusetzen
  // Plan zum Einzeichnen (18.12.2026): ein Strich der externen Person (mit dem Namen, den sie beim Öffnen eingetragen hat) bzw. weg damit
  | { art: 'strich'; freigabe: string; id: string; werte: Record<string, unknown> }
  | { art: 'strich_weg'; freigabe: string; id: string };

/** Mit Vorschaubild abgelegt (PDF, Bilder) – Word und Excel kommen im Original ohne Vorschau. */
const MIT_VORSCHAU = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp']);
export const DATEI_GRENZE = 50 * 1024 * 1024;   // wie bisher im Bauherrenportal je Datei bis 50 MB

/** Einen Eingang festhalten (die Datei gleich mit). Gibt seine Kennung zurück. */
export async function eingangAblegen(db: Db, e: Eingang, datei?: Buffer): Promise<string> {
  const id = randomUUID();
  await db.query('insert into kern_partner_eingang (id, art, freigabe, konto, daten, datei) values ($1, $2, $3, $4, $5, $6)',
    [id, e.art, 'freigabe' in e ? e.freigabe : null, 'konto' in e ? e.konto : null, JSON.stringify(e), datei ?? null]);
  return id;
}

/** Wie viele Nachrichten und Dateien ein Link heute schon geschickt hat (je Link und Tag höchstens JE_TAG). */
export async function heuteGeschickt(db: Db, freigabe: string): Promise<number> {
  return Number((await db.query("select count(*)::int as n from kern_partner_eingang where freigabe = $1 and art in ('nachricht', 'datei', 'frage') and zeit >= $2::date",
    [freigabe, heuteIso()])).rows[0].n);
}

/** Wer den Link angelegt hat (aus dem Protokoll) – an sie gehen Nachrichten und Dateien als To-do. */
async function ansprechpartner(db: Db, freigabe: string): Promise<string | null> {
  const id = (await db.query("select benutzer_id from kern_befehl where objekt = 'freigabe' and art = 'anlegen' and objekt_id = $1 order by seq limit 1", [freigabe])).rows[0]?.benutzer_id;
  return id && id !== SYSTEM.id ? String(id) : null;
}

/** Einen Eingang im Bauportal verarbeiten: daraus werden Befehle (vom System, Herkunft „partner“). */
/** false: noch nicht (Angebot einer öffentlichen Ausschreibung vor der Eröffnung) – der Eingang bleibt liegen. */
async function verarbeiten(db: Db, register: Modulregister, umgebung: string, e: Eingang, datei: Buffer | null): Promise<boolean> {
  const befehl = (objekt: string, art: 'anlegen' | 'aendern' | 'loeschen', objektId: string, werte?: Record<string, unknown>) =>
    vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), herkunft: 'partner', objekt, art, objektId, ...(werte ? { werte: werte as Werte } : {}) }]);
  const freigabe = 'freigabe' in e ? (await db.query('select id, projekt, name, ziel, gueltig_bis, inhalt, kontakt from o_freigabe where id = $1 and not geloescht', [e.freigabe])).rows[0] : null;
  if ('freigabe' in e && !freigabe) return true;   // die Freigabe gibt es nicht mehr – nichts zu tun
  const todo = async (titel: string, notiz: string) => befehl('aufgabe', 'anlegen', randomUUID(), {
    titel: titel.slice(0, 200), notiz, faellig: heuteIso(), erledigt: false, projekt: String(freigabe.projekt), personen: await ansprechpartner(db, String(freigabe.id)), von: null, partner: String(freigabe.id) });
  const ordnerDerFirma = (rolle: string) => alsBenutzer(db, SYSTEM, async (c) => {
    const ang = (await c.query('select id, lv, bieter from o_angebot where id::text = $1', [String(freigabe.ziel ?? '')])).rows[0] as { id: string; lv: string | null; bieter: string | null } | undefined;
    const platz = ang ? await platzhalterAus(c, register, 'angebot', ang.id, { lv: ang.lv, bieter: ang.bieter }) : { firma: String(freigabe.name ?? '') };
    return ordnerZurRolle(c, rolleVon(rolle), { projekt: String(freigabe.projekt) }, platz);
  });
  /** Das Angebots-PDF: die Quittung des abgegebenen Angebots (mit Unterschrift) und dahinter die Unterlagen dieses Links – PDFs im Original,
   *  Fotos je auf einer Seite. Die Unterlagen kommen aus dem Projektordner, wo sie beim Eingang abgelegt wurden. */
  const angebotsPdfAblegen = async (ent: Entwurf, unterordner: string) => {
    const l = await angebotLage(db, register, { id: String(freigabe.id), f: { ziel: freigabe.ziel } });
    if (!l) return;
    const buero = String((await db.query('select name from o_buero where id = $1', [BUERO_ID])).rows[0]?.name ?? '');
    const docs = (await db.query("select d.projekt, d.ort, d.pfad, d.name, p.nummer, p.ordner from o_dokument d join o_projekt p on p.id = d.projekt where d.bezug_objekt = 'freigabe' and d.bezug = $1 and not d.geloescht order by d.eingang, d.name",
      [String(freigabe.id)])).rows as { projekt: string; ort: string; pfad: string; name: string; ordner: string | null }[];
    const bilder: string[] = [], pdfs: Buffer[] = [];
    for (const d of docs) {
      const art = endung(d.name).toLowerCase(), b = await originalGanz(db, { projekt: d.projekt, projektdaten: d, ort: d.ort, pfad: d.pfad });
      if (art === 'pdf') pdfs.push(b);
      else if (['jpg', 'jpeg', 'png', 'webp'].includes(art)) bilder.push(`<section style="page-break-before:always"><p style="font:9pt Arial">${d.name.replace(/[<&>]/g, '')}</p><img src="data:image/${art === 'jpg' ? 'jpeg' : art};base64,${b.toString('base64')}" style="max-width:100%;max-height:250mm"></section>`);
    }
    const html = quittungHtml({ ...l, entwurf: { ...l.entwurf, ...ent } }, String(freigabe.name ?? ''), buero).replace('</body>', `${bilder.join('')}</body>`);
    const vorne = await pdfAus(html);
    const pdf = pdfs.length ? Buffer.from(await (await dienst('/pdf/zusammen', { teile: [vorne, ...pdfs].map((x) => x.toString('base64')) }, 180000)).arrayBuffer()) : vorne;
    const name = `Angebot ${String(freigabe.name ?? '')} ${datumText(tagBerlin(ent.fertig!))} (online abgegeben).pdf`.replace(/[\\/:*?"<>|]+/g, '-');
    await dokumentAblegen(db, register, umgebung, SYSTEM, { id: randomUUID(), projekt: String(freigabe.projekt), art: 'Angebot', name, unterordner, daten: pdf,
      vorschau: Buffer.from((await dateiLesen(name, pdf)).vorschau, 'base64'), bezugObjekt: 'angebot', bezug: String(freigabe.ziel), grenze: DATEI_GRENZE });
  };
  switch (e.art) {
    case 'rechnung': {
      // Rechnung der Firma: im Bauportal die Rechnung (offen, nach Aufmaß) mit ihren Mengen zum Prüfen, dazu ein To-do für die Bauleitung
      const ang = (await db.query('select lv, bieter from o_angebot where id::text = $1 and not geloescht', [String(freigabe.ziel ?? '')])).rows[0];
      if (!ang) return true;
      const r = e.rechnung, titel = r.art === 'schluss' ? 'Schlussrechnung' : 'Abschlagsrechnung';
      await befehl('rechnung', 'anlegen', r.id, { projekt: String(freigabe.projekt), lv: ang.lv, firma: ang.bieter, art: r.art, nummer: r.nummer, datum: r.datum, eingang: heuteIso(),
        betrag: r.betrag, pruefweg: 'aufmass', status: 'offen' });
      for (const [position, menge] of Object.entries(r.mengen)) await befehl('rechnungsmenge', 'anlegen', randomUUID(), { projekt: String(freigabe.projekt), rechnung: r.id, position, menge });
      await todo(`${titel} ${r.nummer} von ${freigabe.name} prüfen`, `Im Partnerportal eingereicht: ${titel} ${r.nummer} vom ${datumText(r.datum)}, Leistungsstand netto ${r.betrag.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €. Die Mengen laut Firma stehen schon an der Rechnung; Anlagen folgen an der Rechnung.`);
      return true;
    }
    case 'nachtrag': {
      // Nachtrag der Firma: im Bauportal ein Nachtrag „Angebot liegt vor“ mit seinen Positionen (EP der Firma), dazu ein To-do
      const ang = (await db.query('select lv from o_angebot where id::text = $1 and not geloescht', [String(freigabe.ziel ?? '')])).rows[0];
      if (!ang) return true;
      const n = e.nachtrag, nummer = naechsterNachtrag((await db.query('select nummer from o_nachtrag where lv = $1 and not geloescht', [ang.lv])).rows.map((z) => ({ id: '', werte: { nummer: z.nummer } })));
      await befehl('nachtrag', 'anlegen', n.id, { projekt: String(freigabe.projekt), lv: ang.lv, nummer, name: n.name, grund: n.grund, stand: 'angeboten', angebot_vom: heuteIso(),
        angeboten_betrag: n.betrag, begruendung: n.begruendung, anlass: `im Partnerportal eingereicht von ${freigabe.name}` });
      let i = 0;
      for (const p of n.positionen) await befehl('lv_position', 'anlegen', randomUUID(), { projekt: String(freigabe.projekt), lv: ang.lv, nachtrag: n.id, reihe: 100000 + ++i,
        oz: `${nummer}.${String(i).padStart(2, '0')}`, art: 'normal', kurztext: p.kurztext, langtext: p.langtext, menge: p.menge, einheit: p.einheit, ep: p.ep });
      await todo(`Nachtrag ${nummer} „${n.name}“ von ${freigabe.name} prüfen`, `Im Partnerportal eingereicht, angeboten netto ${n.betrag.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €.${n.begruendung ? `\n\nBegründung: ${n.begruendung}` : ''}`);
      return true;
    }
    case 'angebot': {
      const ent = e.daten as unknown as Entwurf;
      if (!(await angebotUebernehmen(db, register, befehl, String(freigabe.ziel ?? ''), ent))) return false;
      // abgegeben (Wunsch 07.12.2026): Angebot mit Unterschrift und allen Unterlagen als ein PDF in den Angebotsordner – zur Dokumentation
      if (ent.fertig) await angebotsPdfAblegen(ent, await ordnerDerFirma('angebote'));
      return true;
    }
    case 'verlaengerung': {
      // die erste Bitte: eine Woche ohne Weiteres (nur für diese Bieter:in); jede weitere entscheidet der Bauleiter
      const schon = Number((await db.query("select count(*)::int as n from kern_partner_eingang where freigabe = $1 and art = 'verlaengerung' and verarbeitet is not null", [freigabe.id])).rows[0].n);
      if (!schon && freigabe.gueltig_bis) {
        const neu = datumPlus(String(freigabe.gueltig_bis).slice(0, 10), { tage: 7 });
        await befehl('freigabe', 'aendern', String(freigabe.id), { gueltig_bis: neu });
        await todo(`Angebotsfrist für ${freigabe.name} um eine Woche verlängert (bis ${datumText(neu)})`, `${freigabe.name} hat im Partnerportal um Verlängerung gebeten – eine Woche wird ohne Weiteres gewährt. Eine weitere Verlängerung nur, wenn du sie einträgst (Freigabe „gültig bis“).`);
      } else await todo(`${freigabe.name} bittet um weitere Verlängerung der Angebotsfrist`, 'Im Partnerportal erneut um Verlängerung gebeten. Wenn du zustimmst: bei der Freigabe des Angebots „gültig bis“ verschieben.');
      return true;
    }
    case 'datei': {
      if (!datei) return true;
      const art = endung(e.name).toLowerCase();
      const vorschau = MIT_VORSCHAU.has(art) ? Buffer.from((await dateiLesen(e.name, datei)).vorschau, 'base64') : Buffer.alloc(0);
      // Ordner nach den Ablageregeln (Entscheidung 07.12.2026): zum Angebot der Firma – Gewerk aus dem LV, Firma aus dem Angebot;
      // Anlagen einer Rechnung bzw. eines Nachtrags in die Rechnungsprüfung der Firma (Nachträge darunter), an Rechnung bzw. Nachtrag
      const unterordner = await ordnerDerFirma(e.zu?.objekt === 'rechnung' ? 'rechnungspruefung' : e.zu?.objekt === 'nachtrag' ? 'nachtraege' : 'angebot_unterlagen');
      const r = await dokumentAblegen(db, register, umgebung, SYSTEM, { id: randomUUID(), projekt: String(freigabe.projekt), art: e.zu?.objekt === 'rechnung' ? 'rechnung' : e.zu ? 'Nachtrag' : 'Partnerportal', name: e.name,
        unterordner, daten: datei, vorschau, bezugObjekt: e.zu?.objekt ?? 'freigabe', bezug: e.zu?.id ?? String(freigabe.id), grenze: DATEI_GRENZE });
      // Unterlagen (mehrere auf einmal): nicht je Datei ein To-do (nie zu viele Meldungen) – das offene To-do dieses Links bekommt die Datei dazu
      const offen = e.sammeln ? (await db.query("select id, notiz from o_aufgabe where partner = $1 and not erledigt and not geloescht and titel = $2 limit 1",
        [String(freigabe.id), `${e.text} von ${freigabe.name}`])).rows[0] : null;
      if (offen) await befehl('aufgabe', 'aendern', String(offen.id), { notiz: `${String(offen.notiz ?? '')}\nDatei: ${r.name}` });
      else await todo(e.sammeln ? `${e.text} von ${freigabe.name}` : `${e.text} von ${freigabe.name}: ${r.name}`, `${e.text}\n\nDatei: ${r.name}`);
      return true;
    }
    case 'frage': {
      // Bieterfrage: mit Absender (das Angebot des Links) und Eingangsdatum in die Bieterfragen des LV; nie zu viele Meldungen –
      // ein offenes To-do je LV sammelt die weiteren Fragen
      const ang = (await db.query('select id, lv from o_angebot where id::text = $1 and not geloescht', [String(freigabe.ziel ?? '')])).rows[0];
      if (!ang?.lv) return true;
      if ((await db.query('select 1 from o_bieterfrage where id = $1', [e.frage.id])).rows.length) return true;   // schon verarbeitet
      await befehl('bieterfrage', 'anlegen', e.frage.id, { projekt: String(freigabe.projekt), lv: ang.lv, angebot: ang.id, eingang: tagBerlin(e.frage.zeit), frage: e.frage.text });
      const lv = (await db.query('select nummer, name from o_lv where id = $1', [ang.lv])).rows[0], titel = `Bieterfragen zu ${[lv?.nummer, lv?.name].filter(Boolean).join(' ')} beantworten`;
      const offen = (await db.query('select id, notiz from o_aufgabe where projekt = $1 and titel = $2 and not erledigt and not geloescht limit 1', [String(freigabe.projekt), titel])).rows[0];
      const zeile = `${freigabe.name}, ${zeitBerlin(e.frage.zeit, true)}: ${e.frage.text.slice(0, 300)}`;
      if (offen) await befehl('aufgabe', 'aendern', String(offen.id), { notiz: `${String(offen.notiz ?? '')}\n\n${zeile}` });
      else await todo(titel, `Im Partnerportal gestellt (zu finden in Nachverfolgen bei der Bieter:in, Spalte „Fragen“; die Antworten gehen über Versand → „Bieterfragen beantworten“ an alle):\n\n${zeile}`);
      return true;
    }
    case 'vergabe': {
      // Freigabe der Vergabe online: Datum und Name an das LV (wie die Freigabe auf Papier), dazu ein To-do; Rückfrage: nur das To-do
      const lv = (await db.query('select id, nummer, name from o_lv where id::text = $1 and not geloescht', [String(freigabe.ziel ?? '')])).rows[0];
      if (!lv) return true;
      const was = [lv.nummer, lv.name].filter(Boolean).join(' '), wann = zeitBerlin(e.zeit, true);
      if (e.frei) {
        await befehl('lv', 'aendern', String(lv.id), { vergabe_frei_am: tagBerlin(e.zeit),  vergabe_frei_durch: `${e.name} (online, ${wann})` });
        await todo(`Vergabe freigegeben: ${was}`, `${e.name} hat die Vergabe am ${wann} online freigegeben – jetzt kann beauftragt werden.`);
      } else await todo(`Rückfrage zum Vergabevorschlag ${was} von ${freigabe.name}`, e.text);
      return true;
    }
    case 'strich': {
      if ((await db.query('select 1 from o_skizzenstrich where id = $1', [e.id])).rows.length) return true;   // schon da (doppelt abgeholt)
      const d = freigabe.inhalt === 'skizze' ? skizzeDatei({ ziel: freigabe.ziel }) : null;
      if (!d || e.werte.ziel !== dateiZiel(d.pfad)) return true;   // nur auf den freigegebenen Plan
      await befehl('skizzenstrich', 'anlegen', e.id, { ...e.werte, projekt: String(freigabe.projekt), von: null, partner: String(freigabe.id) });
      // Meldung (Entscheidung 18.12.2026), nie zu viele: ein offenes To-do je Link sammelt – solange es offen ist, kommt kein weiteres
      const titel = `Neue Striche von ${String(e.werte.partner_name || freigabe.name)} auf „${d.name}“`;
      if (!(await db.query('select 1 from o_aufgabe where partner = $1 and not erledigt and not geloescht limit 1', [String(freigabe.id)])).rows.length)
        await todo(titel, `Über den Link zum Einzeichnen (Partnerportal) – den Plan öffnen und „Skizzieren“ einschalten, um die Striche zu sehen.`);
      return true;
    }
    case 'strich_weg': {
      const z = (await db.query('select partner from o_skizzenstrich where id = $1 and not geloescht', [e.id])).rows[0];
      if (z && z.partner === freigabe.id) await befehl('skizzenstrich', 'loeschen', e.id);   // nur eigene Striche
      return true;
    }
    case 'geoeffnet': await befehl('freigabe', 'aendern', String(freigabe.id), { geoeffnet: e.zeit }); return true;
    case 'zuruecksetzen': {
      // Ausnahme der Regel „keine Mail ohne Blick aus dem Büro“ (06.12.2026): geht gleich hinaus, nur an die hinterlegte Adresse der Bieter:in
      const vergabe = freigabe.inhalt === 'vergabe';   // dort ist es die Adresse des Kontakts am Link (Bauherr:in)
      const a = vergabe ? { bieter: freigabe.kontakt, an_email: '', projekt: freigabe.projekt } : (await db.query('select bieter, an_email, projekt from o_angebot where id::text = $1 and not geloescht', [String(freigabe.ziel ?? '')])).rows[0];
      const an = String(a?.an_email || (a?.bieter ? (await db.query('select email from o_kontakt where id = $1', [a.bieter])).rows[0]?.email : '') || '').trim();
      if (!an.includes('@') || !/^https?:\/\//.test(e.link)) return true;
      await befehl('nachricht', 'anlegen', randomUUID(), { an, betreff: vergabe ? 'Neues Passwort für Ihren Link zum Vergabevorschlag' : 'Neues Passwort für Ihr Online-Angebot', projekt: a?.projekt ?? null, art: 'mitteilung', automatisch: true, stand: 'wartet', quelle: `${vergabe ? 'lv' : 'angebot'}|${String(freigabe.ziel)}`,
        text: `Guten Tag,\n\nüber den folgenden Link legen Sie ein neues Passwort fest – er gilt eine Stunde:\n${e.link}\n\nDanach öffnen Sie die Seite wie bisher mit Ihrem ursprünglichen Link.\nHaben Sie das nicht angefordert, können Sie diese Mail einfach löschen.` });
      return true;
    }
  }
}

/** Alle offenen Eingänge verarbeiten. Was nicht geht (z. B. die Ablage ist gerade nicht erreichbar), bleibt offen, mit dem Fehler
 *  am Eingang, und kommt beim nächsten Mal wieder dran. Gibt die Kennungen zurück, die nicht gingen. */
export async function eingaengeVerarbeiten(db: Db, register: Modulregister, umgebung: string, nachBefehlen: () => void, log?: (err: unknown) => void): Promise<Set<string>> {
  const offen = (await db.query('select id, daten, datei from kern_partner_eingang where verarbeitet is null order by zeit, id')).rows, nicht = new Set<string>();
  for (const z of offen) {
    try {
      if (await verarbeiten(db, register, umgebung, z.daten as Eingang, (z.datei as Buffer | null) ?? null)) await db.query('update kern_partner_eingang set verarbeitet = now(), fehler = null, datei = null where id = $1', [z.id]);
      else { nicht.add(String(z.id)); await db.query("update kern_partner_eingang set fehler = 'wartet auf die Eröffnung' where id = $1", [z.id]); }
    } catch (err) {
      log?.(err); nicht.add(String(z.id));
      await db.query('update kern_partner_eingang set fehler = $2 where id = $1', [z.id, String((err as Error).message ?? err).slice(0, 500)]);
    }
  }
  if (offen.length > nicht.size) nachBefehlen();
  return nicht;
}

/** Die Stelle, an der Partnerseiten ihre Eingänge abgeben. Läuft das Partnerportal im Bauportal mit, wird gleich verarbeitet
 *  (wie bisher: die Nachricht ist sofort ein To-do); auf dem eigenen Server bleibt der Eingang liegen, bis das Bauportal ihn abholt.
 *  true: angekommen. */
export type Eingangsstelle = (e: Eingang, datei?: Buffer) => Promise<boolean>;
export function eingangsstelle(db: Db, register: Modulregister, umgebung: string, nachBefehlen: () => void, eigenerServer: boolean, log?: (err: unknown) => void): Eingangsstelle {
  return async (e, datei) => {
    const id = await eingangAblegen(db, e, datei);
    return eigenerServer || !(await eingaengeVerarbeiten(db, register, umgebung, nachBefehlen, log)).has(id);
  };
}
