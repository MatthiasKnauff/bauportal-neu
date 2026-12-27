// Ein neuer Katalog stößt eine Neuberechnung an (Plan-Dokument, Punkt 18; Konzept: „Änderungen an einer Information aktualisieren alle davon
// abhängigen Eigenschaften und Berechnungen“). Was das Programm in den Gebäudemodellen führt – Bauteile, Aufbauten, Schichten und Leistungen aus dem
// Gebäudewissen, das Raumbuch, der Rückbau –, folgt auch aus Baukasten, Positionen, Bestandsaufbauten, Baustoffen und Kostengruppen. Welche
// Kataloge das sind und für welchen Stand gerechnet ist, steht an `kern_katalog`; bricht der Server mittendrin ab, geht es beim nächsten Start weiter.
// Ebenso ein neues Programm (Entscheidung von Matthias, 24.12.2026): Was es anders oder mehr führt, steht nach dem Update in allen Häusern gleich da.
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { SYSTEM, type Db } from './db';
import { abbruchArbeit, kostengruppenArbeit, raumbuchArbeit } from './gebaeudemodell';
import { wissenArbeit } from './gebaeudewissen';
import { arbeitAusfuehren, vorgangAusfuehren } from './protokoll';
import { ASSISTENT } from './uebernahme';
import { ZENSUS, umgebungenAuffrischen } from './zensus';

const NACHSCHLAG = ['bauteilvorlage', 'position', 'bestandsaufbau', 'haeufigkeit', ZENSUS], OBJEKTE = ['baustoff', 'kostengruppe'];
/** Folgt aus diesem Katalog etwas in den Gebäudemodellen? */
export const wirktAufModelle = (k: { nachschlag?: string; objekt?: string }): boolean => NACHSCHLAG.includes(k.nachschlag ?? '') || OBJEKTE.includes(k.objekt ?? '');
export const NACHRECHNEN_HINWEIS = 'Was das Programm in den Gebäudemodellen führt, wird danach im Hintergrund nachgerechnet. Von Hand Eingetragenes bleibt.';
let laeuft: Promise<unknown> = Promise.resolve();
const PROGRAMM = 'modelle.programm', OHNE_SCHAETZUNG = 'modelle.ohne_assistent';
const gemerkt = async (db: Db, was: string) => (await db.query('select wert from kern_meta where schluessel = $1', [was])).rows[0]?.wert as string | undefined;
const merken = (db: Db, was: string, wert: string) => db.query('insert into kern_meta (schluessel, wert) values ($1, $2) on conflict (schluessel) do update set wert = excluded.wert', [was, wert]);
interface Lauf { nachBefehlen: () => void; fehler: (version: string, grund: unknown) => void }

/** Die Bauteile, die der frühere Assistent geschätzt hat, gehen überall (Entscheidung von Matthias, 24.12.2026) – einmal, je Version ein Vorgang des
 *  Systems; ihre Aufbauten gehen mit, wenn sie sonst nirgends gebraucht werden. Woran jemand selbst etwas eingetragen hat, das bleibt, ebenso
 *  Geschosse und Räume (Räume waren eingetippt, an Geschossen hängt anderes). Im Papierkorb lässt sich alles zurückholen. */
