// Mengeneinheiten gleichsetzen (Entscheidung 18.12.2026): GAEB gibt keine feste Liste vor (die Mengeneinheit ist freier Text, höchstens
// vier Zeichen), deshalb kommen je nach Programm „St“, „Stk“ oder „Stck“. Beim Eintragen und bei jedem Import (beides läuft über die
// Prüfung im Modell, Feld-Stellschraube „gleichsetzen“) werden die üblichen Schreibweisen auf eine gesetzt; Unbekanntes bleibt.

import { gleichgesetzt } from './modell';

export const MENGENEINHEITEN: Record<string, string> = {
  st: 'St', stk: 'St', stck: 'St', 'stück': 'St', stueck: 'St',
  m2: 'm²', 'm²': 'm²', qm: 'm²',
  m3: 'm³', 'm³': 'm³', cbm: 'm³',
  m: 'm', lfm: 'm', lfdm: 'm', lm: 'm', 'lfd m': 'm', 'lfd.m': 'm', 'lfd. m': 'm',
  h: 'h', std: 'h', stunde: 'h', stunden: 'h',
  psch: 'psch', pausch: 'psch', pschl: 'psch', pauschal: 'psch',
  kg: 'kg', t: 't', to: 't', l: 'l', ltr: 'l', tag: 'Tag', tage: 'Tag', d: 'Tag',
};

/** Die gleichgesetzte Schreibweise einer Mengeneinheit (z. B. für den GAEB-Export alter Werte). */
export const einheitGleich = (e: string) => gleichgesetzt(e.replace(/\s+/g, ' ').trim(), MENGENEINHEITEN);

/** Die üblichen Mengeneinheiten zur Auswahl (LV-Position, 21.12.2026) – leer zuerst; alles andere frei eintragbar. */
export const EINHEITEN_AUSWAHL = [{ wert: '', titel: '–' }, ...['St', 'm', 'm²', 'm³', 'kg', 't', 'l', 'h', 'Tag', 'psch'].map((e) => ({ wert: e, titel: e }))];
