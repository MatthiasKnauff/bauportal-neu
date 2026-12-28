// Die Fenster- & Türliste legt ihre Bauteile im Gebäudemodell an (Entscheidung von Matthias, 24.12.2026) – solange das Modell keine Fenster bzw. Türen aus einem
// Plan oder aus den Angaben zum Gebäude kennt; sonst stünde dasselbe Fenster zweimal da. Kommt später ein Plan dazu, gehen die aus der Liste wieder (zurückholbar).
// Geschrieben wird wie bei jedem Eingang: ein Beleg je Liste, das Bauteil als Gegenstand, seine Werte als Aussagen und Verbindungen für den geplanten Zustand
// (module/ava/listenmodell.ts, module/gebaeudewissen/eingabe.ts).
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { Befehl, Vorlage, Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { AUS_LISTE, LISTENBELEG, ORT_UND_MASS, bauteilAusEintrag, ortImModell } from '../module/ava/listenmodell';
import type { Gattung } from '../module/ava/tueren';
import { heuteBerlin } from '../kern/datum';
import { gebaeudemodell } from '../module/gebaeudemodell/beipackzettel';
import { alsAussagen } from '../module/gebaeudewissen/eingabe';
import type { Nachlauf } from './nachlauf';

const BAUTEIL = gebaeudemodell.objekte.find((m) => m.name === 'bauteil')!;
const HERKUNFT_LISTE = 'liste';
type Z = Werte & { id: string; geloescht: boolean };

/** Die Befehle, die das Gebäudemodell eines Projekts auf den Stand dieser Liste bringen. `neu`: die Startversion, die eine andere Liste desselben Projekts schon anlegt. */
export async function listeNachfuehren(c: Pick<PoolClient, 'query'>, liste: string, neu: { version?: string } = {}): Promise<Befehl[]> {
  const lies = async (sql: string, werte: unknown[]) => (await c.query(sql, werte)).rows as Z[], alsZeile = (z: Z) => ({ id: z.id, werte: z as Werte, geloescht: z.geloescht }) as unknown as Zeile;
  const kopf = (await lies('select * from o_tuerliste where id = $1', [liste]))[0]; if (!kopf) return [];
  const projekt = kopf.projekt as string;
  const eintraege = await lies('select * from o_tuer where liste = $1 order by id', [liste]), kennungen = eintraege.map((e) => AUS_LISTE + e.id);
  let version = (await lies("select * from o_version where projekt = $1 and bereich = 'gebaeudemodell' and gueltig and not geloescht limit 1", [kopf.projekt]))[0]?.id ?? neu.version;
  const alle = version ? await lies("select * from o_bauteil where version = $1 and (kennung = any($2) or (not geloescht and art in ('fenster', 'tuer') and kennung <> ''))", [version, kennungen]) : [];
  const eigene = new Map(alle.filter((b) => String(b.kennung).startsWith(AUS_LISTE)).map((b) => [String(b.kennung), b])), kennt = new Set(alle.filter((b) => !String(b.kennung).startsWith(AUS_LISTE)).map((b) => b.art as Gattung));
  // wer schon aus dem Modell übernommen ist, hat sein Bauteil
  const verweise = new Map((await lies('select id, kennung, geloescht from o_bauteil where id = any($1)', [eintraege.map((e) => e.bauteil).filter(Boolean)])).map((b) => [b.id, b]));
  const vonHier = (e: Z) => { const b = verweise.get(String(e.bauteil ?? '')); return !b || b.geloescht || String(b.kennung ?? '').startsWith(AUS_LISTE); };
  const geschosse = version ? (await lies('select * from o_geschoss where version = $1 and not geloescht', [version])).map(alsZeile) : [], raeume = version ? (await lies('select * from o_raum where version = $1 and not geloescht', [version])).map(alsZeile) : [];
  const soll = kopf.geloescht ? [] : eintraege.flatMap((e) => { if (e.geloescht || !vonHier(e)) return []; const s = bauteilAusEintrag(e, ortImModell(e, geschosse, raeume)); return s && !kennt.has(s.gattung) ? [{ e, werte: s.werte }] : []; });

  const befehle: Vorlage[] = [], bleibt = new Set(soll.map((s) => AUS_LISTE + s.e.id));
  if (soll.length) {
    if (!version) { version = neu.version = randomUUID(); befehle.push({ objekt: 'version', art: 'anlegen', objektId: version, werte: { projekt, bereich: 'gebaeudemodell', name: 'Startversion', gueltig: true } }); }
    const da = (await lies('select * from o_beleg where projekt = $1 and kennung = $2 and not geloescht limit 1', [kopf.projekt, LISTENBELEG + liste]))[0], beleg = da?.id ?? randomUUID(), quelle = String(kopf.name || 'Fenster- & Türliste');
    if (!da) befehle.push({ objekt: 'beleg', art: 'anlegen', objektId: beleg, werte: { projekt, quelle, methode: 'entscheidung', stufe: 'B', datum: heuteBerlin(), kennung: LISTENBELEG + liste } });
    else if (da.quelle !== quelle) befehle.push({ objekt: 'beleg', art: 'aendern', objektId: beleg, werte: { quelle } });
    const ids = [...eigene.values()].map((b) => b.id), nach = (l: Z[], feld: string) => { const m = new Map<string, Zeile[]>(); for (const z of l) { const k = String(z[feld]); (m.get(k) ?? m.set(k, []).get(k)!).push(alsZeile(z)); } return m; };
    const angaben = nach(ids.length ? await lies("select * from o_angabe where traeger = any($1) and not geloescht", [ids]) : [], 'traeger'), beziehungen = nach(ids.length ? await lies('select * from o_beziehung where von = any($1) and not geloescht', [ids]) : [], 'von');
    const bestand = { zeile: (_o: string, id: string) => { const b = [...eigene.values()].find((x) => x.id === id); return b && alsZeile(b); }, aussagen: (id: string) => angaben.get(id) ?? [], beziehungen: (id: string) => beziehungen.get(id) ?? [], quelle: () => quelle, neueKennung: randomUUID };
    for (const { e, werte } of soll) {
      const b = eigene.get(AUS_LISTE + e.id), id = b?.id ?? randomUUID(), { name = '', ...gesagt } = werte;
      if (b?.geloescht) befehle.push({ objekt: 'bauteil', art: 'wiederherstellen', objektId: id });
      const v: Vorlage = b ? { objekt: 'bauteil', art: 'aendern', objektId: id, werte: { ...(b.name !== name ? { name } : {}), ...gesagt } as Werte }
        : { objekt: 'bauteil', art: 'anlegen', objektId: id, werte: { projekt, version, kennung: AUS_LISTE + e.id, name, ...Object.fromEntries(Object.entries(gesagt).filter(([, w]) => w != null)) } };
      befehle.push(...alsAussagen(BAUTEIL, v, bestand, { beleg, zustand: 'ziel', fest: true }).befehle);
      if (e.bauteil !== id) befehle.push({ objekt: 'tuer', art: 'aendern', objektId: e.id, werte: { bauteil: id } });
    }
  }
  for (const b of eigene.values()) if (!b.geloescht && !bleibt.has(String(b.kennung))) {
    befehle.push({ objekt: 'bauteil', art: 'loeschen', objektId: b.id });
    const e = eintraege.find((x) => x.bauteil === b.id); if (e && !e.geloescht) befehle.push({ objekt: 'tuer', art: 'aendern', objektId: e.id, werte: { bauteil: null } });
  }
  return befehle.map(({ vorgang: _v, ...b }) => ({ ...b, id: randomUUID(), herkunft: HERKUNFT_LISTE }) as Befehl);
}
/** Der Nachlauf dazu (nachlauf.ts): Wer die Liste schreibt, braucht kein Recht am Gebäudemodell. Angestoßen von einer Liste und ihren Einträgen – und wenn im Modell
 *  anders ist, wovon abhängt, ob sie ihre Bauteile selbst anlegt (ein Plan bringt Fenster, eine andere Version wird gültig). Listen von früher bekommen ihre
 *  Bauteile, sobald sich daran etwas ändert. */
export const LISTEN_NACHLAUF: Nachlauf = {
  name: 'fensterliste',
  projekte: async (db, seit, bis) => (await db.query(`select distinct b.projekt_id as projekt from kern_befehl b where b.seq > $1 and b.seq <= $2 and b.herkunft is distinct from $4 and exists (select 1 from o_tuerliste l where l.projekt = b.projekt_id)
    and ((b.objekt = 'tuer' and (b.art <> 'aendern' or b.werte ?| $3)) or (b.objekt = 'tuerliste' and b.art <> 'anlegen') or (b.objekt = 'bauteil' and b.art <> 'aendern') or (b.objekt = 'version' and (b.art <> 'aendern' or b.werte ? 'gueltig')))`, [seit, bis, ORT_UND_MASS, HERKUNFT_LISTE])).rows.map((z: { projekt: string }) => z.projekt),
  arbeit: async (c, projekt) => { const l: Befehl[] = [], neu = {}; for (const { id } of (await c.query('select id from o_tuerliste where projekt = $1 order by id', [projekt])).rows as { id: string }[]) l.push(...await listeNachfuehren(c, id, neu)); return l; },
};
