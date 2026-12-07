// Antworten des Servers, die Server und Oberfläche gleich kennen müssen – einmal beschrieben statt auf beiden Seiten (Klar Schiff 07.12.2026).

/** Übernahme (Katalog, Altdaten, Assistent): was die Vorschau zählt. */
export type Zahl = { neu: number; geaendert: number; entfernt: number; unveraendert: number; behalten: number };
export interface Vorschau { token: string; je: Record<string, Zahl>; hinweise: string[]; befehle: number; eintraege: number /* ohne Befehle eingespielt (Nachschlag) */ }

/** Hilfe & Fehler: eine eigene Frage mit Stand und Antwort. */
export interface MeineFrage { id: string; kurz: string; text: string; zeit: string; stand: string; antwort: string; gelesen: boolean }
