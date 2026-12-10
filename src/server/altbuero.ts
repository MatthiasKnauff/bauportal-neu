// Übernahme aus der Datenbank des bisherigen Bauportals (Entscheidung 07.12.2026): To-dos und Wiki, dazu Büro (09.12.2026). Gelesen wird nur das
// Datenformat der alten Tabellen (todo, wiki_eintrag) – kein Code. Kennungen „altdb:todo:12“, „altdb:wiki:3“: die Übernahme lässt
// sich wiederholen; von Hand Geändertes bleibt. Personen findet die Übernahme über den Namen (die Benutzer kommen aus der
// Übernahme des Bautagebuchs, „4. Benutzer“). Die Erinnerungen des alten Bauportals werden nicht übernommen: die aus dem
// Bauzeitenplan rechnet das neue Bauportal selbst, die eigenen To-do-Erinnerungen hängen am To-do (Feld „Erinnerung“).
import type { PoolClient } from 'pg';
import type { Werte } from '../kern/modell';
import { jsonAus, textVon, tagAus } from '../kern/werttext';
import { fassung } from '../module/wiki/wiki';
import { KAPITEL, OHNE_KAPITEL } from '../module/wiki/beipackzettel';
import { ERINNERUNG_VORLAUF } from '../module/post/aufgabe';
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { abgleicher, type Eintrag, type Zahl } from './uebernahme';
import { ALLES_GESEHEN } from './protokoll';
import { dienst } from './ablage';
import { buerodateiSpeichern } from './buerodatei';
import { altBereich, altTabellen, type AltLesen, altStore } from './altdb';
import { nachschlagen } from './altava';

type Alt = Record<string, unknown>;
const HERKUNFT = 'uebernahme';
const ids = (w: unknown): string[] => { const l = jsonAus<unknown[]>(w, []); return Array.isArray(l) ? l.map((x) => String(typeof x === 'object' && x ? (x as Alt).id : x)) : []; };

/** Alte Benutzer-Nr. → Benutzer im neuen Bauportal (über Anmeldename oder Name, wie die Übernahme der Benutzer sie anlegt). */
export async function benutzerVon(lesen: AltLesen, c: PoolClient, da: Set<string>) {
  const alt = da.has('users') ? await lesen<{ id: number; name: string }>('select id, name from users') : [];
  const neu = (await c.query('select id, name, anmeldename from o_benutzer where not geloescht')).rows as { id: string; name: string; anmeldename: string }[];
  const finde = (n: string) => { const k = n.trim().toLowerCase(); return k ? neu.find((b) => b.anmeldename.toLowerCase() === k || b.name.toLowerCase() === k)?.id : undefined; };
  const nachNr = new Map(alt.map((u) => [String(u.id), finde(textVon(u.name))]));
  return (nr: unknown, name?: unknown): string | null => (nr != null ? nachNr.get(String(nr)) : undefined) ?? finde(textVon(name)) ?? null;
}

altBereich({ id: 'todo', titel: 'To-dos', tabellen: ['todo'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c), wer = await benutzerVon(lesen, c, da);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const vorlauf = new Set(ERINNERUNG_VORLAUF.map((x) => x.wert));
  let ohnePerson = 0;
  const liste: Eintrag[] = (da.has('todo') ? await lesen<Alt>('select * from todo order by id') : []).filter((t) => textVon(t.titel)).map((t) => {
    const erledigt = textVon(t.status) === 'erledigt';
    const w: Werte = { titel: textVon(t.titel), notiz: textVon(t.notiz), faellig: tagAus(t.faellig), erledigt, erledigt_am: erledigt ? tagAus(t.erledigt) : '',
      erinnerung: vorlauf.has(textVon(t.erinnerung)) ? textVon(t.erinnerung) : 'tag', prio: Number(t.prio ?? 0) > 0,
      projekt: t.project_id != null ? n.projekt(t.project_id) : null,
      personen: ids(t.personen).map((p) => wer(p)).filter(Boolean).join(','), von: wer(t.erstellt_von, t.erstellt_name) };
    if (ids(t.personen).length && !w.personen) ohnePerson++;
    return { kennung: `altdb:todo:${t.id}`, werte: w };
  });
  await a.abgleichen('aufgabe', liste, (k) => textVon(k).startsWith('altdb:todo:'));
  return { je: a.je, liste: a.liste, hinweise: ohnePerson ? [`${ohnePerson} To-dos waren nur Konten zugeordnet, die es hier nicht gibt (z. B. „admin“) – sie kommen ohne „Für wen“.`] : [] };
} });

