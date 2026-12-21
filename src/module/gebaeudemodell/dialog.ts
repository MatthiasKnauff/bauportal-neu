// Der Assistent als Dialog (Entscheidung 21.12.2026, Mock „Assistent als Dialog – Bestand, Umbau, Anbau“): eine Frage nach der anderen,
// die beantworteten bleiben als Verlauf stehen. Eine Frage fasst zusammengehörige Felder des Beipackzettels; sie kommt nur, wenn
// eines ihrer Felder nach den bisherigen Antworten gilt (Stellschraube „wenn“ an den Feldern) – so fragt er beim Anbau nach dem Anbau,
// im Bestand nach dem, was erneuert wird, und nur beim Neubau nach der Baustelle. Reine Beschreibung: Oberfläche und Tests.
import type { Werte } from '../../kern/modell';
import { neubauVon } from './hausregeln';
import { BEREICHE } from './beipackzettel';

/** Eine Frage des Dialogs. tabelle: die Felder als Bauteiltabelle (Zeile je Bauteilgruppe, je Zeile genau eine Spalte); eine Spalte ohne
 *  Feld ist „bleibt“ – was in keinem der Felder steht. */
export interface Frage { id: string; frage: (w: Werte) => string; felder: string[]; /** Reiter je Gebäudeteil (Entscheidung 21.12.2026): ohne = das Gebäude selbst */ teil?: 'anbau' | 'aufstockung';
  /** eine Frage ohne Felder des Gebäudes, die die Oberfläche selbst stellt (Räume: Liste, Wohnflächenberechnung, Grundriss) */ sonder?: 'raeume'; tabelle?: { zeilen: { wert: string; titel: string }[]; spalten: { titel: string; feld?: string }[] } }
const neu = (w: Werte) => neubauVon(w);
export const DIALOG: Frage[] = [
  { id: 'was', frage: () => 'Was wird gemacht?', felder: ['massnahme'] },
  { id: 'gebaeude', frage: (w) => (neu(w) ? 'Was für ein Gebäude wird es?' : 'Um welches Gebäude geht es?'), felder: ['nutzung', 'name', 'denkmal'] },
  { id: 'groesse', frage: (w) => (neu(w) ? 'Wie groß wird es?' : 'Wie groß ist das Gebäude heute?'), felder: ['wohnflaeche', 'einheiten', 'geschosszahl', 'bgf', 'bri', 'raumhoehe'] },
  { id: 'wohnungen', frage: () => 'Welche Wohnungen werden saniert?', felder: ['saniert_flaechen', 'je_wohnung'] },
  // Bauteiltabelle (Entscheidung 21.12.2026): je Bauteilgruppe bleibt · erneuern · neu · Rückbau
  { id: 'erneuert', frage: () => 'Was passiert im Bestand?', felder: ['bereiche', 'bereiche_neu', 'bereiche_rueckbau'], tabelle: {
    zeilen: BEREICHE.filter((b) => b.wert !== 'haustechnik'),
    spalten: [{ titel: 'bleibt' }, { titel: 'erneuern', feld: 'bereiche' }, { titel: 'neu', feld: 'bereiche_neu' }, { titel: 'Rückbau', feld: 'bereiche_rueckbau' }] } },
  { id: 'anbau', teil: 'anbau', frage: () => 'Der Anbau – wie groß, mit Keller, welches Dach?', felder: ['anbau_flaeche', 'anbau_geschosse', 'anbau_keller', 'anbau_dachform'] },
  { id: 'aufstockung', teil: 'aufstockung', frage: () => 'Die Aufstockung – wie groß, wie gebaut, welches Dach?', felder: ['aufstockung_flaeche', 'aufstockung_geschosse', 'aufstockung_bauweise', 'aufstockung_dachform'] },
  { id: 'dach', frage: (w) => (neu(w) ? 'Dach und Keller' : 'Dach und Keller des Gebäudes (Bestand)'), felder: ['dach_oben', 'keller', 'kellernutzung', 'bestandskeller', 'tg_stellplaetze'] },
  { id: 'bauweise', frage: (w) => (neu(w) ? 'Wie wird gebaut?' : 'Wie ist das Gebäude gebaut?'), felder: ['tragwerk', 'fassade', 'dachform', 'dachdeckung'] },
  { id: 'aussen', frage: () => 'Fenster und außen', felder: ['fenster', 'fensteranteil', 'dachfenster', 'balkon', 'garage', 'sonnenschutz'] },
  { id: 'technik', frage: () => 'Technik', felder: ['heizung', 'waermeverteilung', 'kamin', 'lueftung', 'pv', 'elektro'] },
  { id: 'ausbau', frage: () => 'Ausbau', felder: ['estrich', 'innenausbau', 'bodenbelag', 'baeder', 'badausstattung', 'wc', 'treppe'] },
  // Räume (Entscheidung 21.12.2026, freiwillig): eintippen, Wohnflächenberechnung einlesen, Grundriss über die KI-Schicht – fürs Raumbuch
  { id: 'raeume', sonder: 'raeume', frage: () => 'Welche Räume gibt es? (freiwillig – fürs Raumbuch)', felder: [] },
  { id: 'baustelle', frage: () => 'Die Baustelle', felder: ['bodenklasse', 'grundwasser', 'entsorgung', 'baustelle', 'aussenanlagen', 'erschliessung'] },
];

/** Schnellwahl im ersten Schritt (Entscheidung 21.12.2026, keine Riesenliste): häufige Vorhaben füllen Maßnahme und Bauteiltabelle vor –
 *  alles bleibt änderbar. dazu: ergänzt die gewählte Maßnahme (Anbau, Aufstockung), statt sie zu ersetzen. */
export interface Schnellwahl { titel: string; massnahme: string[]; dazu?: boolean; bereiche?: string[]; neu?: string[]; rueckbau?: string[] }
export const SCHNELLWAHL: Schnellwahl[] = [
  { titel: 'Neubau', massnahme: ['neubau'] },
  { titel: 'Badsanierung', massnahme: ['umbau'], bereiche: ['baeder'] },
  { titel: 'Wohnungssanierung', massnahme: ['wohnungssanierung'] },
  { titel: 'Kernsanierung', massnahme: ['kernsanierung'] },
  { titel: 'Dachsanierung', massnahme: ['instandsetzung'], bereiche: ['dach'] },
  { titel: 'Fassadendämmung', massnahme: ['energetisch'], bereiche: ['fassade'] },
  { titel: 'Energetische Sanierung', massnahme: ['energetisch'] },
  { titel: 'Dachgeschossausbau', massnahme: ['dachausbau'] },
  { titel: 'Nutzungsänderung', massnahme: ['umbau'] },
  { titel: 'Außenanlagen', massnahme: ['aussenanlagen'] },
  { titel: '＋ Anbau', massnahme: ['anbau'], dazu: true },
  { titel: '＋ Aufstockung', massnahme: ['aufstockung'], dazu: true },
];

/** Die Reiter des Dialogs (Entscheidung 21.12.2026: je Gebäudeteil ein Reiter): das Gebäude selbst, dazu Anbau und Aufstockung, wenn gewählt. */
export const TEILE: { id: '' | 'anbau' | 'aufstockung'; titel: (neu: boolean) => string; massnahme?: string }[] = [
  { id: '', titel: (neu) => (neu ? 'Neubau' : 'Bestand') },
  { id: 'anbau', titel: () => 'Anbau', massnahme: 'anbau' },
  { id: 'aufstockung', titel: () => 'Aufstockung', massnahme: 'aufstockung' },
];
