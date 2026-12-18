// Rollen ab Werk. Welche Rollen es gibt und was eine Rolle darf, steht als Objekte „rolle“ und „recht“ in der Datenbank
// und wird dort durchgesetzt – nicht im Programmcode der Module. Rollen lassen sich wie bisher selbst anlegen (Entscheidung 28.11.2026);
// diese acht sind die Vorgabe, „admin“ ist fest und darf immer alles.

/** wie: Rolle, deren Rechte ab Werk diese Rolle mitbekommt (Teamleitung wie Bauleitung, Geschäftsführung wie Büroleitung) – dazu, was ihr eigens zugeschrieben ist */
export interface Rolle { name: string; id: string; titel: string; alleProjekte: boolean; erklaerung: string; wie?: string }

export const ROLLEN: Rolle[] = [
  { name: 'admin', id: '00000000-0000-4000-8000-0000000a0001', titel: 'Administrator:in', alleProjekte: true, erklaerung: 'Darf alles, auch Benutzer und Rechte ändern.' },
  { name: 'bueroleitung', id: '00000000-0000-4000-8000-0000000a0002', titel: 'Büroleitung', alleProjekte: true, erklaerung: 'Sieht alle Projekte.' },
  { name: 'bauleitung', id: '00000000-0000-4000-8000-0000000a0003', titel: 'Bauleitung', alleProjekte: false, erklaerung: 'Sieht die Projekte, in denen sie Mitglied ist.' },
  { name: 'mitarbeiter', id: '00000000-0000-4000-8000-0000000a0004', titel: 'Mitarbeiter:in', alleProjekte: false, erklaerung: 'Sieht die Projekte, in denen sie Mitglied ist.' },
  { name: 'teamleitung', id: '00000000-0000-4000-8000-0000000a0006', titel: 'Teamleitung', alleProjekte: false, wie: 'bauleitung', erklaerung: 'Wie Bauleitung; leitet Projektteams und stellt ein, wer worüber benachrichtigt wird (05.12.2026).' },
  { name: 'geschaeftsfuehrung', id: '00000000-0000-4000-8000-0000000a0007', titel: 'Geschäftsführung', alleProjekte: true, wie: 'bueroleitung', erklaerung: 'Wie Büroleitung: sieht alle Projekte (05.12.2026).' },
  { name: 'projektassistenz', id: '00000000-0000-4000-8000-0000000a0008', titel: 'Projektassistenz', alleProjekte: false, wie: 'mitarbeiter', erklaerung: 'Wie Mitarbeiter:in: sieht die Projekte, an denen sie beteiligt ist (05.12.2026).' },
  { name: 'gast', id: '00000000-0000-4000-8000-0000000a0005', titel: 'Gast (extern)', alleProjekte: false, erklaerung: 'Sieht nur, was ausdrücklich freigegeben ist.' },
];
/** Kennung der Rolle ab Werk (benutzer.rolle und recht.rolle verweisen darauf). */
export const rolleId = (name: string): string => ROLLEN.find((r) => r.name === name)!.id;
/** Gilt ein Recht ab Werk (Liste von Rollennamen im Beipackzettel) für diese Rolle – selbst genannt oder über ihr Vorbild „wie“? */
export const rolleIn = (liste: readonly string[], name: string): boolean => liste.includes(name) || liste.includes(ROLLEN.find((r) => r.name === name)?.wie ?? '\u0000');
export const ADMIN_ROLLE = rolleId('admin');

// Rechte ab Werk in den Beipackzetteln: je Objekt die Namen der Rollen (für neue Rollen gilt die Rolle, von der sie kopiert sind)
export const ALLE = ROLLEN.map((r) => r.name);
export const OHNE_GAST = ALLE.filter((r) => r !== 'gast');
/** Projektarbeit ab Werk: Büroleitung, Bauleitung und Mitarbeiter:innen schreiben, löschen nur Büroleitung und Bauleitung – lesen alle (auch Gäste) */
// löschen auch Mitarbeiter:in (Entscheidung 18.12.2026 – vorher nur Büro- und Bauleitung; z. B. konnte sie keine Gliederungspunkte im LV löschen)
export const PROJEKTARBEIT = { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung', 'mitarbeiter'] };
/** wie PROJEKTARBEIT, aber nur im Büro – Gäste sehen es nicht */
export const PROJEKTARBEIT_BUERO = { ...PROJEKTARBEIT, lesen: OHNE_GAST };
/** nur die Büroleitung (Personal, Honorar, Akquise) */
export const NUR_BUEROLEITUNG = { lesen: ['bueroleitung'], schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] };

export type Rechte = Record<string, { lesen: boolean; schreiben: boolean; loeschen: boolean }>;
