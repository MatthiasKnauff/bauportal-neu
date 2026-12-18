// Eigene Abweichung von einer Zu-tun-Regel (Mein Konto → Meldungen): je Person und Art genau ein Eintrag (05.12.2026). Zwei Einträge für
// dieselbe Art (z. B. zweimal „Diese Art nicht mehr zeigen“ aus zwei Fenstern) widersprachen sich: die Auswahl zeigte den einen, gerechnet
// wurde mit dem anderen – „für mich“ sprang zurück. Deshalb: ein zweiter wird nicht angelegt; schon vorhandene doppelte räumt der Start auf.
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { SYSTEM, type Db } from './db';
import { Ablehnung, befehlAusfuehren, regelAnmelden } from './protokoll';

export function zutunRegelAnmelden(): void {
  regelAnmelden('zutun_eigen', 'einmal', {
    async vor(c, b, vorher, werte) {
      if (b.art !== 'anlegen' && b.art !== 'wiederherstellen') return;
      const w = { ...(vorher ?? {}), ...(werte ?? {}) };
      if ((await c.query('select 1 from o_zutun_eigen where benutzer = $1 and regel = $2 and id <> $3 and not geloescht', [w.benutzer, w.regel, b.objektId])).rowCount)
        throw new Ablehnung('Für diese Art gibt es schon eine eigene Einstellung – bitte die vorhandene ändern');
    },
  });
}

/** Das alte „an“ eigener Abweichungen wird „wie“ (aus · nur Liste) – einmal, beim Start (05.12.2026) */
export async function zutunEigenWie(db: Db, register: Modulregister): Promise<void> {
  for (const z of (await db.query("select id, an from o_zutun_eigen where coalesce(wie, '') = '' and an is not null and not geloescht and not exists (select 1 from kern_befehl k where k.objekt = 'zutun_eigen' and k.objekt_id = o_zutun_eigen.id and k.werte ? 'wie')")).rows)
    await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'zutun_eigen', art: 'aendern', objektId: String(z.id), werte: { wie: z.an === true ? 'liste' : 'aus' } });
}

/** Doppelte eigene Abweichungen zusammenführen: es bleibt die zuletzt geänderte (Grundausstattung, beim Start). */
export async function zutunDoppelteAufraeumen(db: Db, register: Modulregister): Promise<void> {
  const doppelt = (await db.query(`select e.id, e.benutzer, e.regel, coalesce((select max(seq) from kern_befehl k where k.objekt = 'zutun_eigen' and k.objekt_id = e.id), 0) as seq
    from o_zutun_eigen e where not e.geloescht and (e.benutzer, e.regel) in (select benutzer, regel from o_zutun_eigen where not geloescht group by 1, 2 having count(*) > 1)
    order by e.benutzer, e.regel, seq desc`)).rows as { id: string; benutzer: string; regel: string }[];
  const schon = new Set<string>();
  for (const z of doppelt) {
    const k = `${z.benutzer}|${z.regel}`;
    if (!schon.has(k)) { schon.add(k); continue; }
    await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'zutun_eigen', art: 'loeschen', objektId: String(z.id) });
  }
}

/** Einmal alle persönlichen Benachrichtigungen auf den Bürostandard (Matthias, 18.12.2026): Reste aus älteren Programmständen weg – eigene
 *  Abweichungen je Regel und selbst zusammengesteckte Regeln, über das Protokoll (rückgängig machbar). Die Regler je Projekt bleiben (die stellt
 *  das Büro ein). Bei Janine Knust nur „Projekte anderer“ zurück auf meine Projekte, ihre übrigen Einstellungen bleiben (seine Vorgabe).
 *  Was nach dem Stichtag jemand einstellt, bleibt. Wird nach der Freigabe wieder entfernt. */
const BUEROSTANDARD_BIS = '2026-12-18T13:00:00+01:00';
export async function zutunAufBuerostandard(db: Db, register: Modulregister): Promise<void> {
  const nurProjekte = { zutun_eigen: '', zutun_zusatz: 'meine' } as const;
  for (const objekt of ['zutun_eigen', 'zutun_zusatz'] as const) {
    const alt = (await db.query(`select o.id, o.projekte, exists (select 1 from o_benutzer b where b.id = o.benutzer and lower(b.name) = 'janine knust') as ausnahme
      from o_${objekt} o where not o.geloescht
      and coalesce((select max(k.zeit) from kern_befehl k where k.objekt = $1 and k.objekt_id = o.id), '-infinity') < $2`, [objekt, BUEROSTANDARD_BIS])).rows as { id: string; projekte: string | null; ausnahme: boolean }[];
    for (const z of alt) {
      if (!z.ausnahme) await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt, art: 'loeschen', objektId: String(z.id) });
      else if (z.projekte === 'alle') await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt, art: 'aendern', objektId: String(z.id), werte: { projekte: nurProjekte[objekt] } });
    }
  }
}

/** Einmal alle alten Prüfpflicht-To-dos weg (Matthias, 18.12.2026): offene, aus dem Posteingang als „Prüfpflicht“ angelegte To-dos von vor
 *  heute – sie standen bei allen unter „To-dos anderer“. Über das Protokoll (rückgängig machbar). Wird nach der Freigabe wieder entfernt. */
export async function altePruefpflichtenWeg(db: Db, register: Modulregister): Promise<void> {
  const alt = (await db.query(`select a.id from o_aufgabe a where not a.geloescht and a.erledigt is not true and a.notiz like 'Prüfpflicht:%'
    and coalesce((select min(k.zeit) from kern_befehl k where k.objekt = 'aufgabe' and k.objekt_id = a.id), '-infinity') < '2026-12-18T00:00:00+01:00'`)).rows as { id: string }[];
  for (const z of alt) await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'aufgabe', art: 'loeschen', objektId: String(z.id) });
}
