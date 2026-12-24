// Ein neuer Katalog stößt eine Neuberechnung an (Plan-Dokument, Punkt 18; Konzept: „Änderungen an einer Information aktualisieren alle davon
// abhängigen Eigenschaften und Berechnungen“). Was das Programm in den Gebäudemodellen führt – Bauteile, Aufbauten, Schichten und Leistungen aus dem
// Gebäudewissen, das Raumbuch, der Rückbau –, folgt auch aus Baukasten, Positionen, Bestandsaufbauten, Baustoffen und Kostengruppen. Welche
// Kataloge das sind und für welchen Stand gerechnet ist, steht an `kern_katalog`; bricht der Server mittendrin ab, geht es beim nächsten Start weiter.
import type { Modulregister } from '../kern/modul';
import { SYSTEM, type Db } from './db';
import { abbruchArbeit, raumbuchArbeit } from './gebaeudemodell';
import { wissenArbeit } from './gebaeudewissen';
import { arbeitAusfuehren } from './protokoll';

const NACHSCHLAG = ['bauteilvorlage', 'position', 'bestandsaufbau'], OBJEKTE = ['baustoff', 'kostengruppe'];
/** Folgt aus diesem Katalog etwas in den Gebäudemodellen? */
export const wirktAufModelle = (k: { nachschlag?: string; objekt?: string }): boolean => NACHSCHLAG.includes(k.nachschlag ?? '') || OBJEKTE.includes(k.objekt ?? '');
export const NACHRECHNEN_HINWEIS = 'Was das Programm in den Gebäudemodellen führt, wird danach im Hintergrund nachgerechnet. Von Hand Eingetragenes bleibt.';
let laeuft: Promise<unknown> = Promise.resolve();

/** Rechnet jedes Gebäudemodell nach, wenn seit dem letzten Mal einer seiner Kataloge neu eingespielt wurde – je Version ein Vorgang des Systems,
 *  einer nach dem anderen. Gibt zurück, wie viele Versionen gerechnet wurden. `fehler`: Eine Version, die sich nicht rechnen lässt, hält die anderen nicht auf. */
export function modelleNachrechnen(db: Db, register: Modulregister, e: { nachBefehlen: () => void; fehler: (version: string, grund: unknown) => void }): Promise<number> {
  const lauf = laeuft.then(async () => {
    const ids = register.kataloge.filter(wirktAufModelle).map((k) => k.id);
    const neu = (await db.query('select id, eingespielt::text as stand from kern_katalog where id = any($1) and gerechnet is distinct from eingespielt', [ids])).rows as { id: string; stand: string }[];
    if (!neu.length) return 0;
    const versionen = (await db.query(`select v.id from o_version v join o_projekt p on p.id = v.projekt where v.bereich = 'gebaeudemodell' and not v.geloescht and not p.geloescht
      and (exists (select 1 from o_angabe a where a.version = v.id and not a.geloescht) or exists (select 1 from o_bauteil b where b.version = v.id and not b.geloescht)) order by v.id`)).rows as { id: string }[];
    for (const v of versionen) {
      try { await arbeitAusfuehren(db, register, SYSTEM, [wissenArbeit(v.id), raumbuchArbeit(v.id), abbruchArbeit(v.id)]); e.nachBefehlen(); } catch (grund) { e.fehler(v.id, grund); }
    }
    for (const k of neu) await db.query('update kern_katalog set gerechnet = $2::timestamptz where id = $1', [k.id, k.stand]);
    return versionen.length;
  });
  laeuft = lauf.catch(() => undefined);
  return lauf;
}
