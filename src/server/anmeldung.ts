// Anmeldung: Kennwörter und Sitzungen. Die Benutzer selbst sind Objekte wie alle anderen
// (Modul Verwaltung) und ändern sich nur über Befehle; Kennwörter stehen nie im Protokoll.
import { createHash, pbkdf2, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Eingabefehler } from '../kern/modell';
import type { Modulregister } from '../kern/modul';
import { ADMIN_ROLLE, type Rechte } from '../kern/rechte';
import { SYSTEM, alsBenutzer, type Absender, type Db } from './db';
import { befehlAusfuehren } from './protokoll';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';

const scryptP = promisify(scrypt) as (pw: string, salz: Buffer, laenge: number, o?: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;
const pbkdf2P = promisify(pbkdf2);

export interface Benutzer { id: string; name: string; anmeldename: string; rolle: string; admin: boolean; vorlaeufig?: boolean /* Startkennwort: erst ein eigenes vergeben */;
  /** Ansicht als … (Admin, 14.12.2026): wer wirklich angemeldet ist und als wen sie gerade sieht – solange nur ansehen */ als?: { echt: string; echtName: string; titel: string }; rolleAls?: string }   // rolle: Kennung des Objekts „rolle“

export async function hash(kennwort: string): Promise<string> {
  const salz = randomBytes(16);
  return `scrypt$${salz.toString('base64')}$${(await scryptP(kennwort, salz, 64)).toString('base64')}`;
}
export async function passt(kennwort: string, gespeichert: string): Promise<boolean> {
  if (gespeichert.startsWith(ALT)) return passtAlt(kennwort, gespeichert.slice(ALT.length));
  const [, s, h] = gespeichert.split('$');
  if (!s || !h) return false;
  const soll = Buffer.from(h, 'base64');
  return timingSafeEqual(soll, await scryptP(kennwort, Buffer.from(s, 'base64'), soll.length));
}

// Aus dem bisherigen Bauportal übernommen (Entscheidung 26.11.2026): dessen Prüfwert (werkzeug, „scrypt:N:r:p$salz$hex“ oder
// „pbkdf2:sha256:n$salz$hex“) gilt bis zur ersten Anmeldung hier; dann steht das Kennwort im eigenen Format.
const ALT = 'werkzeug$';
const ALT_FORM = /^(scrypt:\d+:\d+:\d+|pbkdf2:sha(?:256|512):\d+)\$[^$]+\$[0-9a-f]{32,256}$/;
async function passtAlt(kennwort: string, w: string): Promise<boolean> {
  const [art, salz, hex] = w.split('$') as [string, string, string];
  const soll = Buffer.from(hex, 'hex'), t = art.split(':');
  const ist = t[0] === 'scrypt'
    ? await scryptP(kennwort, Buffer.from(salz, 'utf8'), soll.length, { N: Number(t[1]), r: Number(t[2]), p: Number(t[3]), maxmem: 132 * Number(t[1]) * Number(t[2]) * Number(t[3]) })
    : await pbkdf2P(kennwort, Buffer.from(salz, 'utf8'), Number(t[2]), soll.length, t[1]!);
  return ist.length === soll.length && timingSafeEqual(soll, ist);
}
/** Prüfwert aus dem bisherigen Bauportal übernehmen (nur wenn es hier noch kein Kennwort gibt). */
export async function pruefwertUebernehmen(db: Db, benutzerId: string, pruefwert: string): Promise<boolean> {
  if (!ALT_FORM.test(pruefwert)) return false;
  const r = await db.query('insert into kern_kennwort (benutzer_id, kennwort) values ($1,$2) on conflict (benutzer_id) do nothing', [benutzerId, ALT + pruefwert]);
  return r.rowCount === 1;
}
export const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex');
const AKTIV = 'not b.gesperrt and not b.geloescht';

export async function eingerichtet(db: Db): Promise<boolean> {
  return (await db.query('select 1 from o_benutzer limit 1')).rowCount! > 0;
}

function pruefeKennwort(kennwort: unknown): string {
  const k = String(kennwort ?? '');
  if (k.length < 10) throw new Eingabefehler({ kennwort: 'Das Kennwort braucht mindestens 10 Zeichen' });
  return k;
}

export async function kennwortSetzen(db: Db, benutzerId: string, kennwort: unknown, vorlaeufig = false): Promise<void> {
  const k = pruefeKennwort(kennwort);
  await db.query(
    'insert into kern_kennwort (benutzer_id, kennwort, vorlaeufig) values ($1,$2,$3) on conflict (benutzer_id) do update set kennwort = excluded.kennwort, vorlaeufig = excluded.vorlaeufig, geaendert = now()',
    [benutzerId, await hash(k), vorlaeufig],
  );
}
/** Startkennwort (wie bisher): zufällig, gut abzuschreiben, nur einmal angezeigt – beim ersten Anmelden muss ein eigenes her. */
export async function startkennwort(db: Db, benutzerId: string): Promise<string> {
  const zeichen = 'abcdefghjkmnpqrstuvwxyz23456789', b = randomBytes(12);
  const k = Array.from(b, (x) => zeichen[x % zeichen.length]).join('').replace(/(.{4})(?!$)/g, '$1-');
  await kennwortSetzen(db, benutzerId, k, true);
  await andereSitzungenBeenden(db, benutzerId);
  return k;
}

export async function kennwortStimmt(db: Db, benutzerId: string, kennwort: unknown): Promise<boolean> {
  const r = await db.query('select kennwort from kern_kennwort where benutzer_id = $1', [benutzerId]);
  return !!r.rows[0] && passt(String(kennwort ?? ''), r.rows[0].kennwort);
}

export interface Einrichtung { name?: unknown; anmeldename?: unknown; kennwort?: unknown; bueroname?: unknown; bundesland?: unknown; musterprojekt?: unknown }

/**
 * Einrichtungsassistent: legt das Administrator-Konto, die Bürodaten und auf Wunsch ein Musterprojekt an –
 * nur möglich, solange es noch keinen Benutzer gibt.
 */
export async function ersteinrichtung(db: Db, register: Modulregister, e: Einrichtung): Promise<Benutzer> {
  const kennwort = pruefeKennwort(e.kennwort);
  const c = await db.connect();
  try {
    await c.query('select pg_advisory_lock(727003)');
    if (await eingerichtet(db)) throw new Eingabefehler({}, 'Das Bauportal ist schon eingerichtet');
    const id = randomUUID();
    const p = await befehlAusfuehren(db, register, SYSTEM, {
      id: randomUUID(), objekt: 'benutzer', art: 'anlegen', objektId: id,       werte: { name: e.name, anmeldename: e.anmeldename, rolle: ADMIN_ROLLE },
    });
    await kennwortSetzen(db, id, kennwort);
    const ich = { id, name: String(p.werte!.name), system: true };
    const buero: Record<string, unknown> = {};
    if (String(e.bueroname ?? '').trim()) buero.name = e.bueroname;
    if (String(e.bundesland ?? '').trim()) buero.bundesland = e.bundesland;
    // Vorgabe für ein neues Büro: ohne Projektnummern (08.12.2026) – BUERO_PROJEKTNUMMER=1 schaltet sie gleich ein (Deploy-Automatik, Tests)
    if (process.env.BUERO_PROJEKTNUMMER === '1') buero.projektnummer = true;
    if (Object.keys(buero).length) {
      await befehlAusfuehren(db, register, ich, { id: randomUUID(), objekt: 'buero', art: 'aendern', objektId: BUERO_ID, werte: buero });
    }
    if (e.musterprojekt === true) await musterprojektAnlegen(db, register, ich);
    return { id, name: ich.name, anmeldename: String(p.werte!.anmeldename), rolle: ADMIN_ROLLE, admin: true };
  } finally {
    await c.query('select pg_advisory_unlock(727003)');
    c.release();
  }
}

/** Musterprojekt zum Ausprobieren (Bauherrschaft, Projekt, zwei Firmen, Bauamt) – bei der Ersteinrichtung bzw. für ein neues Büro aus der
 *  Deploy-Automatik (BUERO_MUSTERPROJEKT). Lässt sich jederzeit löschen. */
export async function musterprojektAnlegen(db: Db, register: Modulregister, ich: Absender): Promise<void> {
  const anlegen = (objekt: string, werte: Record<string, unknown>, objektId = randomUUID()) =>
    befehlAusfuehren(db, register, ich, { id: randomUUID(), objekt, art: 'anlegen', objektId, werte });
  const bauherr = randomUUID();
  await anlegen('kontakt', { name: 'Familie Muster', art: 'bauherr', strasse: 'Musterweg 1', plz: '45127', ort: 'Essen' }, bauherr);
  await anlegen('projekt', { name: 'Musterprojekt Wohnhaus', nummer: 'M-001', bauherrschaft: bauherr, strasse: 'Musterweg 1', plz: '45127', ort: 'Essen',
    notiz: 'Ein Projekt zum Ausprobieren. Es lässt sich jederzeit löschen.' });
  await anlegen('kontakt', { name: 'Muster Rohbau GmbH', art: 'firma', gewerk: 'Rohbau', ort: 'Essen', telefon: '0201 000001', email: 'info@muster-rohbau.example' });
  await anlegen('kontakt', { name: 'Dachdeckerei Beispiel', art: 'firma', gewerk: 'Dachdecker', ort: 'Bochum', telefon: '0234 000002' });
  await anlegen('kontakt', { name: 'Bauamt Musterstadt', art: 'behoerde', ort: 'Essen', telefon: '0201 000003' });
}

export async function sitzungAnlegen(db: Db, benutzerId: string, wo: { geraet?: string; adresse?: string } = {}): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.query('insert into kern_sitzung (token_hash, benutzer_id, geraet, adresse) values ($1,$2,$3,$4)', [tokenHash(token), benutzerId, geraetName(wo.geraet ?? ''), (wo.adresse ?? '').slice(0, 60)]);
  return token;
}

