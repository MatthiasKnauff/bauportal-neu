// Benachrichtigungen Teil 2 (05.12.2026): Mail und Meldung auch bei geschlossenem Portal. Alle 15 Minuten rechnet der Server für jede
// Person „Alles offen“ – mit derselben Rechnung wie der Browser (module/post/quellen.ts) und mit ihren Rechten (alsBenutzer). Neue Punkte
// der Arten auf „Mail“ kommen gebündelt als eine Mail in den Postausgang (verschickt wie alles über die zentrale Versandstelle, die
// zugleich die Windows-Meldung schickt); Arten auf „Meldung“ als Windows-Meldung (Web-Push, wenn im Büro an). Was schon da war, als die
// Person zum ersten Mal gerechnet wurde, gilt als bekannt – es kommt keine Flut. Alle Arten rechnen Browser und Server gleich.
// Der Testserver legt die Mails nur an (die Versandstelle schickt dort nichts) und schickt keine Meldungen.
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { heuteIso } from '../kern/datum';
import { benennen } from '../kern/druck';
import type { Werte } from '../kern/modell';
import { alsBenutzer, SYSTEM, tabelle, type Absender, type Db, type Verbindung } from './db';
import { werteAus } from './druck';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { Ablehnung, regelAnmelden, vorgangAusfuehren } from './protokoll';
import { planLaden } from './bauzeitenplan';
import { ausPlaenen, budgetAus, nachreichenAus, offenFuer, planversandAus, regelnVon, stufeVon, kontextVon, type OffenDaten } from '../module/post/quellen';
import { punktWie } from '../module/post/zutun';
import { teilen } from '../module/post/todo';
import { OFFEN_WORT, type OffenPunkt } from '../module/post/offen';
import { HONORAR_EINSTELLUNG_ID } from '../module/honorar/beipackzettel';
import { pushAn, pushSenden } from './webpush';

type Z = { id: string; werte: Werte };
const OBJEKTE = ['zutun_regel', 'zutun_eigen', 'zutun_zusatz', 'zutun_zustand', 'post_einstellung', 'zutun_projekt', 'projektteam', 'benutzer', 'projekt', 'projekt_mitglied', 'tagesbericht', 'aufgabe', 'bericht_eintrag',
  'postvorgang', 'nachricht', 'rechnung', 'nachtrag', 'angebot', 'lv', 'akquise', 'akquise_einstellung', 'honorar_ueberschlag', 'personal_frist', 'personal_person', 'personal_einstellung', 'zeit_antrag', 'zeit_einstellung', 'honorar_auftrag', 'honorar_rechnung', 'eingang',
  'vordruck', 'wiki_eintrag', 'wiki_pruefung', 'version', 'kontakt', 'plan_projekt', 'planversand', 'bauvorlage'];
const RECHTE = ['rechnung:schreiben', 'nachtrag:schreiben', 'angebot:lesen', 'lv:lesen', 'akquise:lesen', 'honorar_ueberschlag:lesen', 'personal_frist:lesen', 'personal_person:lesen', 'honorar_auftrag:lesen',
  'honorar_rechnung:lesen', 'vordruck:schreiben', 'wiki_pruefung:schreiben', 'vorgang:lesen', 'planversand:lesen', 'bauvorlage:lesen', 'lv:lesen', 'kostenermittlung:lesen'];
const PLAN_ARTEN = ['terminruege', 'verzug', 'vergabe', 'firma', 'tagesbericht', 'termine', 'nachreichen'];

/** Alles, was eine Person sehen darf – einmal geladen, mit ihren Rechten */
/** Einträge mit den Rechten der Person (was sie nicht lesen darf, bleibt leer) */
async function lies(c: Verbindung, register: Modulregister, objekte: string[], l: Record<string, Z[]>): Promise<void> {
  for (const o of objekte) {
    const m = register.modell(o);
    if (!m) { l[o] = []; continue; }
    await c.query('savepoint lesen');
    try { l[o] = (await c.query(`select * from ${tabelle(o)} where not geloescht`)).rows.map((z) => ({ id: String(z.id), werte: werteAus(m, z) as Werte })); await c.query('release savepoint lesen'); }
    catch { await c.query('rollback to savepoint lesen'); l[o] = []; }   // darf es gar nicht lesen
  }
}
/** Für „Budget überschritten“ – nur geladen, wenn die Art für die Person hinausgehen kann (viele Positionen) */
const BUDGET = ['lv_position', 'angebot_preis', 'aufmass', 'kostenermittlung', 'kostenansatz'];

