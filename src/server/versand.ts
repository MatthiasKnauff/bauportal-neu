// Zentrale Versandstelle: verschickt, was im Postausgang wartet – jede Minute ein Blick, entschieden wird in
// module/verwaltung/versand.ts (gleich oder gebündelt). Jeder Stand (verschickt, Fehler) ist ein Befehl im Protokoll.
// Der Testserver verschickt nie etwas: dort bleiben Nachrichten „zurückgehalten“ (die Daten sind oft eine Kopie mit echten Adressen).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { MAILDATEI, mailDateiPfad } from './maildatei';
import type { Modulregister } from '../kern/modul';
import { BUERO_ID, MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import type { Werte } from '../kern/modell';
import { ortszeit, pakete, stumm, zurueckhalten, type Anhang } from '../module/verwaltung/versand';
import { lvAlsX83 } from '../module/ava/gaeb';
import { originalGanz, projektdateiLesen } from './ablage';
import { BUERO, sender, type Sender } from './postfach';
import { SYSTEM, alsBenutzer, tabelle, type Absender, type Db } from './db';
import { pdfAus, pdfVon, seiteBauen, vermerkBefehl, werteAus } from './druck';
import { dateiname as planDateiname, optionen as planOptionen, planLaden, plandaten } from './bauzeitenplan';
import { planDruck } from '../module/bauzeitenplan/druck';
import { kartenAuftragLesen } from '../kern/kartendruck';
import { terminEinladung } from '../kern/termin';
import { geheimVerschickt, geheimVon } from './geheimmail';
import { rundmailFuerVersand } from './rundmail';
import { abschaltTeile } from './abmelden';
import { pushAn, pushSenden } from './webpush';
import { Ablehnung, vorgangAusfuehren } from './protokoll';
import { projektTitel, jsonAus } from '../kern/werttext';
import { mailHtml, signaturHtml, signaturText, textZuHtml } from '../kern/signatur';
import { mailHtmlKoerper } from '../kern/mailhtml';



/** Wer die Nachricht angelegt hat – mit dessen Rechten entstehen die Anhänge (wer ein LV nicht sehen darf, kann es auch nicht verschicken). */
export async function anlegerVon(db: Db, id: string): Promise<Absender | null> {
  const z = (await db.query("select benutzer_id, benutzer_name from kern_befehl where objekt = 'nachricht' and objekt_id = $1 and art = 'anlegen' order by seq limit 1", [id])).rows[0];
  return z ? { id: String(z.benutzer_id), name: String(z.benutzer_name ?? '') } : null;
}

/** Formatiert geschriebene Mail (Mailclient): entschärft; steht die Text-Signatur unverändert darin und gibt es eine HTML-Signatur, tritt die an ihre Stelle. */
async function formatiertMail(db: Db, nachricht: string, html: string): Promise<string> {
  let h = mailHtmlKoerper(html);
  const wer = await anlegerVon(db, nachricht);
  const b = wer ? (await db.query('select name, email, funktion, telefon, mailsignatur, mailsignatur_html from o_benutzer where id = $1', [wer.id])).rows[0] as Werte | undefined : undefined;
  if (b?.mailsignatur_html) {
    const buero = (await db.query('select name, strasse, plz, ort, telefon, email, web from o_buero where id = $1', [BUERO_ID])).rows[0] as Werte | undefined;
    const t = textZuHtml(signaturText(b, buero)), sig = signaturHtml(b, buero), i = t ? h.lastIndexOf(t) : -1;
    if (i >= 0 && sig) h = h.slice(0, i) + sig + h.slice(i + t.length);
  }
  return `<div style="font-family: Arial, sans-serif; font-size: 14px">${h}</div>`;
}
/** HTML-Fassung mit der HTML-Signatur der Person, die die Nachricht angelegt hat – null, wenn sie keine hat (dann nur Text). */
async function signaturMail(db: Db, nachricht: string, text: string): Promise<string | null> {
  const wer = await anlegerVon(db, nachricht);
  if (!wer) return null;
  const b = (await db.query('select name, email, funktion, telefon, mailsignatur, mailsignatur_html from o_benutzer where id = $1', [wer.id])).rows[0] as Werte | undefined;
  if (!b?.mailsignatur_html) return null;
  const buero = (await db.query('select name, strasse, plz, ort, telefon, email, web from o_buero where id = $1', [BUERO_ID])).rows[0] as Werte | undefined;
  return mailHtml(text, b, buero);
}

const DATEIART: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', dwg: 'application/acad', dxf: 'application/dxf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  doc: 'application/msword', xls: 'application/vnd.ms-excel', odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', rtf: 'application/rtf', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff' };
/** Die Anhänge eines Pakets aus dem aktuellen Stand: PDF über das Druckwerk, X83 aus LV und Positionen, abgelegte Dokumente im Original. */
export async function anhaengeBauen(db: Db, register: Modulregister, wer: Absender, liste: Anhang[], post?: { an: string; von: Sender['von'] }): Promise<{ filename: string; content: Buffer | string; contentType: string }[]> {
  const aus = [];
  for (const a of liste) {
    if (a.art === 'termin') {   // wie bisher „Als Termin in meinen Kalender“: Fälligkeit (ganztags) bzw. Frist mit Uhrzeit, aus dem Stand beim Versand
      const t = await alsBenutzer(db, wer, async (c) => {
        if (a.objekt === 'aufgabe') { const z = (await c.query('select titel, notiz, faellig, projekt from o_aufgabe where id = $1 and not geloescht', [a.id])).rows[0];
          return z ? { titel: `Aufgabe: ${String(z.titel).split('\n')[0]!.slice(0, 120)}`, text: String(z.notiz ?? ''), datum: z.faellig as string | null, uhrzeit: null, projekt: z.projekt as string | null } : null; }
        if (a.objekt === 'bericht_eintrag') { const z = (await c.query('select text, frist, frist_uhrzeit, projekt from o_bericht_eintrag where id = $1 and not geloescht', [a.id])).rows[0];
          return z ? { titel: `Frist: ${String(z.text).split('\n')[0]!.slice(0, 120)}`, text: String(z.text ?? ''), datum: z.frist as string | null, uhrzeit: (z.frist_uhrzeit as string | null) || null, projekt: z.projekt as string | null } : null; }
        return null;
      });
      if (!t?.datum) throw new Ablehnung('Für den Kalender fehlt das Datum (Fälligkeit bzw. Frist)');
      if (!post) throw new Ablehnung('Eine Kalendereinladung braucht Absender und Empfänger:in');
      const ort = t.projekt ? String((await db.query('select name from o_projekt where id = $1', [t.projekt])).rows[0]?.name ?? '') : '';
      const von = typeof post.von === 'string' ? { name: 'Bauportal', adresse: post.von } : { name: post.von.name, adresse: post.von.address };
      aus.push({ filename: 'termin.ics', contentType: 'text/calendar; method=REQUEST; charset=utf-8',
        content: terminEinladung({ uid: `${a.objekt}-${a.id}-${post.an}@bauportal`, datum: String(t.datum).slice(0, 10), uhrzeit: t.uhrzeit, titel: t.titel, text: t.text, ort, von, an: { name: post.an, adresse: post.an } }) });
      continue;
    }
    if (a.art === 'bauzeitenplan') {   // wie bisher „✉ Senden“ im Druckdialog: der Plan mit den Einstellungen des Dialogs, aus dem Stand beim Versand
      const l = await planLaden(db, register, wer, a.version);
      aus.push({ filename: planDateiname(l), content: await pdfAus(planDruck(plandaten(l), planOptionen(jsonAus<unknown>(a.optionen, {}))).html), contentType: 'application/pdf' });
      continue;
    }
    if (a.art === 'druck') {
      const s = await seiteBauen(db, register, wer, a.ausdruck, a.id, a.ohne, false, a.karte ? kartenAuftragLesen(jsonAus<unknown>(a.karte, null)) : undefined);
      aus.push({ filename: s.name, content: await pdfVon(s), contentType: 'application/pdf' });
      continue;
    }
    if (a.art === 'dokument') {   // das Original von dort, wo es liegt (Projektordner oder Speicher des Bauportals) – nur, wenn der Benutzer es sehen darf
      const d = await alsBenutzer(db, wer, async (c) => (await c.query('select d.projekt, d.ort, d.pfad, d.name, p.nummer, p.ordner from o_dokument d join o_projekt p on p.id = d.projekt where d.id = $1 and not d.geloescht', [a.id])).rows[0] as
        { projekt: string; ort: string; pfad: string; name: string; ordner: string | null } | undefined);
      if (!d) throw new Ablehnung('Ein Dokument für den Anhang gibt es nicht (mehr)');
      aus.push({ filename: d.name, content: await originalGanz(db, { projekt: d.projekt, projektdaten: d, ort: d.ort, pfad: d.pfad }), contentType: DATEIART[d.name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream' });
      continue;
    }
    if (a.art === 'maildatei') {   // im Mailclient angehängt (server/maildatei.ts) – im Original
      if (!MAILDATEI.test(a.id) || !existsSync(mailDateiPfad(a.id))) throw new Ablehnung('Eine angehängte Datei gibt es nicht mehr');
      aus.push({ filename: a.name, content: readFileSync(mailDateiPfad(a.id)), contentType: DATEIART[a.name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream' });
      continue;
    }
    if (a.art === 'datei') {   // eine Datei aus dem Projektordner im Original (Planversand) – nur, wenn die Person das Projekt sehen darf
      const name = a.pfad.split('/').pop()!;
      aus.push({ filename: name, content: await projektdateiLesen(db, wer, a.projekt, a.pfad), contentType: DATEIART[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream' });
      continue;
    }
    const lvM = register.modell('lv')!, posM = register.modell('lv_position')!, prM = register.modell('projekt')!;
    const x = await alsBenutzer(db, wer, async (c) => {
      const lv = (await c.query(`select * from ${tabelle('lv')} where id = $1 and not geloescht`, [a.id])).rows[0];
      if (!lv) throw new Ablehnung('Das LV für den Anhang gibt es nicht (mehr)');
      const w = werteAus(lvM, lv);
      const pos = (await c.query(`select * from ${tabelle('lv_position')} where lv = $1 and not geloescht`, [a.id])).rows.map((z) => ({ id: z.id as string, werte: werteAus(posM, z) }));
      const pr = w.projekt ? werteAus(prM, (await c.query(`select * from ${tabelle('projekt')} where id = $1`, [w.projekt])).rows[0]) : null;
      return lvAlsX83(w, pos, projektTitel(pr));
    });
    aus.push({ filename: x.name, content: x.xml, contentType: 'application/xml' });
  }
  return aus;
}

/** Ein Durchgang: fällige Nachrichten verschicken (bzw. auf dem Testserver zurückhalten). Gibt zurück, wie viele Pakete es waren. */
export async function versandLauf(db: Db, register: Modulregister, umgebung: string, jetzt = new Date()): Promise<number> {
  const m = register.modell('nachricht')!;
  const alle = (await db.query("select * from o_nachricht where not geloescht and stand = 'wartet'")).rows.map((z) => ({ id: z.id as string, werte: werteAus(m, z) }));
  if (!alle.length) return 0;
  const s = werteAus(register.modell('mailserver')!, (await db.query('select * from o_mailserver where id = $1', [MAILSERVER_ID])).rows[0]);
  // Notbremse und „Benachrichtigungen aus“: was jetzt fällig ist und nicht hinausgeht, steht mit Grund als „zurückgehalten“ im Postausgang
  const { tag } = ortszeit(jetzt), bm = register.modell('benutzer')!;
  const still = new Set((await db.query("select * from o_benutzer where not geloescht and mails = 'aus'")).rows.map((z) => werteAus(bm, z)).filter((w) => stumm(w, tag)).map((w) => String(w.email ?? '').trim().toLowerCase()));
  const halten: { id: string; grund: string }[] = [], N: typeof alle = [];
  for (const n of alle) {
    const grund = !n.werte.faellig || String(n.werte.faellig).slice(0, 10) <= tag ? zurueckhalten(n, { aus: String(s.mail_aus ?? ''), stumm: still, tag }) : null;
    if (grund) halten.push({ id: n.id, grund }); else N.push(n);
  }
  if (halten.length) await vorgangAusfuehren(db, register, SYSTEM, halten.map((h) => ({ id: randomUUID(), herkunft: 'versand', objekt: 'nachricht', art: 'aendern' as const, objektId: h.id, werte: { stand: 'zurueckgehalten', fehler: h.grund } })));
  if (!N.length) return halten.length;
  // noch nicht eingerichtet: alles wartet weiter (außer auf dem Testserver, der ohnehin nichts verschickt)
  if (umgebung !== 'test' && !s.absender) return 0;
  const { pakete: P, lauf } = pakete(N, jetzt, { buendeln: String(s.buendeln ?? ''), uhrzeit: String(s.uhrzeit ?? ''), letzter: String(s.letzter_lauf ?? '') });
  if (!P.length) return 0;
  const zeit = `${ortszeit(jetzt).tag} ${ortszeit(jetzt).uhr}`;
  const stand = (ids: string[], werte: Record<string, string>) => ids.map((id) => ({ id: randomUUID(), herkunft: 'versand', objekt: 'nachricht', art: 'aendern' as const, objektId: id, werte }));
  const befehle = [], push: { fuer: string; titel: string; text: string }[] = [];
  if (umgebung === 'test') {
    for (const p of P) befehle.push(...stand(p.ids, { stand: 'zurueckgehalten', fehler: 'Der Testserver verschickt keine Mails.' }));
  } else {
    // je Postfach eine Verbindung (ab Werk das Büro; eigenes Postfach der Benutzer:in, wenn so gewählt)
    const sender_ = new Map<string, Promise<Sender>>();
    const ueber = (pf: string) => { const k = pf || BUERO; if (!sender_.has(k)) sender_.set(k, sender(db, register, k)); return sender_.get(k)!; };
    for (const p of P) {
      const geheim = await geheimVon(db, p.ids[0]!);   // Link nur für die Empfänger:in: Adresse und Wortlaut kommen nicht aus dem Postausgang
      if (geheim && 'grund' in geheim) { befehle.push(...stand(p.ids, { stand: 'fehler', fehler: geheim.grund })); continue; }
      if (geheim) Object.assign(p, geheim, { cc: undefined, html: undefined, anhaenge: undefined });
      let v: Sender;
      try { v = await ueber(p.postfach); } catch (e) { befehle.push(...stand(p.ids, { stand: 'fehler', fehler: (e as Error).message })); continue; }
      try {
        let attachments: Awaited<ReturnType<typeof anhaengeBauen>> = [];
        if (p.anhaenge?.length) {
          const wer = await anlegerVon(db, p.ids[0]!);
          if (!wer) throw new Ablehnung('Wer die Nachricht angelegt hat, steht nicht im Protokoll – Anhänge entstehen nur mit deren Rechten');
          attachments = await anhaengeBauen(db, register, wer, p.anhaenge, { an: p.an, von: v.von });
        }
        const gestaltet = p.quelle?.startsWith('rundmail|') ? await rundmailFuerVersand(db, register, p.quelle.split('|')[1]!) : null;   // HTML aus dem Stand beim Versand
        // Benachrichtigung an eine Benutzer:in: unten der persönliche Link „abschalten · pausieren“ und List-Unsubscribe (wie bisher)
        const fuer = p.benachrichtigung ? (await db.query('select id from o_benutzer where lower(trim(email)) = $1 and not geloescht limit 1', [p.an.trim().toLowerCase()])).rows[0]?.id as string | undefined : undefined;
        const ab = fuer ? await abschaltTeile(db, fuer) : null;
        // HTML-Signatur der Person, die die Mail geschrieben hat (wie bisher): steht ihre Text-Signatur im Text, geht die Mail auch als HTML mit der HTML-Signatur
        const html = gestaltet ? gestaltet.html : p.html ? await formatiertMail(db, p.ids[0]!, p.html) : await signaturMail(db, p.ids[0]!, p.text);
        await v.senden({ ...(geheim ? { ohneKopie: true } : {}), to: p.an, ...(p.cc ? { cc: p.cc } : {}), subject: p.betreff, text: p.text + (ab?.fuss ?? ''), attachments: [...attachments, ...(gestaltet?.anhaenge ?? [])], ...(html ? { html } : {}), ...(ab ? { headers: ab.headers } : {}) });
        if (geheim) await geheimVerschickt(db, p.ids[0]!);
        befehle.push(...stand(p.ids, { stand: 'verschickt', verschickt_am: zeit, fehler: '' }));
        // zugleich als Windows-Meldung auf den Geräten der Benutzer:in (Web-Push, wenn im Büro eingeschaltet)
        if (fuer) push.push({ fuer, titel: p.betreff, text: p.text.split('\n').find((x) => x.trim()) ?? '' });
        // am Ausgedruckten vermerkt (wie bisher „✉ per Mail … an …“, z. B. der Vertrag): erst, wenn die Mail wirklich hinaus ist
        (p.anhaenge ?? []).forEach((a, i) => { if (a.art !== 'druck') return;   // anhaengeBauen: je Anhang eine Datei, in derselben Reihenfolge
          const b = vermerkBefehl(register, a.ausdruck, a.id, `${attachments[i]?.filename ?? ''} · per Mail an ${p.an}`); if (b) befehle.push({ ...b, herkunft: 'versand' }); });
      } catch (e) { befehle.push(...stand(p.ids, { stand: 'fehler', fehler: (e as Error).message.slice(0, 300) })); }
    }
  }
  if (lauf) befehle.push({ id: randomUUID(), herkunft: 'versand', objekt: 'mailserver', art: 'aendern' as const, objektId: MAILSERVER_ID, werte: { letzter_lauf: lauf } });
  await vorgangAusfuehren(db, register, SYSTEM, befehle);
  // erst nach dem Vermerk „verschickt“: dieselben Erinnerungen als Windows-Meldung (Web-Push, wenn im Büro eingeschaltet)
  if (push.length && await pushAn(db)) for (const x of push) await pushSenden(db, x.fuer, x.titel, x.text);
  return P.length;
}

export function versandRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const { db } = e;

  // jede Minute ein Durchgang – nie zwei zugleich
  let laeuft = false;
  const takt = setInterval(() => {
    if (laeuft) return; laeuft = true;
    versandLauf(db, e.register, e.umgebung).then((n) => { if (n) e.nachBefehlen(); }, (err) => console.error('Versandstelle:', err)).finally(() => { laeuft = false; });
  }, 60000);
  app.addHook('onClose', async () => { clearInterval(takt); });

  // Am Handy nur ansehen (wie bisher): „Link an mich senden“ – die Adresse genau dieser Stelle als Mitteilung an mich selbst,
  // verschickt von der zentralen Versandstelle
  app.post('/api/handy/link', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = (req.body ?? {}) as { url?: string; titel?: string };
    const url = String(q.url ?? '');
    // nur Adressen des Bauportals selbst – die Mail soll nie auf eine fremde Seite zeigen
    if (url.length > 2000 || !URL.canParse(url) || new URL(url).host !== req.host) throw new Ablehnung('Die Adresse fehlt');
    const an = String((await db.query('select email from o_benutzer where id = $1', [req.benutzer!.id])).rows[0]?.email ?? '');
    if (!an.includes('@')) throw new Ablehnung('Für dich ist keine E-Mail-Adresse eingetragen (Mein Konto)');
    const titel = String(q.titel ?? '').slice(0, 200) || 'Bauportal';
    await vorgangAusfuehren(db, e.register, req.benutzer!, [{ id: randomUUID(), objekt: 'nachricht', art: 'anlegen', objektId: randomUUID(),       werte: { an, betreff: `Am Rechner öffnen: ${titel}`, text: `Vom Handy an mich – am Rechner weiterbearbeiten:\n${url}`, art: 'mitteilung', stand: 'wartet', quelle: 'handy|link' } }]);
    e.nachBefehlen();
    return { an };
  });
}
