// Tasten einer Arbeitsfläche (LV, Tabelle, Balkenplan, Grundriss …): Die Fläche hört auf Entf, Pfeile, Strg+V – aber nicht, wenn die
// Taste aus einem Fenster kommt, das in ihr steht (Dialog, bewegliches Fenster, Kontextmenü). Solche Fenster gehören für die Tastatur
// nicht zur Fläche: sonst löscht „Entf“ in einem Eingabefeld des Fensters die markierte Zeile dahinter (Fehler 08.12.2026).
/** Kommt die Taste aus einem Fenster oder Menü über der Fläche? Dann lässt die Fläche sie in Ruhe. Steht die Fläche selbst in dem
 *  Fenster (z. B. eine Tabelle in einem Dialog), gehört die Taste ihr. */
export function tasteAusFenster(e: KeyboardEvent): boolean {
  const fenster = (e.target as HTMLElement | null)?.closest?.('[role="dialog"], .schwebefenster, .kontextmenue');
  return !!fenster && !(e.currentTarget instanceof Node && fenster.contains(e.currentTarget));
}