async function datenVon(db: Db, register: Modulregister, wer: Absender): Promise<{ d: OffenDaten; versionen: Z[]; l: Record<string, Z[]> }> {
  const geladen = await alsBenutzer(db, wer, async (c) => {
    const l: Record<string, Z[]> = {};
    await lies(c, register, OBJEKTE, l);
    const r: Record<string, boolean> = {};
    for (const x of RECHTE) { const [o, a] = x.split(':'); r[x] = (await c.query('select bp_darf($1, $2, null) as ja', [o, a])).rows[0]?.ja === true; }
    const ziel = Number((await c.query('select zahlungsziel from o_honorar_einstellung where id = $1', [HONORAR_EINSTELLUNG_ID]).catch(() => ({ rows: [] }))).rows[0]?.zahlungsziel) || 14;
    return { l, r, ziel };
  });
  const idx = new Map(Object.entries(geladen.l).map(([o, z]) => [o, new Map(z.map((x) => [x.id, x.werte]))]));
  const name = (o: string, id: string): string => { const w = idx.get(o)?.get(id), m = register.modell(o); return w && m ? benennen(m, w, name) : ''; };
  const d: OffenDaten = { lebende: (o) => geladen.l[o] ?? [], darf: (o, a) => geladen.r[`${o}:${a}`] === true, name, ich: wer.id, heute: heuteIso(), honorarZiel: geladen.ziel };
  return { d, l: geladen.l, versionen: (geladen.l.version ?? []).filter((v) => v.werte.bereich === 'bauzeitenplan' && v.werte.gueltig === true) };
}

/** „Alles offen“ dieser Person, wie der Browser es rechnet (Pläne und Budget nur auf Wunsch – beides ist nicht umsonst) */
export async function offenVon(db: Db, register: Modulregister, wer: Absender, o: { d?: OffenDaten; versionen?: Z[]; l?: Record<string, Z[]>; rg?: ReturnType<typeof regelnVon>; mitPlaenen?: boolean; mitBudget?: boolean } = {}): Promise<OffenPunkt[]> {
  const geladen = o.d && o.versionen && o.l ? { d: o.d, versionen: o.versionen, l: o.l } : await datenVon(db, register, wer);
  const { d, versionen, l } = geladen, rg = o.rg ?? regelnVon(d);
  const plaene = d.darf('vorgang', 'lesen') && (o.mitPlaenen ?? true)
    ? (await Promise.all(versionen.map(async (v) => { try { return { projekt: String(v.werte.projekt), plan: (await planLaden(db, register, wer, v.id)).plan }; } catch { return null; } }))).filter((x): x is NonNullable<typeof x> => !!x)
    : [];
  const planVon = new Map(plaene.map((x) => [x.projekt, x.plan]));
  const dazu = { ...ausPlaenen(plaene, d.heute), plaene: rg.planversand?.an && d.darf('planversand', 'lesen') ? planversandAus(d, null) : [],
    nachreichen: d.darf('bauvorlage', 'lesen') ? nachreichenAus(d, (pr) => planVon.get(pr), null) : [],
    // Budget: die vielen Positionen nur, wenn verlangt
    budget: (o.mitBudget ?? !!rg.budget?.an) && d.darf('lv', 'lesen') && d.darf('kostenermittlung', 'lesen')
      ? (await alsBenutzer(db, wer, async (c) => { await lies(c, register, BUDGET, l); return budgetAus(d, null); })) : [] };
  return offenFuer(d, dazu, { rg });
}