async function geschaetzteBauteileEntfernen(db: Db, register: Modulregister, e: Lauf): Promise<void> {
  if (await gemerkt(db, OHNE_SCHAETZUNG)) return;
  // selbst eingetragen: ein Feld ohne die Marke „geschätzt“, das nicht schon beim Anlegen (leer) dastand
  const selbst = (z: string) => `exists (select 1 from jsonb_each(${z}._stand) f where coalesce(f.value->>'herkunft', '') <> 'geschaetzt' and f.value->>'seq' <> ${z}._stand->'kennung'->>'seq')`;
  const geschaetzt = `x.kennung like '${ASSISTENT}%' and not x.geloescht and not ${selbst('x')} and not exists (select 1 from o_angabe a where a.traeger = x.id and not a.geloescht)`;
  const zeilen = (await db.query(`select x.id, x.version from o_bauteil x where ${geschaetzt} order by x.version, x.id`)).rows as { id: string; version: string }[];
  const weg = (objekt: string, ids: string[]): Befehl[] => ids.map((objektId) => ({ id: randomUUID(), objekt, art: 'loeschen', objektId, herkunft: 'gebaeudewissen' }));
  let alle = true;
  for (const version of new Set(zeilen.map((z) => z.version))) {
    const bauteile = zeilen.filter((z) => z.version === version).map((z) => z.id);
    // ihre Aufbauten: soweit sie danach niemand mehr braucht (ein Bauteil, das bleibt, ein Raum, eine Leistung, der Wärmeschutz)
    const aufbauten = (await db.query(`select x.id from o_aufbau x where x.version = $1 and ${geschaetzt} and not exists (select 1 from o_aufbau_schicht s where s.aufbau = x.id and not s.geloescht and ${selbst('s')})
      and not exists (select 1 from o_bauteil b where b.aufbau = x.id and not b.geloescht and not (b.id = any($2))) and not exists (select 1 from o_leistung l where l.aufbau = x.id and not l.geloescht)
      and not exists (select 1 from o_raum r where x.id in (r.boden, r.wand, r.wand_rest, r.decke) and not r.geloescht) and not exists (select 1 from o_beziehung y where y.nach = x.id and y.art = 'hat_aufbau' and not y.geloescht and not (y.von = any($2)))
      and not exists (select 1 from o_aufbau k where k.ursprung = x.id and not k.geloescht)`, [version, bauteile])).rows.map((r) => r.id as string);
    const schichten = (await db.query('select id from o_aufbau_schicht where aufbau = any($1) and not geloescht', [aufbauten])).rows.map((r) => r.id as string);
    try { await vorgangAusfuehren(db, register, SYSTEM, [...weg('bauteil', bauteile), ...weg('aufbau_schicht', schichten), ...weg('aufbau', aufbauten)]); e.nachBefehlen(); } catch (grund) { alle = false; e.fehler(version, grund); }
  }
  if (alle) await merken(db, OHNE_SCHAETZUNG, 'ja');
}

/** Rechnet jedes Gebäudemodell nach, wenn seit dem letzten Mal einer seiner Kataloge neu eingespielt wurde oder ein anderes Programm läuft
 *  (`programm`: Nummer und Zeitpunkt des Builds) – je Version ein Vorgang des Systems, einer nach dem anderen. Gibt zurück, wie viele Versionen
 *  gerechnet wurden. `fehler`: Eine Version, die sich nicht rechnen lässt, hält die anderen nicht auf. */
export function modelleNachrechnen(db: Db, register: Modulregister, e: Lauf & { programm: string }): Promise<number> {
  const lauf = laeuft.then(async () => {
    const ids = register.kataloge.filter(wirktAufModelle).map((k) => k.id);
    const neu = (await db.query('select id, eingespielt::text as stand from kern_katalog where id = any($1) and gerechnet is distinct from eingespielt', [ids])).rows as { id: string; stand: string }[];
    if (!neu.length && await gemerkt(db, PROGRAMM) === e.programm) return 0;
    await geschaetzteBauteileEntfernen(db, register, e);
    // ein neuer Zensus: erst die Auszüge an den Projekten, dann rechnen die Modelle mit ihnen
    if (neu.some((k) => k.id === ZENSUS) && await umgebungenAuffrischen(db, register)) e.nachBefehlen();
    const versionen = (await db.query(`select v.id from o_version v join o_projekt p on p.id = v.projekt where v.bereich = 'gebaeudemodell' and not v.geloescht and not p.geloescht
      and (exists (select 1 from o_angabe a where a.version = v.id and not a.geloescht) or exists (select 1 from o_bauteil b where b.version = v.id and not b.geloescht)) order by v.id`)).rows as { id: string }[];
    for (const v of versionen) {
      try { await arbeitAusfuehren(db, register, SYSTEM, [kostengruppenArbeit(v.id), wissenArbeit(v.id), raumbuchArbeit(v.id), abbruchArbeit(v.id)]); e.nachBefehlen(); } catch (grund) { e.fehler(v.id, grund); }
    }
    for (const k of neu) await db.query('update kern_katalog set gerechnet = $2::timestamptz where id = $1', [k.id, k.stand]);
    await merken(db, PROGRAMM, e.programm);
    return versionen.length;
  });
  laeuft = lauf.catch(() => undefined);
  return lauf;
}
