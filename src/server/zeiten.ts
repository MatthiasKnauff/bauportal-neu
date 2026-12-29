// Zeiten auf dem Server: das eigene Arbeitszeitmodell (zeit_person liest sonst nur die Büroleitung – Soll und Urlaub anderer gehen
// niemanden etwas an), das Bundesland des Büros für die Feiertage und der „Puls“ (wie bisher): jede aktive Minute App, Ansicht, Projekt –
// gelesen nur von der Person selbst, für ihre Vorschläge; nach 60 Tagen gelöscht.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { ANTRAG_ARTEN, ZEIT_EINSTELLUNG_ID } from '../module/zeiten/beipackzettel';
import { ABW, NACHWEIS_KOPF, WIRKUNG, entscheider, kalenderVon, konto, nachweisZeilen, teamTage, personAus, sollMin, tage as tageVon, type Kalender, type Tag } from '../module/zeiten/rechnen';
import { SYSTEM, darf, type Absender, type Db } from './db';
import { Ablehnung, regelAnmelden, vorgangAusfuehren } from './protokoll';
import { zeitenSummen } from './honorar';
import { projektTitel } from '../kern/werttext';
import { heuteBerlin, minuteBerlin } from '../kern/datum';

interface Antrag { id: string; benutzer: string; von: string; bis: string; art: string; tage: string; notiz: string; vertretung: string; status: string; antwort: string; entschieden_von: string; entschieden: string; rueckzug: boolean; name: string }
const land = async (db: Db) => String((await db.query('select bundesland from "o_buero" where id = $1', [BUERO_ID])).rows[0]?.bundesland || 'NW');
/** Feiertage des Bundeslands und die arbeitsfreien Tage des Büros (Einstellungen Zeiten) */
const kalender = async (db: Db) => kalenderVon(await land(db), (await db.query('select freie_tage from "o_zeit_einstellung" where id = $1', [ZEIT_EINSTELLUNG_ID])).rows[0]?.freie_tage);
const personVon = async (db: Db, id: string) => personAus((await db.query('select * from "o_zeit_person" where benutzer = $1 and not geloescht limit 1', [id])).rows[0]);
/** Arbeitstage im Zeitraum (mit Soll, ohne Feiertage). */
const arbeitstage = (p: ReturnType<typeof personAus>, l: Kalender, von: string, bis: string) => tageVon(von, bis).filter((t) => sollMin(p, t, l) > 0);
const heute = () => minuteBerlin(new Date()).slice(0, 10);
/** Wer entscheidet: wer die Arbeitszeitmodelle pflegen darf (ab Werk die Büroleitung) – Rechte wie überall aus der Datenbank. */
/** Über den eigenen Antrag entscheidet jemand anderes: Selbst lässt er sich stellen, zurückziehen und – entschieden – nur noch um Rückzug bitten.
 *  Entscheidungen schreibt das Programm im Namen des Systems (/api/zeiten/antrag). */
export function zeitenRegelnAnmelden(): void {
  regelAnmelden('zeit_antrag', 'entscheidung', {
    async vor(c, b, vorher, werte) {
      if ((await c.query('select bp_ich() as ich')).rows[0].ich !== (vorher?.benutzer ?? werte?.benutzer)) return;
      const entschieden = ['genehmigt', 'abgelehnt'].includes(String(vorher?.status ?? ''));
      const geaendert = Object.keys(werte ?? {}).filter((k) => String(werte![k] ?? '') !== String(vorher?.[k] ?? ''));
      if ((entschieden && (b.art === 'loeschen' || geaendert.some((k) => k !== 'rueckzug'))) || (geaendert.includes('status') && !['offen', 'zurueckgezogen'].includes(String(werte!.status))))
        throw new Ablehnung('Über den eigenen Antrag entscheidet jemand anderes');
    },
  });
}

const entscheidet = (db: Db, wer: Absender) => darf(db, wer, 'zeit_person', 'schreiben');
/** Je Antragsteller:in, wer entscheidet (Vorgesetzte:r in der Personalakte, sonst alle mit dem Recht – nie über den eigenen Antrag). */
async function entscheiderFuer(db: Db): Promise<(antragsteller: string) => string[]> {
  const B = (await db.query(`select b.id, b.name, p.vorgesetzt::text as vorgesetzt from o_benutzer b
    left join o_personal_person p on p.benutzer::text = b.id::text and not p.geloescht where not b.geloescht and not coalesce(b.gesperrt, false)`)).rows as { id: string; name: string; vorgesetzt: string | null }[];
  const mitRecht: string[] = [];
  for (const b of B) if (await entscheidet(db, { id: b.id, name: b.name })) mitRecht.push(b.id);
  const vor = new Map(B.map((b) => [b.id, b.vorgesetzt]));
  return (id) => entscheider(id, vor.get(id) ?? null, mitRecht);
}