/**
 * Notfallzugang über Umgebungsvariablen (NOTFALL_ANMELDENAME, NOTFALL_KENNWORT) – für vergessene Zugangsdaten, gesetzt von der
 * Deploy-Automatik („Zugang setzen“) nur für einen Neustart. Mit Anmeldenamen: dieses Konto bekommt das Kennwort, wird entsperrt und
 * Administrator:in – fehlt es, wird es angelegt. Ohne Anmeldenamen: die einzige Administrator:in. Gibt die Meldung fürs Protokoll zurück.
 */
export async function notfallzugang(db: Db, register: Modulregister, anmeldename: string | undefined, kennwort: string | undefined, vorlaeufig = false): Promise<string | null> {
  if (!kennwort) return null;
  const k = pruefeKennwort(kennwort);
  const name = String(anmeldename ?? '').trim().toLowerCase();
  const r = name
    ? await db.query('select id, rolle, gesperrt from o_benutzer where anmeldename = $1 and not geloescht', [name])
    : await db.query(`select id, rolle, gesperrt from o_benutzer where rolle = '${ADMIN_ROLLE}' and not geloescht`);
  if (!name && r.rows.length > 1) return 'Notfallzugang: mehrere Administrator-Konten – NOTFALL_ANMELDENAME angeben';
  let id = r.rows[0]?.id as string | undefined;
  if (!id) {
    if (!name) return 'Notfallzugang: kein Konto gefunden – NOTFALL_ANMELDENAME angeben, dann wird es angelegt';
    id = randomUUID();
    await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'benutzer', art: 'anlegen', objektId: id,       werte: { name, anmeldename: name, rolle: ADMIN_ROLLE } });
  } else {
    const aenderung: Record<string, unknown> = {};
    if (r.rows[0].rolle !== ADMIN_ROLLE) aenderung.rolle = ADMIN_ROLLE;
    if (r.rows[0].gesperrt) aenderung.gesperrt = false;
    if (Object.keys(aenderung).length) await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'benutzer', art: 'aendern', objektId: id, werte: aenderung });
  }
  await kennwortSetzen(db, id, k, vorlaeufig);   // vorläufig: Startkennwort eines neuen Büros – beim ersten Anmelden ein eigenes
  return `Notfallzugang: Kennwort für ${name || 'die Administrator:in'} gesetzt – NOTFALL_KENNWORT jetzt wieder aus dem Stack entfernen`;
}

