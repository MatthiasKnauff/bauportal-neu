// Datenbank: Verbindung und Schema. Die Tabellen der Objekte entstehen aus dem Datenmodell.
// Auch die Rechte sitzen hier: Die Datenbank selbst lässt nur durch, was die Rolle darf.
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import type { Feld, ObjektModell } from '../kern/modell';
import { ADMIN_ROLLE, ROLLEN, rolleId } from '../kern/rechte';
import { antwortfelderEntfallen, aussenanlagenEntfallen, eigenesGebaeudeEntfallen } from './entfallen';

pg.types.setTypeParser(20, Number);     // bigint  -> Zahl (Protokollnummern)
pg.types.setTypeParser(1700, Number);   // numeric -> Zahl

export type Db = pg.Pool;
export type Verbindung = pg.PoolClient;

export function verbinden(url: string): Db {
  // Verbindungen zur Datenbank: einstellbar (DB_VERBINDUNGEN), Vorgabe 20 – gemessen mit tests/ui/last.mjs
  const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DB_VERBINDUNGEN) || 20 });
  // Bricht eine ruhende Verbindung ab (Neustart der Datenbank, Verbindung gekappt), meldet der Pool das als Ereignis –
  // ohne Empfänger beendet das den ganzen Server. Die Verbindung ist dann schon verworfen; laufende Abfragen bekommen
  // ihren Fehler wie immer, die nächste holt sich eine neue Verbindung.
  pool.on('error', (e) => console.warn(`Datenbankverbindung abgebrochen: ${e.message}`));
  return pool;
}