altBereich({ id: 'wiki', titel: 'Wiki', tabellen: ['wiki_eintrag'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c), wer = await benutzerVon(lesen, c, da);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const alt = (da.has('wiki_eintrag') ? await lesen<Alt>("select * from wiki_eintrag where coalesce(deleted, '') = '' order by id") : []).filter((x) => textVon(x.text));
  const eintraege: Eintrag[] = [], pruefungen: Eintrag[] = [];
  for (const x of alt) {
    const k = `altdb:wiki:${x.id}`, kapitel = textVon(x.kapitel);
    const w: Werte = { titel: textVon(x.titel), text: textVon(x.text), stichworte: textVon(x.stichworte), quelle: textVon(x.quelle),
      kapitel: KAPITEL.includes(kapitel) || (kapitel && kapitel.length <= 60) ? kapitel : OHNE_KAPITEL,
      projekte: [...new Set([...ids(x.projekte), ...(x.projekt_id != null ? [String(x.projekt_id)] : [])])].map((p) => n.projekt(p)).filter(Boolean).join(','),
      von: wer(x.autor), am: tagAus(x.created) };
    eintraege.push({ kennung: k, werte: w });
    // geprüft im alten Bauportal → eine Prüfung der übernommenen Fassung (gilt, bis jemand Titel oder Text ändert)
    if (textVon(x.status) === 'geprueft') pruefungen.push({ kennung: `altdb:wikipruefung:${x.id}`,
      werte: () => ({ eintrag: a.ort.wiki_eintrag!.get(k)!, fassung: fassung(w), von: wer(x.pruefer ?? x.autor), am: tagAus(x.updated) || tagAus(x.created) }) });
  }
  await a.abgleichen('wiki_eintrag', eintraege, (k) => textVon(k).startsWith('altdb:wiki:'));
  await a.abgleichen('wiki_pruefung', pruefungen, (k) => textVon(k).startsWith('altdb:wikipruefung:'));
  const dateien = da.has('wiki_datei') ? (await lesen<{ n: number }>("select count(*)::int as n from wiki_datei where coalesce(deleted, '') = ''"))[0]?.n ?? 0 : 0;
  return { je: a.je, hinweise: dateien ? [`${dateien} Dateien an Wiki-Einträgen liegen im Dateispeicher des alten Bauportals – sie kommen mit den Dateien.`] : [], liste: a.liste };
} });

// Büro (09.12.2026): Anschrift des Büros, Logo, Briefbogen, Stempel und je Person E-Mail-Signatur und Unterschrift. Was im neuen
// Bauportal schon eingetragen ist, bleibt (wie überall in der Übernahme). Logo, Briefbogen und Unterschriften sind Dateien, keine
// Befehle: sie werden beim Planen gelesen und nach dem Übernehmen abgelegt (Briefbogen mit seinen Word-Vorlagen, wie beim Hochladen).
const BUERO_FELDER: [string, string][] = [['office_name', 'name'], ['co_short', 'kurzname'], ['co_street', 'strasse'], ['co_zip', 'plz'], ['co_city', 'ort'], ['co_phone', 'telefon'], ['co_email', 'email'], ['co_web', 'web']];
const SIGNATUR_FELDER = ['funktion', 'telefon', 'mailsignatur', 'mailsignatur_html', 'beruf', 'kammer', 'kammernr'];
const STEMPEL_NAMEN: Record<string, string> = { buero: 'Bürostempel', pruef: 'Prüfstempel', zahlbetrag: 'Zahlbetrag siehe Anlage' };
const PNG_KOPF = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const istPng = (b: Buffer) => b.length > 24 && b.subarray(0, 8).equals(PNG_KOPF);
export const leer = (v: unknown) => v == null || String(v).trim() === '';
export const kopf = () => ({ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: HERKUNFT });
export const zahl0 = () => ({ neu: 0, geaendert: 0, entfernt: 0, unveraendert: 0, behalten: 0 });

