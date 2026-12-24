// Die LVs folgen dem Gebäudemodell (Entscheidung von Matthias, 24.12.2026): Hat sich am Modell eines Projekts etwas geändert, zieht der Server seine LVs nach –
// jedes, das in Bearbeitung ist und von selbst folgt. Ein eigener Vorgang des Systems nach dem Vorgang, der das Modell geändert hat (nachlauf.ts).
// Gerechnet wird mit denselben Funktionen wie im Browser (module/ava/lvfolgen.ts, modellplan.ts).
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { folgtVonSelbst, lvFolgen, type LvStand } from '../module/ava/lvfolgen';
import { lvStand } from '../module/ava/lvstand';
import { MODELL, bauteileInsLv, gliederungLesen, modellCodes } from '../module/ava/modellplan';
import { oeffnungenVon } from '../module/ava/uebermessung';
import { postenAus } from '../module/baukosten/rechnen';
import { gebaeudemodell } from '../module/gebaeudemodell/beipackzettel';
import { belegeAusZeilen } from '../module/gebaeudewissen/aussagen';
import { beziehungenAlsAussagen } from '../module/gebaeudewissen/darstellung';
import { belegstufe } from '../module/gebaeudewissen/gefuehrt';
import { raumTeile } from '../module/gebaeudewissen/raumansicht';
import { indexwertAus, loehneLesen, preisMitLohn, umrechnungFuerProjekt } from '../module/kataloge/umrechnung';
import type { Verbindung } from './db';
import type { Nachlauf } from './nachlauf';
import { kennzeichen } from './protokoll';

type E = { id: string; werte: Werte };
/** Woran sich ein LV aus dem Modell ändern kann. */
const MODELLOBJEKTE = ['bauteil', 'leistung', 'aufbau', 'aufbau_schicht', 'beziehung', 'raum', 'version', 'beleg'];
const RAUM = gebaeudemodell.objekte.find((m) => m.name === 'raum')!;