/** Anmeldename und Kennwort prüfen – die Sitzung legt der Aufrufer an (außerhalb des Büronetzes erst nach der Bestätigung am Handy). */
export async function anmelden(db: Db, anmeldename: unknown, kennwort: unknown): Promise<Benutzer | null> {
  const r = await db.query(
    `select b.id, b.name, b.anmeldename, b.rolle, (b.rolle = '${ADMIN_ROLLE}') as admin, k.kennwort from o_benutzer b left join kern_kennwort k on k.benutzer_id = b.id
     where b.anmeldename = $1 and ${AKTIV}`, [String(anmeldename ?? '').trim().toLowerCase()]);
  const z = r.rows[0];
  // Auch ohne Treffer rechnen, damit die Antwortzeit nichts über vorhandene Namen verrät.
  const ok = await passt(String(kennwort ?? ''), z?.kennwort ?? 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + 'A'.repeat(86) + '==');
  if (!z?.kennwort || !ok) return null;
  if (String(z.kennwort).startsWith(ALT)) await db.query('update kern_kennwort set kennwort = $2, geaendert = now() where benutzer_id = $1', [z.id, await hash(String(kennwort))]);   // ab jetzt im eigenen Format
  return { id: z.id, name: z.name, anmeldename: z.anmeldename, rolle: z.rolle, admin: z.admin };
}