altBereich({ id: 'buero', titel: 'Büro: Anschrift, Logo, Briefbogen, Stempel, Signaturen, Unterschriften', tabellen: ['settings', 'buero_logo', 'bp_store'], planen: async (lesen, c, _register, db) => {
  const da = await altTabellen(lesen), wer = await benutzerVon(lesen, c, da);
  const liste: Befehl[] = [], hinweise: string[] = [], danach: (() => Promise<void>)[] = [];
  const je: Record<string, Zahl> = { buero: zahl0(), benutzer: zahl0(), stempel: zahl0() };
  const store = (muster: string) => altStore(lesen, da, muster);

  // Anschrift des Büros: nur Felder, die hier noch leer sind
  const S = new Map((da.has('settings') ? await lesen<{ key: string; value: string }>("select key, value from settings where key = 'office_name' or key like 'co\\_%'") : []).map((x) => [x.key, textVon(x.value)]));
  const b = (await c.query('select * from o_buero where id = $1', [BUERO_ID])).rows[0] as Record<string, unknown> | undefined;
  const werte: Werte = {};
  for (const [alt, neu] of BUERO_FELDER) if (S.get(alt) && leer(b?.[neu])) werte[neu] = S.get(alt)!;

  // Logo (dort auch JPG – als PNG wie beim Hochladen) und Briefbogen, nur wenn hier noch keins da ist
  const logoAlt = !b?.logo && da.has('buero_logo') ? (await lesen<{ daten: Buffer }>('select daten from buero_logo where id = 1'))[0]?.daten : undefined;
  if (logoAlt?.length) {
    const png = istPng(logoAlt) ? logoAlt : Buffer.from(((await (await dienst('/bild/png', { inhalt: logoAlt.toString('base64'), breite: 1200 })).json()) as { png: string }).png, 'base64');
    werte.logo = new Date().toISOString();
    danach.push(() => buerodateiSpeichern(db, 'logo', png));
  }
  const bogenAlt = !b?.briefbogen ? (await store('briefbogen'))[0]?.data : undefined;
  if (bogenAlt) {
    const pdf = Buffer.from(bogenAlt, 'base64');
    werte.briefbogen = new Date().toISOString();
    danach.push(() => buerodateiSpeichern(db, 'briefbogen', pdf));
  }
  if (Object.keys(werte).length) { liste.push({ ...kopf(), objekt: 'buero', art: 'aendern', objektId: BUERO_ID, werte }); je.buero!.geaendert++; } else je.buero!.unveraendert++;

  // Stempel des Büros: nur die, deren Name es hier noch nicht gibt
  const ich = String((await c.query('select bp_ich() as ich')).rows[0]?.ich ?? '');
  const stempelDa = new Set((await c.query('select name from o_stempel where not geloescht')).rows.map((r) => String(r.name)));
  for (const x of await store('stempel:%')) {
    const name = STEMPEL_NAMEN[x.key.slice(8)] ?? x.key.slice(8), png = Buffer.from(x.data, 'base64');
    if (!istPng(png) || stempelDa.has(name)) { je.stempel!.behalten++; continue; }
    const bild = randomUUID();
    liste.push({ ...kopf(), objekt: 'stempel', art: 'anlegen', objektId: randomUUID(), werte: { name, bild, verhaeltnis: Math.round(png.readUInt32BE(16) / png.readUInt32BE(20) * 1000) / 1000 } });
    danach.push(async () => { await db.query('insert into kern_bild (id, von, bild) values ($1, $2, $3)', [bild, ich, png]); });
    je.stempel!.neu++;
  }

  // je Person: E-Mail-Signatur (Funktion, Telefon, Signatur als Text und HTML, Angaben für den Bauantrag) und gespeicherte Unterschrift
  const neu = new Map((await c.query('select * from o_benutzer where not geloescht')).rows.map((r) => [String(r.id), r as Record<string, unknown>]));
  // gespeicherte Unterschriften darf keine Person lesen (Rechte in der Datenbank) – wer schon eine hat, liest die Übernahme wie das Ablegen
  // über die Verbindung des Bauportals (Fehler 10.12.2026: „permission denied for table kern_unterschrift“)
  const hatUnterschrift = new Set((await db.query('select benutzer_id from kern_unterschrift')).rows.map((r) => String((r as { benutzer_id: unknown }).benutzer_id)));
  let ohne = 0;
  for (const x of await store('konto:%')) {
    const id = wer(x.key.slice(6)); if (!id || !neu.has(id)) { ohne++; continue; }
    const p = jsonAus<Record<string, unknown>>(x.data, {}), n = neu.get(id)!, w: Werte = {};
    for (const f of SIGNATUR_FELDER) if (!leer(p[f]) && leer(n[f])) w[f] = textVon(p[f]);
    if (Object.keys(w).length) { liste.push({ ...kopf(), objekt: 'benutzer', art: 'aendern', objektId: id, werte: w }); je.benutzer!.geaendert++; } else je.benutzer!.unveraendert++;
  }
  let unterschriften = 0;
  for (const x of await store('signatur:%')) {
    const id = wer(x.key.slice(9)), png = Buffer.from(x.data, 'base64');
    if (!id || !neu.has(id) || hatUnterschrift.has(id) || !istPng(png)) continue;
    danach.push(async () => { await db.query('insert into kern_unterschrift (benutzer_id, bild) values ($1, $2) on conflict (benutzer_id) do nothing', [id, png]); });
    unterschriften++;
  }
  if (logoAlt?.length) hinweise.push('Logo wird übernommen.');
  if (bogenAlt) hinweise.push('Briefbogen wird übernommen – die Word-Vorlagen „Kopfbogen“ und „Geschäftsbrief“ entstehen daraus neu.');
  if (unterschriften) hinweise.push(`${unterschriften} gespeicherte Unterschrift${unterschriften > 1 ? 'en werden' : ' wird'} übernommen.`);
  if (ohne) hinweise.push(`${ohne} Konten des alten Bauportals gibt es hier nicht (z. B. „admin“) – ihre Signaturen bleiben weg.`);
  return { je, hinweise, liste, danach: danach.length ? async () => { for (const f of danach) await f(); } : undefined };
} });
