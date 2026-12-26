// Antworten des Servers, die Server und Oberfläche gleich kennen müssen – einmal beschrieben statt auf beiden Seiten (Klar Schiff 07.12.2026).

/** Übernahme (Katalog, Altdaten, Assistent): was die Vorschau zählt. */
export type Zahl = { neu: number; geaendert: number; entfernt: number; unveraendert: number; behalten: number; /** Plan einlesen: gilt so schon im Bestand und nach dieser Datei auch geplant */ auch?: number };
export interface Vorschau { token: string; je: Record<string, Zahl>; hinweise: string[]; befehle: number; eintraege: number /* ohne Befehle eingespielt (Nachschlag) */ }

/** Plan einlesen: was von Hand gelöscht wurde und die Datei wieder zeigt. */
export interface Geloescht { kennung: string; objekt: 'bauteil' | 'raum'; name: string; geschoss: string; menge: number | null; einheit: string }

/** Hilfe & Fehler: eine eigene Frage mit Stand und Antwort. */
export interface MeineFrage { id: string; kurz: string; text: string; zeit: string; stand: string; antwort: string; gelesen: boolean }