export const SITZUNG_TAGE = 30;

export async function sitzungBenutzer(db: Db, token: string | undefined): Promise<Benutzer | null> {
  if (!token) return null;
  const r = await db.query(
    `update kern_sitzung s set zuletzt = now() from o_benutzer b
     where s.token_hash = $1 and b.id = s.benutzer_id and ${AKTIV} and s.zuletzt > now() - make_interval(days => $2)
     returning b.id, b.name, b.anmeldename, b.rolle, (b.rolle = '${ADMIN_ROLLE}') as admin,
       coalesce((select k.vorlaeufig from kern_kennwort k where k.benutzer_id = b.id), false) as vorlaeufig, s.als_benutzer, s.als_rolle`,
    [tokenHash(token), SITZUNG_TAGE],
  );
  // „Ansicht als“ steht an der Sitzung – in derselben Abfrage gelesen, ohne eine weitere je Anfrage (Lasttest 14.12.2026)
  const z = r.rows[0] as (Benutzer & { als_benutzer: string | null; als_rolle: string | null }) | undefined;
  if (!z) return null;
  const { als_benutzer, als_rolle, ...b } = z;
  return b.admin && (als_benutzer || als_rolle) ? ansichtAls(db, b, als_benutzer, als_rolle) : b;
}
/** Ansicht als … (Admin, nur ansehen, 14.12.2026): ist an der Sitzung eine Person oder Rolle gesetzt, gilt die Anfrage für sie. */
async function ansichtAls(db: Db, b: Benutzer, alsBenutzer: string | null, alsRolle: string | null): Promise<Benutzer> {
  if (alsBenutzer) {
    const p = (await db.query(`select b.id, b.name, b.anmeldename, b.rolle, (b.rolle = '${ADMIN_ROLLE}') as admin from o_benutzer b where b.id = $1 and ${AKTIV}`, [alsBenutzer])).rows[0] as Benutzer | undefined;
    if (p) return { ...p, als: { echt: b.id, echtName: b.name, titel: p.name } };
  }
  if (alsRolle) {
    const t = String((await db.query('select titel from o_rolle where id = $1 and not geloescht', [alsRolle])).rows[0]?.titel ?? '');
    if (t) return { ...b, rolle: alsRolle, admin: alsRolle === ADMIN_ROLLE, rolleAls: alsRolle, als: { echt: b.id, echtName: b.name, titel: `Rolle ${t}` } };
  }
  return b;
}

