// Der Assistent als Dialog (Entscheidung 21.12.2026, Mock „Assistent als Dialog – Bestand, Umbau, Anbau“): eine Frage nach der anderen,
// die beantworteten bleiben als Verlauf stehen. Eine Frage fasst zusammengehörige Felder des Beipackzettels; sie kommt nur, wenn
// eines ihrer Felder nach den bisherigen Antworten gilt (Stellschraube „wenn“ an den Feldern) – so fragt er beim Anbau nach dem Anbau,
// im Bestand nach dem, was erneuert wird, und nur beim Neubau nach der Baustelle. Reine Beschreibung: Oberfläche und Tests.
import type { Werte } from '../../kern/modell';
import { neubauVon } from './hausregeln';

export interface Frage { id: string; frage: (w: Werte) => string; felder: string[] }
const neu = (w: Werte) => neubauVon(w);
export const DIALOG: Frage[] = [
  { id: 'was', frage: () => 'Was wird gemacht?', felder: ['massnahme'] },
  { id: 'gebaeude', frage: (w) => (neu(w) ? 'Was für ein Gebäude wird es?' : 'Um welches Gebäude geht es?'), felder: ['nutzung', 'name', 'denkmal'] },
  { id: 'groesse', frage: (w) => (neu(w) ? 'Wie groß wird es?' : 'Wie groß ist das Gebäude heute?'), felder: ['wohnflaeche', 'einheiten', 'geschosszahl', 'bgf', 'bri', 'raumhoehe'] },
  { id: 'wohnungen', frage: () => 'Welche Wohnungen werden saniert?', felder: ['saniert_flaechen', 'je_wohnung'] },
  { id: 'erneuert', frage: () => 'Was wird im Bestand erneuert?', felder: ['bereiche', 'bestandskeller'] },
  { id: 'anbau', frage: () => 'Der Anbau – wie groß, mit Keller, welches Dach?', felder: ['anbau_flaeche', 'anbau_geschosse', 'anbau_keller', 'anbau_dachform'] },
  { id: 'dach', frage: (w) => (neu(w) ? 'Dach und Keller' : 'Dach und Keller des Gebäudes (Bestand)'), felder: ['dach_oben', 'keller', 'kellernutzung'] },
  { id: 'bauweise', frage: (w) => (neu(w) ? 'Wie wird gebaut?' : 'Wie ist das Gebäude gebaut?'), felder: ['tragwerk', 'fassade', 'dachform', 'dachdeckung'] },
  { id: 'aussen', frage: () => 'Fenster und außen', felder: ['fenster', 'fensteranteil', 'dachfenster', 'balkon', 'garage', 'sonnenschutz'] },
  { id: 'technik', frage: () => 'Technik', felder: ['heizung', 'waermeverteilung', 'kamin', 'lueftung', 'pv', 'elektro'] },
  { id: 'ausbau', frage: () => 'Ausbau', felder: ['estrich', 'innenausbau', 'bodenbelag', 'baeder', 'badausstattung', 'wc', 'treppe'] },
  { id: 'baustelle', frage: () => 'Die Baustelle', felder: ['bodenklasse', 'grundwasser', 'entsorgung', 'baustelle', 'aussenanlagen', 'erschliessung'] },
];