const zeile = (x: OffenPunkt, name: (o: string, id: string) => string) => `• ${OFFEN_WORT[x.herkunft ?? x.art]}${x.projekt ? ` · ${name('projekt', x.projekt)}` : ''}: ${x.titel}${x.faellig ? ` (${x.faellig.slice(8, 10)}.${x.faellig.slice(5, 7)}.)` : ''}`;

/** Ein Durchgang für alle. Gibt die Zahl der neuen Mails zurück. */
export async function offenMeldenLauf(db: Db, register: Modulregister, umgebung: string): Promise<number> {
  const leute = (await db.query("select id, name, email from o_benutzer where not geloescht and not coalesce(gesperrt, false)")).rows as { id: string; name: string; email: string | null }[];
  const push = umgebung !== 'test' && await pushAn(db);
  const befehle: Befehl[] = [];
  for (const p of leute) {
    try {
      const wer: Absender = { id: String(p.id), name: String(p.name ?? '') };
      const { d, versionen, l } = await datenVon(db, register, wer);
      const rg = regelnVon(d);
      const laut = Object.values(rg).filter((s) => [s.wie, ...s.zusatz.map((z) => z.wie)].some((w) => w === 'mail' || w === 'meldung'));
      const stufen = d.lebende('zutun_projekt').some((z) => z.werte.stufe === 'lauter');
      const wartet = (await db.query("select 1 from o_nachricht where quelle = $1 and stand = 'wartet' and not geloescht", [`offen|${p.id}`])).rowCount;
      if (!laut.length && !stufen && !wartet) continue;   // nichts, das hinausginge (und nichts in der Pipeline)
      const punkte = (await offenVon(db, register, wer, { d, versionen, l, rg, mitPlaenen: stufen || laut.some((s) => PLAN_ARTEN.includes(s.key)), mitBudget: !!rg.budget?.an && (rg.budget.wie === 'mail' || rg.budget.wie === 'meldung' || stufen) }))
        .filter((x) => x.ziel.objekt !== 'aufgabe' && x.art !== 'warte');   // eigene To-dos erinnern schon selbst (Fälligkeit)
      // Pipeline (05.12.2026): eine wartende Mail je Person im Postausgang; bei jedem Durchgang – auch gleich nach einer Änderung an den
      // Einstellungen – neu gerechnet: was nicht mehr auf „Mail“ steht oder erledigt ist, fällt heraus; ist nichts mehr übrig, wird sie gelöscht
      const da = new Map((await db.query('select key, nachricht from kern_offen_gemeldet where benutzer = $1', [wer.id])).rows.map((z) => [String(z.key), z.nachricht ? String(z.nachricht) : null]));
      const erstmals = !da.size;
      const neu = punkte.filter((x) => !da.has(x.key));
      if (neu.length) await db.query('insert into kern_offen_gemeldet (benutzer, key) select $1, unnest($2::text[]) on conflict do nothing', [wer.id, neu.map((x) => x.key)]);
      if (erstmals) { if (!neu.length) await db.query("insert into kern_offen_gemeldet (benutzer, key) values ($1, '-') on conflict do nothing", [wer.id]); continue; }   // was schon da war, gilt als bekannt
      const { vorschlaege } = teilen(punkte, d.lebende('aufgabe'));
      const uebernommen = new Set(punkte.filter((x) => !vorschlaege.some((y) => y.key === x.key)).map((x) => x.key));
      const kontext = kontextVon(d), wie = (x: OffenPunkt) => punktWie(x, rg, { stufe: stufeVon(d), uebernommen, kontext });
      const wartend = (await db.query("select id from o_nachricht where quelle = $1 and stand = 'wartet' and not geloescht limit 1", [`offen|${wer.id}`])).rows[0]?.id as string | undefined;
      const imPostausgang = new Set([...da].filter(([, n]) => n && n === wartend).map(([k]) => k));
      const mail = punkte.filter((x) => (imPostausgang.has(x.key) || neu.includes(x)) && wie(x) === 'mail');
      const meldung = neu.filter((x) => wie(x) === 'meldung');
      const an = String(p.email ?? '').trim().toLowerCase();
      const id = wartend ?? randomUUID();
      if (mail.length && an.includes('@')) {
        const werte = { an, betreff: mail.length === 1 ? `Bauportal: ${OFFEN_WORT[mail[0]!.herkunft ?? mail[0]!.art]} – ${mail[0]!.titel}`.slice(0, 200) : `Bauportal: ${mail.length} neu in „Alles offen“`,
          text: `Neu in „Alles offen“:\n\n${mail.map((x) => zeile(x, d.name)).join('\n')}\n\nIm Bauportal unter Post & Vorgänge → Alles offen.`,
          projekt: mail.every((x) => x.projekt && x.projekt === mail[0]!.projekt) ? mail[0]!.projekt : null };
        befehle.push({ id: randomUUID(), herkunft: 'erinnerung', objekt: 'nachricht', art: wartend ? 'aendern' : 'anlegen', objektId: id,
          werte: wartend ? werte : { ...werte, art: 'mitteilung', automatisch: true, stand: 'wartet', quelle: `offen|${wer.id}` } } as Befehl);
      } else if (wartend) befehle.push({ id: randomUUID(), herkunft: 'erinnerung', objekt: 'nachricht', art: 'loeschen', objektId: wartend } as Befehl);
      await db.query('update kern_offen_gemeldet set nachricht = case when key = any($3::text[]) then $2::uuid else null end where benutzer = $1 and (nachricht = $2::uuid or key = any($3::text[]))',
        [wer.id, id, mail.length && an.includes('@') ? mail.map((x) => x.key) : []]);
      if (push && meldung.length) await pushSenden(db, wer.id, meldung.length === 1 ? 'Bauportal' : `Bauportal – ${meldung.length} neu`, meldung.slice(0, 4).map((x) => zeile(x, d.name)).join('\n'));
    } catch (err) { console.error('Alles offen melden:', p.id, err); }
  }
  if (befehle.length) await vorgangAusfuehren(db, register, SYSTEM, befehle);
  return befehle.length;
}

