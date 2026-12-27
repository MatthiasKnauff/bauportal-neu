// Das Bundesland der Baustelle steht einmal am Projekt (Feld `bundesland`): Danach richten sich die Feiertage im Bauzeitenplan – im Balkenplan, auf der
// Startseite, am Handy, im PDF, im Partnerportal und in den Erinnerungen. Der Server sucht es zur Anschrift, im Hintergrund: beim Start, nach jeder
// neuen Anschrift und alle zehn Minuten für alles, was noch fehlt (z. B. nach einer Störung des Kartendienstes). Hinaus geht nur die Anschrift.
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { SYSTEM, type Db } from './db';
import { lageZu } from './orte';
import { regelAnmelden, vorgangAusfuehren } from './protokoll';
import { anschriftText } from '../kern/werttext';
import { type Baustelle } from './wetter';

const HERKUNFT = 'kartendienst';
const ANSCHRIFT = ['strasse', 'plz', 'ort'] as const;

/** Neue Anschrift: Das Bundesland der alten gilt nicht mehr – es wird im selben Vorgang geleert und danach neu gesucht. */
export function bundeslandRegelnAnmelden(suchen: () => void = () => {}): void {
  regelAnmelden('projekt', 'bundesland', { nach: async (_c, b, vorher, werte) => {
    const neu = ANSCHRIFT.some((f) => werte && f in werte && String(werte[f] ?? '') !== String(vorher?.[f] ?? ''));
    if (neu || b.art === 'wiederherstellen') suchen();
    return neu && vorher?.bundesland ? [{ id: randomUUID(), objekt: 'projekt', art: 'aendern', objektId: b.objektId, werte: { bundesland: '' } }] : [];
  } });
}

/** Ein Durchgang: Projekte mit Anschrift, aber ohne Bundesland. Ist der Kartendienst gestört, bricht er ab – der nächste macht weiter. Gibt die Zahl der gefundenen zurück. */
export async function bundeslaenderSuchen(db: Db, register: Modulregister): Promise<number> {
  const projekte = (await db.query(`select id, strasse, plz, ort from o_projekt where not geloescht and coalesce(bundesland, '') = '' and (coalesce(plz, '') <> '' or coalesce(ort, '') <> '')
    order by coalesce(status, '') = 'archiviert', id`)).rows as (Baustelle & { id: string })[];
  let n = 0;
  for (const p of projekte) {
    const land = (await lageZu(db, anschriftText(p)))?.land;
    if (!land) continue;   // nicht gefunden oder nicht in Deutschland: bundesweite Feiertage, im Plan wählbar
    // nur, wenn die Anschrift noch die gesuchte ist
    if (!(await db.query("select 1 from o_projekt where id = $1 and not geloescht and coalesce(strasse, '') = $2 and coalesce(plz, '') = $3 and coalesce(ort, '') = $4", [p.id, p.strasse ?? '', p.plz ?? '', p.ort ?? ''])).rows.length) continue;
    await vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), objekt: 'projekt', art: 'aendern', objektId: p.id, herkunft: HERKUNFT, werte: { bundesland: land } }]);
    n++;
  }
  return n;
}

export function bundeslandEinrichten(app: FastifyInstance, e: { db: Db; register: Modulregister; nachBefehlen: () => void }): void {
  let laeuft = false, nochmal = false;
  const lauf = async (): Promise<void> => {
    if (laeuft) { nochmal = true; return; }
    laeuft = true;
    try { do { nochmal = false; if (await bundeslaenderSuchen(e.db, e.register)) e.nachBefehlen(); } while (nochmal); }
    catch (err) { console.error('Bundesland der Baustelle:', (err as Error).message); } finally { laeuft = false; }
  };
  let bald: ReturnType<typeof setTimeout> | undefined;
  bundeslandRegelnAnmelden(() => { clearTimeout(bald); bald = setTimeout(() => void lauf(), 1000); });
  const erst = setTimeout(() => void lauf(), 5000), takt = setInterval(() => void lauf(), 10 * 60000);
  app.addHook('onClose', async () => { clearTimeout(bald); clearTimeout(erst); clearInterval(takt); });
}