/** Person hinter dem Schlüssel eines verbundenen PDF-Editors (server/pdfeditor.ts) – wie eine Sitzung, 30 Tage seit der letzten Nutzung */
export async function editorBenutzer(db: Db, token: string | undefined): Promise<Benutzer | null> {
  if (!token) return null;
  const r = await db.query(
    `update kern_pdfeditor s set zuletzt = now() from o_benutzer b
     where s.token_hash = $1 and b.id = s.benutzer_id and ${AKTIV} and s.zuletzt > now() - make_interval(days => $2)
     returning b.id, b.name, b.anmeldename, b.rolle, (b.rolle = '${ADMIN_ROLLE}') as admin`,
    [tokenHash(token), EDITOR_TAGE],
  );
  return (r.rows[0] as Benutzer | undefined) ?? null;
}
const EDITOR_TAGE = 30;
/** PDF-Editor verbinden: neuer Schlüssel für diese Person (nur gehasht gespeichert) */
export async function editorVerbinden(db: Db, benutzerId: string, name: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.query('insert into kern_pdfeditor (id, token_hash, benutzer_id, name) values ($1, $2, $3, $4)', [randomUUID(), tokenHash(token), benutzerId, name.slice(0, 120)]);
  return token;
}
export async function editorTrennen(db: Db, token: string): Promise<void> {
  await db.query('delete from kern_pdfeditor where token_hash = $1', [tokenHash(token)]);
}

export async function istAktiv(db: Db, benutzerId: string): Promise<boolean> {
  return (await db.query(`select 1 from o_benutzer b where b.id = $1 and ${AKTIV}`, [benutzerId])).rowCount! > 0;
}

export async function abmelden(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.query('delete from kern_sitzung where token_hash = $1', [tokenHash(token)]);
}
/** Gerät aus der Kennung des Browsers, kurz (wie bisher in „Angemeldet“): z. B. „Chrome · Windows“ */
export function geraetName(ua: string): string {
  const b = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  const s = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return [b, s].filter(Boolean).join(' · ') || ua.slice(0, 40);
}
/** Angemeldet (wie bisher): Sitzungen – alle oder die eines Benutzers; zuletzt aktiv, Gerät, Adresse. Die Kennung der Sitzung verlässt den Server nie (nur ein Kürzel). */
/** Wo jemand angemeldet ist – dazu die Zugänge, mit denen Claude über MCP liest (server/mcpzugang.ts): Sie stehen in derselben Liste und
 *  enden mit „Beenden“, „Überall abmelden“ und einem neuen Kennwort wie jede Anmeldung. */
export async function sitzungen(db: Db, benutzerId?: string): Promise<{ kurz: string; benutzer: string; name: string; geraet: string; adresse: string; erstellt: string; zuletzt: string }[]> {
  const r = await db.query(`select s.kurz, s.benutzer, b.name, s.geraet, s.adresse, s.erstellt, s.zuletzt from (
      select left(s.token_hash, 12) as kurz, s.benutzer_id as benutzer, coalesce(s.geraet, '') as geraet, coalesce(s.adresse, '') as adresse, s.erstellt, s.zuletzt from kern_sitzung s
      union all select ${MCP_KURZ}, z.benutzer_id, 'Claude über MCP (nur lesen)' || case when z.programm_name <> '' then ' – ' || z.programm_name else '' end, z.adresse, z.erstellt, z.zuletzt from kern_mcp_zugang z
    ) s join o_benutzer b on b.id = s.benutzer where s.zuletzt > now() - make_interval(days => $1) ${benutzerId ? 'and s.benutzer = $2' : ''} order by s.zuletzt desc`,
    benutzerId ? [SITZUNG_TAGE, benutzerId] : [SITZUNG_TAGE]);
  return r.rows.map((z) => ({ ...z, erstellt: new Date(z.erstellt).toISOString(), zuletzt: new Date(z.zuletzt).toISOString() }));
}
const MCP_KURZ = "left(replace(z.id::text, '-', ''), 12)";
export const tokenKurz = (token: string | undefined) => (token ? tokenHash(token).slice(0, 12) : '');
export async function sitzungBeenden(db: Db, kurz: string): Promise<void> {
  await db.query('delete from kern_sitzung where left(token_hash, 12) = $1', [kurz.slice(0, 12)]);
  await db.query(`delete from kern_mcp_zugang z where ${MCP_KURZ} = $1`, [kurz.slice(0, 12)]);
}
/** Alle anderen Sitzungen eines Benutzers beenden (nach Kennwortwechsel) – auch die Zugänge für Claude. */
export async function andereSitzungenBeenden(db: Db, benutzerId: string, behalten?: string): Promise<void> {
  await db.query('delete from kern_sitzung where benutzer_id = $1 and token_hash <> $2', [benutzerId, behalten ? tokenHash(behalten) : '']);
  await db.query('delete from kern_mcp_zugang where benutzer_id = $1', [benutzerId]);
}

