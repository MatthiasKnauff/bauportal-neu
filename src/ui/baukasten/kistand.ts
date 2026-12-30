// Stand der KI an der Oberfläche: welche Anbindungen da sind, ob die Person sie eingeschaltet hat, und der Auftrag an das KI-Fenster (ki.tsx).
// Bindet keinen Baustein ein – so kann jedes Feld fragen, ob es den KI-Knopf zeigt, ohne das Fenster zu kennen.
import { merkmalSetzen, type Werte } from '../../kern/modell';
import { createSignal } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import { sicht } from '../unterbau/abgleich';
import { holen, merken } from '../unterbau/speicher';

/** Eingeschaltete Anbindungen, die der Benutzer sehen darf – die KI im Büro zuerst. Mit Projekt: ohne externe, wenn das Projekt sie
 *  ausschließt („Keine externe KI“, Vorgabe der Bauherrschaft – der KI-Ausgang lehnt sie dann ohnehin ab). */
export const externAus = (projekt?: string) => !!projekt && sicht.projekt?.[projekt]?.werte.ki_extern_aus === true;
export const kiAnbindungen = (projekt?: string): Zeile[] => Object.values(sicht.ki_anbindung ?? {}).filter((z) => !z.geloescht && z.werte.aktiv === true && z.werte.modell
  && (z.werte.art === 'ollama' || !externAus(projekt)))
  .sort((a, b) => Number(b.werte.art === 'ollama') - Number(a.werte.art === 'ollama') || String(a.werte.name).localeCompare(String(b.werte.name), 'de'));
// Felder mit nurMit „ki_extern“ (z. B. „Keine externe KI“ am Projekt) gibt es erst, wenn eine externe KI eingerichtet ist
merkmalSetzen('ki_extern', () => kiAnbindungen().some((z) => z.werte.art !== 'ollama'));

// ---------- KI-Modus (Wunsch 20.12.2026): jede Person schaltet die KI in der Kopfleiste an oder aus – gemerkt je Gerät. Hat die
// Verwaltung alle Anbindungen ausgeschaltet, ist der Schalter weg und nichts fragt die KI. Alle Stellen gehen über kiAn()/kiFragen().
const MODUS = 'bp_ki_modus';
const [modus, setModus] = createSignal(holen<boolean>(MODUS, true));
/** Ist die KI für diese Person da? Eingeschaltet in der Verwaltung UND im eigenen Schalter (mit Projekt: unter dessen Vorgabe). */
export const kiDa = (projekt?: string) => kiAnbindungen(projekt).length > 0;
export const kiAn = (projekt?: string) => modus() && kiDa(projekt);
export const kiModus = modus;
export const kiModusSetzen = (an: boolean) => { setModus(an); merken(MODUS, an); };
/** Die KI, die diese Person gewählt hat (im KI-Fenster gemerkt) – sonst die erste (die im Büro zuerst). */
export const kiGewaehlt = (projekt?: string): Zeile | undefined => { const L = kiAnbindungen(projekt), g = holen<{ anbindung?: string }>(KI_MERKER, {}).anbindung; return L.find((z) => z.id === g) ?? L[0]; };

export interface KiAuftrag { titel: string; text: string; projekt?: string /* Projekt des Eintrags (Keine externe KI) */; aufgaben?: string[] /* Stellschraube „ki“ des Felds: nur diese Aufgaben */; onUebernehmen: (text: string) => void }
export const [kiAuftrag, setKiAuftrag] = createSignal<KiAuftrag | null>(null);
export const kiOeffnen = (a: KiAuftrag) => setKiAuftrag(a);
/** Was eine App zu einem langen Text noch weiß und der KI als Grundlage mitgibt (z. B. die Schichten des Gebäudemodells zum Langtext einer LV-Position) –
 *  angemeldet je Objekt und Feld, gerechnet erst beim Klick; leer: nichts dazu. */
const GRUNDLAGEN = new Map<string, (werte: Werte) => string>();
export const kiGrundlageAnmelden = (objekt: string, feld: string, aus: (werte: Werte) => string) => void GRUNDLAGEN.set(`${objekt}.${feld}`, aus);
export const kiGrundlage = (objekt: string | undefined, feld: string, werte: Werte | undefined): string => (objekt && werte ? GRUNDLAGEN.get(`${objekt}.${feld}`)?.(werte) ?? '' : '');
/** Zuletzt gewählte Anbindung und Aufgabe im KI-Fenster, je Gerät */
export const KI_MERKER = 'bp_ki';
