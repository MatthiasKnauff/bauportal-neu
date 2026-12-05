// Personen mit Teams (Wunsch 05.12.2026): ein Feld „mehrfach“ auf Benutzer mit der Stellschraube „teams“ speichert neben Personen auch
// Teams („t:<Team>“) – wer später ins Team kommt, ist dabei – und einzelne Ausnahmen („-<Person>“, in der Auswahl durchgestrichen wie bei
// den Filtern). Ein gewählter Knopf in der Mitte angeklickt heißt NICHT (05.12.2026): „-<Person>“ bzw. „-t:<Team>“ – auch ohne Team,
// z. B. „Rolle Bauleitung, nicht Pagano“. Die eine Stelle, die daraus die Personen macht – überall, wo so ein Feld gelesen wird.
import type { Werte } from './modell';

export const TEAM = 't:', OHNE = '-';
const liste = (x: unknown) => String(x ?? '').split(',').filter(Boolean);

/** Aufgeteilt: Personen, Teams, ausgenommene Personen, ausgenommene Teams */
export function personenTeile(wert: unknown): { personen: string[]; teams: string[]; ohne: string[]; ohneTeams: string[] } {
  const l = liste(wert), neg = l.filter((x) => x.startsWith(OHNE)).map((x) => x.slice(OHNE.length)), pos = l.filter((x) => !x.startsWith(OHNE));
  return { personen: pos.filter((x) => !x.startsWith(TEAM)), teams: pos.filter((x) => x.startsWith(TEAM)).map((x) => x.slice(TEAM.length)),
    ohne: neg.filter((x) => !x.startsWith(TEAM)), ohneTeams: neg.filter((x) => x.startsWith(TEAM)).map((x) => x.slice(TEAM.length)) };
}
/** Leitung und Mitglieder eines Teams (aus seinem Eintrag) */
export const teamLeute = (t: Werte | undefined): string[] => (t ? [...new Set([String(t.leitung ?? ''), ...liste(t.mitglieder)].filter(Boolean))] : []);
/** Wer ausdrücklich NICHT gemeint ist: durchgestrichene Personen und die Leute durchgestrichener Teams */
export function ausgenommen(wert: unknown, team: (id: string) => Werte | undefined = () => undefined): string[] {
  const t = personenTeile(wert);
  return [...new Set([...t.ohne, ...t.ohneTeams.flatMap((id) => teamLeute(team(id)))])];
}
/** Die Personen eines Felds: gewählte und die der Teams, ohne die Ausnahmen. team: Werte des Teams zu seiner Kennung */
export function personenVon(wert: unknown, team: (id: string) => Werte | undefined = () => undefined): string[] {
  const t = personenTeile(wert), ohne = new Set(ausgenommen(wert, team));
  return [...new Set([...t.personen, ...t.teams.flatMap((id) => teamLeute(team(id)))])].filter((p) => !ohne.has(p));
}
