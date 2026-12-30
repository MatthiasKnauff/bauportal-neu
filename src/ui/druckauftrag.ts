// Was gedruckt werden soll: Jede Stelle, die drucken lässt, öffnet hier die Druckvorschau (druck.tsx) – ohne das Druckwerk selbst zu kennen.
import { createSignal } from 'solid-js';
import type { KartenAuftrag } from '../kern/kartendruck';

/** Was ein Verzeichnis drucken kann: z. B. die Auswahl, die gefilterte Liste, alle – je mit Einträgen in ihrer Reihenfolge. */
export interface Umfang { titel: string; ids: string[]; filter: string }
export type Druckauftrag = { ausdruck: string; objekt: string; umfaenge?: Umfang[]; mehrere?: string[]; unterschreiben?: string[]; layout?: string; modus?: 'ansehen' | 'skizzieren' | 'layout'; karte?: KartenAuftrag;
  /** von Anfang an weggelassen (z. B. „angebot:<Kennung>“: vor dem Druck abgewählte Bieter:innen im Preisspiegel) */ ohne?: string[];
  /** was für „Nur Auswahl drucken“ wegfällt (Teil-LV: alles außer dem im Baum Markierten) – ab Werk wird alles gedruckt (17.12.2026) */ auswahl?: string[] };
export const [druckauftrag, setDruckauftrag] = createSignal<Druckauftrag | null>(null);
/** Einen Eintrag drucken – oder mehrere (mehrere: alle Kennungen) nacheinander in einem PDF; die Vorschau zeigt den ersten. */
export const druckOeffnen = (ausdruck: string, objekt: string, mehrere?: string[], modus?: Druckauftrag['modus'], ohne?: string[], auswahl?: string[]) =>
  setDruckauftrag({ ausdruck, objekt, mehrere: mehrere && mehrere.length > 1 ? mehrere : undefined, modus, ...(ohne?.length ? { ohne } : {}), ...(auswahl?.length ? { auswahl } : {}) });
/** Drucken mit der Möglichkeit zu unterschreiben (ein Knopf statt „PDF“ und „Digital“, 12.12.2026): öffnet zum Ansehen, im Skizzieren steht die Reihe der
 *  Unterschriften bereit – '' heißt ich, sonst der Name einer anderen Person am Gerät (z. B. die Bieter:in). */
export const druckenMitUnterschrift = (ausdruck: string, objekt: string, reihe: string[]) => setDruckauftrag({ ausdruck, objekt, unterschreiben: reihe, modus: 'ansehen' });
/** Layout bearbeiten (aus Verwaltung → Vorlagen): die Druckvorschau eines Eintrags mit diesem Layout, gleich in der Art „Layout“. */
export const layoutOeffnen = (ausdruck: string, objekt: string, layout: string) => setDruckauftrag({ ausdruck, objekt, layout });
/** Neues Layout zu einem Ausdruck (aus Verwaltung → Vorlagen): die Vorschau eines Eintrags in der Art „Layout“, dort „Neu“. */
export const layoutNeuOeffnen = (ausdruck: string, objekt: string) => setDruckauftrag({ ausdruck, objekt, modus: 'layout' });
/** Grundstückskarte drucken (Wunsch 04.12.2026): die gewohnte Druckseite mit dem Ausschnitt von jetzt – mit Projekt oder frei (App „Karte“) */
export const karteDrucken = (karte: KartenAuftrag, projekt?: string) => setDruckauftrag({ ausdruck: 'karte.grundstueck', objekt: projekt ?? '', karte });
/** Verzeichnis drucken: gewählt ist der erste Umfang; im Fenster lässt sich ein anderer wählen. filter steht im Ausdruck. */
export const verzeichnisDrucken = (ausdruck: string, umfaenge: Umfang[]) => setDruckauftrag({ ausdruck, objekt: '', umfaenge });