export function offenMeldenStarten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nachBefehlen: () => void; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  // Ein Lauf nach dem anderen, nie zwei gleichzeitig: ein neuer reiht sich hinter den laufenden – wartet dort schon einer, gilt der
  // (er rechnet ja erst, wenn er dran ist, also mit dem neuesten Stand)
  let kette: Promise<number> = Promise.resolve(0), wartet: Promise<number> | null = null;
  const einreihen = (): Promise<number> => wartet ?? (wartet = kette = kette.catch(() => 0).then(async () => {
    wartet = null;
    const n = await offenMeldenLauf(e.db, e.register, e.umgebung);
    if (n) e.nachBefehlen();
    return n;
  }));
  const lauf = () => { einreihen().catch((err) => console.error('Alles offen melden:', err)); };
  // Ändern sich die Einstellungen (oder wird etwas erledigt), gleich danach die Pipeline nachziehen – nicht erst nach 15 Minuten
  let bald: ReturnType<typeof setTimeout> | undefined;
  const gleich = () => { clearTimeout(bald); bald = setTimeout(() => void lauf(), 3000); bald.unref(); };
  for (const o of ['zutun_regel', 'zutun_eigen', 'zutun_projekt', 'zutun_zustand', 'projektteam', 'projekt_mitglied', 'aufgabe', 'bericht_eintrag', 'postvorgang', 'rechnung', 'nachtrag'])
    regelAnmelden(o, 'offenmelden', { async nach() { gleich(); return []; } });
  // gleich jetzt rechnen (Administrator:innen; die Abläufe prüfen damit die Pipeline)
  app.post('/api/offen/melden', { preHandler: e.nurAngemeldet }, async (req) => {
    if (!req.benutzer?.admin) throw new Ablehnung('Nur für Administrator:innen');
    return { befehle: await einreihen() };
  });
  setInterval(() => void lauf(), 15 * 60000).unref();
  setTimeout(() => void lauf(), 60000).unref();
}