/** Die Befehle, die alle folgenden LVs eines Projekts auf den Stand der gültigen Version seines Gebäudemodells bringen. */
export async function lvsNachfuehren(c: Pick<Verbindung, 'query'>, projekt: string): Promise<Befehl[]> {
  const lies = async (sql: string, werte: unknown[]): Promise<E[]> => (await c.query(sql, werte)).rows.map((z: Werte) => ({ id: String(z.id), werte: z }));
  const lvs = await lies(`select l.* from o_lv l where l.projekt = $1 and not l.geloescht and exists (select 1 from o_lv_position p where p.lv = l.id and not p.geloescht and p.quelle like '${MODELL}|%') order by l.id`, [projekt]);
  const eltern = (await c.query('select p.lv_folgt_modell as projekt, (select b.lv_folgt_modell from o_buero b limit 1) as buero from o_projekt p where p.id = $1 and not p.geloescht', [projekt])).rows[0] as { projekt: string | null; buero: string | null } | undefined;
  // der Stand eines LV ergibt sich aus Versand, Angeboten und Auftrag (module/ava/lvstand.ts) – dieselbe Regel wie im Browser (ui/avadaten.ts)
  const angebote = Object.fromEntries((await c.query(`select a.lv, count(a.angeschrieben)::int as angeschrieben, count(*) filter (where a.eingang is not null or exists (select 1 from o_angebot_preis x where x.angebot = a.id and not x.geloescht))::int as eingegangen,
      coalesce(bool_or(a.beauftragt), false) as vergeben from o_angebot a where a.lv = any($1) and not a.geloescht group by a.lv`, [lvs.map((l) => l.id)])).rows.map((r: { lv: string; angeschrieben: number; eingegangen: number; vergeben: boolean }) => [r.lv, r]));
  const vonSelbst = (l: E) => folgtVonSelbst(l, lvStand({ angeschrieben: 0, eingegangen: 0, vergeben: false, ...angebote[l.id], aufgehoben: l.werte.status === 'aufgehoben', abgerechnet: false }), l.werte.folgt_modell || eltern?.projekt || eltern?.buero);
  if (!lvs.some(vonSelbst)) return [];
  const version = (await lies("select * from o_version where projekt = $1 and bereich = 'gebaeudemodell' and not geloescht order by gueltig desc nulls last, id limit 1", [projekt]))[0];
  if (!version) return [];
  const v = [version.id], [bauteile, leistungen, aufbauten, schichten, kgs, beziehungen, raeume, positionen, index, buero, pr] = [
    await lies('select * from o_bauteil where version = $1 and not geloescht order by id', v), await lies('select * from o_leistung where version = $1 and not geloescht order by id', v),
    await lies('select * from o_aufbau where version = $1 and not geloescht order by id', v), await lies('select * from o_aufbau_schicht where version = $1 and not geloescht order by id', v),
    await lies('select * from o_kostengruppe where not geloescht', []), await lies("select * from o_beziehung where version = $1 and not geloescht and (art = 'ersetzt' or (art = 'hat_aufbau' and von_art = 'raum'))", v),
    await lies('select * from o_raum where version = $1 and not geloescht order by id', v), await lies(`select * from o_lv_position where lv = any($1) and nachtrag is null and (not geloescht or quelle like '${MODELL}|%') order by id`, [lvs.map((l) => l.id)]),
    await lies('select * from o_baupreisindex where not geloescht', []), await lies('select * from o_buero limit 1', []), await lies('select * from o_projekt where id = $1', [projekt])];
  const posten = postenAus(bauteile, leistungen), je = Object.fromEntries(aufbauten.map((a) => [a.id, a])), codes = modellCodes(posten, je, schichten);
  const katalog = Object.fromEntries(codes.length ? (await c.query("select werte from kern_nachschlag where name = 'position' and werte->>'code' = any($1::text[])", [codes])).rows.map((r: { werte: Werte }) => [String(r.werte.code), r.werte]) : []) as Record<string, Werte>;
  const belegIds = [...new Set(beziehungen.filter((z) => z.werte.art === 'hat_aufbau').map((z) => String(z.werte.beleg)))];
  const belege = belegeAusZeilen(belegIds.length ? await lies('with recursive k as (select * from o_beleg where id = any($1) and not geloescht union select b.* from o_beleg b join k on b.id = k.loest_ab where not b.geloescht) select * from k', [belegIds]) : []);
  const gesagt = beziehungenAlsAussagen(RAUM, beziehungen.filter((z) => z.werte.art === 'hat_aufbau'), belege);
  const oeffnungen = oeffnungenVon(posten, bauteile, beziehungen.filter((z) => z.werte.art === 'ersetzt'), raeume.map((r) => ({ ...r, teile: raumTeile(gesagt, r.id) })));
  const reihe = index.map((x) => indexwertAus(x.werte)), loehne = loehneLesen(buero[0]?.werte.verrechnungsloehne), preis = (w: Werte) => preisMitLohn(w, 'ep_mittel', umrechnungFuerProjekt(reihe, w.preisstand, buero[0]?.werte, pr[0]?.werte), loehne);
  const stufen = new Map((await c.query('select id, stufe from o_beleg where projekt = $1 and not geloescht', [projekt])).rows.map((r: { id: string; stufe: string }) => [r.id, r.stufe]));
  const stufe = (b: E) => belegstufe({ werte: b.werte, ...kennzeichen(b.werte) }, 'menge', (id) => stufen.get(id));
  const plaene = new Map<string, LvStand['plan']>(), plan = (g: unknown) => { const k = String(g ?? ''); let p = plaene.get(k); if (!p) plaene.set(k, p = bauteileInsLv(posten, je, schichten, Object.fromEntries(kgs.map((k2) => [k2.id, k2])), katalog, preis, gliederungLesen(g), oeffnungen, stufe)); return p; };
  const { folgen } = lvFolgen(lvs.map((lv): LvStand => { const P = positionen.filter((p) => p.werte.lv === lv.id); return { lv, positionen: P.filter((p) => !p.werte.geloescht), geloescht: P.filter((p) => p.werte.geloescht), plan: plan(lv.werte.kosten_gliederung) }; }));
  const jetzt = new Date().toISOString();
  return folgen.filter((f) => vonSelbst(f.lv)).flatMap((f) => f.befehle({ neueKennung: randomUUID, jetzt }))
    .map((b): Befehl => ({ ...b, id: randomUUID(), herkunft: 'gebaeudemodell' } as Befehl));
}

/** Der Nachlauf dazu (nachlauf.ts): nur Projekte mit Positionen aus dem Modell; stellt das Büro das Folgen um, sind es alle. */
const mitPositionen = `select distinct p.projekt from o_lv_position p where not p.geloescht and p.quelle like '${MODELL}|%'`;
export const LV_NACHLAUF: Nachlauf = {
  name: 'lvfolgen', arbeit: lvsNachfuehren,
  alleProjekte: async (db) => (await db.query(mitPositionen)).rows.map((z: { projekt: string }) => z.projekt),
  projekte: async (db, seit, bis) => (await db.query(`with n as (select distinct b.projekt_id, b.objekt = 'buero' as buero from kern_befehl b where b.seq > $1 and b.seq <= $2 and (b.objekt = any($3) or (b.objekt = 'lv' and b.werte ?| array['status', 'folgt_modell'])
      or (b.objekt = 'angebot' and (b.art <> 'aendern' or b.werte ?| array['angeschrieben', 'eingang', 'beauftragt'])) or (b.objekt = 'projekt' and b.werte ?| array['lv_folgt_modell', 'regionalfaktor']) or (b.objekt = 'buero' and b.werte ?| array['lv_folgt_modell'])))
    ${mitPositionen} and exists (select 1 from n where n.buero or n.projekt_id = p.projekt)`, [seit, bis, MODELLOBJEKTE])).rows.map((z: { projekt: string }) => z.projekt),
};
