// Baustein: was beim Ziehen über der Seite liegt.
/** Dateien vom Rechner gezogen – nicht ein Element aus einer Internetseite: ein Link mit Bild (z. B. der Katalogbaum von ausschreiben.de) bringt
 *  sein Bild auch als Datei mit, dazu aber seinen Link (text/uri-list); Dateien aus dem Explorer haben keinen (Fehler 18.12.2026: „outline_note_add.svg“). */
export const dateienVomRechner = (dt: DataTransfer | null | undefined): boolean => !!dt && dt.types.includes('Files') && !dt.types.includes('text/uri-list');
