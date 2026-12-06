// Kostensatz aus dem Gehalt (wie bisher): Ändern sich Gehalt (Personal), Wochenstunden, Arbeitstage oder Urlaub (Arbeitszeitmodell) oder die
// Einstellungen Personal, zieht das Bauportal den Stundensatz im Arbeitszeitmodell nach – als Folgebefehl im selben Schritt (Rückgängig wie immer).
// Ohne Gehalt bleibt der Satz, wie er von Hand steht.
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import { kennungen } from '../kern/werttext';
import { PERSONAL_EINSTELLUNG_ID } from '../module/personal/beipackzettel';
import { kostensatz, personalwerte } from '../module/personal/kostensatz';
import { ALLES_GESEHEN, regelAnmelden } from './protokoll';
import type { Verbindung } from './db';

const ARBEITSZEIT = ['soll_woche', 'tage', 'urlaub'];

async function nachziehen(c: Verbindung, benutzer: string[]): Promise<Befehl[]> {
  if (!benutzer.length) return [];
  const e = personalwerte((await c.query('select ag_pct, ausfall_pct, feiertage from o_personal_einstellung where id = $1', [PERSONAL_EINSTELLUNG_ID])).rows[0]);
  const zeilen = (await c.query(`select z.id, z.soll_woche, z.tage, z.urlaub, z.satz, p.gehalt from o_zeit_person z join o_personal_person p on p.benutzer = z.benutzer and not p.geloescht
    where not z.geloescht and z.benutzer = any($1::uuid[])`, [benutzer])).rows;
  return zeilen.flatMap((z): Befehl[] => {
    const k = kostensatz(Number(z.gehalt), { soll: Number(z.soll_woche), tage: kennungen(z.tage).length, urlaub: Number(z.urlaub) }, e);
    return k == null || Number(z.satz) === k ? [] : [{ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'zeit_person', art: 'aendern', objektId: String(z.id), werte: { satz: k } }];
  });
}

export function kostensatzAnmelden(): void {
  const benutzerVon = (vorher: Record<string, unknown> | undefined, werte: Record<string, unknown> | undefined) => String(werte?.benutzer ?? vorher?.benutzer ?? '');
  regelAnmelden('personal_person', 'kostensatz', {
    async nach(c, b, vorher, werte) { return b.art !== 'loeschen' && werte && ('gehalt' in werte || 'benutzer' in werte) ? nachziehen(c, [benutzerVon(vorher, werte)].filter(Boolean)) : []; },
  });
  regelAnmelden('zeit_person', 'kostensatz', {
    async nach(c, b, vorher, werte) { return b.art !== 'loeschen' && werte && ARBEITSZEIT.some((k) => k in werte) ? nachziehen(c, [benutzerVon(vorher, werte)].filter(Boolean)) : []; },
  });
  regelAnmelden('personal_einstellung', 'kostensatz', {
    async nach(c) { return nachziehen(c, (await c.query('select benutzer from o_personal_person where not geloescht and gehalt is not null')).rows.map((r) => String(r.benutzer))); },
  });
}