/** „Kennwort vergessen“ (Wunsch 10.12.2026, wie bisher im Bautagebuch): Link zum Neusetzen an die hinterlegte E-Mail-Adresse, eine Stunde gültig,
 *  höchstens einer je 5 Minuten. Gesucht wird nach Anmeldename oder E-Mail; gespeichert wird nur die Prüfsumme des Schlüssels.
 *  null: kein Konto mit Adresse oder gerade erst angefordert – die Seite sagt in beiden Fällen dasselbe. */
export const ZURUECK_MIN = 60;
export async function zuruecksetzenAnfordern(db: Db, wer: unknown): Promise<{ id: string; name: string; email: string; schluessel: string } | null> {
  const w = String(wer ?? '').trim().toLowerCase();
  if (w.length < 2) return null;
  const z = (await db.query(`select b.id, b.name, b.email from o_benutzer b where (b.anmeldename = $1 or lower(b.email) = $1) and b.email like '%@%' and ${AKTIV} order by (b.anmeldename = $1) desc limit 1`, [w])).rows[0];
  if (!z) return null;
  const t = randomBytes(24).toString('base64url');
  const r = await db.query(`insert into kern_kennwort_zurueck (benutzer_id, hash, bis, zuletzt) values ($1, $2, now() + interval '${ZURUECK_MIN} minutes', now())
    on conflict (benutzer_id) do update set hash = excluded.hash, bis = excluded.bis, zuletzt = now() where kern_kennwort_zurueck.zuletzt < now() - interval '5 minutes'`, [z.id, tokenHash(t)]);
  return r.rowCount ? { id: z.id, name: z.name, email: z.email, schluessel: t } : null;
}
/** Mit dem Schlüssel aus der Mail ein neues Kennwort setzen – danach gilt der Schlüssel nicht mehr und alle Sitzungen enden. */
export async function zuruecksetzen(db: Db, schluessel: unknown, kennwort: unknown): Promise<boolean> {
  const z = (await db.query('select benutzer_id from kern_kennwort_zurueck where hash = $1 and bis > now()', [tokenHash(String(schluessel ?? ''))])).rows[0];
  if (!z) return false;
  await kennwortSetzen(db, z.benutzer_id, kennwort);
  await db.query('delete from kern_kennwort_zurueck where benutzer_id = $1', [z.benutzer_id]);
  await andereSitzungenBeenden(db, z.benutzer_id);
  return true;
}

/** Was der Benutzer darf – für die Oberfläche (Knöpfe zeigen oder nicht; dazu „bereich:…“ der Verwaltung und „app:…“ für die Kacheln).
 *  Entschieden wird in der Datenbank. */
export async function meineRechte(db: Db, register: Modulregister, wer: Benutzer): Promise<{ rechte: Rechte; projekte: string[]; sichtKennung: string }> {
  return alsBenutzer(db, wer, async (c) => {
    const r = await c.query(
      `select o, bp_darf(o, 'lesen', null) as lesen, bp_darf(o, 'schreiben', null) as schreiben, bp_darf(o, 'loeschen', null) as loeschen
       from unnest($1::text[]) as o`, [[...register.alleModelle.map((m) => m.name), ...register.bereiche.map((b) => `bereich:${b.id}`), ...register.module.map((m) => `app:${m.id}`)]]);
    const rechte: Rechte = {};
    for (const z of r.rows) rechte[z.o] = { lesen: z.lesen, schreiben: z.schreiben, loeschen: z.loeschen };
    const p = await c.query('select id from o_projekt order by id');
    const projekte = p.rows.map((z) => z.id as string);
    // Ändert sich diese Kennung, sieht der Benutzer anderes als bisher – sein Gerät holt dann den Bestand neu.
    const sichtKennung = createHash('sha256').update(JSON.stringify([wer.rolle, rechte, projekte])).digest('hex').slice(0, 16);
    return { rechte, projekte, sichtKennung };
  });
}