/** Wartet, bis die Datenbank erreichbar ist (beim Start des Containers ist sie evtl. noch nicht so weit). */
export async function warteAufDb(db: Db, versuche = 60): Promise<void> {
  for (let i = 1; ; i++) {
    try { await db.query('select 1'); return; }
    catch (e) {
      if (i >= versuche) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

export const tabelle = (objekt: string) => `"o_${objekt}"`;
/** Objekte, die es nicht mehr gibt: Ihre Tabellen gehen bei der Umstellung der Datenbank, und ein Projektpaket von früher wird ohne sie
 *  eingespielt. Umstellung 22.12.2026 (Gebäudemodell nach dem Konzept): Die eigenen Wissens-Elemente sind in den Bausteinen des
 *  Gebäudemodells aufgegangen – Angaben mit Beleg hängen jetzt an Gebäude, Geschoss, Wohnung, Raum, Bauteil, Aufbau und Schicht. */
export const ENTFALLENE_OBJEKTE = ['wissen_element', 'wissen_beziehung', 'wissen_aussage', 'wissen_massnahme', 'planregel', 'planvorlage'];
export const spalte = (feld: string) => `"${feld}"`;

function spaltentyp(f: Feld): string {
  if (f.art === 'zahl') return 'numeric';
  if (f.art === 'verweis' || f.art === 'baustein') return 'uuid';   // datum: Text JJJJ-MM-TT, sortiert richtig und bleibt ohne Zeitzone
  if (f.erbt) return f.art === 'ja_nein' ? 'boolean' : 'text';   // leer (null) = geerbt (kern/erben.ts)
  if (f.art === 'ja_nein') return 'boolean not null default false';
  return "text not null default ''";
}

/** Feld hat im Beipackzettel die Art gewechselt (z. B. Text → Zahl, 12.12.2026 „Mitarbeiter:innen“): die bestehende Spalte folgt.
 *  Ohne das blieb sie Text „nicht leer“ – ein leeres Zahlfeld (null) ließ dann jedes Speichern scheitern, nur auf gewachsenen Datenbanken.
 *  Text → Zahl: was als Zahl lesbar ist (auch mit Komma), bleibt; anderes wird leer. Zahl → Text: die Zahl als Text. */
async function artAngleichen(c: Verbindung, t: string, f: Feld, vorher: string | undefined): Promise<void> {
  if (!vorher) return;   // eben angelegt – hat schon die richtige Art
  const s = spalte(f.name);
  if (spaltentyp(f) === 'numeric' && vorher === 'text') {
    const z = `trim(replace(${s}, ',', '.'))`;
    await c.query(`alter table ${t} alter column ${s} drop default, alter column ${s} drop not null,
      alter column ${s} type numeric using (case when ${z} ~ '^-?[0-9]+(\\.[0-9]+)?$' then ${z}::numeric end)`);
  } else if (spaltentyp(f).startsWith('text') && vorher === 'numeric') {
    const leer = spaltentyp(f).includes('not null');
    await c.query(`alter table ${t} alter column ${s} type text using ${leer ? `coalesce(${s}::text, '')` : `${s}::text`}`
      + (leer ? `, alter column ${s} set default '', alter column ${s} set not null` : ''));
  }
}

export const SPERRE_SCHEMA = 727001;
export const SPERRE_PROTOKOLL = 727002;

/** Wer gerade handelt. system = das Programm selbst (Einrichtung, Grundausstattung) – ohne Rechteprüfung. */
export interface Absender { id: string; name: string; system?: boolean; /** Ansicht als Rolle (nur ansehen): diese Rolle statt der eigenen */ rolleAls?: string }
export const SYSTEM: Absender = { id: '00000000-0000-4000-8000-000000000000', name: 'System', system: true };

/** Darf diese Person das? Entscheidet wie überall die Datenbank (bp_darf). */
export const darf = (db: Db, wer: Absender, objekt: string, art: 'lesen' | 'schreiben' | 'loeschen', projekt: string | null = null): Promise<boolean> =>
  alsBenutzer(db, wer, async (c) => (await c.query('select bp_darf($1, $2, $3) as d', [objekt, art, projekt])).rows[0].d === true);

/**
 * Führt etwas im Namen eines Benutzers aus. Die Verbindung wechselt dafür in die Datenbankrolle
 * „bp_nutzer“, für die die Rechte-Regeln der Tabellen gelten.
 */
export async function alsBenutzer<T>(db: Db, wer: Absender, tun: (c: Verbindung) => Promise<T>, vorher?: (c: Verbindung) => Promise<T | undefined>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query('begin');
    const frueh = vorher && await vorher(c);
    if (frueh !== undefined) { await c.query('commit'); return frueh; }
    if (wer.system) await c.query("select set_config('bp.system', 'an', true)");
    else {
      await c.query('set local role bp_nutzer');
      await c.query("select set_config('bp.benutzer', $1, true)", [wer.id]);
      if (wer.rolleAls) await c.query("select set_config('bp.rolle_als', $1, true)", [wer.rolleAls]);
    }
    const r = await tun(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

const RECHTE_SQL = `
create or replace function bp_ich() returns uuid language sql stable as $f$
  select nullif(current_setting('bp.benutzer', true), '')::uuid $f$;

-- Rolle des handelnden Benutzers (Objekt „rolle“); gesperrte und gelöschte Benutzer haben keine.
drop function if exists bp_rolle();
-- „Ansicht als Rolle“ (Admin, nur ansehen, 14.12.2026): der Server setzt bp.rolle_als für die Anfrage – dann gilt diese Rolle
-- plpgsql, nicht sql: Eine sql-Funktion plant die Datenbank bei jedem Aufruf aus bp_darf neu; so bleibt der Plan je Verbindung stehen und eine
-- Rechtefrage ist fünf- bis zehnmal so schnell (29.12.2026; gefragt wird bei jeder Zeile und bei jedem Verbinden eines Geräts)
create function bp_rolle() returns uuid language plpgsql stable security definer set search_path = public as $f$
begin return coalesce(nullif(current_setting('bp.rolle_als', true), '')::uuid, (select rolle from o_benutzer where id = bp_ich() and not gesperrt and not geloescht)); end $f$;

-- Alle Projekte sieht, wessen Rolle es so eingestellt hat (wie bisher „Alle Projekte sehen“) – Administrator:innen immer.
create or replace function bp_alle_projekte() returns boolean language plpgsql stable security definer set search_path = public as $f$
begin return coalesce((select r.alle_projekte or r.id = '${ADMIN_ROLLE}' from o_rolle r where r.id = bp_rolle() and not r.geloescht), false); end $f$;

-- Die eine Stelle, die entscheidet: Darf der Benutzer das? p = Projekt, zu dem das Objekt gehört (oder null).
create or replace function bp_darf(obj text, art text, p uuid) returns boolean language sql stable security definer set search_path = public as $f$
  select case
    when bp_rolle() is null then false
    when bp_rolle() = '${ADMIN_ROLLE}' then true
    -- eine Ausnahme für diese Person (wie bisher ＋/−) gilt statt der Rolle
    else coalesce((select case art when 'lesen' then r.lesen when 'schreiben' then r.schreiben else r.loeschen end
                   from o_recht r where r.benutzer = bp_ich() and r.objekt = obj and not r.geloescht limit 1),
           exists (select 1 from o_recht r where r.rolle = bp_rolle() and r.benutzer is null and r.objekt = obj and not r.geloescht
           and case art when 'lesen' then r.lesen when 'schreiben' then r.schreiben else r.loeschen end))
      and (p is null or bp_alle_projekte()
           or exists (select 1 from o_projekt_mitglied m where m.projekt = p and m.benutzer = bp_ich() and not m.geloescht))
  end $f$;

-- Dieselbe Entscheidung, in einer Transaktion nur einmal gerechnet: Ein Vorgang mit vielen Zeilen (ein eingelesener Plan, die Kopie einer
-- Version) fragt für jede Zeile dasselbe. Gemerkt wird nur ein Ja, je Objekt, Art, Projekt und handelnder Person, bis zum Ende der
-- Transaktion – und nur, bis sich an Benutzern, Rollen, Rechten oder Projektmitgliedern etwas ändert (bp_pruefe leert den Merker dann).
create or replace function bp_darf_gemerkt(obj text, art text, p uuid) returns boolean language plpgsql as $f$
declare
  k text := obj || '|' || art || '|' || coalesce(p::text, '') || '|' || coalesce(current_setting('bp.benutzer', true), '') || '|' || coalesce(current_setting('bp.rolle_als', true), '');
  m text := coalesce(current_setting('bp.darf', true), '');
begin
  if position(chr(10) || k || chr(10) in m) > 0 then return true; end if;
  if not bp_darf(obj, art, p) then return false; end if;
  perform set_config('bp.darf', case when m = '' then chr(10) else m end || k || chr(10), true);
  return true;
end $f$;

-- Projekte, in denen der Benutzer Mitglied ist – für die Leseregeln (einmal je Abfrage, nicht je Zeile)
create or replace function bp_meine_projekte() returns setof uuid language sql stable security definer set search_path = public as $f$
  select projekt from o_projekt_mitglied where benutzer = bp_ich() and not geloescht $f$;

-- Prüft jede Änderung an einem Objekt. Argumente: Objektname, Projektfeld.
create or replace function bp_pruefe() returns trigger language plpgsql as $f$
declare
  obj text := tg_argv[0];
  pf text := tg_argv[1];
  ef text := coalesce(tg_argv[2], '');   -- Feld mit dem Benutzer, dem der Eintrag gehört (oder leer)
  sf text := coalesce(tg_argv[3], '');   -- Sperre: Feld, das den Eintrag sperrt
  frei text[] := string_to_array(coalesce(tg_argv[4], ''), ',');   -- … und was trotzdem änderbar bleibt
  uf text := coalesce(tg_argv[5], '');   -- Sperre über: Verweisfeld auf den Eintrag mit der Sperre
  ut text := coalesce(tg_argv[6], '');   -- … dessen Tabelle
  usf text := coalesce(tg_argv[7], '');  -- … und dessen Sperrfeld
  einmal text[] := string_to_array(coalesce(tg_argv[8], ''), ';');   -- Gruppen „a,b,c“: fest, sobald a gesetzt ist
  g text[];
  e text;
  p uuid;
  zu boolean;
  neu jsonb := to_jsonb(new);
begin
  -- ändert sich, woran die Rechte hängen, gilt nichts Gemerktes mehr (auch wenn das Programm selbst schreibt)
  if obj in ('benutzer', 'rolle', 'recht', 'projekt_mitglied') then perform set_config('bp.darf', '', true); end if;
  if current_setting('bp.system', true) = 'an' then return new; end if;
  -- Sperre (z. B. unterschriebene Abnahme): nichts mehr ändern außer den freien Feldern, nicht löschen
  if sf <> '' and tg_op = 'UPDATE' and (to_jsonb(old)->>sf)::boolean is true
     and (neu - frei - '_stand') is distinct from (to_jsonb(old) - frei - '_stand') then
    raise exception 'gesperrt' using errcode = 'BP003';
  end if;
  if tg_op = 'UPDATE' and einmal is not null then
    foreach e in array einmal loop
      g := string_to_array(e, ',');
      if coalesce(to_jsonb(old)->>g[1], '') <> ''
         and (select jsonb_object_agg(k, neu->k) from unnest(g) k) is distinct from (select jsonb_object_agg(k, to_jsonb(old)->k) from unnest(g) k) then
        raise exception 'gesperrt' using errcode = 'BP003';
      end if;
    end loop;
  end if;
  if uf <> '' then
    if neu->>uf is not null then
      execute format('select (%I)::boolean from %s where id = $1', usf, ut) into zu using (neu->>uf)::uuid;
      if zu is true then raise exception 'gesperrt' using errcode = 'BP003'; end if;
    end if;
    if tg_op = 'UPDATE' and to_jsonb(old)->>uf is not null and to_jsonb(old)->>uf is distinct from neu->>uf then
      execute format('select (%I)::boolean from %s where id = $1', usf, ut) into zu using (to_jsonb(old)->>uf)::uuid;
      if zu is true then raise exception 'gesperrt' using errcode = 'BP003'; end if;
    end if;
  end if;
  if pf <> '' then p := (neu->>pf)::uuid; end if;
  if ef <> '' and (neu->>ef)::uuid is distinct from bp_ich() then raise exception 'kein Recht' using errcode = 'BP001'; end if;
  if obj in ('benutzer', 'recht', 'rolle') and bp_rolle() is distinct from '${ADMIN_ROLLE}' then
    raise exception 'kein Recht' using errcode = 'BP001';
  end if;
  if tg_op = 'INSERT' then
    if obj = 'projekt' then
      if not bp_alle_projekte() then raise exception 'kein Recht' using errcode = 'BP001'; end if;
      p := null;
    end if;
    -- anlegen darf, wer das Objekt schreiben und lesen darf (was man nicht sehen darf, gibt es für einen nicht – auch nicht zum Anlegen)
    if not (bp_darf_gemerkt(obj, 'schreiben', p) and bp_darf_gemerkt(obj, 'lesen', p)) then raise exception 'kein Recht' using errcode = 'BP001'; end if;
  else
    if new.geloescht is distinct from old.geloescht and not bp_darf_gemerkt(obj, 'loeschen', p) then
      raise exception 'kein Recht' using errcode = 'BP001';
    end if;
    if (neu - 'geloescht' - '_stand') is distinct from (to_jsonb(old) - 'geloescht' - '_stand') and not bp_darf_gemerkt(obj, 'schreiben', p) then
      raise exception 'kein Recht' using errcode = 'BP001';
    end if;
  end if;
  return new;
end $f$;

-- Es muss immer jemand übrig bleiben, der alles darf.
create or replace function bp_admin_bleibt() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if exists (select 1 from o_benutzer where not geloescht)
     and not exists (select 1 from o_benutzer where rolle = '${ADMIN_ROLLE}' and not gesperrt and not geloescht) then
    raise exception 'kein Admin mehr' using errcode = 'BP002';
  end if;
  return null;
end $f$;
`;

/** Argumente der Sperre für bp_pruefe (Sperrfeld, frei, Verweisfeld, Tabelle und Sperrfeld des Ziels) – leer ohne Sperre. */
function sperrArgumente(m: ObjektModell, register: Modulregister): string {
  const s = m.sperre, q = (x: string) => `'${x.replace(/'/g, "''")}'`;
  if (!s) return "'', '', '', '', '', ''";
  if (!('ueber' in s)) return [s.feld ?? '', (s.frei ?? []).join(','), '', '', '', (s.einmal ?? []).map((g) => g.join(',')).join(';')].map(q).join(', ');
  const z = register.modell(s.ziel)?.sperre;
  if (!z || 'ueber' in z || !z.feld) throw new Error(`Sperre über ${s.ziel}: das Ziel hat kein Sperrfeld`);
  return ['', '', s.ueber, tabelle(s.ziel), z.feld, ''].map(q).join(', ');
}

export async function schemaAnlegen(db: Db, register: Modulregister): Promise<void> {
  const c = await db.connect();
  try {
    await c.query('begin');
    await c.query('select pg_advisory_xact_lock($1)', [SPERRE_SCHEMA]);
    // Die Rolle gilt für den ganzen Datenbankserver, die Sperre oben nur für diese Datenbank: Legen zwei Datenbanken sie im selben Augenblick an,
    // meldet PostgreSQL dem zweiten nicht „gibt es schon“, sondern den doppelten Schlüssel (02.01.2027)
    await c.query(`do $$ begin create role bp_nutzer nologin; exception when duplicate_object or unique_violation then null; end $$`);
    // PostGIS für das Gebäudewissen (22.12.2026): einschalten, wo das Abbild der Datenbank es mitbringt (Testserver; Produktion nach Freigabe) –
    // wo nicht, bleiben die Umrisse gespeichert und es wird nichts daraus abgeleitet (server/gebaeudewissen.ts)
    if ((await c.query("select 1 from pg_available_extensions where name = 'postgis'")).rows.length) await c.query('create extension if not exists postgis');
    await c.query(`
      create table if not exists kern_meta (schluessel text primary key, wert text not null);
      -- Zeiten (wie bisher „Puls“): je Person und Minute, woran sie in der Plattform gearbeitet hat – nur für die eigenen Vorschläge, nach 60 Tagen weg
      -- Vor Ort (iPhone-Kurzbefehl): persönlicher Schlüssel je Person; Lage der Anschriften (einmal gesucht, ohne Personenbezug)
      create table if not exists kern_vorort (benutzer uuid primary key, schluessel text not null unique);
      create table if not exists kern_zeitpuls (benutzer uuid not null, ts text not null, app text not null default '', ansicht text not null default '', projekt text not null default '', primary key (benutzer, ts));
      create table if not exists kern_geheimnis (name text primary key, wert text not null, geaendert timestamptz not null default now());
      -- Partnerportal mit Anmeldung (06.12.2026): Kennwort, Sitzungen und einmalige Links (Anmelden, Code, Handy koppeln, QR) – nur Prüfsummen der Schlüssel
      -- Nummern für die Adresse im Browser (07.12.2026, server/nummer.ts): je Eintrag einmal, fortlaufend
      create table if not exists kern_nummer (nr bigserial primary key, objekt text not null, kennung uuid not null unique);
      create table if not exists kern_partner_angebot (freigabe uuid primary key, daten jsonb not null, geaendert timestamptz not null default now());
      -- Rechnungen und Nachträge der beauftragten Firma (07.12.2026, server/partnerauftrag.ts): was sie eingereicht hat (die Rechnung als Stand für die nächste)
      create table if not exists kern_partner_eingereicht (id uuid primary key, freigabe uuid not null, art text not null, zeit timestamptz not null default now(), daten jsonb not null);
      create table if not exists kern_partner_datei (schluessel text primary key, signatur text not null, geaendert timestamptz not null default now());
      -- Dateien des Mailclients (12.12.2026, server/maildatei.ts): angehängt oder als Link übers Partnerportal, der Link gilt bis link_bis
      create table if not exists kern_maildatei (id uuid primary key, name text not null, groesse bigint not null, benutzer uuid not null, angelegt timestamptz not null default now(), link_bis date);
      create table if not exists kern_partner_eingang (id uuid primary key, zeit timestamptz not null default now(), art text not null, freigabe uuid, konto uuid,
        daten jsonb not null, datei bytea, verarbeitet timestamptz, fehler text);
      -- Passwort am Bieter-Link (06.12.2026, server/partnerpasswort.ts): nur Prüfsummen, dort, wo die Seite läuft
      create table if not exists kern_partner_passwort (freigabe uuid primary key, hash text not null, fehl int not null default 0, gesperrt_bis timestamptz,
        zurueck_hash text, zurueck_bis timestamptz, zurueck_zuletzt timestamptz);
      create table if not exists kern_partner_anmeldung (token_hash text primary key, freigabe uuid not null, bis timestamptz not null);
      create table if not exists kern_personal_einsicht (zeit timestamptz not null default now(), wer uuid not null, wen uuid not null, feld text not null, was text not null);
      create table if not exists kern_ki_ausgang (
        id bigserial primary key, zeit timestamptz not null default now(), benutzer_id uuid not null, benutzer_name text not null,
        anbindung text not null, art text not null, modell text not null, aufgabe text not null, extern boolean not null,
        zeichen int not null, ersetzt int not null, tokens_ein int not null default 0, tokens_aus int not null default 0, fehler text
      );
      create table if not exists kern_katalog (id text primary key, version int not null, stand text not null, eingespielt timestamptz not null default now());
      -- „gerechnet“: für welchen Stand die geführten Zeilen der Gebäudemodelle zuletzt nachgerechnet wurden (nachrechnen.ts); was bei der Umstellung schon da war, gilt als gerechnet
      do $$ begin if not exists (select 1 from information_schema.columns where table_name = 'kern_katalog' and column_name = 'gerechnet') then
        alter table kern_katalog add column gerechnet timestamptz; update kern_katalog set gerechnet = eingespielt; end if; end $$;
      -- Große Kataloge zum Nachschlagen (Positionsdatenbank …): nur am Server, Volltextsuche deutsch, Gliederung als Pfad
      create table if not exists kern_nachschlag (name text not null, schluessel text not null, reihe int not null, pfad text[] not null, werte jsonb not null, such tsvector not null, primary key (name, schluessel));
      create index if not exists kern_nachschlag_such on kern_nachschlag using gin (such);
      create index if not exists kern_nachschlag_pfad on kern_nachschlag (name, pfad, reihe);
      create index if not exists kern_nachschlag_code on kern_nachschlag (name, (werte->>'code') text_pattern_ops);
      create table if not exists kern_altbild (datei text primary key, bericht text not null, beschriftung text not null default '', reihe int not null default 0, foto uuid);
      create table if not exists kern_dateiinfo (schluessel text primary key, info jsonb not null);
      -- gespeicherte Mails (.eml) haben seit 11.12.2026 Angaben – vorher gemerkte leere fallen weg
      delete from kern_dateiinfo where schluessel like '%.eml|%' and info->'gruppen' = '[]'::jsonb;
      create table if not exists kern_meinordner (benutzer uuid primary key, ordner text not null default '');   -- „Mein Ordner“: nur die Person selbst (ablage.ts)
      create table if not exists kern_ordnerliste (ordner text primary key, stand timestamptz not null, daten jsonb not null);
      create table if not exists kern_vorschau (id uuid primary key, bild bytea not null, erstellt timestamptz not null default now());
      -- PDF beim Erzeugen abgelegt (Ausdruck mit „beimErzeugen“): Stand der Seite, damit Unverändertes nicht noch einmal im Projektordner landet
      create table if not exists kern_abgelegt (ausdruck text not null, objekt_id uuid not null, stand text not null, zeit timestamptz not null default now(), primary key (ausdruck, objekt_id));
      -- Prüfsummen der Dateien je Projekt (Dubletten-Schutz): nur Ort, Pfad, Größe, Änderung, SHA-256 – die Dateien bleiben im Dateisystem
      create table if not exists kern_datei (projekt uuid not null, ort text not null, pfad text not null, groesse bigint, geaendert text, summe text, alt_summe text, gesehen timestamptz not null default now(), primary key (projekt, ort, pfad));   -- summe leer: noch nicht gerechnet (Größe einmalig); alt_summe: am Portal vorbei geändert
      create index if not exists kern_datei_summe on kern_datei (projekt, summe);
      -- Orte (PLZ und Ort) → Koordinaten für „im Umkreis der Baustelle“: abgeleitet, nicht Daten des Büros; nicht gefunden: lat null
      create table if not exists kern_ort (schluessel text primary key, lat double precision, lon double precision, geholt timestamptz not null default now());
      -- eine Tabelle für alle Orte (Umkreis: „PLZ Ort“, Vor Ort: Anschrift) – kurz gab es eine zweite Fassung mit „anschrift“
      do $$ begin if exists (select 1 from information_schema.columns where table_name = 'kern_ort' and column_name = 'anschrift') then
        alter table kern_ort rename column anschrift to schluessel; alter table kern_ort add column if not exists geholt timestamptz not null default now(); end if; end $$;
      -- Bundesland dazu (Feiertage). Bis dahin stand auch eine Störung des Kartendienstes als „nicht gefunden“ da – diese Orte werden einmal neu gefragt
      do $$ begin if not exists (select 1 from information_schema.columns where table_name = 'kern_ort' and column_name = 'land') then
        alter table kern_ort add column land text; delete from kern_ort where lat is null; end if; end $$;
      -- Bürodateien (Logo, Briefbogen-PDF und was daraus folgt) – klein, Einstellungen des Büros; früher nur das Logo in kern_logo
      create table if not exists kern_buerodatei (name text primary key, inhalt bytea not null, geaendert timestamptz not null default now());
      do $$ begin if to_regclass('kern_logo') is not null then
        insert into kern_buerodatei (name, inhalt, geaendert) select 'logo', bild, geaendert from kern_logo where id = 1 on conflict (name) do nothing;
        drop table kern_logo;
      end if; end $$;
      create table if not exists kern_meldung_bild (id uuid primary key, bild bytea not null);
      create table if not exists kern_push (endpunkt text primary key, benutzer uuid not null, p256dh text not null, auth text not null, erstellt timestamptz not null default now());   -- Web-Push je Gerät (server/webpush.ts)
      create table if not exists kern_offen_gemeldet (benutzer uuid not null, key text not null, nachricht uuid, zeit timestamptz not null default now(), primary key (benutzer, key));   -- Alles offen: schon gesehene Punkte und die wartende Mail (server/offenmelden.ts)
      -- Gelesen je Person für Mails ohne Eintrag im Posteingang des Bauportals (11.12.2026: unabhängig vom Mailserver); mit Eintrag gilt eingang.gelesen
      -- Zentraler Eingang (11.12.2026, server/onlineeingang.ts): was online eingereicht wurde, hat je Person „gesehen“
      create table if not exists kern_online_gesehen (benutzer uuid not null, eingang uuid not null, zeit timestamptz not null default now(), primary key (benutzer, eingang));
      create table if not exists kern_mail_gelesen (benutzer uuid not null, mail_id text not null, zeit timestamptz not null default now(), primary key (benutzer, mail_id));
      create table if not exists kern_schrift (familie text primary key, css text not null, geholt timestamptz not null default now());
      create table if not exists kern_schriftdatei (id uuid primary key, familie text not null, daten bytea not null);
      create table if not exists kern_kennwort (benutzer_id uuid primary key, kennwort text not null, geaendert timestamptz not null default now());
      -- „Kennwort vergessen“ (10.12.2026, server/anmeldung.ts): nur die Prüfsumme des Schlüssels aus der Mail
      create table if not exists kern_kennwort_zurueck (benutzer_id uuid primary key, hash text not null, bis timestamptz not null, zuletzt timestamptz not null);
      -- Mails mit einem Schlüssel nur für die Empfänger:in (29.12.2026, server/geheimmail.ts): Wortlaut und Adresse, nie im Postausgang
      create table if not exists kern_mail_geheim (nachricht uuid primary key, an text not null, text text not null, bis timestamptz not null);
      -- Mails sofort (10.12.2026, server/eingang.ts): je Postfach das Abo bei Microsoft 365 – geheim prüft, dass eine Meldung wirklich von dort kommt
      create table if not exists kern_mailabo (postfach text primary key, abo text not null, geheim text not null, bis timestamptz not null);
      alter table kern_kennwort add column if not exists vorlaeufig boolean not null default false;
      -- Zugang für Claude über MCP (server/mcpzugang.ts): wer zugestimmt hat, für welches Programm; Schlüssel nur als Prüfsumme.
      -- salz: daraus entstehen die Nummern, die statt der Namen hinausgehen – je Zugang dieselben, zwischen Zugängen verschieden.
      create table if not exists kern_mcp_programm (id text primary key, name text not null, ziele jsonb not null, erstellt timestamptz not null default now());
      create table if not exists kern_mcp_zugang (
        id uuid primary key, benutzer_id uuid not null, programm text not null, programm_name text not null default '',
        token_hash text not null unique, token_bis timestamptz not null, neu_hash text not null unique, salz text not null,
        adresse text not null default '', erstellt timestamptz not null default now(), zuletzt timestamptz not null default now()
      );
      create table if not exists kern_sitzung (
        token_hash text primary key,
        benutzer_id uuid not null,
        erstellt timestamptz not null default now(),
        zuletzt timestamptz not null default now()
      );
      alter table kern_sitzung add column if not exists geraet text;
      -- Ansicht als … (Admin, nur ansehen, 14.12.2026): solange gesetzt, sieht die Sitzung das Bauportal als diese Person bzw. Rolle
      alter table kern_sitzung add column if not exists als_benutzer uuid;
      alter table kern_sitzung add column if not exists als_rolle uuid;
      create table if not exists kern_ansicht_als (
        id bigserial primary key, wer uuid not null, als_benutzer uuid, als_rolle uuid, von timestamptz not null default now(), bis timestamptz
      );
      alter table kern_sitzung add column if not exists adresse text;
      alter table kern_sitzung drop constraint if exists kern_sitzung_benutzer_id_fkey;
      -- Handy-Anmeldung (server/handy.ts): Passkeys der Handys und gemerkte PCs (30 Tage)
      create table if not exists kern_passkey (id text primary key, benutzer_id uuid not null, schluessel bytea not null, zaehler bigint not null default 0,
        transports text, name text, angelegt timestamptz not null default now(), zuletzt timestamptz, gesperrt boolean not null default false);
      create table if not exists kern_geraet (token_hash text primary key, benutzer_id uuid not null, bis timestamptz not null);
      -- PDF-Editor für Windows (server/pdfeditor.ts): verbundene Geräte, 30 Tage seit der letzten Nutzung, unter Mein Konto trennbar
      create table if not exists kern_pdfeditor (id uuid primary key, token_hash text not null unique, benutzer_id uuid not null, name text not null default '',
        angelegt timestamptz not null default now(), zuletzt timestamptz not null default now());
      -- Unterschriften und Stempel als Bild (server/bild.ts): klein, vom Browser verkleinert; je Benutzer die eigene gespeicherte
      create table if not exists kern_bild (id uuid primary key, von uuid not null, bild bytea not null, angelegt timestamptz not null default now());
      create table if not exists kern_unterschrift (benutzer_id uuid primary key, bild bytea not null, geaendert timestamptz not null default now());
      create table if not exists kern_befehl (
        seq bigserial primary key,
        id uuid not null unique,
        zeit timestamptz not null default now(),
        benutzer_id uuid not null,
        benutzer_name text not null,
        objekt text not null,
        art text not null,
        objekt_id uuid not null,
        werte jsonb,
        ueberschrieben jsonb
      );
      alter table kern_ki_ausgang add column if not exists anbindung_id uuid;
      alter table kern_ki_ausgang add column if not exists suchen int not null default 0;
      create index if not exists kern_ki_ausgang_anbindung on kern_ki_ausgang (anbindung_id, zeit);
      alter table kern_befehl add column if not exists projekt_id uuid;
      alter table kern_befehl add column if not exists herkunft text;
      alter table kern_befehl add column if not exists herkunft_felder text[];
      alter table kern_befehl add column if not exists fuer_id uuid;   -- bei Objekten nur für eine Person (eigenFeld): für wen – auch wenn das Programm für sie schreibt
      alter table kern_befehl add column if not exists beleg uuid;     -- Beleg der Werte (Gebäudemodell): gilt für dieselben Felder wie die Herkunft (herkunft_felder)
      create index if not exists kern_befehl_objekt on kern_befehl (objekt, objekt_id);
      create index if not exists kern_befehl_projekt on kern_befehl (projekt_id, seq);   -- Abgleich je Projekt
    `);
    await c.query('insert into kern_meta values ($1, $2) on conflict do nothing', ['kennung', randomUUID()]);
    for (const m of register.alleModelle) {
      const t = tabelle(m.name);
      await c.query(`create table if not exists ${t} (
        id uuid primary key,
        geloescht boolean not null default false,
        _stand jsonb not null default '{}'
      )`);
      const da = new Map((await c.query('select column_name, data_type from information_schema.columns where table_schema = current_schema() and table_name = $1', [`o_${m.name}`])).rows
        .map((z) => [z.column_name as string, z.data_type as string]));
      for (const f of m.felder) {
        await c.query(`alter table ${t} add column if not exists ${spalte(f.name)} ${spaltentyp(f)}`);
        await artAngleichen(c, t, f, da.get(f.name));
        // Feld erbt jetzt (vorher mit Vorgabe): leer heißt dann „wie darüber“ – die Spalte darf leer sein ('' gilt beim Erben ebenfalls als leer)
        if (f.erbt && f.art !== 'zahl') await c.query(`alter table ${t} alter column ${spalte(f.name)} drop not null, alter column ${spalte(f.name)} drop default`);
        if (f.eindeutig === true) await c.query(`create unique index if not exists "o_${m.name}_${f.name}_eindeutig" on ${t} (${spalte(f.name)}) where not geloescht`);
        // Jeder Verweis bekommt seinen Index – aus dem Datenmodell, damit keiner vergessen wird (Joins, „alle zu dieser Version“, Rechte je Projekt)
        if (f.art === 'verweis' || f.art === 'baustein') await c.query(`create index if not exists "o_${m.name}_${f.name}_verweis" on ${t} (${spalte(f.name)})`);
      }
    }
    // Rechteprüfung je Zeile fragt „ist der Benutzer Mitglied dieses Projekts?“ – mit diesem Index ohne Tabellensuche
    await c.query('create index if not exists o_projekt_mitglied_wer on o_projekt_mitglied (benutzer, projekt) where not geloescht');
    // Umstellung 25.11.2026: der Aufbau eines Bauteils ist jetzt ein eigenes Objekt; der bisherige Text heißt „Material laut Plan“
    await c.query(`do $u$ begin
      if exists (select 1 from information_schema.columns where table_name = 'o_bauteil' and column_name = 'aufbau' and data_type = 'text') then
        alter table o_bauteil drop column if exists material; alter table o_bauteil rename column aufbau to material;
        alter table o_bauteil add column aufbau uuid;
        update o_bauteil set _stand = (_stand - 'aufbau') || jsonb_build_object('material', _stand->'aufbau') where _stand ? 'aufbau';
      end if; end $u$`);
    // Umstellung 28.11.2026: Bauleitung vor Ort sind mehrere Benutzer:innen („a,b“) statt einer
    await c.query(`do $u$ begin
      if exists (select 1 from information_schema.columns where table_name = 'o_tagesbericht' and column_name = 'bauleitung' and data_type = 'uuid') then
        drop index if exists "o_tagesbericht_bauleitung_verweis";
        alter table o_tagesbericht alter column bauleitung type text using coalesce(bauleitung::text, ''), alter column bauleitung set default '', alter column bauleitung set not null;
      end if; end $u$`);
    // Umstellung 28.11.2026: Rollen sind Objekte (selbst anlegen wie bisher) – benutzer.rolle, recht.rolle und der Debugging-Modus verweisen darauf
    const rolleFall = (spalte: string, sonst: string) => `case ${spalte} ${ROLLEN.map((r) => `when '${r.name}' then '${r.id}'`).join(' ')} else ${sonst} end`;
    await c.query(`do $u$ begin
      if exists (select 1 from information_schema.columns where table_name = 'o_benutzer' and column_name = 'rolle' and data_type = 'text') then
        alter table o_benutzer alter column rolle drop default, alter column rolle drop not null;
        alter table o_benutzer alter column rolle type uuid using (${rolleFall('rolle', `'${rolleId('mitarbeiter')}'`)})::uuid;
        perform set_config('bp.system', 'an', true);   -- Umstellung durch das Programm selbst (wie die Grundausstattung)
        update o_buero set debugging = coalesce((select string_agg(${rolleFall('x', 'null')}, ',') from unnest(string_to_array(debugging, ',')) as x), '') where debugging <> '';
      end if;
      if exists (select 1 from information_schema.columns where table_name = 'o_recht' and column_name = 'rolle' and data_type = 'text') then
        alter table o_recht alter column rolle drop default, alter column rolle drop not null;
        alter table o_recht alter column rolle type uuid using (${rolleFall('rolle', 'null')})::uuid;
      end if; end $u$`);
    // Umstellung 09.12.2026: Rechnungen bekommen ihre laufende Nummer im Auftrag (Feld lfd) – einmal in der Reihenfolge, in der sie angelegt
    // wurden (Protokoll); vorher hing die Reihenfolge am Rechnungsdatum, und eine neue Rechnung mit Datum rutschte vor geprüfte
    await c.query(`select set_config('bp.system', 'an', true);   -- Umstellung durch das Programm selbst – ohne das lehnt die Rechteprüfung ab (kein Benutzer)
      update o_rechnung r set lfd = x.n::text from (select o.id, row_number() over (partition by o.lv order by
        (select min(b.zeit) from kern_befehl b where b.objekt = 'rechnung' and b.art = 'anlegen' and b.objekt_id = o.id) nulls last, o.id) as n
        from o_rechnung o) x
      where r.id = x.id and not exists (select 1 from o_rechnung y where coalesce(y.lfd, '') <> '')`);
    // Umstellung 09.12.2026: „Neue Seite vorher/nachher“ je Position entfällt – den Umbruch regelt der Ausdruck (Layout: jeder Titel auf neuer Seite)
    await c.query(`alter table o_lv_position drop column if exists neue_seite_vor, drop column if exists neue_seite_nach;
      update o_lv_position set _stand = _stand - 'neue_seite_vor' - 'neue_seite_nach' where _stand ?| array['neue_seite_vor', 'neue_seite_nach']`);
    // Umstellung 26.11.2026: der Fotos-Unterordner ist fest „Bautagebuch/Fotos“ – die Einstellung entfällt
    await c.query(`alter table o_ablage drop column if exists fotos_ordner; update o_ablage set _stand = _stand - 'fotos_ordner' where _stand ? 'fotos_ordner'`);
    // Umstellung 24.11.2026: Gebäudeart und Maßnahme haben die Auswahl des Assistenten bekommen – alte Werte auf die neuen
    await c.query(`update o_gebaeude set nutzung = '' where nutzung = 'wohnen';
      update o_gebaeude set massnahme = 'kernsanierung' where massnahme = 'sanierung';
      update o_gebaeude set massnahme = 'anbau' where massnahme = 'erweiterung'`);
    // Umstellung 20.12.2026: „Erweiterung“ (las niemand mehr – Anbau und Aufstockung stehen in der Maßnahme) und „Neuer Keller am Anbau“
    // (doppelt zum Keller des Gebäudeteils) entfallen; ein gewählter Anbau-Keller geht vorher an den Anbau-Gebäudeteil, wenn dort keiner steht
    await c.query(`do $$ begin
      if exists (select 1 from information_schema.columns where table_name = 'o_gebaeude' and column_name = 'anbaukeller')
         and exists (select 1 from information_schema.tables where table_name = 'o_gebaeudeteil') then
        update o_gebaeudeteil t set keller = g.anbaukeller from o_gebaeude g
          where t.gebaeude = g.id and t.lage = 'anbau' and coalesce(t.keller, '') = '' and coalesce(g.anbaukeller, '') <> '';
      end if; end $$;
      alter table if exists o_gebaeude drop column if exists erweiterung, drop column if exists anbaukeller;
      do $$ begin if exists (select 1 from information_schema.tables where table_name = 'o_gebaeude') then
        update o_gebaeude set _stand = _stand - 'erweiterung' - 'anbaukeller' where _stand ?| array['erweiterung', 'anbaukeller']; end if; end $$`);
    // Umstellung 24.12.2026: Die Baukosten halten keine eigene Menge mehr – sie ist eine Angabe am Bauteil. Was bisher in der Kostenermittlung von Hand
    // stand, bleibt im festgehaltenen Stand; bei Bauteilen steht es außerdem in der Notiz der Version. Ins Gebäudemodell kommt es nicht: Dort braucht
    // jede Angabe einen Beleg, und den hat dazu niemand genannt.
    await c.query(`do $u$ begin
      if exists (select 1 from information_schema.columns where table_name = 'o_kostenansatz' and column_name = 'menge') then
        perform set_config('bp.system', 'an', true);
        update o_version v set notiz = concat_ws(e'\\n', nullif(v.notiz, ''), 'Menge von Hand in den Baukosten (bis 24.12.2026): ' || x.text)
          from (select a.version, string_agg(b.name || ' ' || replace(a.menge::text, '.', ',') || coalesce(' statt ' || replace(b.menge::text, '.', ','), '') || coalesce(' ' || nullif(b.einheit, ''), ''), '; ' order by b.name) as text
            from o_kostenansatz a join o_bauteil b on b.id::text = a.schluessel where a.menge is not null and not a.geloescht group by a.version) x
          where v.id = x.version;
        update o_kostenermittlung k set stand = (select jsonb_agg(case when m.menge is null then z.zeile else jsonb_set(z.zeile, '{menge}', to_jsonb(m.menge)) end order by z.nr)::text
            from jsonb_array_elements(k.stand::jsonb) with ordinality z(zeile, nr)
            left join o_kostenansatz m on m.version = k.version and m.schluessel = z.zeile->>'schluessel' and m.menge is not null and not m.geloescht)
          where k.stand like '[{%' and exists (select 1 from o_kostenansatz m where m.version = k.version and m.menge is not null and not m.geloescht);
        update o_kostenansatz set geloescht = true where ep is null and not geloescht;
        alter table o_kostenansatz drop column menge;
        update o_kostenansatz set _stand = _stand - 'menge' where _stand ? 'menge';
      end if; end $u$`);
    // Der Planungsassistent auf den Antwortfeldern ist weg (24.12.2026): der Terminplan entsteht aus dem Gebäudemodell. Mit ihm gehen seine Angaben am Kalender und am Leistungskatalog
    await c.query(`alter table if exists o_zeitplan drop column if exists assistent;
      alter table if exists o_leistungsvorlage drop column if exists bezug, drop column if exists fest, drop column if exists bezugsgroesse, drop column if exists leistungswert, drop column if exists kolonnen, drop column if exists voraussetzung;
      do $$ begin if to_regclass('o_leistungsvorlage') is not null then
        update o_leistungsvorlage set _stand = _stand - array['bezug', 'fest', 'bezugsgroesse', 'leistungswert', 'kolonnen', 'voraussetzung'] where _stand ?| array['bezug', 'fest', 'bezugsgroesse', 'leistungswert', 'kolonnen', 'voraussetzung'];
        update o_zeitplan set _stand = _stand - 'assistent' where _stand ? 'assistent'; end if; end $$`);
    await antwortfelderEntfallen(c);
    await eigenesGebaeudeEntfallen(c);
    await aussenanlagenEntfallen(c);
    // Objekte, die es nicht mehr gibt (ENTFALLENE_OBJEKTE): Ihre Tabellen gehen und mit ihnen ihre Einträge im Protokoll – niemand könnte sie mehr lesen
    await c.query(`drop table if exists ${ENTFALLENE_OBJEKTE.map(tabelle).join(', ')}`);
    await c.query('delete from kern_befehl where objekt = any($1)', [ENTFALLENE_OBJEKTE]);
    // Rechte: Funktionen, Leseregeln und Prüfung je Tabelle
    await c.query(RECHTE_SQL);
    for (const m of register.alleModelle) {
      const t = tabelle(m.name);
      const p = m.projektFeld ? spalte(m.projektFeld) : 'null';
      const eigen = m.eigenFeld ? ` and ${spalte(m.eigenFeld)} = (select bp_ich())` : '';   // nur die eigenen Einträge
      // Leseregel: dieselbe Entscheidung wie bp_darf, aber so geschrieben, dass Postgres sie EINMAL je Abfrage rechnet
      // (Unterabfragen als InitPlan) – vorher lief bp_darf für jede Zeile (2000 Kontakte: 120 ms statt wenigen ms).
      const lesen = `(select bp_darf('${m.name}', 'lesen', null))` + (m.projektFeld ? ` and (${p} is null or (select bp_alle_projekte()) or ${p} in (select bp_meine_projekte()))` : '') + eigen;
      await c.query(`
        alter table ${t} enable row level security;
        drop policy if exists lesen on ${t};
        create policy lesen on ${t} for select using (${lesen});
        drop policy if exists anlegen on ${t};
        create policy anlegen on ${t} for insert with check (true);
        drop policy if exists aendern on ${t};
        create policy aendern on ${t} for update using (${lesen});
        drop trigger if exists pruefe on ${t};
        create trigger pruefe before insert or update on ${t} for each row execute function bp_pruefe('${m.name}', '${m.projektFeld ?? ''}', '${m.eigenFeld ?? ''}', ${sperrArgumente(m, register)});
        grant select, insert, update on ${t} to bp_nutzer;
      `);
    }
    await c.query(`
      drop trigger if exists admin_bleibt on o_benutzer;
      create trigger admin_bleibt after insert or update on o_benutzer for each statement execute function bp_admin_bleibt();
      alter table kern_befehl enable row level security;
      drop policy if exists lesen on kern_befehl;
      create policy lesen on kern_befehl for select using (bp_darf(objekt, 'lesen', projekt_id) and (objekt not in (${['', ...register.alleModelle.filter((m) => m.eigenFeld).map((m) => m.name)].map((n) => `'${n}'`).join(',')}) or benutzer_id = bp_ich() or fuer_id = bp_ich()));
      drop policy if exists anlegen on kern_befehl;
      create policy anlegen on kern_befehl for insert with check (true);
      grant select, insert on kern_befehl to bp_nutzer;
      grant usage on sequence kern_befehl_seq_seq to bp_nutzer;
      -- Die Kataloge zum Nachschlagen darf jede angemeldete Person lesen (so geben die Nachschlage-Adressen sie auch heraus). Regeln, die im
      -- Namen der Person laufen, rechnen damit – z. B. führt der Server die Bauteile aus dem Gebäudewissen mit Vorlagen und Positionen nach.
      grant select on kern_nachschlag, kern_katalog to bp_nutzer;   -- Kataloge und ihre Fassung
    `);
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

export async function kennung(db: Db): Promise<string> {
  const r = await db.query("select wert from kern_meta where schluessel = 'kennung'");
  return r.rows[0].wert as string;
}
