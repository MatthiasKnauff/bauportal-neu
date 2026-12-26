// Der Wärmeschutznachweis folgt der Hülle des Gebäudemodells (Entscheidungen von Matthias, 22. und 25.12.2026): Ändert sich das Modell eines Projekts, stehen in jedem
// seiner Nachweise die Bauteile der Hülle – je Aufbau und Art eine Zeile. Ein eigener Vorgang des Systems (nachlauf.ts), gerechnet mit denselben Funktionen wie im Browser
// (module/waermeschutz/huelle.ts). Was jemand an der Zeile selbst gewählt hat (Maßnahme, Art, Name), bleibt. Ein eingereichter Nachweis steht fest.
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { MODELL_HERKUNFT, alsGefuehrt } from '../module/bauzeitenplan/planfolgen';
import { neuesBauteil } from '../module/waermeschutz/beipackzettel';
import { bauteil } from '../module/gebaeudemodell/beipackzettel';
import { belegeAusZeilen } from '../module/gebaeudewissen/aussagen';
import { heuteAus } from '../module/gebaeudewissen/darstellung';
import { HUELLE, huelleAus, wsZustand } from '../module/waermeschutz/huelle';
import { grundlagen } from '../module/waermeschutz/nachweis';
import type { Verbindung } from './db';
import type { Nachlauf } from './nachlauf';

type E = { id: string; werte: Werte };
const MODELLOBJEKTE = ['bauteil', 'geschoss', 'aufbau', 'aufbau_schicht', 'gebaeude', 'beziehung', 'angabe', 'version', 'ws_nachweis'];

