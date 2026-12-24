// Der Terminplan folgt dem Gebäudemodell (Entscheidung von Matthias, 24.12.2026): Hat sich am Modell eines Projekts etwas geändert, zieht der Server die gültige
// Version seines Bauzeitenplans nach – wenn sie aus dem Modell entstanden ist und von selbst folgt. Ein eigener Vorgang des Systems (nachlauf.ts), gerechnet mit
// denselben Funktionen wie im Browser (module/bauzeitenplan/planfolgen.ts, ausmodell.ts).
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { AUS_MODELL, planPositionen, planquelleAus } from '../module/bauzeitenplan/ausmodell';
import { alsGefuehrt, planFolgen, planFolgtVonSelbst, type Beteiligt } from '../module/bauzeitenplan/planfolgen';
import { SYSTEM, type Verbindung } from './db';
import type { Nachlauf } from './nachlauf';

type E = { id: string; werte: Werte };
/** Woran sich ein Plan aus dem Modell ändern kann. */
const MODELLOBJEKTE = ['bauteil', 'leistung', 'aufbau', 'aufbau_schicht', 'raum', 'geschoss', 'gebaeudeteil', 'version'];

/** Die Befehle, die den Terminplan eines Projekts auf den Stand der gültigen Version seines Gebäudemodells bringen. */
export async function planNachfuehren(c: Pick<Verbindung, 'query'>, projekt: string): Promise<Befehl[]> {
  const lies = async (sql: string, werte: unknown[] = []): Promise<E[]> => (await c.query(sql, werte)).rows.map((z: Werte) => ({ id: String(z.id), werte: z }));
  const gueltig = async (bereich: string) => (await lies('select * from o_version where projekt = $1 and bereich = $2 and not geloescht order by gueltig desc nulls last, id limit 1', [projekt, bereich]))[0]?.id;
  const version = await gueltig('bauzeitenplan'); if (!version) return [];
  const zeitplan = (await lies('select * from o_zeitplan where version = $1 and not geloescht order by id limit 1', [version]))[0]; if (!zeitplan) return [];
  const eltern = (await c.query('select p.lv_folgt_modell as projekt, (select b.lv_folgt_modell from o_buero b limit 1) as buero from o_projekt p where p.id = $1 and not p.geloescht', [projekt])).rows[0] as { projekt: string | null; buero: string | null } | undefined;
  if (!eltern || !planFolgtVonSelbst(zeitplan.werte.folgt_modell || eltern.projekt || eltern.buero)) return [];
  const vorgaenge = await lies(`select * from o_vorgang where version = $1 and (not geloescht or kennung like '${AUS_MODELL}%') order by reihe, id`, [version]);
  if (!vorgaenge.some((v) => !v.werte.geloescht && String(v.werte.kennung ?? '').startsWith(AUS_MODELL))) return [];
  const modell = await gueltig('gebaeudemodell'); if (!modell) return [];
  const links = await lies(`select * from o_verknuepfung where version = $1 and (not geloescht or kennung like '${AUS_MODELL}%') order by id`, [version]);
  const L = (objekt: string) => lies(`select * from o_${objekt} where version = $1 and not geloescht order by id`, [modell]);
  const zeilen = { bauteile: await L('bauteil'), leistungen: await L('leistung'), geschosse: await L('geschoss'), raeume: await L('raum'), aufbauten: await L('aufbau'), schichten: await L('aufbau_schicht'), teile: await L('gebaeudeteil'), kgs: await lies('select * from o_kostengruppe where not geloescht') };
  const codes = planPositionen(zeilen), positionen = Object.fromEntries(codes.length ? (await c.query("select werte from kern_nachschlag where name = 'position' and werte->>'code' = any($1::text[])", [codes])).rows.map((r: { werte: Werte }) => [String(r.werte.code), r.werte]) : []) as Record<string, Werte>;
  const vorlagen = await lies('select * from o_leistungsvorlage where not geloescht order by reihe, id'); if (!vorlagen.length) return [];   // ohne den Leistungskatalog gibt es keine Reihenfolge
  const mit = (z: E) => alsGefuehrt(z, (feld) => (z.werte._stand as unknown as Record<string, { herkunft?: string }> | null)?.[feld]?.herkunft);
  const beteiligte = (await c.query("select pk.kontakt, k.name, coalesce(pk.aufgabe, '') as aufgabe from o_projekt_kontakt pk join o_kontakt k on k.id = pk.kontakt where pk.projekt = $1 and not pk.geloescht and not k.geloescht order by pk.id", [projekt])).rows as Beteiligt[];
  const lebt = (z: E) => !z.werte.geloescht;
  const f = planFolgen({ projekt, version, zeitplan, vorgaenge: vorgaenge.filter(lebt).map(mit), geloescht: vorgaenge.filter((z) => !lebt(z)), verbindungen: links.filter(lebt).map(mit), verbindungenGeloescht: links.filter((z) => !lebt(z)) }, planquelleAus(zeilen, positionen, vorlagen));
  return f.befehle({ neueKennung: randomUUID, jetzt: new Date().toISOString(), beteiligte }).map((b): Befehl => ({ ...b, id: randomUUID() } as Befehl));
}

/** Der Nachlauf dazu (nachlauf.ts): nur Projekte mit einem Plan aus dem Modell. Auch nach dem Löschen eines Balkens – die danach hängen dann an denen davor; ändern sich Leistungskatalog oder Vorgabe des Büros, sind es alle. */
const mitPlan = `select distinct v.projekt from o_vorgang v where not v.geloescht and v.kennung like '${AUS_MODELL}%'`;
export const PLAN_NACHLAUF: Nachlauf = {
  name: 'planfolgen', arbeit: planNachfuehren,
  alleProjekte: async (db) => (await db.query(mitPlan)).rows.map((z: { projekt: string }) => z.projekt),
  projekte: async (db, seit, bis) => (await db.query(`with n as (select distinct b.projekt_id, b.objekt in ('buero', 'leistungsvorlage') as alle from kern_befehl b where b.seq > $1 and b.seq <= $2 and (b.objekt = any($3) or b.objekt = 'leistungsvorlage' or (b.objekt = 'zeitplan' and b.werte ? 'folgt_modell')
      or (b.objekt = 'vorgang' and b.art not in ('anlegen', 'aendern') and b.benutzer_id <> $4) or (b.objekt in ('projekt', 'buero') and b.werte ? 'lv_folgt_modell')))
    ${mitPlan} and exists (select 1 from n where n.alle or n.projekt_id = v.projekt)`, [seit, bis, MODELLOBJEKTE, SYSTEM.id])).rows.map((z: { projekt: string }) => z.projekt),
};
