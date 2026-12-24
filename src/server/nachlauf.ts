// Der Nachlauf: Was aus einer Änderung in einem anderen Modul folgt, schreibt das System in einem eigenen Vorgang danach (24.12.2026). Wer am Gebäudemodell arbeitet,
// wartet nicht auf die LVs und braucht kein Recht an ihnen; wer eine Fensterliste schreibt, braucht keines am Gebäudemodell. Woran ein Nachlauf steht, liest er am
// Protokoll ab (Marke `<name>.seq` in `kern_meta`) – ein Neustart mitten darin verliert nichts.
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { SYSTEM, type Db, type Verbindung } from './db';
import { arbeitAusfuehren } from './protokoll';

export interface Nachlauf {
  name: string;
  /** Die Projekte, in denen zwischen diesen Ständen des Protokolls etwas geschehen ist, woraus etwas folgt. */
  projekte(db: Db, seit: number, bis: number): Promise<string[]>;
  /** Alle Projekte – beim ersten Mal und nach `alles`. Ohne: Beim ersten Mal gilt, was dasteht, und es folgt erst, was danach geschieht. */
  alleProjekte?(db: Db): Promise<string[]>;
  arbeit(c: Verbindung, projekt: string): Promise<Befehl[]>;
}
const SAMMELN = 300;   // ms: Was kurz nacheinander geändert wird, läuft einmal nach

/** `anstossen` nach jedem Vorgang. `alles`: jedes Projekt der Nachläufe, die das kennen (nach einem neuen Katalog, einem neuen Programm). */
export function nachlaufEinrichten(e: { db: Db; register: Modulregister; nachBefehlen: () => void; fehler: (nachlauf: string, projekt: string, grund: unknown) => void }, laeufe: Nachlauf[]): { anstossen: () => void; alles: () => void; fertig: () => Promise<void> } {
  const { db, register } = e; let lauf: Promise<void> = Promise.resolve(), liegt = false;
  const merken = (name: string, seq: number) => db.query('insert into kern_meta (schluessel, wert) values ($1, $2) on conflict (schluessel) do update set wert = excluded.wert', [`${name}.seq`, String(seq)]);
  const einmal = async (n: Nachlauf) => {
    const bis = Number((await db.query('select coalesce(max(seq), 0) as s from kern_befehl')).rows[0].s), stand = (await db.query('select wert from kern_meta where schluessel = $1', [`${n.name}.seq`])).rows[0]?.wert as string | undefined;
    if (stand !== undefined && Number(stand) >= bis) return;
    let etwas = false;
    for (const projekt of stand === undefined ? await n.alleProjekte?.(db) ?? [] : await n.projekte(db, Number(stand), bis)) {
      try { await arbeitAusfuehren(db, register, SYSTEM, [{ schluessel: `${n.name}:${projekt}`, tun: async (c) => { const b = await n.arbeit(c, projekt); etwas ||= b.length > 0; return b; } }]); } catch (grund) { e.fehler(n.name, projekt, grund); }
    }
    await merken(n.name, bis);
    if (etwas) e.nachBefehlen();
  };
  const alleEinmal = async () => { liegt = false; for (const n of laeufe) await einmal(n).catch((grund: unknown) => e.fehler(n.name, '', grund)); };
  const anstossen = () => { if (liegt) return; liegt = true; lauf = lauf.then(() => new Promise<void>((r) => { setTimeout(r, SAMMELN).unref(); })).then(alleEinmal); };
  return { anstossen, alles: () => { lauf = lauf.then(async () => { await db.query('delete from kern_meta where schluessel = any($1)', [laeufe.filter((n) => n.alleProjekte).map((n) => `${n.name}.seq`)]); }).catch((grund: unknown) => e.fehler('', '', grund)); anstossen(); }, fertig: () => lauf };
}