export async function waermeNachfuehren(c: Pick<Verbindung, 'query'>, projekt: string): Promise<Befehl[]> {
  const lies = async (sql: string, werte: unknown[] = []): Promise<E[]> => (await c.query(sql, werte)).rows.map((z: Werte) => ({ id: String(z.id), werte: z }));
  const nachweise = await lies("select * from o_version where projekt = $1 and bereich = 'waermeschutz' and not geloescht order by id", [projekt]); if (!nachweise.length) return [];
  const modell = (await lies("select * from o_version where projekt = $1 and bereich = 'gebaeudemodell' and not geloescht order by gueltig desc nulls last, id limit 1", [projekt]))[0]?.id; if (!modell) return [];
  const L = (objekt: string, mehr = '') => lies(`select * from o_${objekt} where version = $1 and not geloescht ${mehr} order by id`, [modell]);
  const bauteile = await L('bauteil'), geschosse = await L('geschoss'), ersetzt = await L('beziehung', "and art = 'ersetzt'"), aufbauten = new Map((await L('aufbau')).map((a) => [a.id, a])), schichten = new Map<string, Werte[]>();
  for (const s of await L('aufbau_schicht')) { const k = String(s.werte.aufbau); (schichten.get(k) ?? schichten.set(k, []).get(k)!).push(s.werte); }
  // Zeigt eine Planung an derselben Wand schon Geplantes, stehen ihre Felder für „geplant“ – hier steht, wie sie heute ist
  const gruppiert = (l: E[], feld: string) => { const je = new Map<string, E[]>(); for (const x of l) { const k = String(x.werte[feld] ?? ''); (je.get(k) ?? je.set(k, []).get(k)!).push(x); } return (id: string) => je.get(id) ?? []; };
  const angaben = gruppiert(await L('angabe', "and traeger_art = 'bauteil'"), 'traeger'), beziehungen = gruppiert(await L('beziehung', "and von_art = 'bauteil'"), 'von'), belege = belegeAusZeilen(await lies('select * from o_beleg where projekt = $1 and not geloescht', [projekt]));
  const heutige = heuteAus(bauteil, bauteile, { angaben, beziehungen, belege: () => belege }), heute = new Map(heutige.map((b) => [b.id, String(b.werte.aufbau ?? '')]));
  const dachform = (await L('gebaeude'))[0]?.werte.dachform, aus: Befehl[] = [];
  for (const v of nachweise) {
    const n = (await lies('select * from o_ws_nachweis where version = $1 and not geloescht order by id limit 1', [v.id]))[0]?.werte, g = grundlagen(n); if (g.eingereicht) continue;
    const huelle = huelleAus({ bauteile: wsZustand(n) === 'bestand' ? heutige : bauteile, heute, geschosse, ersetzt, aufbau: (id) => aufbauten.get(id), schichten: (id) => schichten.get(id) ?? [], dachform, zustand: wsZustand(n), neubau: g.vorhaben === 'neubau' });
    const da = (await lies('select * from o_ws_bauteil where version = $1 and not geloescht order by id', [v.id])).map((z) => alsGefuehrt(z, (feld) => (z.werte._stand as unknown as Record<string, { herkunft?: string }> | null)?.[feld]?.herkunft));
    // Arbeitsstände von früher (Kopien im Wärmeschutz) stehen für den Aufbau, aus dem sie entstanden sind
    const kopien = new Map((await lies('select id, ursprung from o_aufbau where id = any($1::uuid[]) and ursprung is not null', [da.map((z) => z.werte.aufbau).filter(Boolean)])).map((a) => [a.id, String(a.werte.ursprung)]));
    const belegt = new Set<string>(), alle: { werte: Record<string, unknown> }[] = [...da];
    for (const z of huelle.zeilen) {
      const zeile = da.find((x) => x.werte.kennung === z.kennung) ?? da.find((x) => !belegt.has(x.id) && !String(x.werte.kennung ?? '').startsWith(HUELLE) && (x.werte.aufbau === z.aufbau || kopien.get(String(x.werte.aufbau)) === z.aufbau));
      if (zeile) {
        belegt.add(zeile.id);
        if (!String(zeile.werte.kennung ?? '').startsWith(HUELLE)) continue;   // von Hand oder von früher: steht schon für diesen Aufbau
        const neu = Object.fromEntries(Object.entries({ name: z.name, typ: z.typ, massnahme: z.massnahme }).filter(([f, w]) => zeile.gefuehrt(f) && String(zeile.werte[f] ?? '') !== w));
        if (Object.keys(neu).length) aus.push({ id: randomUUID(), objekt: 'ws_bauteil', art: 'aendern', objektId: zeile.id, herkunft: MODELL_HERKUNFT, herkunftFelder: Object.keys(neu), werte: neu } as unknown as Befehl);
        continue;
      }
      const werte = { projekt, version: v.id, ...neuesBauteil(alle, z.typ), name: z.name, massnahme: z.massnahme, aufbau: z.aufbau, kennung: z.kennung };
      alle.push({ werte }); aus.push({ id: randomUUID(), objekt: 'ws_bauteil', art: 'anlegen', objektId: randomUUID(), herkunft: MODELL_HERKUNFT, herkunftFelder: ['name', 'typ', 'massnahme'], werte } as unknown as Befehl);
    }
    // was nicht mehr zur Hülle gehört, geht (aus dem Papierkorb zurückzuholen); was jemand selbst angelegt hat, bleibt
    for (const z of da) if (String(z.werte.kennung ?? '').startsWith(HUELLE) && !belegt.has(z.id)) aus.push({ id: randomUUID(), objekt: 'ws_bauteil', art: 'loeschen', objektId: z.id } as unknown as Befehl);
  }
  return aus;
}

/** Ein neuer Nachweis bekommt seine Bauteile gleich; einer von früher, sobald sich an ihm oder am Gebäudemodell etwas ändert. */
export const WAERME_NACHLAUF: Nachlauf = {
  name: 'waermefolgen', arbeit: waermeNachfuehren,
  projekte: async (db, seit, bis) => (await db.query(`select distinct v.projekt from o_version v where v.bereich = 'waermeschutz' and not v.geloescht
    and exists (select 1 from kern_befehl b where b.seq > $1 and b.seq <= $2 and b.projekt_id = v.projekt and b.objekt = any($3))`, [seit, bis, MODELLOBJEKTE])).rows.map((z: { projekt: string }) => z.projekt),
};
