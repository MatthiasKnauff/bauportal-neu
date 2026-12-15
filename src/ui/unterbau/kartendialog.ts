// Eine Detailkarte als Fenster über der Ansicht (wie bisher „Projektdaten …“ und „Ausschreibungsdaten …“): man bleibt, wo man ist.
// Hier nur der Auftrag; gezeigt wird das Fenster in ansichten.tsx (dort sitzen die Stellschrauben der Karten).
import { createSignal } from 'solid-js';
import { sicht } from './abgleich';

export interface KartenAuftrag { objekt: string; id: string; titel: string; ohneOben?: boolean; nurGruppen?: string[] /* nur diese Abschnitte der Karte (z. B. die Ausschreibungsdaten des Projekts) */
  /** Stellschraube: ‹ › blättert durch diese Einträge (z. B. die Positionen eines LV, wie bisher „Eigenschaften“ ↑ ↓); titelVon: Titel je Eintrag */
  reihe?: () => string[]; titelVon?: (id: string) => string;
  /** Stellschraube: „Neu“ unten im Fenster legt darunter einen neuen Eintrag an (Kennung zurück) – das Fenster zeigt ihn dann */
  neu?: (nach: string) => string | undefined;
  /** beim Blättern mitteilen, welcher Eintrag gerade im Fenster steht (z. B. die Zeile im LV markieren) */
  onEintrag?: (id: string) => void;
  /** Felder, die der Zusammenhang schon festlegt (z. B. Projekt und LV einer Position) */
  verborgen?: string[];
  /** wie bisher „Eigenschaften“ einer Position: frei bewegliches Fenster (Baustein Schwebefenster) statt eines Fensters über der Ansicht –
   *  die Liste bleibt bedienbar, Änderungen gelten sofort, unten Neu · Rückgängig · Schließen */
  schwebend?: boolean;
  /** schwebend wie bisher bei den Leistungsinformationen: unten Rückgängig · Abbrechen · OK (Abbrechen nimmt mit Rückfrage zurück, was im Fenster geändert wurde) */
  okAbbrechen?: boolean;
  /** wie bisher (Projektdaten, Ausschreibungsdaten): eine Seite mit einklappbaren Abschnitten – siehe Detailkarte „abschnitte“ */
  abschnitte?: { schluessel: string; oben?: { titel: string; felder: string[]; kurz?: (z: import('../../kern/befehl').Zeile) => string } };
  /** neben dem Titel, still (z. B. das Projekt oder das LV) */
  unter?: string;
  /** nur diese Felder (wie bisher: ein Wert in der Druckvorschau angeklickt – nur dieses Feld, gespeichert, wo es herkommt) */
  nurFelder?: string[];
  /** Stellschraube: unten links „Löschen“ (in den Papierkorb, Rückgängig wie überall) – z. B. eine To-do aus „Alles offen“ */
  loeschbar?: boolean;
  /** Breite des Fensters in px (wie bisher: Projektdaten 580, Ausschreibungsdaten 620) */
  breite?: number;
  /** Stellschraube: Registerkarten oben im Fenster, je eine eigene Karte (z. B. Ausschreibungsdaten „Fürs gesamte Projekt“ / „LV …“, 15.12.2026);
   *  der offene Auftrag ist einer davon (gleicher Titel) · seit: Rückgängig-Stand beim ersten Öffnen – Abbrechen nimmt alles im Fenster zurück */
  register?: { titel: string; auftrag: KartenAuftrag }[]; reiter?: string; seit?: number }
const [karteImFenster, setKarteImFenster] = createSignal<KartenAuftrag | null>(null);
export { karteImFenster, setKarteImFenster };
/** Karte eines Eintrags im Fenster öffnen (ohneOben: ohne den Überblick über den Feldern, nur die Angaben). */
export const karteOeffnen = (a: KartenAuftrag) => setKarteImFenster(a);

/** Das Fenster „Eigenschaften“ einer Position – überall dasselbe (LV-Tabelle, Druckvorschau): schwebend, ↑ ↓ durch die Reihe. */
export const positionsTitel = (id: string) => { const w = sicht.lv_position?.[id]?.werte; return `Eigenschaften · ${w?.art === 'titel' ? 'Gliederungspunkt' : 'Position'} ${String(w?.oz ?? '')} ${String(w?.kurztext ?? '').slice(0, 50)}`.trim(); };
export const positionsfenster = (id: string, o: { reihe: () => string[]; onEintrag?: (id: string) => void; neu?: (nach: string) => string | undefined }) =>
  karteOeffnen({ objekt: 'lv_position', id, titel: positionsTitel(id), titelVon: positionsTitel, reihe: o.reihe, onEintrag: o.onEintrag, verborgen: ['projekt', 'lv', 'reihe'], schwebend: true, neu: o.neu });