/** Standardvertretung einer Person (Personalakte) – ihr Name, bei jeder Abwesenheit vorgeschlagen (Entscheidung 07.12.2026). */
async function standardVertretung(db: Db, benutzer: string): Promise<string> {
  return String((await db.query(`select v.name from o_personal_person p join o_benutzer v on v.id::text = p.vertretung::text and not v.geloescht
    where p.benutzer::text = $1 and not p.geloescht limit 1`, [benutzer])).rows[0]?.name ?? '');
}

export function zeitenRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  app.get('/api/zeiten/ich', { preHandler: e.nurAngemeldet }, async (req) => {
    const p = (await e.db.query('select soll_woche, tage, arbeitszeit, urlaub, uebertrag, saldo_start, ab, aus from "o_zeit_person" where benutzer = $1 and not geloescht limit 1', [req.benutzer!.id])).rows[0] ?? null;
    return { person: p, land: await land(e.db), vertretung: await standardVertretung(e.db, req.benutzer!.id) };
  });
  // „Frei …“ (Wunsch 16.12.2026): was im ganzen Büro schon als freier Eintrag (ohne Projekt) geschrieben wurde – nur die Texte, ohne Personen,
  // die häufigsten zuerst; dazu die freien Kärtchen aller. Für die Vorschläge im kleinen Fenster.
  app.get('/api/zeiten/freitexte', { preHandler: e.nurAngemeldet }, async () => {
    const r = await e.db.query(`select text, count(*)::int as anzahl from (
        select trim(notiz) as text from "o_zeit_eintrag" where projekt is null and not geloescht and coalesce(trim(notiz), '') <> ''
        union all select trim(text) from "o_feld_eintrag" where feld = 'zeit_eintrag.frei' and not geloescht and aus is not true and coalesce(trim(text), '') <> '') t
      group by text order by count(*) desc, text limit 200`);
    return { texte: r.rows.map((x) => ({ text: String(x.text), anzahl: Number(x.anzahl) })) };
  });
  // Standardvertretung einer anderen Person (Abwesenheit eintragen im Kalender) – nur für wer Urlaub entscheidet
  app.get('/api/zeiten/vertretung', { preHandler: e.nurAngemeldet }, async (req) => {
    const benutzer = String((req.query as { benutzer?: string }).benutzer ?? '');
    if (benutzer !== req.benutzer!.id && !(await entscheidet(e.db, req.benutzer!))) throw new Ablehnung('Nur für die eigene Abwesenheit');
    return { vertretung: await standardVertretung(e.db, benutzer) };
  });
  app.post('/api/zeiten/puls', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { app?: string; ansicht?: string; projekt?: string };
    const ts = minuteBerlin(new Date());
    await e.db.query(`insert into kern_zeitpuls (benutzer, ts, app, ansicht, projekt) values ($1, $2, $3, $4, $5)
      on conflict (benutzer, ts) do update set app = excluded.app, ansicht = excluded.ansicht, projekt = excluded.projekt`,
    [req.benutzer!.id, ts, String(b.app ?? '').slice(0, 40), String(b.ansicht ?? '').slice(0, 40), /^[0-9a-f-]{36}$/.test(String(b.projekt ?? '')) ? String(b.projekt) : '']);
    if (ts.endsWith('03:00') || Math.random() < 0.002) await e.db.query('delete from kern_zeitpuls where ts < $1', [minuteBerlin(new Date(Date.now() - 60 * 864e5)).slice(0, 10)]);
    return { ok: true };
  });
  app.get('/api/zeiten/puls', { preHandler: e.nurAngemeldet }, async (req) => {
    const tag = String((req.query as { tag?: string }).tag ?? '');
    if (!/^\d{4}-\d\d-\d\d$/.test(tag)) return { pulse: [], jetzt: minuteBerlin(new Date()) };
    const r = await e.db.query('select ts, app, ansicht, projekt from kern_zeitpuls where benutzer = $1 and ts like $2 order by ts', [req.benutzer!.id, `${tag} %`]);
    return { pulse: r.rows.map((x: { ts: string; app: string; ansicht: string; projekt: string }) => ({ m: Number(x.ts.slice(11, 13)) * 60 + Number(x.ts.slice(14, 16)), app: x.app, ansicht: x.ansicht, projekt: x.projekt })), jetzt: minuteBerlin(new Date()) };
  });
  // Urlaubsanträge für die Entscheidenden: offene und kürzlich entschiedene, mit Resturlaub und wer sonst in der Zeit weg ist
  // Auswertung (wie bisher, nur wer die Arbeitszeitmodelle pflegt): Stunden je Projekt und Leistungsphase mit Kosten nach Stundensatz
  app.get('/api/zeiten/auswertung', { preHandler: e.nurAngemeldet }, async (req) => {
    if (!(await entscheidet(e.db, req.benutzer!))) throw new Ablehnung('Die Auswertung sieht, wer die Arbeitszeitmodelle pflegt');
    const namen = new Map((await e.db.query('select id, nummer, name from "o_projekt"')).rows.map((z) => [String(z.id), projektTitel(z)]));
    return { projekte: [...(await zeitenSummen(e.db, null))].map(([id, x]) => ({ id, name: namen.get(id) ?? 'Projekt', ...x })).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })) };
  });
  // Arbeitszeitnachweis eines Monats für alle (wie bisher, für Lohn/Steuerbüro) – ohne, wer aus der Zeiterfassung raus ist oder in Personal
  // „kein Personalstatus“ hat
  app.get('/api/zeiten/nachweis', { preHandler: e.nurAngemeldet }, async (req) => {
    if (!(await entscheidet(e.db, req.benutzer!))) throw new Ablehnung('Den Arbeitszeitnachweis sieht, wer die Arbeitszeitmodelle pflegt');
    const monat = String((req.query as { monat?: string }).monat ?? '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monat)) throw new Ablehnung('Monat fehlt');
    const l = await kalender(e.db), zeilen: (string | number)[][] = [NACHWEIS_KOPF];
    const B = (await e.db.query(`select b.id, b.name from "o_benutzer" b where not b.geloescht and not coalesce(b.kein_personal, false) order by b.name`)).rows as { id: string; name: string }[];
    for (const b of B) {
      const p = await personVon(e.db, b.id);
      if (p.aus) continue;
      const T = (await e.db.query('select tag, kommen, gehen, pause, abw, bestaetigt from "o_zeit_tag" where benutzer = $1 and not geloescht and tag like $2', [b.id, `${monat}-%`])).rows as Partial<Tag>[];
      zeilen.push(...nachweisZeilen(String(b.name ?? ''), p, l, monat, T));
    }
    return { zeilen };
  });
  // Abwesenheitskalender (wie bisher, „Mitarbeiter:in“): wer wann weg ist – den Grund, offene Anträge und das Urlaubskonto sehen, wer
  // Urlaub entscheidet, und die Person selbst; bei Kolleg:innen sonst nur „nicht da“. Ohne, wer aus ist oder keinen Personalstatus hat.
  app.get('/api/zeiten/team', { preHandler: e.nurAngemeldet }, async (req) => {
    const monat = String((req.query as { monat?: string }).monat ?? '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monat)) throw new Ablehnung('Monat fehlt');
    const ich = req.benutzer!.id, alles = await entscheidet(e.db, req.benutzer!), l = await kalender(e.db), personen: unknown[] = [];
    const B = (await e.db.query(`select b.id, b.name from "o_benutzer" b where not b.geloescht and not coalesce(b.kein_personal, false) order by b.id <> $1, lower(b.name)`, [ich])).rows as { id: string; name: string }[];
    for (const b of B) {
      const p = await personVon(e.db, b.id);
      if (p.aus) continue;
      const sieht = alles || b.id === ich;
      const T = (await e.db.query(`select tag, kommen, gehen, pause, abw, bestaetigt from "o_zeit_tag" where benutzer = $1 and not geloescht and ${sieht ? 'true' : `tag like $2 and abw <> ''`}`, sieht ? [b.id] : [b.id, `${monat}-%`])).rows as Tag[];
      const offen = sieht ? (await e.db.query(`select von, bis from "o_zeit_antrag" where benutzer = $1 and not geloescht and status = 'offen'`, [b.id])).rows as { von: string; bis: string }[] : [];
      const x: Record<string, unknown> = { id: b.id, name: b.name, abw: teamTage(p, l, monat, T, offen, sieht) };
      if (sieht) { const k = konto(p, l, T.map((t) => ({ ...t, pause: t.pause == null ? null : Number(t.pause) })), heute(), undefined, monat.slice(0, 4)); Object.assign(x, { soll_woche: p.soll_woche, urlaub: k.urlaubAnspruch, genommen: k.urlaubGenommen + k.urlaubGeplant, rest: k.urlaubRest, krank: alles ? k.krank : null }); }
      personen.push(x);
    }
    return { alles, personen };
  });
  app.get('/api/zeiten/antraege', { preHandler: e.nurAngemeldet }, async (req) => {
    if (!(await entscheidet(e.db, req.benutzer!))) throw new Ablehnung('Über Urlaubsanträge entscheidet die Büroleitung');
    const A = (await e.db.query(`select a.*, b.name from "o_zeit_antrag" a join "o_benutzer" b on b.id = a.benutzer where not a.geloescht
      and (a.status = 'offen' or a.rueckzug or a.bis >= $1) order by (a.status = 'offen' or a.rueckzug) desc, a.von`, [`${Number(heute().slice(0, 4)) - 1}${heute().slice(4)}`])).rows as Antrag[];   // dazu, was im letzten Jahr lag
    const l = await kalender(e.db), aus: unknown[] = [], wer = await entscheiderFuer(e.db);
    for (const a of A) {
      if (!wer(a.benutzer).includes(req.benutzer!.id)) continue;   // entscheidet jemand anderes (Vorgesetzte:r) oder der eigene Antrag
      const p = await personVon(e.db, a.benutzer);
      const T = (await e.db.query('select tag, kommen, gehen, pause, abw, bestaetigt from "o_zeit_tag" where benutzer = $1 and not geloescht', [a.benutzer])).rows as Partial<Tag>[];
      const k = konto(p, l, T.map((t) => ({ ...t, pause: t.pause == null ? null : Number(t.pause) })), heute(), undefined, a.von.slice(0, 4));   // Resturlaub des Jahres, um das es geht: Im Dezember kommen die Anträge fürs neue
      const beantragt = A.filter((x) => x.benutzer === a.benutzer && x.von.slice(0, 4) === a.von.slice(0, 4) && x.status === 'offen' && WIRKUNG[x.art] === 'urlaub').reduce((s, x) => s + Number(x.tage || 0), 0);
      aus.push({ ...a, tage: Number(a.tage || 0), rest: k.urlaubRest, jahr: a.von.slice(0, 4), beantragt,
        auchWeg: A.filter((x) => x.benutzer !== a.benutzer && ['offen', 'genehmigt'].includes(x.status) && x.von <= a.bis && x.bis >= a.von).map((x) => ({ name: x.name, von: x.von, bis: x.bis, status: x.status })) });
    }
    return { antraege: aus };
  });
  // Entscheiden (genehmigen, ablehnen mit Begründung, Zurückziehen zulassen oder nicht) – ein Vorgang: der Antrag und die Tage der Person
  app.post('/api/zeiten/antrag', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { id?: string; aktion?: string; antwort?: string };
    const wer = req.benutzer!;
    if (!(await entscheidet(e.db, wer))) throw new Ablehnung('Über Urlaubsanträge entscheidet die Büroleitung');
    const a = (await e.db.query('select a.*, b.name from "o_zeit_antrag" a join "o_benutzer" b on b.id = a.benutzer where a.id = $1 and not a.geloescht', [String(b.id ?? '')])).rows[0] as Antrag | undefined;
    if (!a) throw new Ablehnung('Den Antrag gibt es nicht (mehr)');
    if (!(await entscheiderFuer(e.db))(a.benutzer).includes(wer.id)) throw new Ablehnung(a.benutzer === wer.id ? 'Über den eigenen Antrag entscheidet jemand anderes' : 'Über diesen Antrag entscheidet die vorgesetzte Person');
    const antwort = String(b.antwort ?? '').trim().slice(0, 500), aktion = String(b.aktion ?? '');
    if ((aktion === 'ablehnen' || aktion === 'rueckzug_nein') && !antwort) throw new Ablehnung('Bitte eine Begründung angeben');
    if (['genehmigen', 'ablehnen'].includes(aktion) && a.status !== 'offen') throw new Ablehnung('Der Antrag ist nicht mehr offen');
    if (['rueckzug_ok', 'rueckzug_nein'].includes(aktion) && !a.rueckzug) throw new Ablehnung('Es gibt keinen Wunsch zum Zurückziehen');
    const p = await personVon(e.db, a.benutzer), l = await kalender(e.db);
    const T = new Map(((await e.db.query('select id, tag, abw from "o_zeit_tag" where benutzer = $1 and not geloescht and tag >= $2 and tag <= $3', [a.benutzer, a.von, a.bis])).rows as { id: string; tag: string; abw: string }[]).map((t) => [t.tag, t]));
    const bef = (objekt: string, art: Befehl['art'], objektId: string, werte: Record<string, unknown>): Befehl => ({ id: randomUUID(), objekt, art, objektId, werte: werte as Befehl['werte'] });
    const entschieden = { entschieden_von: wer.name, entschieden: minuteBerlin(new Date()) };
    const befehle: Befehl[] = [];
    if (aktion === 'genehmigen') {
      befehle.push(bef('zeit_antrag', 'aendern', a.id, { status: 'genehmigt', antwort, ...entschieden }));
      for (const t of arbeitstage(p, l, a.von, a.bis)) {   // Krank bleibt stehen (wie bisher)
        const z = T.get(t);
        if (z?.abw === 'krank') continue;
        befehle.push(z ? bef('zeit_tag', 'aendern', z.id, { abw: a.art }) : bef('zeit_tag', 'anlegen', randomUUID(), { benutzer: a.benutzer, tag: t, abw: a.art }));
      }
    } else if (aktion === 'ablehnen') befehle.push(bef('zeit_antrag', 'aendern', a.id, { status: 'abgelehnt', antwort, ...entschieden }));
    else if (aktion === 'rueckzug_ok') {
      befehle.push(bef('zeit_antrag', 'aendern', a.id, { status: 'zurueckgezogen', rueckzug: false, antwort, ...entschieden }));
      for (const z of T.values()) if (z.abw === a.art) befehle.push(bef('zeit_tag', 'aendern', z.id, { abw: '' }));
    } else if (aktion === 'rueckzug_nein') befehle.push(bef('zeit_antrag', 'aendern', a.id, { rueckzug: false, antwort, ...entschieden }));
    else throw new Ablehnung('Unbekannte Entscheidung');
    // Das Programm schreibt die Tage der Person (nur sie selbst darf das sonst) – im Protokoll steht, wer entschieden hat
    await vorgangAusfuehren(e.db, e.register, { ...SYSTEM, name: `${wer.name} (Urlaubsantrag)` }, befehle);
    e.nachBefehlen();
    return { ok: true };
  });

  // Abwesenheit zurücknehmen oder löschen (wie bisher, 17.11.2026): Klick auf eine Abwesenheit im Kalender „Mitarbeiter:innen“ –
  // Tage zurückgeben · ganzen Zeitraum · löschen (nur Fehleinträge), wen benachrichtigen, Grund. Ändern darf die Person selbst (ab heute)
  // und, wer Urlaub entscheidet (auch Vergangenes). Das Programm schreibt die Tage (wie beim Entscheiden), Rückgängig über /zurueck.
  type Lage = { benutzer: string; name: string; art: string; von: string; bis: string; tage: string[]; T: Map<string, { id: string; abw: string }>; antrag?: Antrag; offen: boolean; ab: string; alles: boolean };
  const lageVon = async (wer: Absender, benutzer: string, tag: string): Promise<Lage> => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tag)) throw new Ablehnung('Tag fehlt');
    const alles = await entscheidet(e.db, wer);
    if (benutzer !== wer.id && !alles) throw new Ablehnung('Abwesenheiten anderer ändert, wer Urlaub entscheidet');
    const b = (await e.db.query('select name from "o_benutzer" where id = $1 and not geloescht', [benutzer])).rows[0] as { name: string } | undefined;
    if (!b) throw new Ablehnung('Die Person gibt es nicht (mehr)');
    const p = await personVon(e.db, benutzer), l = await kalender(e.db);
    const T = new Map(((await e.db.query('select id, tag, abw from "o_zeit_tag" where benutzer = $1 and not geloescht', [benutzer])).rows as { id: string; tag: string; abw: string }[]).map((t) => [t.tag, t]));
    const A = (await e.db.query(`select a.*, b.name from "o_zeit_antrag" a join "o_benutzer" b on b.id = a.benutzer where a.benutzer = $1 and not a.geloescht and a.status in ('offen', 'genehmigt') and a.von <= $2 and a.bis >= $2`, [benutzer, tag])).rows as Antrag[];
    const art = T.get(tag)?.abw ?? '';
    const offenerAntrag = !art ? A.find((x) => x.status === 'offen') : undefined;
    if (!art && !offenerAntrag) throw new Ablehnung('An diesem Tag ist keine Abwesenheit eingetragen');
    let von = tag, bis = tag, tage: string[];
    if (offenerAntrag) { von = offenerAntrag.von; bis = offenerAntrag.bis; tage = arbeitstage(p, l, von, bis); }
    else {
      // der zusammenhängende Zeitraum mit derselben Art – Wochenenden und Feiertage dazwischen unterbrechen ihn nicht
      const schritt = (t: string, d: number) => { const x = new Date(`${t}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
      for (const d of [-1, 1]) for (let t = schritt(tag, d), n = 0; n < 120; t = schritt(t, d), n++) {
        if (T.get(t)?.abw === art) { if (d < 0) von = t; else bis = t; continue; }
        if (sollMin(p, t, l) > 0) break;
      }
      tage = tageVon(von, bis).filter((t) => T.get(t)?.abw === art);
    }
    const antrag = offenerAntrag ?? A.find((x) => x.status === 'genehmigt' && x.art === art);
    return { benutzer, name: b.name, art: offenerAntrag ? offenerAntrag.art : art, von, bis, tage, T, antrag, offen: !!offenerAntrag, ab: alles ? '' : heute(), alles };
  };
  const artText = (a: string) => ABW.find(([w]) => w === a)?.[1] ?? a;
  app.get('/api/zeiten/abwesenheit', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { benutzer?: string; tag?: string }, wer = req.benutzer!;
    const x = await lageVon(wer, String(q.benutzer || wer.id), String(q.tag ?? ''));
    // wen benachrichtigen – vorgeschlagen ist „der andere“: die Person, wenn jemand anderes ändert; sonst, wer den Antrag genehmigt hat
    const an: { id: string; name: string; rolle: string; vor: boolean }[] = [];
    if (x.benutzer !== wer.id) an.push({ id: x.benutzer, name: x.name, rolle: 'die Person', vor: true });
    else if (x.antrag?.entschieden_von) {
      const g = (await e.db.query('select id, name from "o_benutzer" where name = $1 and not geloescht and id <> $2 limit 1', [x.antrag.entschieden_von, wer.id])).rows[0] as { id: string; name: string } | undefined;
      if (g) an.push({ id: g.id, name: g.name, rolle: 'hat genehmigt', vor: true });
    }
    return { benutzer: x.benutzer, name: x.name, art: x.art, artText: artText(x.art), von: x.von, bis: x.bis, tage: x.tage, offen: x.offen, ab: x.ab, an,
      antrag: x.antrag ? { status: x.antrag.status, entschieden_von: x.antrag.entschieden_von } : null };
  });
  type Rueck = { objekt: 'zeit_tag' | 'zeit_antrag'; id: string; art: Befehl['art']; werte?: Record<string, unknown> };
  const RUECK = new Map<string, { wer: string; schritte: Rueck[]; bis: number }>();
  const gemerkt = (wer: Absender, schritte: Rueck[]): string => {
    for (const [k, v] of RUECK) if (v.bis < Date.now()) RUECK.delete(k);
    const id = randomUUID(); RUECK.set(id, { wer: wer.id, schritte, bis: Date.now() + 12 * 3600000 }); return id;
  };
  app.post('/api/zeiten/abwesenheit', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { benutzer?: string; tag?: string; aktion?: string; tage?: string[]; an?: string[]; grund?: string }, wer = req.benutzer!;
    const x = await lageVon(wer, String(b.benutzer || wer.id), String(b.tag ?? ''));
    const aktion = String(b.aktion ?? ''), grund = String(b.grund ?? '').trim().slice(0, 300);
    if (!['tage', 'ganz', 'loeschen'].includes(aktion) || (aktion === 'tage' && x.offen)) throw new Ablehnung('Unbekannte Aktion');
    const wahl = aktion === 'tage' ? x.tage.filter((t) => (b.tage ?? []).includes(t)) : x.tage;
    if (x.ab && wahl.some((t) => t < x.ab)) throw new Ablehnung('Vergangene Tage ändert, wer Urlaub entscheidet');
    if (aktion === 'tage' && !wahl.length) throw new Ablehnung('Bitte Tage wählen');
    const bef = (objekt: string, art: Befehl['art'], objektId: string, werte?: Record<string, unknown>): Befehl => ({ id: randomUUID(), objekt, art, objektId, ...(werte ? { werte: werte as Befehl['werte'] } : {}) });
    const befehle: Befehl[] = [], rueck: Rueck[] = [];
    for (const t of wahl) { const z = x.T.get(t); if (z && z.abw) { befehle.push(bef('zeit_tag', 'aendern', z.id, { abw: '' })); rueck.push({ objekt: 'zeit_tag', id: z.id, art: 'aendern', werte: { abw: z.abw } }); } }
    const a = x.antrag, halb = x.art === 'urlaub_halb' ? 0.5 : 1, n = String(wahl.length * halb).replace('.', ',');
    let text: string;
    if (aktion === 'loeschen') {
      if (a) { befehle.push(bef('zeit_antrag', 'loeschen', a.id)); rueck.push({ objekt: 'zeit_antrag', id: a.id, art: 'wiederherstellen' }); }
      text = `${artText(x.art)} gelöscht`;
    } else if (aktion === 'ganz' || (a && wahl.length === x.tage.length)) {
      if (a) { befehle.push(bef('zeit_antrag', 'aendern', a.id, { status: 'zurueckgezogen' })); rueck.push({ objekt: 'zeit_antrag', id: a.id, art: 'aendern', werte: { status: a.status } }); }
      text = `${artText(x.art)} zurückgenommen`;
    } else {
      if (a) { const notiz = `${a.notiz ? `${a.notiz}\n` : ''}teilweise zurückgenommen: ${n} T`; befehle.push(bef('zeit_antrag', 'aendern', a.id, { notiz })); rueck.push({ objekt: 'zeit_antrag', id: a.id, art: 'aendern', werte: { notiz: a.notiz ?? '' } }); }
      text = `${n} Tag${n === '1' ? '' : 'e'} ${artText(x.art)} zurückgegeben`;
    }
    // benachrichtigen über die eine Versandstelle (Postausgang, gebündelt) – nur die Vorgeschlagenen bzw. Gewählten mit Mailadresse
    const ids = (b.an ?? []).filter((i) => typeof i === 'string');
    if (ids.length) for (const z of (await e.db.query('select email from "o_benutzer" where id = any($1::uuid[]) and not geloescht', [ids])).rows as { email: string }[]) {
      if (!String(z.email ?? '').includes('@')) continue;
      befehle.push(bef('nachricht', 'anlegen', randomUUID(), { an: z.email, betreff: `${text}: ${x.name}`, art: 'mitteilung', automatisch: true, stand: 'wartet', quelle: `abwesenheit|${x.benutzer}`,
        text: `${text} – ${x.name}, ${x.von === x.bis ? x.von : `${x.von} bis ${x.bis}`} (von ${wer.name}).${grund ? `\nGrund: ${grund}` : ''}` }));
    }
    await vorgangAusfuehren(e.db, e.register, { ...SYSTEM, name: `${wer.name} (Abwesenheit${grund ? `: ${grund}` : ''})` }, befehle);
    e.nachBefehlen();
    return { text, rueck: gemerkt(wer, rueck) };
  });
  // Eintragen aus dem Kalender (wie bisher in Personal: in der Zeile einer Person von Tag zu Tag ziehen): für sich selbst wird beantragt,
  // was beantragt werden muss (Urlaub, Frei, Fortbildung …), Krank gleich eingetragen; wer Urlaub entscheidet, trägt für andere direkt ein.
  app.post('/api/zeiten/abwesenheit/eintragen', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { benutzer?: string; von?: string; bis?: string; art?: string; notiz?: string; vertretung?: string }, wer = req.benutzer!;
    const benutzer = String(b.benutzer || wer.id), von = String(b.von ?? ''), bis = String(b.bis ?? '') || von, art = String(b.art ?? ''), notiz = String(b.notiz ?? '').trim().slice(0, 300);
    const vertretung = String(b.vertretung ?? '').trim().slice(0, 120);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(von) || !/^\d{4}-\d{2}-\d{2}$/.test(bis) || bis < von) throw new Ablehnung('Zeitraum fehlt');
    if (!ABW.some(([w]) => w === art)) throw new Ablehnung('Art fehlt');
    const alles = await entscheidet(e.db, wer);
    if (benutzer !== wer.id && !alles) throw new Ablehnung('Abwesenheiten anderer trägt ein, wer Urlaub entscheidet');
    const p = await personVon(e.db, benutzer), l = await kalender(e.db), tage = arbeitstage(p, l, von, bis);
    if (!tage.length) throw new Ablehnung('Im Zeitraum gibt es keinen Arbeitstag');
    const bef = (objekt: string, a: Befehl['art'], objektId: string, werte: Record<string, unknown>): Befehl => ({ id: randomUUID(), objekt, art: a, objektId, werte: werte as Befehl['werte'] });
    const pflicht = (await e.db.query('select antrag_pflicht from "o_zeit_einstellung" where not geloescht limit 1')).rows[0]?.antrag_pflicht !== false;
    if (benutzer === wer.id && !alles && pflicht && ANTRAG_ARTEN.includes(art)) {
      if ((await e.db.query(`select 1 from "o_zeit_antrag" where benutzer = $1 and not geloescht and status in ('offen', 'genehmigt') and von <= $3 and bis >= $2`, [benutzer, von, bis])).rowCount) throw new Ablehnung('Für diesen Zeitraum gibt es schon einen Antrag');
      const id = randomUUID();
      await vorgangAusfuehren(e.db, e.register, wer, [bef('zeit_antrag', 'anlegen', id, { benutzer, von, bis, art, tage: tage.length * (art === 'urlaub_halb' ? 0.5 : 1), notiz, vertretung, status: 'offen', beantragt: heuteBerlin() })]);
      e.nachBefehlen();
      return { beantragt: true, tage: tage.length, rueck: gemerkt(wer, [{ objekt: 'zeit_antrag', id, art: 'loeschen' }]) };
    }
    const T = new Map(((await e.db.query('select id, tag, abw, vertretung from "o_zeit_tag" where benutzer = $1 and not geloescht and tag >= $2 and tag <= $3', [benutzer, von, bis])).rows as { id: string; tag: string; abw: string; vertretung: string | null }[]).map((t) => [t.tag, t]));
    const befehle: Befehl[] = [], rueck: Rueck[] = [];
    for (const t of tage) {
      const z = T.get(t);
      if (z) { befehle.push(bef('zeit_tag', 'aendern', z.id, { abw: art, vertretung })); rueck.push({ objekt: 'zeit_tag', id: z.id, art: 'aendern', werte: { abw: z.abw ?? '', vertretung: z.vertretung ?? '' } }); }
      else { const id = randomUUID(); befehle.push(bef('zeit_tag', 'anlegen', id, { benutzer, tag: t, abw: art, vertretung, ...(notiz ? { notiz } : {}) })); rueck.push({ objekt: 'zeit_tag', id, art: 'loeschen' }); }
    }
    await vorgangAusfuehren(e.db, e.register, { ...SYSTEM, name: `${wer.name} (Abwesenheit)` }, befehle);
    e.nachBefehlen();
    return { beantragt: false, tage: tage.length, rueck: gemerkt(wer, rueck) };
  });
  // Rückgängig: was der Schritt geändert hat, merkt sich der Server – das Gerät nennt nur, welcher es war. Einmal, von derselben Person.
  app.post('/api/zeiten/abwesenheit/zurueck', { preHandler: e.nurAngemeldet }, async (req) => {
    const wer = req.benutzer!, id = String((req.body as { rueck?: unknown } | null)?.rueck ?? ''), r = RUECK.get(id);
    if (!r || r.wer !== wer.id) throw new Ablehnung('Das lässt sich nicht mehr zurücknehmen');
    RUECK.delete(id);
    const befehle = r.schritte.map((s): Befehl => ({ id: randomUUID(), objekt: s.objekt, art: s.art, objektId: s.id, ...(s.werte ? { werte: s.werte as Befehl['werte'] } : {}) }));
    await vorgangAusfuehren(e.db, e.register, { ...SYSTEM, name: `${wer.name} (Abwesenheit rückgängig)` }, befehle);
    e.nachBefehlen();
    return { ok: true };
  });
}
