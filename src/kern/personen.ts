// Personen mit Teams (Wunsch 05.12.2026): ein Feld „mehrfach“ auf Benutzer mit der Stellschraube „teams“ speichert neben Personen auch
// Teams („t:<Team>“) – wer später ins Team kommt, ist dabei – und einzelne Ausnahmen („-<Person>“, in der Auswahl durchgestrichen wie bei
// den Filtern). Die eine Stelle, die daraus die Personen macht – überall, wo so ein Feld gelesen wird.
import type { Werte } from './modell';

export const TEAM = 't:', OHNE = '-';
const liste = (x: unknown) => String(x ?? '').split(',').filter(Boolean);

/** Aufgeteilt: Personen, Teams, Ausnahmen */
export function personenTeile(wert: unknown): { personen: string[]; teams: string[]; ohne: string[] } {
  const l = liste(wert);
  return { personen: l.filter((x) => !x.startsWith(TEAM) && !x.startsWith(OHNE)), teams: l.filter((x) => x.startsWith(TEAM)).map((x) => x.slice(TEAM.length)), ohne: l.filter((x) => x.startsWith(OHNE)).map((x) => x.slice(OHNE.length)) };
}
/** Leitung und Mitglieder eines Teams (aus seinem Eintrag) */
export const teamLeute = (t: Werte | undefined): string[] => (t ? [...new Set([String(t.leitung ?? ''), ...liste(t.mitglieder)].filter(Boolean))] : []);
/** Die Personen eines Felds: gewählte und die der Teams, ohne die Ausnahmen. team: Werte des Teams zu seiner Kennung */
export function personenVon(wert: unknown, team: (id: string) => Werte | undefined = () => undefined): string[] {
  const t = personenTeile(wert), ohne = new Set(t.ohne);
  return [...new Set([...t.personen, ...t.teams.flatMap((id) => teamLeute(team(id)))])].filter((p) => !ohne.has(p));
}
