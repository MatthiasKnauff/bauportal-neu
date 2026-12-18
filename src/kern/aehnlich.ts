// Ähnliche Einträge: dieselbe Regel für „Aufräumen“ (doppelte Kontakte) und für jedes Anlegen (Wunsch 04.12.2026: beim Erstellen sofort nach
// ähnlichen vorhandenen suchen, melden und Öffnen oder Ergänzen anbieten). Reine Rechnung – im Browser, auf dem Server und in den Tests gleich.
import { ohneUmlaute } from './werttext';

/** Tippabstand (Levenshtein) – über der Grenze bricht die Rechnung ab und gibt grenze + 1 */
export function abstand(a: string, b: string, grenze: number): number {
  if (Math.abs(a.length - b.length) > grenze) return grenze + 1;
  let vor = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const jetzt = [i];
    for (let j = 1; j <= b.length; j++) jetzt[j] = Math.min(vor[j]! + 1, jetzt[j - 1]! + 1, vor[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...jetzt) > grenze) return grenze + 1;
    vor = jetzt;
  }
  return vor[b.length]!;
}

const RECHTSFORMEN = /\b(gmbh|mbh|co|kg|ag|ug|ohg|gbr|e\s?k|e\s?v|inh|haftungsbeschraenkt|und|u)\b/g;
/** Name zum Vergleichen: klein, Umlaute ausgeschrieben, ohne Rechtsform und Satzzeichen. */
export function nameSchluessel(n: string): string {
  return ohneUmlaute(n)
    .replace(/[.,&+()/'"-]/g, ' ').replace(RECHTSFORMEN, ' ').replace(/\s+/g, '');
}
/** Telefonnummer zum Vergleichen: nur Ziffern in deutscher Schreibweise – „+49 (0)201 …“, „+49 201 …“ und „0049 201 …“ werden „0201 …“,
 *  andere Länder „00…“; kürzer als 6 Ziffern zählt nicht. (Dubletten, Telefonbuch der Telefonanlage) */
export const ziffern = (t: unknown): string => {
  const s = String(t ?? '').trim().replace(/^\+\s*/, '00').replace(/\(0\)/g, ''), d = s.replace(/\D/g, '').replace(/^0049/, '0');
  return d.length >= 6 ? d : '';
};

export type Grund = 'gleicher Name' | 'ähnlicher Name' | 'Name mit Zusatz' | 'gleiche E-Mail' | 'gleiche Telefonnummer' | 'gleiches Wort im Namen';
/** Wörter eines Namens zum Vergleichen: klein, Umlaute ausgeschrieben, ohne Rechtsform, ab 4 Zeichen (z. B. „Knauff“ aus „Matthias Knauff“). */
export const namensWoerter = (n: string): string[] => ohneUmlaute(n).replace(/[.,&+()/'"-]/g, ' ').replace(RECHTSFORMEN, ' ').split(/\s+/).filter((w) => w.length >= 4);
/** Wie zwei Namen zueinander stehen (Schlüssel wie nameSchluessel): gleich, ein Tippfehler (ab 8 Zeichen zwei) oder einer beginnt mit dem
 *  anderen (ab 5 Zeichen, nur wenn zusatz). Verglichen wird erst ab 3 bzw. 4 Zeichen. */
export function namenVergleich(a: string, b: string, zusatz: boolean): Grund | null {
  if (a.length < 3 || b.length < 3) return null;
  if (a === b) return 'gleicher Name';
  const kurz = Math.min(a.length, b.length);
  if (kurz < 4) return null;
  const g = kurz >= 8 ? 2 : 1;
  if (a.slice(0, 2) === b.slice(0, 2) && abstand(a, b, g) <= g) return 'ähnlicher Name';
  if (zusatz && kurz >= 5 && (a.startsWith(b) || b.startsWith(a))) return 'Name mit Zusatz';
  return null;
}

export interface Kandidat { id: string; name: string; emails?: string[]; telefone?: string[] }
/** Vorhandene Einträge, die dem neuen ähneln – gleicher Name zuerst, höchstens max. */
export function aehnlicheEintraege(neu: Omit<Kandidat, 'id'>, vorhanden: Kandidat[], max = 5): { id: string; grund: Grund }[] {
  const s = nameSchluessel(neu.name), mails = new Set((neu.emails ?? []).map((m) => m.trim().toLowerCase()).filter((m) => m.includes('@')));
  const tel = new Set((neu.telefone ?? []).map(ziffern).filter(Boolean));
  const rang: Record<Grund, number> = { 'gleicher Name': 0, 'gleiche E-Mail': 1, 'gleiche Telefonnummer': 2, 'ähnlicher Name': 3, 'Name mit Zusatz': 4, 'gleiches Wort im Namen': 5 };
  // schon nach dem ersten Wort: ein ganzes Wort des getippten Namens steht im vorhandenen (Wunsch 07.12.2026)
  const woerter = new Set(namensWoerter(neu.name));
  const aus: { id: string; grund: Grund }[] = [];
  for (const k of vorhanden) {
    const grund = namenVergleich(s, nameSchluessel(k.name), true)
      ?? ((k.emails ?? []).some((m) => mails.has(m.trim().toLowerCase())) ? 'gleiche E-Mail' : (k.telefone ?? []).some((t) => tel.has(ziffern(t))) ? 'gleiche Telefonnummer'
        : namensWoerter(k.name).some((w) => woerter.has(w)) ? 'gleiches Wort im Namen' : null);
    if (grund) aus.push({ id: k.id, grund });
  }
  return aus.sort((x, y) => rang[x.grund] - rang[y.grund]).slice(0, max);
}
