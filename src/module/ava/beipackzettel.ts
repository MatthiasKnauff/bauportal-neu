// Modul Ausschreibung (AVA): Leistungsverzeichnisse je Projekt mit Positionen, Angebote der Bieter:innen mit Preisen
// (Preisspiegel, Vergabe), Rechnungen je Auftrag. Fachlich wie im bisherigen Bauportal: ein LV ist eine Vergabeeinheit
// (Gewerk), die Positionen sind nach Ordnungszahl (OZ) gegliedert – Titel enthalten Positionen.
import { AUSSTATTUNG, FENSTER_ARTEN, NUR_FENSTER, NUR_TUER, TUER_WERTE } from './tueren';
import { EINHEITEN_AUSWAHL, MENGENEINHEITEN } from '../../kern/einheiten';
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { PROJEKTARBEIT } from '../../kern/rechte';
import { GRUNDLAGEN, GRUNDLAGE_UEBLICH } from './besprechung';
import { AG_ARTEN } from './vertrag';
import { FOLGT_MODELL } from '../gebaeudewissen/gefuehrt';
import { NACHTRAGSABLAEUFE } from './nachtragsablauf';
import { vorgabeFelder } from '../../kern/erben';
import { ABGABEORTE, AUFFORDERUNGEN, AUSTAUSCHFORMATE, ENERGIE, NACHUNTERNEHMER, NACHWEISE, RECHNUNGSSTELLUNG, UHRZEITEN, VERGABEARTEN, VEREINBARUNGEN, ZAHLUNGSFRISTEN } from './ausschreibungsdaten';

const rechte = PROJEKTARBEIT;
const GRUNDLAGE_LISTE: Record<string, { titel: string }[]> = { rechnungsstellung: RECHNUNGSSTELLUNG, zahlungsfrist: ZAHLUNGSFRISTEN, bescheinigungen: NACHWEISE, nachunternehmer: NACHUNTERNEHMER, energie: ENERGIE };

export const NICHT_GRUENDE = [{ wert: '', titel: '– ohne Angabe –' }, { wert: 'entfallen', titel: 'Leistung entfällt' }, { wert: 'aufgehoben', titel: 'Ausschreibung aufgehoben' },
  { wert: 'anderweitig', titel: 'anderweitig vergeben' }, { wert: 'zurueckgestellt', titel: 'zurückgestellt' }];
export const LV_STATUS = [
  { wert: 'bearbeitung', titel: 'in Bearbeitung' }, { wert: 'versendet', titel: 'versendet' }, { wert: 'angebote', titel: 'Angebote liegen vor' },
  { wert: 'vergeben', titel: 'vergeben' }, { wert: 'aufgehoben', titel: 'aufgehoben' }, { wert: 'abgerechnet', titel: 'abgerechnet' },
];

import { ABRECHNUNG_PAUSCHAL, VERGUETUNGSARTEN } from './verguetung';
export const VERTRAGSARTEN = [{ wert: 'vob', titel: 'VOB/B' }, { wert: 'bgb', titel: 'BGB' }];
export const SICHERHEITSFORMEN = [{ wert: 'einbehalt', titel: 'Einbehalt' }, { wert: 'buergschaft', titel: 'Bürgschaft' }];
export const TAGARTEN = [{ wert: 'wt', titel: 'Werktag' }, { wert: 'at', titel: 'Arbeitstag' }, { wert: 'kt', titel: 'Kalendertag' }];
/** Wie eine Skontofrist gezählt wird (wie im bisherigen Bauportal). */
export const FRISTARTEN = [{ wert: 'kt', titel: 'Kalendertagen (Mo–So)' }, { wert: 'wt', titel: 'Werktagen (Mo–Sa)' }, { wert: 'at', titel: 'Arbeitstagen (Mo–Fr)' }, { wert: 'wo', titel: 'Wochen' }];

/** Online-Angebot: bis wann die Bieter:in ändern kann – „Fertig“ ist immer endgültig (Entscheidung 06.12.2026). */
export const ONLINE_AENDERN = [{ wert: 'fertig', titel: 'bis sie „Fertig“ sagt' }, { wert: 'frist', titel: 'bis zur Angebotsfrist (der letzte Stand gilt)' }];
/** Online-Angebot: Bedarfspositionen Pflicht wie im LV (zählt in die Summe), nie oder immer. */
export const ONLINE_BEDARF = [{ wert: 'lv', titel: 'wie im LV' }, { wert: 'nie', titel: 'nie Pflicht' }, { wert: 'immer', titel: 'immer Pflicht' }];
/** Abschnitte der Ausschreibungsdaten – am LV und am Projekt dieselben (15.12.2026) */
export const LV_ABSCHNITTE = ['Ausschreibung', 'Angebotsaufforderung', 'Vertragsbedingungen', 'Ausführung'];
/** Am Projekt und im Büro gilt die Vorgabe zum Folgen für das LV und den Terminplan (24.12.2026: „umstellbar wie die automatische Verknüpfung“). */
const FOLGEN = (f: ObjektModell['felder'][number]) => (f.name === 'lv_folgt_modell' ? { ...f, titel: 'LV und Terminplan folgen dem Gebäudemodell' } : f);
export const lv: ObjektModell = {
  name: 'lv', titel: 'Leistungsverzeichnis', titelMehrzahl: 'Leistungsverzeichnisse', anzeigeFeld: 'name', ersatzName: ['nummer'], sortierFeld: 'nummer',
  projektFeld: 'projekt', rechte,
  eingeklappt: ['Angebotsaufforderung', 'Vertragsbedingungen', 'Sicherheiten'],
  // was nur die Ausschreibung betrifft, steht nur unter „Ausschreibungsdaten“ (avakopf.tsx) – nicht noch einmal in der Karte des LV
  eigeneFenster: LV_ABSCHNITTE,
  erben: { praefix: 'lv_', ebenen: [{ objekt: 'projekt', ueber: 'projekt', titel: 'vom Projekt' }, { objekt: 'buero', titel: 'vom Büro' }] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'nummer', titel: 'LV-Nr.', art: 'text', eindeutig: { je: ['projekt'], fortlaufend: 2 }, inListe: true, breite: 80, kartenBreite: 2, gruppe: 'Leistungsverzeichnis' },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 260, kartenBreite: 4, gruppe: 'Leistungsverzeichnis' },
    { name: 'gewerk', titel: 'Gewerk nach VOB/C', art: 'verweis', ziel: 'gewerk', inListe: true, breite: 200, gruppe: 'Leistungsverzeichnis' },
    { name: 'kostengruppe', titel: 'Kostengruppe (DIN 276)', art: 'verweis', ziel: 'kostengruppe', gruppe: 'Leistungsverzeichnis' },
    { name: 'status', titel: 'Stand', art: 'auswahl', optionen: LV_STATUS, inListe: true, breite: 150, gruppe: 'Leistungsverzeichnis' },
    // „Nicht vergeben“ wie bisher mit Grund und Tag (zurücknehmen im Preisspiegel)
    { name: 'nicht_vergeben_grund', titel: 'Nicht vergeben, weil', art: 'auswahl', optionen: NICHT_GRUENDE, kartenBreite: 4, gruppe: 'Leistungsverzeichnis', wenn: { status: ['aufgehoben'] } },
    { name: 'versand_ohne_x83', titel: 'GAEB-Datei nicht mitschicken', art: 'ja_nein', verborgen: true },
    // Gliederung aus Gebäudemodell bzw. Kostenermittlung (modellplan.ts gliederungText) – der Abgleich nimmt dieselbe
    { name: 'kosten_gliederung', titel: 'Gliederung aus den Bauteilen', art: 'text', verborgen: true },
    // Folgt dem Gebäudemodell (Entscheidung 24.12.2026): vor dem Versand von selbst, umstellbar je LV, Projekt und Büro (module/ava/lvfolgen.ts)
    { name: 'folgt_modell', titel: 'Folgt dem Gebäudemodell (vor dem Versand)', art: 'auswahl', optionen: FOLGT_MODELL, erbt: true, gruppe: 'Ausschreibung' },
    { name: 'modell_entfallen', titel: 'Mit dem Gebäudemodell entfallene Positionen', art: 'text', verborgen: true, grenze: 200000 },   // JSON, bis es jemand gesehen hat
    { name: 'versand_texte', titel: 'Eigene Versandtexte (je Lauf)', art: 'langtext', verborgen: true },   // JSON {lauf: {betreff, text}} – „Text für dieses LV merken“
    { name: 'nicht_vergeben_am', titel: 'am', art: 'datum', kartenBreite: 2, gruppe: 'Leistungsverzeichnis', wenn: { status: ['aufgehoben'] } },
    { name: 'archiviert', titel: 'Im Archiv (aus den Listen genommen, alles bleibt erhalten)', art: 'ja_nein', gruppe: 'Leistungsverzeichnis' },
    // LV gelöscht, die Kette bleibt (wie bisher, 12.11.2026): Angebote, Auftrag, Aufmaß und Rechnungen bleiben unverändert – das LV steht nur
    // nicht mehr in der Ausschreibung. Leer = nicht gelöscht; sonst wann und wer.
    { name: 'lv_weg', titel: 'LV gelöscht (wann, wer)', art: 'text', verborgen: true },
    // Vergabe aufgehoben, Nachträge oder Rechnungen sind geblieben (wie bisher, 11.12.2026): das Angebot, dessen Auftrag ruht – Nachträge und
    // Rechnungen zählen dann nirgends mit, „Wieder beauftragen“ leert das Feld. Leer = nichts ruht.
    { name: 'auftrag_ruht', titel: 'Auftrag ruht (Angebot)', art: 'text', verborgen: true },
    { name: 'auftrag_weg', titel: 'Auftrag gelöscht (zum Wiederherstellen)', art: 'text', verborgen: true },   // JSON: angebot, gelöschte Nachträge/Positionen, wann · wer
    // Ausschreibung (wie im bisherigen Bauportal): „erbt“ = leer gilt die Angabe am Projekt bzw. die Vorgabe des Büros
    { name: 'vergabeart', titel: 'Vergabeart', art: 'auswahl', optionen: VERGABEARTEN, eigeneWerte: true, erbt: true, gruppe: 'Ausschreibung' },
    { name: 'vergabenummer', spalte: true, titel: 'Vergabenummer', art: 'text', gruppe: 'Ausschreibung' },
    { name: 'budget', titel: 'Kostenansatz netto in €', art: 'zahl', inListe: true, breite: 130, gruppe: 'Ausschreibung' },
    // Auftrag ohne LV und Angebot (bisher „Zettelwirtschaft“): nur Firma (das beauftragte Angebot ohne Preise) und Auftragssumme;
    // abgerechnet wird mit Einzelrechnungen (Betrag oder Positionen von Hand)
    { name: 'ohne_lv', spalte: true, titel: 'Auftrag ohne LV (nur Firma und Summe)', art: 'ja_nein', gruppe: 'Ausschreibung' },
    // Rechnungen ohne Auftrag (wie bisher, 15.12.2026): je Firma und Kostengruppe gesammelt, oben in der Liste – „In einen Auftrag umwandeln“ nimmt es zurück
    { name: 'ohne_auftrag', spalte: true, titel: 'Rechnungen ohne Auftrag', art: 'ja_nein', gruppe: 'Ausschreibung', verborgen: true },
    { name: 'auftragssumme', spalte: true, titel: 'Auftragssumme netto in € (ohne LV)', art: 'zahl', gruppe: 'Ausschreibung' },
    { name: 'versand', spalte: true, titel: 'Versand an die Bieter:innen', art: 'datum', kartenBreite: 3, gruppe: 'Ausschreibung' },
    { name: 'rueckmeldung_bis', kurz: 'Rückmeldung bis', titel: 'Rückmeldung der Bieter:innen bis', art: 'datum', datumVorschlaege: [{ titel: '+3 Tage nach Versand', tage: 3, ab: 'versand' }, { titel: '+1 Woche nach Versand', wochen: 1, ab: 'versand' }, { titel: '1 Woche vor Abgabe', tage: -7, ab: 'abgabe' }], kartenBreite: 3, gruppe: 'Ausschreibung' },
    { name: 'abgabe', spalte: true, kurz: 'Abgabe bis', titel: 'Angebotsabgabe bis', art: 'datum', datumVorschlaege: [{ titel: '+2 Wochen nach Versand', wochen: 2, ab: 'versand' }, { titel: '+3 Wochen nach Versand', wochen: 3, ab: 'versand' }, { titel: '+4 Wochen nach Versand', wochen: 4, ab: 'versand' }], kartenBreite: 3, gruppe: 'Ausschreibung' },
    { name: 'abgabe_zeit', titel: 'Uhrzeit', art: 'auswahl', optionen: UHRZEITEN, eigeneWerte: true, erbt: true, kartenBreite: 3, gruppe: 'Ausschreibung' },
    { name: 'abgabeort', titel: 'Abgabeort', art: 'auswahl', optionen: ABGABEORTE, eigeneWerte: true, erbt: true, gruppe: 'Ausschreibung' },
    // Vergabe (Wunsch 07.12.2026): Begründung des Vergabevorschlags und die Freigabe durch die Bauherr:in – analog (Unterschrift auf dem Vergabevorschlag, hier vermerkt)
    { name: 'vergabe_begruendung', titel: 'Begründung des Vergabevorschlags', art: 'langtext', gruppe: 'Vergabe' },
    { name: 'vergabe_frei_am', spalte: true, titel: 'Vergabe freigegeben am', art: 'datum', kartenBreite: 2, gruppe: 'Vergabe' },
    { name: 'vergabe_frei_durch', spalte: true, titel: 'freigegeben durch (Bauherr:in)', art: 'text', kartenBreite: 4, gruppe: 'Vergabe' },
    { name: 'eroeffnung', spalte: true, titel: 'Eröffnungstermin (Submission)', art: 'datum', datumVorschlaege: [{ titel: 'am Abgabetag', tage: 0, ab: 'abgabe' }, { titel: '+1 Tag nach Abgabe', tage: 1, ab: 'abgabe' }, { titel: '+1 Woche nach Abgabe', wochen: 1, ab: 'abgabe' }], kartenBreite: 3, gruppe: 'Ausschreibung' },
    { name: 'bindefrist', spalte: true, titel: 'Zuschlags- und Bindefrist bis', art: 'datum', datumVorschlaege: [{ titel: '4 Wochen nach Abgabe', wochen: 4, ab: 'abgabe' }, { titel: '6 Wochen nach Abgabe', wochen: 6, ab: 'abgabe' }, { titel: '8 Wochen nach Abgabe', wochen: 8, ab: 'abgabe' }], kartenBreite: 3, gruppe: 'Ausschreibung' },
    { name: 'zuschlag', spalte: true, titel: 'Zuschlag erteilt am', art: 'datum', kartenBreite: 3, gruppe: 'Ausschreibung' },
    { name: 'nebenangebote', titel: 'Nebenangebote zugelassen', art: 'ja_nein', erbt: true, kartenBreite: 3, gruppe: 'Ausschreibung' },
    // Online-Angebot (06.12.2026): je Bieter:in ein Link ins Partnerportal, gültig bis zur Angebotsabgabe – Vorgabe im Büro, je LV änderbar
    { name: 'online_angebot', titel: 'Angebot online abgeben lassen (Link je Bieter:in)', art: 'ja_nein', erbt: true, kartenBreite: 6, gruppe: 'Ausschreibung' },
    { name: 'online_aendern', titel: 'Ändern', art: 'auswahl', optionen: ONLINE_AENDERN, erbt: true, kartenBreite: 3, gruppe: 'Ausschreibung' },
    { name: 'online_bedarf', titel: 'Bedarfspositionen ausfüllen', art: 'auswahl', optionen: ONLINE_BEDARF, erbt: true, kartenBreite: 3, gruppe: 'Ausschreibung' },
    { name: 'online_zusatz', titel: 'Bieter:innen dürfen zusätzliche Positionen anbieten', art: 'ja_nein', erbt: true, kartenBreite: 6, gruppe: 'Ausschreibung' },
    // Angebotsaufforderung: Deckblatt des LV
    { name: 'aufforderung', titel: 'Text der Angebotsaufforderung', art: 'auswahl', optionen: AUFFORDERUNGEN, eigeneWerte: true, textvorlage: true, erbt: true, gruppe: 'Angebotsaufforderung' },
    { name: 'austauschformat', titel: 'Austauschformat', art: 'auswahl', optionen: AUSTAUSCHFORMATE, eigeneWerte: true, erbt: true, gruppe: 'Angebotsaufforderung' },
    { name: 'vereinbarungen', titel: 'Sonstige Vereinbarungen', art: 'mehrfach', optionen: VEREINBARUNGEN, erbt: true, gruppe: 'Angebotsaufforderung' },
    { name: 'vereinbarungen_weitere', titel: 'Weitere Vereinbarungen (je Zeile eine)', art: 'langtext', erbt: true, gruppe: 'Angebotsaufforderung' },
    // Vertragsbedingungen (wie im bisherigen Bauportal: Zahlen, mit denen die Rechnungen rechnen – Protokoll und Vertrag nehmen den Text daraus)
    { name: 'vertragsart', spalte: true, titel: 'Vertrag nach', art: 'auswahl', optionen: VERTRAGSARTEN, erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    // Vergütungsform (16.12.2026): Vorgabe fürs LV, je Vergabe in der Angebotsbesprechung änderbar
    { name: 'verguetung', titel: 'Vergütung', art: 'auswahl', optionen: VERGUETUNGSARTEN, alsListe: true, erbt: true, kartenBreite: 3, gruppe: 'Vertragsbedingungen' },
    { name: 'abrechnung', titel: 'Abschläge bei Pauschal', art: 'auswahl', optionen: ABRECHNUNG_PAUSCHAL, erbt: true, kartenBreite: 3, wenn: { verguetung: ['detailpauschal', 'globalpauschal'] }, gruppe: 'Vertragsbedingungen' },
    { name: 've_prozent', titel: 'Sicherheit Vertragserfüllung in %', art: 'zahl', erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    { name: 've_form', titel: 'als', art: 'auswahl', optionen: SICHERHEITSFORMEN, erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    { name: 'ma_prozent', titel: 'Sicherheit Mängelansprüche in %', art: 'zahl', erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    { name: 'ma_form', titel: 'als', art: 'auswahl', optionen: SICHERHEITSFORMEN, erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    { name: 'ma_abloesbar', titel: 'Einbehalt ablösbar gegen Bürgschaft', art: 'ja_nein', erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    { name: 'gewaehrleistung_jahre', titel: 'Mängelansprüche verjähren nach Jahren', art: 'zahl', erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    { name: 'strafe_prozent', titel: 'Vertragsstrafe in % je Tag', art: 'zahl', erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    { name: 'strafe_tagart', titel: 'je', art: 'auswahl', optionen: TAGARTEN, erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    { name: 'strafe_max', titel: 'höchstens in %', art: 'zahl', erbt: true, kartenBreite: 2, gruppe: 'Vertragsbedingungen' },
    { name: 'vb_rechnungsstellung', titel: 'Rechnungsstellung', art: 'auswahl', optionen: RECHNUNGSSTELLUNG, eigeneWerte: true, textvorlage: true, erbt: true, gruppe: 'Vertragsbedingungen' },
    { name: 'vb_zahlungsfrist', titel: 'Zahlungsfrist', art: 'auswahl', optionen: ZAHLUNGSFRISTEN, eigeneWerte: true, textvorlage: true, erbt: true, gruppe: 'Vertragsbedingungen' },
    { name: 'vb_nachweise', titel: 'Nachweise', art: 'auswahl', optionen: NACHWEISE, eigeneWerte: true, textvorlage: true, erbt: true, gruppe: 'Vertragsbedingungen' },
    { name: 'vb_nachunternehmer', titel: 'Nachunternehmer', art: 'auswahl', optionen: NACHUNTERNEHMER, eigeneWerte: true, textvorlage: true, erbt: true, gruppe: 'Vertragsbedingungen' },
    { name: 'vb_energie', titel: 'Energie- / Medienkosten', art: 'auswahl', optionen: ENERGIE, eigeneWerte: true, erbt: true, gruppe: 'Vertragsbedingungen' },
    // Nachträge (wie bisher je Projekt umschaltbar): einfach (Stand und Betrag) oder mit Prüfablauf (Akte, drei Beträge, Fristen,
    // Nachtragsempfehlung) – leer überall: ab der Auftragssumme, die das Büro für den Prüfablauf festlegt (module/ava/nachtragsablauf.ts)
    { name: 'nachtrag_ablauf', titel: 'Nachträge', art: 'auswahl', optionen: NACHTRAGSABLAEUFE, kacheln: true, erbt: true, gruppe: 'Vertragsbedingungen' },
    { name: 'bauabzug', titel: 'Bauabzugsteuer einbehalten (§ 48 EStG)', art: 'ja_nein', kartenBreite: 3, gruppe: 'Vertragsbedingungen' },
    { name: 'freistellung_bis', titel: 'Freistellungsbescheinigung gültig bis', art: 'datum', kartenBreite: 3, gruppe: 'Vertragsbedingungen' },
    // Abzüge als Rechenleiter (wie bisher, Wunsch 09.12.2026): eigene Zeilen netto/brutto, feste aus – module/ava/rechnung.ts AbzugsLeiter
    { name: 'abzuege', titel: 'Weitere Abzüge (Umlagen, Gegenforderungen)', art: 'text', verborgen: true, grenze: 20000 },
    // Ausführung
    { name: 'ausfuehrung_beginn', spalte: true, titel: 'Ausführungsbeginn', art: 'datum', kartenBreite: 3, gruppe: 'Ausführung' },
    { name: 'ausfuehrung_ende', spalte: true, titel: 'Fertigstellung der Leistung', art: 'datum', kartenBreite: 3, gruppe: 'Ausführung' },
    // „laut Bauzeitenplan“ (16.12.2026): gesetzt, wenn die Daten aus dem gültigen Bauzeitenplan kommen – auf dem Deckblatt mit den Daten in Klammern
    { name: 'ausfuehrung_plan', titel: 'Ausführung nach', art: 'auswahl', optionen: [{ wert: 'plan', titel: 'laut Bauzeitenplan' }], alsKnoepfe: true, kartenBreite: 3, gruppe: 'Ausführung' },
    // Sicherheiten im Lauf des Auftrags (wie im bisherigen Bauportal): Bürgschaft eingegangen = kein Einbehalt mehr; Abnahme → Ende der Verjährung
    { name: 've_eingang', titel: 'Bürgschaft Vertragserfüllung eingegangen am', art: 'datum', kartenBreite: 3, gruppe: 'Sicherheiten', wenn: { ve_form: ['buergschaft'] } },
    { name: 've_rueckgabe', titel: 'zurückgegeben am', art: 'datum', kartenBreite: 3, gruppe: 'Sicherheiten', wenn: { ve_form: ['buergschaft'] } },
    { name: 'abnahme', spalte: true, titel: 'Abnahme am', art: 'datum', kartenBreite: 3, gruppe: 'Sicherheiten' },
    { name: 'ma_eingang', titel: 'Bürgschaft Mängelansprüche eingegangen am', art: 'datum', kartenBreite: 3, gruppe: 'Sicherheiten', wenn: { ma_form: ['buergschaft'] } },
    { name: 'ma_rueckgabe', titel: 'zurückgegeben am', art: 'datum', kartenBreite: 3, gruppe: 'Sicherheiten', wenn: { ma_form: ['buergschaft'] } },
    { name: 'vorbemerkungen', titel: 'Vorbemerkungen', art: 'langtext', gruppe: 'Vorbemerkungen' },   // stehen vor den Positionen (LV bearbeiten: „Vorbemerkungen“)
    { name: 'oz_maske', titel: 'OZ-Maske', art: 'text', verborgen: true },   // „2.2.2.2:4:10“ = Stellen je Titelebene : Stellen der Position : Schritt (Nummerieren)
    { name: 'notiz', titel: 'Bemerkung', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung (GAEB)', art: 'text', verborgen: true },
  ],
};

export const POSITIONSARTEN = [
  // Titel ↔ Position wird nicht umgeschaltet (Entscheidung 17.12.2026: „macht keinen Sinn“) – Titel steht nur bei Titeln selbst in der Liste
  { wert: 'titel', titel: 'Titel', wenn: { art: ['titel'] } }, { wert: 'normal', titel: 'Position' }, { wert: 'bedarf', titel: 'Bedarfsposition (ohne GP)' },
  { wert: 'alternativ', titel: 'Alternativposition (ohne GP)' }, { wert: 'pauschal', titel: 'Pauschal' }, { wert: 'stundenlohn', titel: 'Stundenlohn' },
  { wert: 'hinweis', titel: 'Hinweistext' }, { wert: 'vorbemerkung', titel: 'Vorbemerkung' },
  { wert: 'zuschlag', titel: 'Zuschlag (% auf Positionen)' },
];

/** Leistung und Menge einer Position aus dem Gebäudemodell gehören dem Modell (Entscheidung 24.12.2026) – module/ava/lvfolgen.ts */
const AUS_MODELL = { feld: 'quelle', beginnt: 'modell|' };
export const lvPosition: ObjektModell = {
  name: 'lv_position', titel: 'Position', titelMehrzahl: 'Positionen', anzeigeFeld: 'kurztext', ersatzName: ['oz'], sortierFeld: 'oz',
  artTitel: { feld: 'art', titel: { titel: 'Gliederungspunkt', hinweis: 'Hinweistext', vorbemerkung: 'Vorbemerkung' } },
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'katalog', titel: 'aus den Katalogen (Nr. der Position)', art: 'text', verborgen: true },
    { name: 'herkunft', titel: 'Übernommen aus', art: 'text', verborgen: true },   // Katalog, anderes LV oder ORCA-Datei mit dem Namen von damals (module/ava/kopierquelle.ts Herkunft)   // für die eigenen Preise aus Vergaben
    { name: 'ep_herkunft', titel: 'Schätzpreis von', art: 'text', verborgen: true },   // ähnliche Katalogposition, Nähe und Preisart (module/kataloge/schaetzpreis.ts) – gilt, solange der EP gleich ist
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'lv', titel: 'Leistungsverzeichnis', art: 'verweis', ziel: 'lv', eltern: true, pflicht: true, breite: 200 },
    { name: 'oz', titel: 'OZ', art: 'text', inListe: true, breite: 100, kartenBreite: 2, gruppe: 'Position', nurLesen: true },   // geändert wird sie im LV (Prüfung auf gleiche OZ), nicht in der Karte
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: POSITIONSARTEN, inListe: true, breite: 120, kartenBreite: 4, gruppe: 'Position' },
    { name: 'kurztext', titel: 'Kurztext', art: 'text', pflicht: true, inListe: true, breite: 360, kartenBreite: 6, gruppe: 'Position' },
    { name: 'langtext', titel: 'Langtext', art: 'langtext', zeilen: 12, gruppe: 'Position', ki: { aufgaben: ['langtext_mittel', 'langtext_kurz', 'langtext_lang'], aus: ['kurztext', 'einheit'] } },
    { name: 'kostengruppe', titel: 'Kostengruppe (DIN 276, leer: wie das LV)', art: 'verweis', ziel: 'kostengruppe', spalte: true, breite: 200, kartenBreite: 6, gruppe: 'Position' },
    { name: 'menge', festWenn: AUS_MODELL, titel: 'Menge', art: 'zahl', einheit: 'einheit', inListe: true, breite: 90, kartenBreite: 2, gruppe: 'Menge und Preis', wenn: { art: ['normal', 'bedarf', 'alternativ', 'pauschal', 'stundenlohn'] } },
    // Einheit (Wunsch 21.12.2026): kleine Auswahl der üblichen Mengeneinheiten, dazu frei eintragbar (GAEB kennt keine feste Liste)
    { name: 'einheit', festWenn: AUS_MODELL, titel: 'Einheit', art: 'auswahl', optionen: EINHEITEN_AUSWAHL, eigeneWerte: true, eigenerWert: { titel: 'andere Einheit …', beispiel: 'z. B. Wo, Satz, Mon' }, gleichsetzen: MENGENEINHEITEN, inListe: true, breite: 70, kartenBreite: 1, gruppe: 'Menge und Preis', wenn: { art: ['normal', 'bedarf', 'alternativ', 'pauschal', 'stundenlohn'] } },
    { name: 'ep', titel: 'EP geschätzt in €', titelJe: { feld: 'art', titel: { zuschlag: 'Zuschlag: Satz in %' } }, kurz: 'EP geschätzt (€)', art: 'zahl', inListe: true, breite: 110, kartenBreite: 3, gruppe: 'Menge und Preis', wenn: { art: ['normal', 'bedarf', 'alternativ', 'pauschal', 'stundenlohn', 'zuschlag'] } },
    { name: 'mengen_rechenweg', festWenn: AUS_MODELL, titel: 'Rechenweg der Menge (z. B. 2 × 12,40 × 2,75 – 3 × 1,01 × 2,13)', kurz: 'Rechenweg Menge, z. B. 2 × 12,40 × 2,75', art: 'text', kartenBreite: 6, gruppe: 'Menge und Preis', wenn: { art: ['normal', 'bedarf', 'alternativ', 'pauschal', 'stundenlohn'] } },
    { name: 'mit_gp', titel: 'Mit Gesamtpreis (zählt in die Summe)', art: 'ja_nein', spalte: true, kartenBreite: 6, gruppe: 'Menge und Preis', wenn: { art: ['bedarf'] } },
    // Weiteres (wie bisher Reiter „Weiteres“ der Eigenschaften)
    { name: 'entfaellt', titel: 'Position entfällt', art: 'ja_nein', spalte: true, kartenBreite: 3, gruppe: 'Weiteres', wenn: { art: ['normal', 'bedarf', 'alternativ', 'pauschal', 'stundenlohn', 'zuschlag'] } },
    { name: 'schwerpunkt', titel: 'Schwerpunktposition ([S] im Ausdruck)', art: 'ja_nein', spalte: true, kurz: 'S', kartenBreite: 3, gruppe: 'Weiteres', wenn: { art: ['normal', 'bedarf', 'alternativ', 'pauschal', 'stundenlohn'] } },
    { name: 'leistungsbereich', titel: 'Leistungsbereich (leer: wie das LV)', art: 'verweis', ziel: 'gewerk', spalte: true, breite: 200, kartenBreite: 4, gruppe: 'Weiteres' },
    // DIN 276-1:2008-12: nach § 4 Abs. 1 S. 3 HOAI die Fassung für die anrechenbaren Kosten (Entscheidung 02.12.2026: statt 1981)
    { name: 'kg_2008', titel: 'KG DIN 276-1 (2008-12)', art: 'text', spalte: true, breite: 80, kartenBreite: 2, gruppe: 'Weiteres' },
    { name: 'kg_1981', titel: 'KG DIN 276 (1981)', art: 'text', spalte: true, breite: 80, kartenBreite: 2, gruppe: 'Weiteres' },   // nur noch, wo es aus alten Katalogen steht
    { name: 'bezug', titel: 'Bezug auf Position', art: 'verweis', ziel: 'lv_position', gleich: ['lv'], zeigeDavor: 'oz', kartenBreite: 6, gruppe: 'Weiteres', wenn: { art: ['normal', 'bedarf', 'alternativ', 'pauschal', 'stundenlohn'] } },
    { name: 'zuschlag_auf', titel: 'Zuschlag auf (Positionen)', art: 'text', verborgen: true },   // Kennungen „a,b,c“ – gewählt an der Karte (kern/lvarten.ts)
    { name: 'nachtrag', titel: 'Nachtrag', art: 'verweis', ziel: 'nachtrag', eltern: true, inListe: true, breite: 160, gruppe: 'Position' },   // leer: Position der Ausschreibung; mit Nachtrag: erst nach der Vergabe, nicht im Preisspiegel
    // Ergänzung (Entscheidung 14.12.2026): nach dem Versand, vor der Vergabe dazugekommen – gehört zur Ausschreibung, die Bieter:innen erfahren sie nachträglich
    { name: 'ergaenzung', titel: 'Ergänzung nach dem Versand', art: 'ja_nein', inListe: true, gruppe: 'Position' },
    { name: 'quelle', titel: 'Aus Liste oder Modell', art: 'text', verborgen: true },   // Schlüssel „Quelle|Gruppe|…“ (module/ava/lvplan.ts) – hält LV und Quelle zusammen
    { name: 'skizze', titel: 'Ansicht (aus der Fenster- & Türliste)', art: 'text', verborgen: true, grenze: 200000 },
    { name: 'skizze_ohne', titel: 'Ansicht ohne Maße (wenn die Ansicht Maße trägt)', art: 'text', verborgen: true, grenze: 200000 },
    { name: 'ohne_skizze', titel: 'Ansicht nicht im LV', art: 'ja_nein', verborgen: true },
    { name: 'skizze_mass', titel: 'Ansicht mit Maßen', art: 'text', verborgen: true },   // „ja“/„nein“ – leer: Vorgabe mit Maßen (Türen und Fenster, 09.12.2026)   // die Ansicht wurde an der Position aus dem LV genommen – der Abgleich bringt sie nicht wieder (08.12.2026)
    { name: 'quelle_stand', titel: 'Stand der Quelle bei der letzten Übernahme', art: 'text', verborgen: true },   // je Feld, was die Quelle zuletzt geliefert hat (module/ava/lvplan.ts standVon) – Änderungen im LV bleiben
    // Aus dem Gebäudemodell (module/ava/lvfolgen.ts): wo die Position im Modell sitzt, ihr Schätzpreis von dort, was sich geändert hat (bis es jemand
    // gesehen hat) und was das Modell sagt, wo hier ein eigener Text, Preis oder eine eigene Menge steht
    { name: 'quelle_stellen', titel: 'Stellen im Gebäudemodell', art: 'text', verborgen: true, grenze: 20000 },
    { name: 'quelle_stufe', titel: 'Belegstufe der Menge', art: 'text', verborgen: true },   // A–D: die schwächste der Bauteile, aus denen die Menge kommt
    { name: 'quelle_ep', titel: 'Schätzpreis aus dem Gebäudemodell', art: 'zahl', verborgen: true },
    { name: 'modell_vorher', titel: 'Vor der Änderung am Gebäudemodell', art: 'text', verborgen: true, grenze: 20000 },
    { name: 'modell_sagt', titel: 'Was das Gebäudemodell sagt', art: 'text', verborgen: true, grenze: 200000 },
    { name: 'reihe', titel: 'Reihenfolge', art: 'zahl', verborgen: true },
    { name: 'kennung', titel: 'Kennung (GAEB)', art: 'text', verborgen: true },
  ],
};

// Bieterfrage (08.12.2026): Frage einer Firma zur Ausschreibung und die Antwort des Büros – die Antwort geht an alle angeschriebenen
// Bieter:innen gleich (Versand → „Bieterfragen beantworten“), ohne zu nennen, wer gefragt hat.
export const bieterfrage: ObjektModell = {
  name: 'bieterfrage', titel: 'Bieterfrage', titelMehrzahl: 'Bieterfragen', anzeigeFeld: 'frage', sortierFeld: 'eingang',
  projektFeld: 'projekt', rechte,
  // wer gefragt hat, steht fest (16.12.2026: war wählbar)
  sperre: { einmal: [['lv', 'angebot']] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true, verborgen: true },
    { name: 'lv', titel: 'Leistungsverzeichnis', art: 'verweis', ziel: 'lv', eltern: true, pflicht: true, gleich: ['projekt'], inListe: true, breite: 200, gruppe: 'Frage' },
    { name: 'angebot', titel: 'Gefragt hat (Bieter:in)', art: 'verweis', ziel: 'angebot', eltern: true, gleich: ['lv'], inListe: true, breite: 200, gruppe: 'Frage' },
    { name: 'eingang', titel: 'Eingegangen am', art: 'datum', inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Frage' },
    { name: 'frage', titel: 'Frage', art: 'langtext', pflicht: true, inListe: true, breite: 320, gruppe: 'Frage' },
    { name: 'antwort', titel: 'Antwort', art: 'langtext', inListe: true, breite: 320, gruppe: 'Antwort' },
    // an wen die Antwort geht (16.12.2026): leer = alle angeschriebenen Bieter:innen, sonst die Angebote (Kennungen, mit Komma) – gewählt unter der Antwort
    { name: 'antwort_an', titel: 'Antwort an', art: 'text', verborgen: true, grenze: 4000 },
    { name: 'verschickt_am', titel: 'verschickt am', art: 'datum', inListe: true, breite: 130, kartenBreite: 2, gruppe: 'Antwort' },
  ],
};

// Telefonnotiz zu einer Bieter:in (wie bisher höchstens 10 je Firma): wann, wer, was – „📞 angerufen“ legt eine mit jetzt an
export const telefonnotiz: ObjektModell = {
  name: 'telefonnotiz', titel: 'Telefonnotiz', titelMehrzahl: 'Telefonnotizen', anzeigeFeld: 'text', sortierFeld: 'zeit',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'angebot', titel: 'Bieter:in (Angebot)', art: 'verweis', ziel: 'angebot', eltern: true, pflicht: true, inListe: true, breite: 220 },
    { name: 'zeit', titel: 'Zeit', art: 'text', inListe: true, breite: 130 },   // JJJJ-MM-TTThh:mm – sortiert richtig
    { name: 'wer', titel: 'Wer', art: 'text', inListe: true, breite: 140 },
    { name: 'text', titel: 'Notiz', art: 'text', pflicht: true, inListe: true, breite: 320 },
  ],
};

/** Rückmeldung einer Bieter:in vor der Abgabe (wie im bisherigen Bauportal); „abgegeben“ ist, wer ein Angebot eingereicht hat. */
export const RUECKMELDUNGEN = [{ wert: 'offen', titel: 'noch offen' }, { wert: 'will_abgeben', titel: 'will abgeben' }, { wert: 'gibt_nicht_ab', titel: 'gibt nicht ab' }];   // eine Auswahl hat immer einen Wert: ab Werk „noch offen“

// Fenster- & Türliste (wie im bisherigen Bauportal): mehrere Listen je Projekt, je Tür bzw. Fenster eine Zeile
export const tuerliste: ObjektModell = {
  name: 'tuerliste', titel: 'Fenster- & Türliste', titelMehrzahl: 'Fenster- & Türlisten', anzeigeFeld: 'name', sortierFeld: 'name',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'name', titel: 'Name der Liste', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Liste' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Liste' },
    // wie die Liste ins LV geht (bisher im Fenster „Ins LV übernehmen“) – an der Liste gemerkt, damit ein späterer Abgleich dieselben Regeln nimmt
    { name: 'lv_text', titel: 'Textform', art: 'auswahl', alsListe: true, gruppe: 'Ins LV', optionen: [
      { wert: '', titel: 'Systembeschreibung je Titel + Positionen „… gemäß vorangegangener Systembeschreibung“' }, { wert: 'lang', titel: 'ausführlicher Langtext je Position' }] },
    { name: 'din_zusammen', titel: 'Links und rechts angeschlagene zusammen (eine Position)', art: 'ja_nein', gruppe: 'Ins LV' },
    { name: 'obertitel', titel: 'Obertitel (leer: Titel Fenster / Außentüren / Innentüren direkt)', art: 'text', gruppe: 'Ins LV' },
    // Zeilen der Vorbemerkung (Fensterbänke, Rollläden, Sonnenschutz …) mit Ausführungen aus den Katalogen – Fenster „Zubehör“ der Liste
    { name: 'zubehoer', titel: 'Zubehör (Vorbemerkung)', art: 'text', verborgen: true, grenze: 20000 },
  ],
};
const tw = (name: string, titel: string, gruppe: string, breite = 110, inListe = false) => ({ name, titel, art: 'auswahl' as const, optionen: TUER_WERTE[name]!, eigeneWerte: true, inListe, spalte: true, breite, gruppe });   // in der Türliste ist jedes Merkmal eine Spalte (wie bisher)
/** In der Karte nur bei Fenstern bzw. nie (Türen: der Türbauer führt diese Angaben). */
const KARTE_FENSTER = { art: FENSTER_ARTEN }, KARTE_NIE = { art: [] as string[] };
/** Art: „Fenster“ und „Fenstertür“ stehen nur bei Fenstern zur Wahl, Türarten nur bei Türen – eine Tür springt so nicht aus der Türliste in die Fensterliste (Wunsch 08.12.2026). */
const ART_OPTIONEN = TUER_WERTE.art!.map((o) => (FENSTER_ARTEN.includes(o.wert) ? { ...o, wenn: { art: FENSTER_ARTEN } } : o.wert ? { ...o, wenn: NUR_TUER } : o));   // und umgekehrt: Türarten nicht beim Fenster
export const tuer: ObjektModell = {
  name: 'tuer', titel: 'Tür / Fenster', titelMehrzahl: 'Türen und Fenster', anzeigeFeld: 'nr', ersatzName: ['raumname', 'art'], sortierFeld: 'nr',
  eingeklappt: ['Ausführung', 'Hinweis'],   // selten Gebrauchtes zu (Entscheidung 07.12.2026)
  projektFeld: 'projekt', rechte,
  felder: [
    // Projekt und Liste nicht in der Karte (Wunsch 09.12.2026): es gilt immer die gerade offene Liste
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true, karteWenn: KARTE_NIE },
    { name: 'liste', titel: 'Liste', art: 'verweis', ziel: 'tuerliste', eltern: true, pflicht: true, breite: 180, karteWenn: KARTE_NIE },
    { name: 'nr', kurz: 'Nr.', titel: 'Einbaupos. / Tür-Nr.', art: 'text', inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Lage' },
    { name: 'geschoss', kurz: 'Geschoss', titel: 'Geschoss', art: 'text', vorschlagen: true, inListe: true, breite: 80, kartenBreite: 1, gruppe: 'Lage' },
    { name: 'raum', kurz: 'Raum-Nr.', spalte: true, titel: 'Raum-Nr.', art: 'text', inListe: false, breite: 80, kartenBreite: 1, gruppe: 'Lage' },
    { name: 'raumname', kurz: 'Raum', titel: 'Raum', art: 'text', vorschlagen: true, inListe: true, breite: 140, kartenBreite: 2, gruppe: 'Lage' },
    { name: 'zu', kurz: 'zu Raum', titel: 'zu Raum', art: 'text', inListe: false, breite: 100, gruppe: 'Lage' },
    { name: 'typ', kurz: 'Typ', titel: 'Typ aus dem Plan', art: 'text', vorschlagen: true, inListe: true, breite: 60, kartenBreite: 1, gruppe: 'Element' },   // Typbezeichnung des Elements im CAD/IFC (wie bisher)
    { name: 'anzahl', kurz: 'Anz.', titel: 'Anzahl', art: 'zahl', inListe: true, breite: 60, kartenBreite: 1, gruppe: 'Element' },
    // Türen (08.12.2026): Art, Flügel, Ausführung, Anforderungen, Beschlag und Ausstattung wählt man in der Karte im Türbauer – dort stehen sie nicht noch einmal als Felder (karteWenn); als Spalten bleiben sie
    { ...tw('art', 'Art', 'Element', 130, true), optionen: ART_OPTIONEN, karteWenn: KARTE_FENSTER }, { ...tw('flg', 'Flügel', 'Element', 90), wenn: NUR_TUER, karteWenn: KARTE_NIE }, { ...tw('din', 'Öffnungsrichtung (DIN)', 'Element', 80, true), kurz: 'DIN', wenn: NUR_TUER, karteWenn: KARTE_NIE },   // Fenster: Flügel und Öffnung im Fensterbau
    { name: 'b', kurz: 'Breite', titel: 'Breite (m oder mm)', art: 'zahl', inListe: true, breite: 80, kartenBreite: 2, gruppe: 'Maße' },
    { name: 'h', kurz: 'Höhe', titel: 'Höhe (m oder mm)', art: 'zahl', inListe: true, breite: 80, kartenBreite: 2, gruppe: 'Maße' },
    { name: 'wand', kurz: 'Wand', titel: 'Wanddicke', art: 'zahl', inListe: false, breite: 80, kartenBreite: 2, gruppe: 'Maße' },
    { name: 'bruestung', kurz: 'Brüstung', titel: 'Brüstungshöhe', art: 'zahl', inListe: false, breite: 80, kartenBreite: 2, gruppe: 'Maße', wenn: NUR_FENSTER },
    { ...tw('zarge', 'Zarge', 'Ausführung', 150), wenn: NUR_TUER, karteWenn: KARTE_NIE }, { ...tw('blatt', 'Türblatt', 'Ausführung', 130), wenn: NUR_TUER, karteWenn: KARTE_NIE }, { ...tw('oberfl', 'Oberfläche', 'Ausführung', 110), kurz: 'Oberfläche', karteWenn: KARTE_FENSTER },
    { name: 'farbe', kurz: 'Farbe/RAL', titel: 'Farbe / RAL', art: 'text', vorschlagen: true, inListe: false, breite: 90, gruppe: 'Ausführung', karteWenn: KARTE_FENSTER }, { ...tw('glas', 'Verglasung', 'Ausführung', 110, false), karteWenn: KARTE_FENSTER },
    { ...tw('brand', 'Brandschutz', 'Anforderungen', 90, true), kurz: 'Brand', karteWenn: KARTE_FENSTER }, { ...tw('schall', 'Schallschutz', 'Anforderungen', 90, false), kurz: 'Schall', karteWenn: KARTE_FENSTER }, { ...tw('rc', 'Einbruch (RC)', 'Anforderungen', 70, false), kurz: 'RC', karteWenn: KARTE_FENSTER }, { ...tw('klima', 'Klimaklasse', 'Anforderungen', 70, false), kurz: 'Klima', wenn: NUR_TUER, karteWenn: KARTE_NIE },
    { ...tw('schloss', 'Schloss', 'Beschlag', 80), wenn: NUR_TUER, karteWenn: KARTE_NIE }, { ...tw('beschlag', 'Beschlag', 'Beschlag', 150, false), wenn: NUR_TUER, karteWenn: KARTE_NIE },
    { name: 'ausstattung', titel: 'Ausstattung', art: 'mehrfach', optionen: AUSSTATTUNG, inListe: false, breite: 200, gruppe: 'Ausstattung', wenn: NUR_TUER, karteWenn: KARTE_NIE },
    { name: 'bem', titel: 'Bemerkung', art: 'text', inListe: true, breite: 180, gruppe: 'Hinweis' },
    // aus dem LV gelöst (Entscheidung 09.12.2026): an der Position ausgeschaltet – das Element bleibt in der Liste, der Abgleich nimmt es nicht wieder ins LV
    { name: 'nicht_ins_lv', titel: 'nicht ins LV', art: 'ja_nein', inListe: true, breite: 90, gruppe: 'Hinweis', karteWenn: KARTE_NIE },   // gesetzt an der LV-Position bzw. beim Übernehmen – nicht in der Karte (Entscheidung 09.12.2026)
    { name: 'bauteil', titel: 'Bauteil im Gebäudemodell', art: 'verweis', ziel: 'bauteil', gruppe: 'Herkunft', nurLesen: true },   // kommt aus der Übernahme – nur als Vermerk (Wunsch 07.12.2026)
    // Fensterbau (06.12.2026): Elementtyp, Form und Teilung als JSON (module/ava/fensterbau.ts) – gebaut in der Karte, nicht als Spalte
    { name: 'aufbau', titel: 'Aufbau (Teilung und Öffnung)', art: 'text', verborgen: true, grenze: 20000 },
    // Türbauer (08.12.2026): was nur Ansicht und Text brauchen – Kante, Lichtausschnitt, Seitenteil, Oberlicht, Modell (module/ava/tuerbau.ts)
    { name: 'tuerbau', titel: 'Türbau (Ansicht)', art: 'text', verborgen: true, grenze: 500 },
    // Zubehör (06.12.2026): je Zeile der Vorbemerkung der Liste die gewählte Ausführung (module/ava/fensterzubehoer.ts)
    { name: 'zubehoer', titel: 'Zubehör', art: 'text', verborgen: true, grenze: 2000 },
  ],
};

export const angebot: ObjektModell = {
  name: 'angebot', titel: 'Angebot', titelMehrzahl: 'Angebote', anzeigeFeld: 'bieter',
  projektFeld: 'projekt', rechte,
  erben: { praefix: '', ebenen: [{ objekt: 'lv', ueber: 'lv', titel: 'aus dem LV' }] },   // gebunden bis ← Zuschlags- und Bindefrist des LV
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'lv', titel: 'Leistungsverzeichnis', art: 'verweis', ziel: 'lv', eltern: true, pflicht: true, inListe: true, breite: 220, gruppe: 'Angebot' },
    { name: 'bieter', titel: 'Bieter:in', art: 'verweis', ziel: 'kontakt', pflicht: true, inListe: true, breite: 220, gruppe: 'Angebot', neuAnlegen: { art: 'firma' } },   // nicht in den Adressen: gleich als Firma anlegen (02.12.2026)
    { name: 'angeschrieben', spalte: true, titel: 'Angeschrieben am', art: 'datum', gruppe: 'Versand' },
    { name: 'abgesagt', spalte: true, titel: 'Absage verschickt am', art: 'datum', gruppe: 'Versand' },   // Absage des Büros nach der Vergabe (Lauf „Absagen“)
    { name: 'rueckmeldung', titel: 'Rückmeldung', art: 'auswahl', optionen: RUECKMELDUNGEN, inListe: true, breite: 140, gruppe: 'Versand' },
    { name: 'zusage_bis', spalte: true, titel: 'Abgabe zugesagt bis', art: 'datum', kartenBreite: 3, gruppe: 'Versand', wenn: { rueckmeldung: ['will_abgeben'] } },
    { name: 'absage_grund', titel: 'Grund der Absage', art: 'text', vorschlagen: true, kartenBreite: 3, gruppe: 'Versand', wenn: { rueckmeldung: ['gibt_nicht_ab'] } },
    // An wen die Mails gehen (wie bisher je Firma aufklappbar): leer = die E-Mail-Adresse der Firma und die Anrede aus den Adressen
    { name: 'an_email', titel: 'E-Mail an', art: 'email', kartenBreite: 3, gruppe: 'Versand' },
    { name: 'anrede', titel: 'Anrede (nur für diese Firma)', art: 'text', kartenBreite: 3, gruppe: 'Versand' },
    { name: 'nachfassen', spalte: true, titel: 'Nachfassen am (Anruf)', art: 'datum', gruppe: 'Versand' },
    { name: 'eingang', titel: 'Angebot eingegangen am', art: 'datum', inListe: true, breite: 110, gruppe: 'Angebot' },
    // Angaben zum Angebot (wie bisher ⓘ je Spalte im Preisspiegel)
    { name: 'nummer', spalte: true, titel: 'Angebotsnummer', art: 'text', kartenBreite: 3, gruppe: 'Angebot' },
    { name: 'angebot_vom', spalte: true, titel: 'Angebot vom', art: 'datum', kartenBreite: 3, gruppe: 'Angebot' },
    { name: 'bindefrist', spalte: true, titel: 'gebunden bis', art: 'datum', erbt: true, kartenBreite: 3, gruppe: 'Angebot' },   // leer: Zuschlags- und Bindefrist des LV
    { name: 'ansprechpartner', titel: 'Ansprechpartner:in', art: 'text', vorschlagen: true, kartenBreite: 3, gruppe: 'Angebot' },
    { name: 'nebenangebote', titel: 'enthält Nebenangebote', art: 'ja_nein', kartenBreite: 3, gruppe: 'Angebot' },
    { name: 'rechnerisch_geprueft', titel: 'rechnerisch geprüft', art: 'ja_nein', kartenBreite: 3, gruppe: 'Angebot' },
    { name: 'vorbehalte', titel: 'Vorbehalte / Abweichungen', art: 'langtext', gruppe: 'Angebot' },
    // Eröffnung und formale Prüfung (Ablauf Vergabe, 07.12.2026): steht im Eröffnungsprotokoll
    { name: 'verspaetet', titel: 'verspätet eingegangen', art: 'ja_nein', kartenBreite: 3, gruppe: 'Formale Prüfung' },
    { name: 'unterschrieben', titel: 'unterschrieben', art: 'ja_nein', kartenBreite: 3, gruppe: 'Formale Prüfung' },
    { name: 'vollstaendig', titel: 'vollständig (alle Preise, Erklärungen)', art: 'ja_nein', kartenBreite: 3, gruppe: 'Formale Prüfung' },
    { name: 'nachweise', titel: 'Nachweise liegen vor (Eignung)', art: 'ja_nein', kartenBreite: 3, gruppe: 'Formale Prüfung' },
    { name: 'nachlass', titel: 'Nachlass in %', art: 'zahl', inListe: true, breite: 100, kartenBreite: 2, gruppe: 'Konditionen' },
    { name: 'nachlass_eur', titel: 'und/oder Nachlass in €', art: 'zahl', spalte: true, kartenBreite: 2, gruppe: 'Konditionen' },
    { name: 'skonto', spalte: true, titel: 'Skonto in %', art: 'zahl', kartenBreite: 2, gruppe: 'Konditionen' },
    { name: 'skonto_tage', titel: 'Skonto binnen', art: 'zahl', kartenBreite: 2, gruppe: 'Konditionen' },
    { name: 'skonto_art', titel: 'gezählt in', art: 'auswahl', optionen: FRISTARTEN, kartenBreite: 2, gruppe: 'Konditionen' },
    { name: 'ausgeschlossen', titel: 'Ausgeschlossen (nicht gewertet)', art: 'ja_nein', gruppe: 'Wertung' },
    { name: 'beauftragt', titel: 'Beauftragt', art: 'ja_nein', inListe: true, breite: 100, gruppe: 'Wertung' },
    { name: 'auftragsdatum', spalte: true, titel: 'Auftrag vom', art: 'datum', gruppe: 'Wertung' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung (GAEB)', art: 'text', verborgen: true },
    // Online-Angebot im Partnerportal (06.12.2026): Stand und was die Bieter:in zusätzlich anbietet – nur lesen, es kommt aus dem Portal
    { name: 'online', titel: 'Online-Angebot', art: 'text', nurLesen: true, kartenBreite: 6, gruppe: 'Angebot' },
    // ungeprüft bis zur Freischaltung (16.12.2026): ein Online-Angebot sieht erst ein:e Mitarbeiter:in an – vorher rot im Preisspiegel, keine Vergabe;
    // jeder neue Stand aus dem Partnerportal hebt die Freischaltung wieder auf
    { name: 'online_frei', titel: 'Online-Angebot freigeschaltet', art: 'text', nurLesen: true, kartenBreite: 6, gruppe: 'Angebot' },
    { name: 'online_zusatz', titel: 'Zusätzliche Positionen der Bieter:in', art: 'langtext', nurLesen: true, gruppe: 'Angebot' },
  ],
};

export const angebotPreis: ObjektModell = {
  name: 'angebot_preis', titel: 'Angebotspreis', titelMehrzahl: 'Angebotspreise', anzeigeFeld: 'ep',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'angebot', titel: 'Angebot', art: 'verweis', ziel: 'angebot', eltern: true, pflicht: true },
    { name: 'position', titel: 'Position', art: 'verweis', ziel: 'lv_position', eltern: true, pflicht: true },
    { name: 'ep', titel: 'EP in €', art: 'zahl' },
    { name: 'angaben', titel: 'Angaben der Bieter:in (Fabrikat, Typ …)', art: 'text' },   // aus den Bietertextergänzungen des X84
    // Bemerkungen im Preisspiegel (17.12.2026, module/ava/bemerkung.ts): „unbrauchbar“ schließt das Angebot aus (ausgeschlossen, Herkunft „unbrauchbar“)
    { name: 'bemerkung', titel: 'Bemerkung', art: 'langtext' },
    { name: 'kritisch', titel: 'Kritisch', art: 'ja_nein' },
    { name: 'unbrauchbar', titel: 'Macht Angebot unbrauchbar', art: 'ja_nein' },
    { name: 'kennung', titel: 'Kennung (GAEB)', art: 'text', verborgen: true },
  ],
};

export const NACHTRAGSGRUENDE = [
  { wert: 'mengen', titel: 'Mengenänderung (§ 2 Abs. 3 VOB/B)' }, { wert: 'geaendert', titel: 'geänderte Leistung (§ 2 Abs. 5 VOB/B)' },
  { wert: 'zusaetzlich', titel: 'zusätzliche Leistung (§ 2 Abs. 6 VOB/B)' }, { wert: 'ohne_auftrag', titel: 'Leistung ohne Auftrag (§ 2 Abs. 8 VOB/B)' },
  { wert: 'stundenlohn', titel: 'Stundenlohnarbeiten (§ 2 Abs. 10 VOB/B)' }, { wert: 'sonstiges', titel: 'sonstiges' },
];
export const NACHTRAGSSTAENDE = [
  { wert: 'angemeldet', titel: 'angemeldet' }, { wert: 'angeboten', titel: 'Angebot liegt vor' }, { wert: 'geprueft', titel: 'geprüft' },
  { wert: 'strittig', titel: 'strittig – angeordnet (§ 650b BGB)' }, { wert: 'beauftragt', titel: 'beauftragt' }, { wert: 'abgelehnt', titel: 'abgelehnt' },
];
/** Nachtrag zu einem vergebenen LV (wie im bisherigen Bauportal: ein eigener Gliederungspunkt, die Positionen darunter). */
export const nachtrag: ObjektModell = {
  name: 'nachtrag', titel: 'Nachtrag', titelMehrzahl: 'Nachträge', anzeigeFeld: 'name', ersatzName: ['nummer'], sortierFeld: 'nummer',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'lv', titel: 'Auftrag (LV)', art: 'verweis', ziel: 'lv', eltern: true, pflicht: true, inListe: true, breite: 200, gruppe: 'Nachtrag' },
    { name: 'nummer', titel: 'Nachtrags-Nr.', art: 'text', inListe: true, breite: 80, kartenBreite: 2, gruppe: 'Nachtrag' },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 260, kartenBreite: 4, gruppe: 'Nachtrag' },
    { name: 'grund', titel: 'Grund', art: 'auswahl', optionen: NACHTRAGSGRUENDE, inListe: true, breite: 200, gruppe: 'Nachtrag' },
    { name: 'stand', titel: 'Stand', art: 'auswahl', optionen: NACHTRAGSSTAENDE, inListe: true, breite: 140, gruppe: 'Nachtrag' },
    { name: 'angemeldet', spalte: true, titel: 'angemeldet am', art: 'datum', gruppe: 'Termine' },
    { name: 'angebot_vom', spalte: true, titel: 'Angebot vom', art: 'datum', gruppe: 'Termine' },
    { name: 'beauftragt_am', spalte: true, titel: 'beauftragt am', art: 'datum', gruppe: 'Termine' },
    { name: 'betrag', spalte: true, titel: 'Betrag netto in € (ohne Positionen)', art: 'zahl', gruppe: 'Betrag' },   // nur ohne Positionen (Pauschale)
    { name: 'begruendung', titel: 'Begründung', art: 'langtext', gruppe: 'Notiz' },
    // Prüfablauf (wie bisher die Akte eines Nachtrags): Anlass, Ankündigung, drei Beträge, Prüfvermerk, Bauzeit, Fristen mit Erinnerung
    { name: 'anlass', titel: 'Anlass (Anordnung, Vorgang, Besprechung …)', art: 'text', gruppe: 'Prüfablauf' },
    { name: 'vor_ausfuehrung', titel: 'vor der Ausführung angekündigt (§ 2 Abs. 6 VOB/B)', art: 'ja_nein', kartenBreite: 6, gruppe: 'Prüfablauf' },
    { name: 'angeboten_betrag', spalte: true, titel: 'angeboten (Firma) netto €', art: 'zahl', kartenBreite: 2, gruppe: 'Prüfablauf' },
    { name: 'geprueft_betrag', spalte: true, titel: 'geprüft (Bauleitung) netto €', art: 'zahl', kartenBreite: 2, gruppe: 'Prüfablauf' },
    { name: 'beauftragt_betrag', spalte: true, titel: 'beauftragt netto € (leer: aus den Positionen)', art: 'zahl', kartenBreite: 2, gruppe: 'Prüfablauf' },
    { name: 'pruefvermerk', titel: 'Prüfvermerk', art: 'langtext', gruppe: 'Prüfablauf' },
    { name: 'bauzeit', titel: 'Auswirkung auf die Bauzeit in Arbeitstagen', art: 'zahl', kartenBreite: 3, gruppe: 'Prüfablauf' },
    { name: 'frist_angebot', spalte: true, titel: 'Frist Nachtragsangebot der Firma', art: 'datum', kartenBreite: 2, gruppe: 'Fristen' },
    { name: 'frist_pruefung', spalte: true, titel: 'Frist Prüfung', art: 'datum', kartenBreite: 2, gruppe: 'Fristen' },
    { name: 'frist_bauherr', spalte: true, titel: 'Frist Entscheidung Bauherr:in', art: 'datum', kartenBreite: 2, gruppe: 'Fristen' },
    { name: 'erinnern', titel: 'Erinnert wird', art: 'verweis', ziel: 'benutzer', verborgen: true },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Aufmaß je Position (kumuliert, wie im bisherigen Bauportal): Menge laut Firma und der eigene Rechenweg; geprüft ist die Summe des Rechenwegs. */
// Aufmaß: je Eintrag eine Rechenzeile einer Position (module/ava/aufmass.ts) – ohne Rechnung „laufend“, beim Abschluss der Prüfung
// bekommt sie die Rechnung und steht fest. Rechenweg ohne Zeichen = Stand (basis: Stand davor), mit „+“ = Zuwachs.
export const aufmass: ObjektModell = {
  name: 'aufmass', titel: 'Aufmaßzeile', titelMehrzahl: 'Aufmaß', anzeigeFeld: 'rechenweg', sortierFeld: 'datum',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'lv', titel: 'Leistungsverzeichnis', art: 'verweis', ziel: 'lv', eltern: true, pflicht: true },
    { name: 'position', titel: 'Position', art: 'verweis', ziel: 'lv_position', pflicht: true, inListe: true, breite: 220 },
    { name: 'rechnung', titel: 'Rechnung (leer: laufend)', art: 'verweis', ziel: 'rechnung', eltern: true, inListe: true, breite: 160 },
    { name: 'datum', titel: 'Datum', art: 'text', inListe: true, breite: 100, kartenBreite: 2 },
    { name: 'ort', titel: 'Ort / Bauteil', art: 'text', inListe: true, breite: 160, kartenBreite: 4 },
    { name: 'rechenweg', titel: 'Rechenweg (Stand, oder „+ …“ als Zuwachs)', art: 'text', pflicht: true, inListe: true, breite: 240 },
    { name: 'basis', titel: 'Stand davor', art: 'zahl', verborgen: true },
    // Anerkannter Anteil (Entscheidung 09.12.2026): z. B. Elektro-Grobinstallation 70 %, Gerüst vor dem Abbau 90 % – leer = 100 %. Gerechnet wird Menge × Anteil (× EP).
    { name: 'anteil', titel: 'anerkannt (%)', art: 'zahl', spalte: true, breite: 90 },
    { name: 'quelle', titel: 'Herkunft', art: 'auswahl', optionen: [{ wert: 'eigen', titel: 'eigenes Aufmaß' }, { wert: 'firma', titel: 'lt. Firma übernommen' }], spalte: true, breite: 130 },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Menge laut Firma je Rechnung und Position (aus ihrer Rechnung, ihrem Aufmaß oder von Hand) – Vergleich in der Aufmaßprüfung. */
export const rechnungsmenge: ObjektModell = {
  name: 'rechnungsmenge', titel: 'Menge laut Firma', titelMehrzahl: 'Mengen laut Firma', anzeigeFeld: 'menge',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'rechnung', titel: 'Rechnung', art: 'verweis', ziel: 'rechnung', eltern: true, pflicht: true, inListe: true, breite: 160 },
    { name: 'position', titel: 'Position', art: 'verweis', ziel: 'lv_position', eltern: true, pflicht: true, inListe: true, breite: 220 },
    { name: 'menge', titel: 'Menge (Stand) laut Firma', art: 'zahl', inListe: true, breite: 120 },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

export const RECHNUNGSARTEN = [{ wert: 'abschlag', titel: 'Abschlagsrechnung' }, { wert: 'schluss', titel: 'Schlussrechnung' }, { wert: 'nachtrag', titel: 'Nachtrag' }, { wert: 'stundenlohn', titel: 'Stundenlohnrechnung' }, { wert: 'sicherheit', titel: 'Freigabe der Sicherheit' }, { wert: 'einzel', titel: 'Einzelrechnung (ohne LV)' }];

export const rechnung: ObjektModell = {
  name: 'rechnung', titel: 'Rechnung', titelMehrzahl: 'Rechnungen', anzeigeFeld: 'nummer', ersatzName: ['datum'],
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'lv', titel: 'Auftrag (LV)', art: 'verweis', ziel: 'lv', eltern: true, inListe: true, breite: 220, gruppe: 'Rechnung' },
    { name: 'firma', titel: 'Firma', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 200, gruppe: 'Rechnung' },
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: RECHNUNGSARTEN, inListe: true, breite: 160, gruppe: 'Rechnung' },
    { name: 'nummer', titel: 'Rechnungsnummer', art: 'text', inListe: true, breite: 140, gruppe: 'Rechnung' },
    // eigener Name (wie bisher, Wunsch 09.12.2026): leer = „8. Abschlagsrechnung“; steht dann überall – Leiste, Baum, Karte, Ausdrucke
    { name: 'bezeichnung', titel: 'Bezeichnung (leer: automatisch, z. B. „8. Abschlagsrechnung“)', art: 'text', gruppe: 'Rechnung' },
    // Reihenfolge im Auftrag (Fehler 09.12.2026: mit einem Rechnungsdatum rutschte eine neue Rechnung vor geprüfte – deren Nummer und „bisher“ änderten sich):
    // beim Anlegen die nächste Nummer je LV, danach fest – die Kette und „n. Abschlagsrechnung“ folgen nur ihr
    { name: 'lfd', titel: 'Laufende Nummer im Auftrag', art: 'text', eindeutig: { je: ['lv'], fortlaufend: 1, auchGeloeschte: true }, verborgen: true },
    { name: 'abzug', titel: 'Abzüge dieser Rechnung (an/aus, nur diese Rechnung)', art: 'text', verborgen: true, grenze: 20000 },
    { name: 'datum', titel: 'Rechnungsdatum', art: 'datum', inListe: true, breite: 110, gruppe: 'Rechnung' },
    { name: 'eingang', spalte: true, titel: 'Eingang', art: 'datum', gruppe: 'Rechnung' },
    { name: 'betrag', titel: 'Leistungsstand netto, angefordert (kumuliert) in €', art: 'zahl', geld: true, inListe: true, breite: 140, gruppe: 'Beträge' },
    { name: 'geprueft', titel: 'Leistungsstand netto, geprüft (kumuliert) in €', art: 'zahl', geld: true, inListe: true, breite: 140, gruppe: 'Beträge' },
    { name: 'einbehalt', titel: 'Sicherheitseinbehalt in % (leer: wie im LV vereinbart)', art: 'zahl', gruppe: 'Beträge' },
    { name: 'abnahme', titel: 'Abnahme am', art: 'datum', gruppe: 'Beträge', wenn: { art: ['schluss'] } },
    { name: 'strafe', titel: 'Vertragsstrafe in €', art: 'zahl', geld: true, gruppe: 'Beträge', wenn: { art: ['schluss'] } },
    // wie geprüft wird (bisher „Wie prüfen?“): nach Aufmaß (Mengen je Position, kumuliert) oder ohne – dann zählt der geprüfte Betrag
    // bzw. die Zeilen von Hand („rechnungszeile“); Stundenlohnrechnungen immer mit Zeilen (Stundenzettel)
    { name: 'pruefweg', titel: 'Prüfen', art: 'auswahl', optionen: [{ wert: 'aufmass', titel: 'nach Aufmaß' }, { wert: 'rechenweg', titel: 'nach Aufmaß (früher „mit Rechenweg“)', wenn: { pruefweg: ['rechenweg'] } }, { wert: 'ohne', titel: 'ohne Aufmaß (Betrag oder Positionen von Hand)' }], spalte: true, breite: 130, gruppe: 'Prüfung', wenn: { art: ['abschlag', 'schluss', 'nachtrag'] } },
    { name: 'status', titel: 'Stand', art: 'auswahl', inListe: true, breite: 120, gruppe: 'Prüfung', optionen: [{ wert: 'offen', titel: 'offen' }, { wert: 'geprueft', titel: 'geprüft' }, { wert: 'bezahlt', titel: 'bezahlt' }] },
    { name: 'geprueft_am', spalte: true, titel: 'Geprüft am', art: 'datum', gruppe: 'Prüfung' },
    // frei festgesetzter Zahlbetrag (bisher „abweichender Zahlbetrag mit Begründung“): steht in der Rechenleiter, im Prüfblatt und in der Freigabe
    { name: 'zahlbetrag_hand', spalte: true, titel: 'Zahlbetrag netto, frei festgesetzt in €', art: 'zahl', geld: true, gruppe: 'Prüfung' },
    { name: 'hand_grund', titel: 'Begründung des freien Zahlbetrags', art: 'text', gruppe: 'Prüfung' },
    // § 13b UStG (18.12.2026): Bauleistung an eine:n Bauleistende:n – die Umsatzsteuer schuldet der Auftraggeber, die Rechnung ist netto
    { name: 'ust_13b', spalte: true, titel: '§ 13b UStG – Steuerschuld beim Auftraggeber', art: 'ja_nein', gruppe: 'Prüfung' },
    { name: 'abgelegt', spalte: true, titel: 'Geprüft abgelegt (Pfad · Zeitpunkt)', art: 'text', verborgen: true },
    // aus der Datei der Firma gelesen (rechnungimport.Auslese): wo ihre Zahlen im Dokument stehen – für „Prüfen im Dokument“
    { name: 'auslese', titel: 'Stellen im Dokument der Firma', art: 'langtext', verborgen: true, grenze: 400000 },
    // von Hand im Dokument abgehakt (wie bisher): „Seite|y|x“, Kreuz „|k“, weggetipptes errechnetes Zeichen „|w“ – und ob die errechneten ✔/✘/○ gelöscht sind
    { name: 'haken', titel: 'Haken im Dokument der Firma', art: 'langtext', verborgen: true, grenze: 100000 },
    { name: 'ohne_auto', titel: 'Errechnete Zeichen im Dokument gelöscht', art: 'ja_nein', verborgen: true },
    // Sperre nach dem Versand der Freigabe (wie bisher): Notizen bleiben, wie sie verschickt sind – bis eine Korrekturversion beginnt
    { name: 'korrektur_am', titel: 'Korrekturversion seit', art: 'text', verborgen: true },
    { name: 'pruef_zusatz', titel: 'Zusatz im Dateinamen der Freigabe (Korrektur: „NEU“)', art: 'text', verborgen: true },
    { name: 'faellig', spalte: true, titel: 'Zahlung fällig am', art: 'datum', gruppe: 'Prüfung' },
    // tatsächlich gezahlt (wie im bisherigen Bauportal): weniger als freigegeben → die nächste Rechnung holt den Rest nach; Skonto gilt als bezahlt
    { name: 'bezahlt_am', spalte: true, titel: 'Bezahlt am', art: 'datum', kartenBreite: 3, gruppe: 'Zahlung' },
    { name: 'gezahlt', spalte: true, titel: 'Gezahlt brutto in €', art: 'zahl', geld: true, kartenBreite: 3, gruppe: 'Zahlung' },
    { name: 'notiz', titel: 'Prüfvermerk', art: 'langtext', gruppe: 'Prüfung' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};


/** Zeile einer Rechnung von Hand: Stundenzettel (Lohn, Gerät, Material) oder Positionen einer Rechnung ohne Aufmaß. */
export const rechnungszeile: ObjektModell = {
  name: 'rechnungszeile', titel: 'Rechnungszeile', titelMehrzahl: 'Rechnungszeilen', anzeigeFeld: 'text',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'rechnung', titel: 'Rechnung', art: 'verweis', ziel: 'rechnung', eltern: true, pflicht: true, inListe: true, breite: 160 },
    { name: 'oz', titel: 'Pos.-Nr.', art: 'text', inListe: true, breite: 90 },   // Positionsnummer der Rechnung (Wunsch 15.12.2026, frei geprüfte Rechnung)
    { name: 'text', titel: 'Leistung', art: 'text', inListe: true, breite: 260 },
    { name: 'menge', titel: 'Menge', art: 'zahl', inListe: true, breite: 90 },
    { name: 'einheit', titel: 'EH', art: 'text', gleichsetzen: MENGENEINHEITEN, inListe: true, breite: 60 },
    { name: 'ep', titel: 'EP / Satz in €', art: 'zahl', inListe: true, breite: 100 },
    // wie bisher „→ LV“: ins LV übernommen (Kostenkontrolle) – die Position dazu
    { name: 'position', titel: 'Im LV als Position', art: 'verweis', ziel: 'lv_position', verborgen: true },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Notiz im Dokument der Firma (wie bisher: Rahmen ziehen, Text dazu) – steht in der Prüf-PDF, außer „nur intern“. */
/** Zahlungen ohne Rechnung hier (wie bisher „Vorangegangene Zahlungen“, GO 18.11.2026): Projekt mitten im Bau übernommen, Abschlag ohne
 *  Rechnung, Vorauszahlung – brutto wie überwiesen, netto gerechnet (änderbar); sie zählen als „bisherige Zahlungen“ der Abschlags- und
 *  Schlussrechnungen des Auftrags (module/ava/rechnung.ts bedingungenAus). */
export const ZAHLUNGSARTEN = [{ wert: 'abschlag', titel: 'Abschlag' }, { wert: 'voraus', titel: 'Vorauszahlung' }, { wert: 'teilschluss', titel: 'Teilschlusszahlung' }];
export const zahlung: ObjektModell = {
  name: 'zahlung', titel: 'Zahlung ohne Rechnung', titelMehrzahl: 'Zahlungen ohne Rechnung', anzeigeFeld: 'bezeichnung', sortierFeld: 'datum', projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'lv', titel: 'Auftrag (LV)', art: 'verweis', ziel: 'lv', eltern: true, pflicht: true },
    { name: 'bezeichnung', titel: 'Bezeichnung', art: 'text', inListe: true, breite: 220 },
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: ZAHLUNGSARTEN, inListe: true, breite: 130 },
    { name: 'datum', titel: 'gezahlt am', art: 'datum', inListe: true, breite: 110 },
    { name: 'brutto', titel: 'brutto €', art: 'zahl', inListe: true, breite: 110 },
    { name: 'netto', titel: 'netto € (leer: aus brutto mit 19 %)', art: 'zahl', inListe: true, breite: 110 },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};
export const rechnungNotiz: ObjektModell = {
  name: 'rechnung_notiz', titel: 'Notiz im Dokument', titelMehrzahl: 'Notizen im Dokument', anzeigeFeld: 'text',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'rechnung', titel: 'Rechnung', art: 'verweis', ziel: 'rechnung', eltern: true, pflicht: true, inListe: true, breite: 160 },
    { name: 'text', titel: 'Notiz', art: 'langtext', pflicht: true, inListe: true, breite: 320 },
    { name: 'intern', titel: 'nur intern – nicht in der Prüf-PDF für die Firma', art: 'ja_nein', inListe: true, breite: 90 },
    { name: 'seite', titel: 'Seite', art: 'zahl', verborgen: true },
    { name: 'rahmen', titel: 'Rahmen (x0 y0 x1 y1, Anteile der Seite)', art: 'text', verborgen: true },
  ],
};

// Angebotsbesprechung (Protokoll) je Angebot – die Felder kommen aus den Daten (besprechung.ts), bis jemand sie ändert
export const besprechung: ObjektModell = {
  // Wunsch 11.12.2026: Auswahl statt nur freier Felder – die Textfelder schlagen übliche Angaben und schon Eingetragenes vor (tippen bleibt frei)
  name: 'besprechung', titel: 'Angebotsbesprechung', titelMehrzahl: 'Angebotsbesprechungen', anzeigeFeld: 'bieter', ersatzName: ['datum'], sortierFeld: 'datum',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'lv', titel: 'Leistungsverzeichnis', art: 'verweis', ziel: 'lv', pflicht: true, inListe: true, breite: 220, gruppe: 'Besprechung' },
    { name: 'angebot', titel: 'Angebot (Bieter:in)', art: 'verweis', ziel: 'angebot', eltern: true, pflicht: true, inListe: true, breite: 220, gruppe: 'Besprechung' },
    { name: 'stand', titel: 'Stand', art: 'auswahl', inListe: true, breite: 120, gruppe: 'Besprechung', optionen: [{ wert: 'entwurf', titel: 'Entwurf' }, { wert: 'abgeschlossen', titel: 'abgeschlossen' }] },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Besprechung' },
    { name: 'uhrzeit', spalte: true, titel: 'Uhrzeit', art: 'text', kartenBreite: 1, gruppe: 'Besprechung' },
    { name: 'ort', spalte: true, titel: 'Ort', art: 'text', vorschlagen: true, kartenBreite: 3, gruppe: 'Besprechung' },
    // Wunsch 12.12.2026: vorausgefüllt (Firma mit Ansprechperson, Büro), Felder nur so groß wie nötig
    { name: 'teilnehmer', titel: 'Teilnehmer:innen', art: 'langtext', zeilen: 3, gruppe: 'Besprechung' },
    { name: 'bauvorhaben', titel: 'Bauvorhaben', art: 'text', gruppe: 'Beteiligte' },
    { name: 'bauherr', titel: 'Bauherr:in / AG', art: 'langtext', zeilen: 2, kartenBreite: 3, gruppe: 'Beteiligte' },
    { name: 'architekt', titel: 'Architekt:in', art: 'langtext', zeilen: 2, kartenBreite: 3, gruppe: 'Beteiligte' },
    { name: 'bieter', titel: 'Bieter:in / AN', art: 'langtext', zeilen: 3, inListe: true, breite: 260, gruppe: 'Beteiligte' },
    { name: 'rechtsform', titel: 'Rechtsform / Sitz', art: 'text', vorschlagen: true, uebliche: ['GmbH', 'GmbH & Co. KG', 'UG (haftungsbeschränkt)', 'AG', 'GbR', 'e. K.', 'Einzelunternehmen'], gruppe: 'Angaben der Bieter:in' },
    { name: 'mitarbeiter', titel: 'Mitarbeiter:innen', art: 'zahl', kartenBreite: 1, gruppe: 'Angaben der Bieter:in' },
    { name: 'mitarbeiter_projekt', titel: 'Mitarbeiter:innen fürs Projekt', art: 'zahl', kartenBreite: 2, gruppe: 'Angaben der Bieter:in' },
    { name: 'bauleiter', titel: 'Bauleiter:in', art: 'text', gruppe: 'Angaben der Bieter:in' },
    { name: 'subunternehmer', titel: 'Subunternehmer', art: 'text', vorschlagen: true, uebliche: ['keine', 'nur mit schriftlicher Zustimmung der Auftraggeber:in'], gruppe: 'Angaben der Bieter:in' },
    { name: 'gueltig', titel: 'Gültigkeit', art: 'text', vorschlagen: true, uebliche: ['bis zur Auftragserteilung', '30 Tage', '3 Monate'], gruppe: 'Angebot' },
    { name: 'angebot_vom', titel: 'Angebot vom', art: 'datum', kartenBreite: 2, gruppe: 'Angebot' },
    { name: 'nachtrag_vom', titel: 'Nachtrag vom', art: 'datum', kartenBreite: 2, gruppe: 'Angebot' },
    { name: 'summe', titel: 'Angebotssumme nach Prüfung', art: 'text', gruppe: 'Angebot' },   // wie bisher: netto zzgl. MwSt (brutto)
    { name: 'gewerke', titel: 'Gewerk', art: 'text', kartenBreite: 2, gruppe: 'Angebot' },
    { name: 'nachlass', titel: 'Nachlass', art: 'text', vorschlagen: true, uebliche: ['kein Nachlass', '2 %', '3 %', '5 %'], kartenBreite: 2, gruppe: 'Angebot' },
    { name: 'skonto', titel: 'Skonto', art: 'text', vorschlagen: true, uebliche: ['kein Skonto', '2 % bei Zahlung innerhalb von 14 Tagen', '3 % bei Zahlung innerhalb von 10 Tagen'], kartenBreite: 4, gruppe: 'Angebot' },
    { name: 'verguetung', titel: 'Vergütung', art: 'auswahl', optionen: VERGUETUNGSARTEN, alsListe: true, kartenBreite: 3, gruppe: 'Angebot' },
    { name: 'pauschalsumme', titel: 'Pauschalpreis netto in €', art: 'zahl', kartenBreite: 3, wenn: { verguetung: ['detailpauschal', 'globalpauschal'] }, gruppe: 'Angebot' },
    { name: 'abrechnung', titel: 'Abschläge', art: 'auswahl', optionen: ABRECHNUNG_PAUSCHAL, kartenBreite: 3, wenn: { verguetung: ['detailpauschal', 'globalpauschal'] }, gruppe: 'Angebot' },
    { name: 'zahlungsplan', titel: 'Zahlungsplan (je Zeile: Anteil in % und wann)', art: 'langtext', zeilen: 4, wenn: { abrechnung: ['zahlungsplan'] }, gruppe: 'Angebot' },
    { name: 'preis', titel: 'Preis', art: 'langtext', gruppe: 'Angebot' },
    { name: 'klaerung', titel: 'Klärungen zum Angebot', art: 'langtext', gruppe: 'Angebot' },
    { name: 'beginn', titel: 'Beginn', art: 'text', vorschlagen: true, uebliche: ['laut Bauzeitenplan', 'nach Abruf'], kartenBreite: 2, gruppe: 'Termine' },
    { name: 'fertig', titel: 'Fertigstellung', art: 'text', vorschlagen: true, uebliche: ['laut Bauzeitenplan'], kartenBreite: 2, gruppe: 'Termine' },
    { name: 'unterbrechung', titel: 'Unterbrechung', art: 'text', vorschlagen: true, uebliche: ['keine'], kartenBreite: 2, gruppe: 'Termine' },
    { name: 'bauzeitenplan', titel: 'Bauzeitenplan', art: 'text', vorschlagen: true, uebliche: ['wird Vertragsbestandteil', 'liegt vor', 'wird nachgereicht'], gruppe: 'Termine' },
    // mit Auswahl (Wunsch 12.12.2026): die Listen der Ausschreibungsdaten bzw. übliche Werte, frei tippen bleibt
    ...GRUNDLAGEN.map(([name, titel]): ObjektModell['felder'][number] => ({ name, titel, art: 'text', vorschlagen: true, uebliche: GRUNDLAGE_UEBLICH[name] ?? GRUNDLAGE_LISTE[name]?.map((o) => o.titel), gruppe: 'Vertragsgrundlagen' })),
    { name: 'sonstiges', titel: 'Sonstiges', art: 'langtext', gruppe: 'Sonstiges' },
    { name: 'ergebnis', titel: 'Ergebnis / Vereinbarungen', art: 'langtext', gruppe: 'Ergebnis' },
    { name: 'quellen', titel: 'Stand der Quellen beim letzten Abgleich', art: 'langtext', verborgen: true },
  ],
};


// Bauvertrag je Auftrag: einmal aus Auftrag und Protokoll angelegt (vertrag.ts), danach ein eigenes Schriftstück
export const bauvertrag: ObjektModell = {
  name: 'bauvertrag', titel: 'Bauvertrag', titelMehrzahl: 'Bauverträge', anzeigeFeld: 'gegenstand', ersatzName: ['datum'], sortierFeld: 'datum',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'lv', titel: 'Auftrag (LV)', art: 'verweis', ziel: 'lv', pflicht: true, inListe: true, breite: 220, gruppe: 'Vertrag' },
    { name: 'angebot', titel: 'Angebot (Auftragnehmer:in)', art: 'verweis', ziel: 'angebot', eltern: true, pflicht: true, inListe: true, breite: 220, gruppe: 'Vertrag' },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 110, gruppe: 'Vertrag' },
    // Wahl mit Neuaufbau der Texte steht als Einschub an der Karte (ui/besprechung.tsx BauvertragArt) – wie bisher Knöpfe
    { name: 'ag_art', titel: 'Auftraggeber:in ist', art: 'auswahl', optionen: AG_ARTEN, alsKnoepfe: true, gruppe: 'Vertrag', karteWenn: KARTE_NIE },
    { name: 'gegenstand', titel: '§ 1 Gegenstand', art: 'text', gruppe: 'Vertrag' },
    { name: 'ag', titel: 'Auftraggeber:in', art: 'langtext', gruppe: 'Parteien' },
    { name: 'ag_vertreter', titel: 'vertreten durch', art: 'text', gruppe: 'Parteien' },
    { name: 'an', titel: 'Auftragnehmer:in', art: 'langtext', gruppe: 'Parteien' },
    { name: 'bestandteile', titel: '§ 2 Vertragsbestandteile', art: 'langtext', gruppe: 'Regelungen' },
    { name: 'verguetung', titel: '§ 3 Vergütung', art: 'langtext', gruppe: 'Regelungen' },
    { name: 'termine', titel: '§ 4 Ausführungsfristen', art: 'langtext', gruppe: 'Regelungen' },
    { name: 'zahlung', titel: '§ 5 Abrechnung und Zahlung', art: 'langtext', gruppe: 'Regelungen' },
    { name: 'sicherheiten', titel: '§ 6 Sicherheiten', art: 'langtext', gruppe: 'Regelungen' },
    { name: 'abnahme', titel: '§ 7 Abnahme und Mängelansprüche', art: 'langtext', gruppe: 'Regelungen' },
    { name: 'weiteres', titel: '§ 8 Weitere Vereinbarungen', art: 'langtext', gruppe: 'Regelungen' },
    { name: 'ort_datum', titel: 'Ort, Datum (Auftraggeber:in)', art: 'text', gruppe: 'Regelungen' },
  ],
};

export const ava: Beipackzettel = {
  id: 'ava',
  handy: 'eigen',   // eigene Handyansicht (nur ansehen): LVs, Aufträge, Aufmaß, Rechnungen
  kacheln: [{ ansicht: 'nachverfolgen', titel: 'Nachverfolgen', beschreibung: 'Bieter:innen anrufen und erinnern – alle verschickten LVs', zeichen: 'telefon' }],   // wie bisher eigene Kachel (Entscheidung 28.11.2026: kein eigenes Recht)
  zeichen: 'ausschreibung',
  spruenge: [{ titel: 'Kostenberechnung', modul: 'baukosten' }],   // wie bisher oben links: Kostenermittlung nach DIN 276 in der App Baukosten
  farbe: '#f08c00',
  name: 'Ausschreibung & Abrechnung',   // wie bisher (Wunsch 05.12.2026)
  kurzname: 'AVA',
  version: '0.1.0',
  beschreibung: 'Leistungsverzeichnisse je Projekt, Angebote mit Preisspiegel und Vergabe, Rechnungen je Auftrag.',
  braucht: ['projekte', 'adressen', 'kataloge'],
  objekte: [lv, lvPosition, tuerliste, tuer, angebot, angebotPreis, telefonnotiz, nachtrag, aufmass, rechnungsmenge, rechnung, rechnungszeile, rechnungNotiz, zahlung, besprechung, bauvertrag, bieterfrage],
  // Ausschreibungsdaten in drei Ebenen (wie bisher): am Projekt für alle seine LVs, im Büro als Vorgabe – das LV erbt (kern/erben.ts)
  ergaenzt: [
    // nur unter „Ausschreibungsdaten“ in der Ausschreibung – nicht noch einmal in den Projektdaten
    // dieselben Abschnitte wie am LV (Wunsch 15.12.2026: zwei Register „Fürs gesamte Projekt“ / „LV …“ mit möglichst gleichem Inhalt) – Termine nicht
    { objekt: 'projekt', felder: vorgabeFelder(lv, (f) => f.gruppe ?? 'Ausschreibung').map((f) => (f.name === 'lv_abgabe_zeit' ? { ...f, verborgen: true } : f)).map(FOLGEN), eigeneFenster: LV_ABSCHNITTE, erben: { praefix: '', ebenen: [{ objekt: 'buero', titel: 'vom Büro' }] } },
    { objekt: 'buero', felder: [...vorgabeFelder(lv, 'Vorgaben für Ausschreibungen').map(FOLGEN),
      // Grundlagen der Angebotsbesprechung als Vorgabe des Büros (wie bisher „als Vorgabe des Büros merken“) – leer: ab Werk
      { name: 'nachtrag_grenze', titel: 'Nachträge mit Prüfablauf ab Auftragssumme netto in € (leer: nie automatisch)', art: 'zahl', gruppe: 'Vorgaben für Ausschreibungen' },
      ...GRUNDLAGEN.map(([n, t]): ObjektModell['felder'][number] => ({ name: `bv_${n}`, titel: t, art: 'text', gruppe: 'Vorgaben für Angebotsbesprechungen' }))],
      eingeklappt: ['Vorgaben für Ausschreibungen', 'Vorgaben für Angebotsbesprechungen'] },
  ],
  // Ins Fenster ziehen (PDF, Scan, Foto): vorbelegt nach der Seite, auf der man steht – erkannt am Text
  dokumentarten: [
    { art: 'angebot', titel: 'Angebot', objekt: 'angebot', ansichten: ['angebote', 'preisspiegel', 'versand', 'nachverfolgen', 'besprechungen'], rolle: 'angebote',
      merkmale: ['\\bangebot\\b', 'angebotsnummer', 'angebot\\s*nr', 'unser angebot', 'bindefrist', 'angebotssumme'], nummerWort: 'angebot',
      felder: { lv: 'lv', firma: 'bieter', eingang: 'eingang' }, vorhanden: ['lv', 'bieter'], vorgaben: { rueckmeldung: 'angebot' } },
    // nur ablegen (Wunsch 15.12.2026): ein Angebot, das kein Angebot im Preisspiegel wird (z. B. Angebot für etwas außerhalb eines LV) –
    // das Original kommt in den Ordner für Angebote (oder einen frei gewählten), ohne Eintrag; erkannt wird es nie von selbst
    { art: 'angebot_ablage', titel: 'Angebot (nur ablegen)', rolle: 'angebote', merkmale: [] },
    { art: 'rechnung', titel: 'Abschlagsrechnung', objekt: 'rechnung', ansichten: ['rechnungen', 'aufmass', 'auftraege'], rolle: 'rechnungspruefung',
      merkmale: ['abschlagsrechnung', 'teilrechnung', '\\brechnung\\b', 'rechnungsnummer', 'rechnung\\s*nr', 'rechnungsdatum', 'zahlbar bis'], nummerWort: 'rechnung',
      felder: { lv: 'lv', firma: 'firma', nummer: 'nummer', datum: 'datum', betrag: 'betrag', eingang: 'eingang' }, vorgaben: { art: 'abschlag', status: 'offen' } },
    { art: 'schlussrechnung', titel: 'Schlussrechnung', objekt: 'rechnung', rolle: 'rechnungspruefung',
      merkmale: ['schlussrechnung', 'rechnungsnummer', 'rechnung\\s*nr', 'rechnungsdatum', 'zahlbar bis', 'schlusszahlung'], nummerWort: 'rechnung',
      felder: { lv: 'lv', firma: 'firma', nummer: 'nummer', datum: 'datum', betrag: 'betrag', eingang: 'eingang' }, vorgaben: { art: 'schluss', status: 'offen' } },
    { art: 'nachtragsangebot', titel: 'Nachtragsangebot', objekt: 'nachtrag', ansichten: ['nachtraege'], rolle: 'nachtraege',
      merkmale: ['nachtragsangebot', 'nachtrag\\s*nr', 'nachtragsnummer', 'mehrkosten', 'zusätzliche leistung'], nummerWort: 'nachtrag',
      felder: { lv: 'lv', nummer: 'nummer', datum: 'angebot_vom', betrag: 'betrag' }, vorgaben: { stand: 'angeboten', name: 'Nachtragsangebot' } },
    { art: 'aufmass', titel: 'Aufmaß der Firma', rolle: 'rechnungspruefung', merkmale: ['aufmaß', 'aufmass', 'massenermittlung', 'mengenermittlung'] },
    { art: 'buergschaft', titel: 'Bürgschaft', rolle: 'vertraege', merkmale: ['bürgschaft', 'bürgin', 'bürge\\b', 'gewährleistungsbürgschaft', 'vertragserfüllungsbürgschaft'] },
    // neu aus dem Projektordner A481 (Entscheidung E2, 27.11.2026) – nur ablegen, die Rolle sagt wohin
    { art: 'stundenlohn', titel: 'Stundenlohnbericht', rolle: 'rechnungspruefung', ansichten: ['aufmass'], merkmale: ['stundenlohn', 'tagelohn', 'regiearbeit', 'regiestunden', 'stundenzettel'] },
    { art: 'lieferschein', titel: 'Lieferschein', rolle: 'rechnungspruefung', merkmale: ['lieferschein', 'lieferscheinnummer', 'warenempfang', 'geliefert'] },
    { art: 'honorar', titel: 'Honorarrechnung Fachplaner', rolle: 'rechnungspruefung', merkmale: ['honorarrechnung', '\\bhonorar', '\\bhoai\\b', 'leistungsphase'] },
    { art: 'abnahme', titel: 'Abnahmeniederschrift', rolle: 'abnahmen', merkmale: ['abnahme', 'abnahmeniederschrift', 'technische abnahme', 'abnahmeprotokoll', 'gewährleistung'] },
    { art: 'fachunternehmer', titel: 'Fachunternehmer- / Brandschutzbescheinigung', rolle: 'brandschutz',
      merkmale: ['fachunternehmerbescheinigung', 'übereinstimmungserklärung', 'übereinstimmungsbestätigung', 'brandschutz', 'feuerschutz', 'rauchschutz'] },
    { art: 'bauvertrag', titel: 'Auftrag / Bauvertrag (unterschrieben)', rolle: 'vertraege', merkmale: ['auftragsbestätigung', 'bauvertrag', 'auftragsschreiben', 'unterschrift', 'vertragsbestandteil'] },
    { art: 'kva', titel: 'Kostenvoranschlag', rolle: 'angebote', merkmale: ['kostenvoranschlag', '\\bkva\\b', 'unverbindlich'] },
    { art: 'lvbild', titel: 'Foto / Skizze zur Position', rolle: 'fotos_lv', merkmale: [] },   // neben das LV des Gewerks, Unterordner Fotos (Entscheidung 07.12.2026)
    { art: 'unterlage', titel: 'Unterlage für die Bieter:innen', rolle: 'ausschreibung', merkmale: [] },   // nur über „Versand & Rücklauf → Unterlagen“   // nur über die Karte einer Position (im LV-Ausdruck unter dem Langtext)
    { art: 'lv', titel: 'Leistungsverzeichnis', rolle: 'lv', ansichten: ['lvs', 'positionen'], merkmale: ['leistungsverzeichnis', 'leistungsbeschreibung', 'vorbemerkungen'] },
  ],
  ausdrucke: [{
    // Kostenkontrolle wie bisher („Drucken“): je LV des Projekts eine Zeile mit Schätzung, bestem Angebot, Auftrag, Nachträgen, Abrechnung
    // Liste der Gewährleistungsfristen für die Bauherr:in (Projektabschluss, HOAI LPh 8)
    id: 'ava.gewaehrleistung', titel: 'Gewährleistungsfristen', objekt: 'projekt', format: 'quer', ohneKarte: true,
    dateiname: 'Gewährleistungsfristen {name} {heute}', fuss: '{buero} · Gewährleistungsfristen vom {heute}', rolle: 'abnahmen',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Verjährungsfristen für Mängelansprüche', unter: '{nummer} {name}' },
      { id: 'tabelle', art: 'berechnet', quelle: 'ava.gewaehrleistung', titel: 'Beauftragte Leistungen' },
      { id: 'hinweis', art: 'absatz', text: 'Die Fristen laufen ab der Abnahme der jeweiligen Leistung. Mängel bitte vor Ablauf der Frist schriftlich anzeigen.' },
    ],
  }, {
    id: 'ava.kostenkontrolle', titel: 'Kostenkontrolle', objekt: 'projekt', format: 'quer', ohneKarte: true,
    dateiname: 'Kostenkontrolle {name} {heute}', fuss: '{buero} · Kostenkontrolle vom {heute}', rolle: 'ausschreibung',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Kostenkontrolle', unter: '{nummer} {name}' },
      { id: 'tabelle', art: 'berechnet', quelle: 'ava.kostenkontrolle', titel: 'Vergabeeinheiten' },
    ],
  }, {
    // Nachverfolgung (Wunsch 09.12.2026): über alle verschickten LVs – ab Werk A3 quer. Zwei Ausdrucke: der letzte Stand je Bieter:in und alle Anrufe
    id: 'ava.nachverfolgung', titel: 'Nachverfolgung – letzter Stand', objekt: 'angebot', verzeichnis: true, format: 'a3quer',
    dateiname: 'Nachverfolgung {filter} {datum}', fuss: '{buero} · Nachverfolgung vom {datum}', rolle: 'ausschreibung',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Nachverfolgung – letzter Stand', unter: '{filter} · {anzahl}' },
      { id: 'liste', art: 'verzeichnis', titel: 'Bieter:innen', spalten: ['lv.projekt', 'lv', 'bieter', 'bieter.ansprechpartner', 'bieter.telefon', 'angeschrieben', 'rueckmeldung', 'zusage_bis', 'absage_grund', 'nachfassen', 'eingang'],
        waehlbar: ['lv.projekt', 'lv', 'lv.abgabe', 'bieter', 'bieter.ansprechpartner', 'bieter.telefon', 'bieter.mobil', 'bieter.email', 'angeschrieben', 'rueckmeldung', 'zusage_bis', 'absage_grund', 'nachfassen', 'eingang'] },
    ],
  }, {
    id: 'ava.nachverfolgung_anrufe', titel: 'Nachverfolgung – alle Anrufe', objekt: 'telefonnotiz', verzeichnis: true, format: 'a3quer',
    dateiname: 'Nachverfolgung Anrufe {filter} {datum}', fuss: '{buero} · Nachverfolgung (Anrufe) vom {datum}', rolle: 'ausschreibung',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Nachverfolgung – alle Anrufe', unter: '{filter} · {anzahl}' },
      { id: 'liste', art: 'verzeichnis', titel: 'Anrufe', spalten: ['projekt', 'angebot.lv', 'angebot', 'zeit', 'wer', 'text'],
        waehlbar: ['projekt', 'angebot.lv', 'angebot', 'angebot.rueckmeldung', 'zeit', 'wer', 'text'] },
    ],
  }, {
    // Bieterliste wie bisher (Versand & Rücklauf): die Bieter:innen eines LV, Spalten frei wählbar – auch Telefon, E-Mail der Firma
    id: 'ava.bieterliste', titel: 'Bieterliste', objekt: 'angebot', verzeichnis: true, format: 'quer',
    dateiname: 'Bieterliste {filter} {datum}', fuss: '{buero} · Bieterliste vom {datum}', rolle: 'ausschreibung',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Bieterliste', unter: '{filter} · {anzahl}' },
      { id: 'liste', art: 'verzeichnis', titel: 'Bieter:innen', spalten: ['bieter', 'bieter.ansprechpartner', 'bieter.telefon', 'bieter.email', 'angeschrieben', 'rueckmeldung', 'nachfassen', 'eingang'],
        // zur Wahl nur, was in eine Bieterliste gehört (Wunsch 06.12.2026: nicht jedes Feld der Adresse und des Angebots)
        waehlbar: ['bieter', 'bieter.ansprechpartner', 'bieter.funktion', 'bieter.telefon', 'bieter.mobil', 'bieter.email', 'bieter.strasse', 'bieter.plz', 'bieter.ort',
          'angeschrieben', 'rueckmeldung', 'zusage_bis', 'absage_grund', 'nachfassen', 'eingang', 'online', 'nummer', 'angebot_vom', 'bindefrist', 'nachlass', 'skonto', 'beauftragt'] },
    ],
  }, {
    // Fenster- & Türliste wie bisher: die gefilterte Liste (z. B. eine Liste, ein Geschoss) als Tabelle quer – auch als Anlage zum LV
    id: 'ava.tuerliste', titel: 'Fenster- & Türliste', objekt: 'tuer', verzeichnis: true, format: 'quer',
    dateiname: 'Fenster- und Türliste {datum}', fuss: '{buero} · Fenster- & Türliste vom {datum}', rolle: 'ausschreibung',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Fenster- & Türliste', unter: '{anzahl} · {filter}' },
      { id: 'liste', art: 'verzeichnis', titel: 'Türen und Fenster', spalten: ['nr', 'geschoss', 'raum', 'raumname', 'zu', 'typ', 'anzahl', 'b', 'h', 'wand', 'bruestung', 'farbe', 'ausstattung', 'bem'] },
    ],
  }, {
    // Rechnungsfreigabe (wie im bisherigen Bauportal): Freigabe mit Zahlbetrag, dazu wählbar Prüfblatt und Massenermittlung –
    // „Im Projektordner ablegen“ legt die geprüfte Rechnung ab und vermerkt das an ihr
    // Korrekturversion: „GEPRÜFT NEU“ (pruef_zusatz) – die verschickte Fassung bleibt
    id: 'ava.freigabe', skizzieren: true, titel: 'Rechnungsfreigabe', objekt: 'rechnung', vermerk: 'abgelegt',
    dateiname: '{datum} Rechnungsfreigabe {firma} Nr. {nummer} GEPRÜFT {pruef_zusatz}', fuss: '{buero} · Rechnungsfreigabe {nummer}', rolle: 'rechnungspruefung', ersetzen: true,
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Rechnungsfreigabe', unter: '{firma} · Rechnung Nr. {nummer}' },
      { id: 'angaben', art: 'felder', felder: ['lv', 'firma', 'art', 'nummer', 'datum', 'eingang', 'betrag', 'geprueft_am'] },
      { id: 'zahlbetrag', art: 'berechnet', quelle: 'ava.zahlbetrag', titel: 'Zahlbetrag' },
      { id: 'vermerk', art: 'text', feld: 'notiz' },
      { id: 'unterschrift', art: 'unterschriften', parteien: ['Geprüft (Bauleitung)', 'Freigegeben (Bauherr:in)'] },
      { id: 'pruefblatt', art: 'berechnet', quelle: 'ava.pruefblatt', titel: 'Prüfblatt' },
      { id: 'massen', art: 'berechnet', quelle: 'ava.massen', titel: 'Massenermittlung' },
      { id: 'rechnung_firma', art: 'anlage', quelle: 'ava.rechnung_firma', titel: 'Rechnung der Firma, geprüft (Korrekturen eingezeichnet)' },
    ],
  }, {
    // Das LV zum Versand an die Bieter:innen: Angaben zur Ausschreibung, Vorbemerkungen, Positionen mit EP/GP zum Ausfüllen,
    // Zusammenstellung, Angebotssumme und Unterschrift (einstellbar: mit den geschätzten Preisen, nur Kurztexte)
    // Deckblätter: Seite 1 und „Angaben zur Ausschreibung“ mit den Vertragsbedingungen (Wunsch 15.12.2026)
    id: 'ava.lv', titel: 'Leistungsverzeichnis', objekt: 'lv', deckblattBis: 'u2',
    deckblattOhne: ['ausfuehrung_plan', 'verguetung', 'strafe_prozent', 'strafe_tagart', 'strafe_max', 've_form', 've_prozent', 'ma_form', 'ma_prozent', 'vb_nachweise', 'vb_nachunternehmer', 'vb_energie', 'vereinbarungen'],
    dateiname: 'LV {nummer} {name}', fuss: '{buero} · Leistungsverzeichnis {nummer} {name}', rolle: 'lv', briefbogen: 'erste',
    kopf: { links: 'LV {nummer} {name}', rechts: '{projekt.nummer} {projekt.name}' },   // wie bisher ab Seite 2: links das LV, rechts das Projekt
    // Aufbau wie bisher (ava_lvdruck.py): Deckblatt (Projekt · Angebotsabgabe · Ausschreibende Stelle · Aufforderung), Seite 2 „Angaben zur
    // Ausschreibung“ (Vertragsbedingungen, Vereinbarungen, Hinweis, Angebotssumme), Vorbemerkungen, Positionen, Zusammenstellung, Erklärung
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Leistungsverzeichnis', unter: 'LV {nummer} · {name}[ · Vergabe-Nr. {vergabenummer}]' },
      { id: 'k_projekt', art: 'kapitel', text: 'Projekt' },
      { id: 'projekt', art: 'angaben', zeilen: [
        { titel: 'Projekt', text: '{projekt.nummer} {projekt.name}', immer: true },
        { titel: 'Bauvorhaben', text: '{projekt.name}[, {projekt.strasse}][, {projekt.plz} {projekt.ort}]', immer: true },
        { titel: 'Bauherr:in', text: '{projekt.bauherrschaft|projekt.bauherr}', immer: true },
        { titel: 'Leistung', text: '{gewerk|name}[ · KG {kostengruppe}]', immer: true }] },
      { id: 'k_abgabe', art: 'kapitel', text: 'Angebotsabgabe' },
      { id: 'abgabe', art: 'angaben', zeilen: [
        { paar: [{ titel: 'Abgabe bis', text: '{abgabe}[ {abgabe_zeit} Uhr]' }, { titel: 'Eröffnung', text: '{eroeffnung}' }] },
        { paar: [{ titel: 'Bindefrist', text: '[bis {bindefrist}]' }, { titel: 'Vergabeart', text: '{vergabeart}' }] },
        { paar: [{ titel: 'Ausführung', text: '[{ausfuehrung_plan} (]{ausfuehrung_beginn}[ – {ausfuehrung_ende}][{ausfuehrung_plan:klammerzu}]' }, { titel: 'Vertragsart', text: '{vertragsart}[ · {verguetung}]' }] },
        { titel: 'Abgabeort', text: '{abgabeort}' },
        { titel: 'Austausch', text: '{austauschformat}' }] },
      { id: 'k_stelle', art: 'kapitel', text: 'Ausschreibende Stelle' },
      { id: 'stelle', art: 'angaben', zeilen: [
        { titel: 'Planung / Ausschreibung', text: '{buero}\n{buero.strasse}\n{buero.plz} {buero.ort}', immer: true },
        { titel: 'Ansprechpartner:in', text: '[Telefon {buero.telefon}][ · {buero.email}]' }] },
      { id: 'aufforderung', art: 'absatz', strich: true, text: '{aufforderung}' },
      { id: 'u1', art: 'umbruch' },
      { id: 'titel2', art: 'titel', text: 'Angaben zur Ausschreibung', unter: 'LV {nummer} · {name}' },
      { id: 'vertrag', art: 'felder', titel: 'Vertragsbedingungen', einspaltig: true, felder: ['vertragsart', 'strafe_prozent', 'strafe_max', 've_form', 've_prozent', 'gewaehrleistung_jahre',
        'ma_form', 'ma_prozent', 'vb_rechnungsstellung', 'vb_zahlungsfrist', 'vb_nachweise', 'vb_nachunternehmer', 'vb_energie'] },
      { id: 'vereinbarungen', art: 'felder', titel: 'Weitere Vereinbarungen', einspaltig: true, felder: ['vereinbarungen'] },
      { id: 'vereinbarungen_weitere', art: 'text', feld: 'vereinbarungen_weitere' },
      { id: 'hinweis', art: 'absatz', strich: true, text: 'Diese Unterlagen sind vollständig auszufüllen und rechtsverbindlich zu unterschreiben. Bitte sorgen Sie für den termingerechten Eingang Ihres Angebots am Abgabeort (siehe Deckblatt).[ Fragen beantworten wir gern ({buero.email}).]' },
      { id: 'summe', art: 'summenkasten', titel: 'Angebotssumme', zeilen: [{ text: 'Angebotssumme netto' }, { text: 'zzgl. Umsatzsteuer 19 %' }, { text: 'Angebotssumme brutto', fett: true }],
        unten: ['Bieter:in – Ort, Datum', 'Bieter:in – Unterschrift und Stempel'] },
      { id: 'u2', art: 'umbruch' },
      { id: 'vorbemerkungen', art: 'text', feld: 'vorbemerkungen', kapitel: true },
      { id: 'positionen', art: 'lv', objekt: 'lv_position', ueber: 'lv', ohne: 'nachtrag', titel: 'Leistungen', bilder: { objekt: 'dokument', bezug: 'bezug' } },
      { id: 'erklaerung', art: 'schreiblinien', titel: 'Erklärung der Bieterin / des Bieters', linien: ['Bieter:in (Firma, Anschrift)', 'Ort, Datum, Unterschrift'] },
      { id: 'tueren', art: 'berechnet', quelle: 'ava.tueranlage', titel: 'Anlage: Fenster- & Türliste' },   // nur, wenn Positionen aus einer Türliste stammen
    ],
  }, {
    // Preisspiegel (wie bisher unter „Drucken ▾“): die EP aller Bieter:innen nebeneinander, unten Summe, nach Nachlass, Rang
    // Eröffnungsprotokoll (Submission): wer hat wann abgegeben, verspätet, Summe laut Angebot, formale Prüfung – mit Unterschriften
    id: 'ava.eroeffnung', skizzieren: true, titel: 'Eröffnungsprotokoll', objekt: 'lv',
    dateiname: 'Eröffnungsprotokoll {nummer} {name}', fuss: '{buero} · Eröffnungsprotokoll {nummer} {name}', rolle: 'lv',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Protokoll der Angebotseröffnung', unter: '{nummer} {name}' },
      { id: 'termine', art: 'felder', felder: ['vergabeart', 'abgabe', 'eroeffnung'] },
      { id: 'angebote', art: 'berechnet', quelle: 'ava.eroeffnung', titel: 'Eingegangene Angebote' },
      { id: 'unterschriften', art: 'unterschriften', parteien: ['Verhandlungsleitung', 'Schriftführung'] },
    ],
  }, {
    // Vergabevorschlag an die Bauherr:in (wie im bisherigen Bauportal entschieden, Wunsch 07.12.2026): Angebote nach Rang, Vorschlag mit
    // Begründung, darunter die Freigabe der Vergabe mit Datum und Unterschrift
    id: 'ava.vergabevorschlag', skizzieren: true, titel: 'Vergabevorschlag', objekt: 'lv',
    dateiname: 'Vergabevorschlag {nummer} {name}', fuss: '{buero} · Vergabevorschlag {nummer} {name}', rolle: 'lv',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Vergabevorschlag', unter: '{nummer} {name}' },
      { id: 'einleitung', art: 'absatz', text: 'Die eingegangenen Angebote wurden rechnerisch, technisch und wirtschaftlich geprüft. Wir schlagen vor, den Auftrag an die mit ◆ gekennzeichnete Firma zu vergeben.' },
      { id: 'angebote', art: 'berechnet', quelle: 'ava.vergabevorschlag', titel: 'Angebote nach Rang (netto, nach Nachlass)' },
      { id: 'begruendung', art: 'text', feld: 'vergabe_begruendung', titel: 'Begründung' },
      { id: 'freigabe', art: 'absatz', text: 'Freigabe der Vergabe: Mit der Unterschrift stimmt die Bauherr:in der Vergabe an die vorgeschlagene Firma zu.' },
      { id: 'unterschriften', art: 'unterschriften', parteien: ['Architekt:in (Vorschlag)', 'Bauherr:in (Freigabe, Datum)'] },
    ],
  }, {
    id: 'ava.preisspiegel', titel: 'Preisspiegel', objekt: 'lv',
    dateiname: 'Preisspiegel {nummer} {name}', fuss: '{buero} · Preisspiegel {nummer} {name}', rolle: 'lv',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Preisspiegel {nummer} {name}' },   // eine Zeile (Kopf enger, 18.12.2026)
      { id: 'preise', art: 'berechnet', quelle: 'ava.preisspiegel', titel: 'Einheitspreise (◆ günstigster)' },
    ],
  }, {
    // Angebots-LV (Wunsch 07.12.2026): das LV mit den Preisen einer Bieter:in, wahlweise mit Langtexten
    id: 'ava.angebot_lv', titel: 'Angebots-LV', objekt: 'angebot',
    dateiname: 'Angebots-LV {lv} {bieter}', fuss: '{buero} · Angebots-LV {lv} · {bieter}', rolle: 'lv',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Angebots-LV', unter: '{lv} · {bieter}[ · eingegangen am {eingang}]' },
      { id: 'positionen', art: 'berechnet', quelle: 'ava.angebot_lv', titel: 'Leistungen mit den angebotenen Preisen' },
    ],
  }, {
    // Massenermittlung des ganzen LV (wie bisher): alle Aufmaßzeilen je Position mit Rechenweg und Summe
    id: 'ava.massenermittlung', titel: 'Massenermittlung', objekt: 'lv',
    dateiname: 'Massenermittlung {nummer} {name}', fuss: '{buero} · Massenermittlung {nummer} {name}', rolle: 'lv',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Massenermittlung', unter: '{nummer} {name}' },
      { id: 'massen', art: 'berechnet', quelle: 'ava.massenermittlung', titel: 'Aufmaß' },
    ],
  }, {
    // Nachtragsempfehlung für die Bauherr:in (wie bisher beim Prüfablauf): Anlass, Grundlage, Beträge, Prüfvermerk, Leistungen, Entscheidung
    id: 'ava.nachtragsempfehlung', skizzieren: true, titel: 'Nachtragsempfehlung', objekt: 'nachtrag',
    dateiname: 'Nachtragsempfehlung {nummer} {name}', fuss: '{buero} · Nachtragsempfehlung {nummer}', rolle: 'lv',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Nachtragsempfehlung', unter: '{nummer} {name}' },
      { id: 'angaben', art: 'felder', titel: 'Nachtrag', felder: ['lv', 'grund', 'anlass', 'angemeldet', 'vor_ausfuehrung', 'angebot_vom', 'bauzeit'] },
      { id: 'betraege', art: 'felder', titel: 'Beträge netto', felder: ['angeboten_betrag', 'geprueft_betrag'] },
      { id: 'vermerk', art: 'text', feld: 'pruefvermerk', titel: 'Prüfvermerk' },
      { id: 'positionen', art: 'berechnet', quelle: 'ava.nachtragspositionen', titel: 'Leistungen' },
      { id: 'empfehlung', art: 'absatz', text: 'Nach unserer Prüfung empfehlen wir, den Nachtrag in der geprüften Höhe zu beauftragen.' },
      { id: 'unterschrift', art: 'unterschriften', parteien: ['Geprüft (Bauleitung)', 'Entscheidung (Bauherr:in)'] },
    ],
  }, {
    id: 'ava.bauvertrag', skizzieren: true, titel: 'Bauvertrag', objekt: 'bauvertrag',
    dateiname: 'Bauvertrag {lv} {datum}', fuss: '{buero} · Bauvertrag {lv}', rolle: 'vertraege',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Bauvertrag', unter: '{gegenstand}' },
      { id: 'parteien', art: 'felder', felder: ['ag', 'ag_vertreter', 'an'] },
      { id: 'gegenstand', art: 'felder', felder: ['gegenstand'] },
      ...(['bestandteile', 'verguetung', 'termine', 'zahlung', 'sicherheiten', 'abnahme', 'weiteres'] as const).map((feld) => ({ id: feld, art: 'text' as const, feld })),
      { id: 'ort', art: 'felder', felder: ['ort_datum'] },
      { id: 'unterschriften', art: 'unterschriften', parteien: ['Auftraggeber:in', 'Auftragnehmer:in'] },
    ],
  }, {
    // Auftragsschreiben (wie bisher): derselbe Vertrag als kurzer Brief an die Firma – Anrede, die Regelungen ohne §, Bitte um Bestätigung
    id: 'ava.auftragsschreiben', skizzieren: true, titel: 'Auftragsschreiben', objekt: 'bauvertrag',
    dateiname: 'Auftragsschreiben {lv} {datum}', fuss: '{buero} · Auftragsschreiben {lv}', rolle: 'vertraege',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'an', art: 'felder', felder: ['an'] },
      { id: 'titel', art: 'titel', text: 'Auftragsschreiben', unter: '{gegenstand}' },
      { id: 'anrede', art: 'absatz', text: 'Sehr geehrte Damen und Herren,\n\nauf Grundlage Ihres Angebots erteilen wir Ihnen im Namen und im Auftrag der Auftraggeber:in den Auftrag[ über: {gegenstand}].' },
      ...([['bestandteile', 'Vertragsbestandteile'], ['verguetung', 'Vergütung'], ['termine', 'Ausführungsfristen'], ['zahlung', 'Abrechnung und Zahlung'], ['sicherheiten', 'Sicherheiten'],
        ['abnahme', 'Abnahme und Mängelansprüche'], ['weiteres', 'Weitere Vereinbarungen']] as const).map(([feld, titel]) => ({ id: feld, art: 'text' as const, feld, titel })),
      { id: 'gruss', art: 'absatz', text: 'Bitte bestätigen Sie den Auftrag durch Ihre Unterschrift und senden Sie uns ein Exemplar zurück.\n\nMit freundlichen Grüßen' },
      { id: 'unterschriften', art: 'unterschriften', parteien: ['Auftraggeber:in / Architekt:in', 'Auftragnehmer:in'] },
    ],
  }, {
    id: 'ava.besprechung', skizzieren: true, titel: 'Protokoll Angebotsbesprechung', objekt: 'besprechung',
    fassungen: [{ titel: 'ausgefüllt', ausdruck: 'ava.besprechung' }, { titel: 'blanko', ausdruck: 'ava.besprechung_blanko' }],
    dateiname: 'Angebotsbesprechung {lv} {datum}', fuss: '{buero} · Angebotsbesprechung {lv}[ vom {datum}]', rolle: 'protokolle',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Angebotsbesprechung', unter: 'Protokoll · {lv}' },
      { id: 'besprechung', art: 'felder', felder: ['datum', 'uhrzeit', 'ort'] },
      { id: 'teilnehmer', art: 'text', feld: 'teilnehmer' },
      { id: 'beteiligte', art: 'felder', einspaltig: true, felder: ['bauvorhaben', 'bauherr', 'architekt', 'bieter'] },
      { id: 'bieterangaben', art: 'felder', titel: 'Angaben zur Bieter:in / AN', einspaltig: true, felder: ['rechtsform', 'mitarbeiter', 'mitarbeiter_projekt', 'bauleiter', 'subunternehmer'] },
      { id: 'angebot', art: 'felder', titel: 'Angaben zum Angebot', einspaltig: true, felder: ['gueltig', 'gewerke', 'angebot_vom', 'nachtrag_vom', 'summe', 'nachlass', 'skonto', 'preis'] },
      { id: 'klaerung', art: 'text', feld: 'klaerung' },
      { id: 'termine', art: 'felder', titel: 'Termine', einspaltig: true, felder: ['beginn', 'fertig', 'unterbrechung', 'bauzeitenplan'] },
      { id: 'grundlagen', art: 'felder', titel: 'Grundlagen', einspaltig: true, felder: GRUNDLAGEN.map(([n]) => n) },
      { id: 'sonstiges', art: 'text', feld: 'sonstiges' },
      { id: 'ergebnis', art: 'text', feld: 'ergebnis' },
      { id: 'schluss', art: 'absatz', text: 'Dieses Protokoll wird bei einer Auftragserteilung Bestandteil des Vertrages!' },   // wie bisher
      { id: 'unterschriften', art: 'unterschriften', parteien: ['Bauherr:in', 'Architekt:in', 'Bieter:in'] },
      // Wunsch 17.12.2026: eigene Unterschrift der Bieter:in – unser LV-Text gilt allein, auch bei einem Angebot in eigener Form
      { id: 'erklaerung', art: 'absatz', text: 'Erklärung der Bieter:in: Auch wenn das Angebot ganz oder teilweise in eigener Form abgegeben wurde, entspricht es in allen Angaben dem Leistungsverzeichnis der Auftraggeber:in. Maßgeblich ist allein der Text dieses Leistungsverzeichnisses; nur er wird Vertragsbestandteil. Abweichende Texte, Angaben oder Bedingungen aus den Unterlagen der Bieter:in gelten nicht.' },
      { id: 'unterschrift_bieter', art: 'unterschriften', parteien: ['Bieter:in (Erklärung)'] },
    ],
  }, {
    // Blanko für die Baustelle (wie bisher): Kopf, Bieter:in, Angebot und Klärungspunkte stehen drin, die Gesprächsfelder sind Linien
    id: 'ava.besprechung_blanko', skizzieren: true, titel: 'Angebotsbesprechung blanko', objekt: 'besprechung',
    fassungen: [{ titel: 'ausgefüllt', ausdruck: 'ava.besprechung' }, { titel: 'blanko', ausdruck: 'ava.besprechung_blanko' }],
    dateiname: 'Angebotsbesprechung blanko {lv}', fuss: '{buero} · Angebotsbesprechung {lv}', rolle: 'protokolle',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Angebotsbesprechung', unter: 'Protokoll · {lv}' },
      { id: 'besprechung', art: 'felder', felder: ['datum', 'uhrzeit', 'ort'], linien: ['datum', 'uhrzeit'] },
      { id: 'teilnehmer', art: 'text', feld: 'teilnehmer', linien: 3 },
      { id: 'beteiligte', art: 'felder', einspaltig: true, felder: ['bauvorhaben', 'bauherr', 'architekt', 'bieter'] },
      { id: 'bieterangaben', art: 'felder', titel: 'Angaben zur Bieter:in / AN', einspaltig: true, felder: ['rechtsform', 'mitarbeiter', 'mitarbeiter_projekt', 'bauleiter', 'subunternehmer'], linien: ['rechtsform', 'mitarbeiter', 'mitarbeiter_projekt', 'bauleiter', 'subunternehmer'] },
      { id: 'angebot', art: 'felder', titel: 'Angaben zum Angebot', einspaltig: true, felder: ['gueltig', 'gewerke', 'angebot_vom', 'nachtrag_vom', 'summe', 'nachlass', 'skonto', 'preis'], linien: ['gueltig', 'nachtrag_vom'] },
      { id: 'klaerung', art: 'text', feld: 'klaerung' },
      { id: 'termine', art: 'felder', titel: 'Termine', einspaltig: true, felder: ['beginn', 'fertig', 'unterbrechung', 'bauzeitenplan'], linien: ['unterbrechung'] },
      { id: 'grundlagen', art: 'felder', titel: 'Grundlagen', einspaltig: true, felder: GRUNDLAGEN.map(([n]) => n) },
      { id: 'sonstiges', art: 'text', feld: 'sonstiges', linien: 3 },
      { id: 'ergebnis', art: 'text', feld: 'ergebnis', linien: 6 },
      { id: 'schluss', art: 'absatz', text: 'Dieses Protokoll wird bei einer Auftragserteilung Bestandteil des Vertrages!' },
      { id: 'unterschriften', art: 'unterschriften', parteien: ['Bauherr:in', 'Architekt:in', 'Bieter:in'] },
      // Wunsch 17.12.2026: eigene Unterschrift der Bieter:in – unser LV-Text gilt allein, auch bei einem Angebot in eigener Form
      { id: 'erklaerung', art: 'absatz', text: 'Erklärung der Bieter:in: Auch wenn das Angebot ganz oder teilweise in eigener Form abgegeben wurde, entspricht es in allen Angaben dem Leistungsverzeichnis der Auftraggeber:in. Maßgeblich ist allein der Text dieses Leistungsverzeichnisses; nur er wird Vertragsbestandteil. Abweichende Texte, Angaben oder Bedingungen aus den Unterlagen der Bieter:in gelten nicht.' },
      { id: 'unterschrift_bieter', art: 'unterschriften', parteien: ['Bieter:in (Erklärung)'] },
    ],
  }],
  ansichten: [
    { id: 'lv', titel: 'Leistungsverzeichnis', abschnitt: 'Ausschreibung', zeichen: 'ausschreibung', objekt: 'lv', brauchtProjekt: true,
      hilfe: 'Links ein LV wählen: Titel und Positionen als Baum. Zelle anklicken und lostippen oder doppelklicken; Enter eine Zeile tiefer, Tab zur nächsten Spalte. Art: N Normal · E Bedarf · A Wahl · P Pauschal · S Stundenlohn · H Hinweistext. ¶ klappt den Langtext auf. Einfg legt eine Position unter der markierten an (Alt+Einfg einen Titel), Entf löscht. „Nummerieren“ vergibt die OZ neu. Nach der Vergabe gesperrt – 🔒 schaltet frei.' },
    // Fensterliste und Türliste getrennt (Entscheidung 07.12.2026): zwei Ansichten über denselben Listen, je eigenes „In LV übernehmen“
    { id: 'fenster', titel: 'Fensterliste', abschnitt: 'Ausschreibung', zeichen: 'tuer', objekt: 'tuer', baum: ['liste', 'geschoss'], brauchtProjekt: true,
      hilfe: 'Je Fenster (auch Fenster- und Hebeschiebetür) eine Zeile – direkt in der Tabelle bearbeiten, in der Karte rechts mit Ansicht und Teilung. „Aus dem Gebäudemodell“ legt die Fenster des Modells an; „In LV übernehmen“ macht aus gleicher Ausführung eine Position (Menge = Stückzahl) mit Systembeschreibung und Zubehör und gleicht ein LV mit Fenstern aus dieser Liste ab.' },
    { id: 'tueren', titel: 'Türliste', abschnitt: 'Ausschreibung', zeichen: 'tuer', objekt: 'tuer', baum: ['liste', 'geschoss'], brauchtProjekt: true,
      hilfe: 'Je Tür eine Zeile – direkt in der Tabelle bearbeiten. „Aus dem Gebäudemodell“ legt die Türen des Modells an, „Aus den Räumen“ je Raum eine Tür; „In LV übernehmen“ macht aus gleicher Ausführung eine Position (Menge = Stückzahl) mit Systembeschreibung je Gruppe (Außentüren, Innentüren) und gleicht ein LV mit Türen aus dieser Liste ab.' },
    { id: 'versand', titel: 'Versand & Rücklauf', abschnitt: 'Vergabe', zeichen: 'senden', objekt: 'lv', brauchtProjekt: true,
      hilfe: 'Links ein LV wählen: die angeschriebenen Bieter:innen mit Rückmeldung (will abgeben · gibt nicht ab), Nachfassen und Eingang des Angebots; oben Fristen und Zähler, die Unterlagen (LV als GAEB X83).' },
    { id: 'nachverfolgen', titel: 'Nachverfolgen', abschnitt: 'Vergabe', zeichen: 'telefon', objekt: 'lv', brauchtProjekt: false,
      hilfe: 'Alle verschickten LVs über die Projekte (meine oder alle): fällige Anrufe, Abgaben in den nächsten drei Tagen, Rücklauf – je Firma angerufen und erinnern.' },
    { id: 'preisspiegel', titel: 'Angebote & Preisspiegel', abschnitt: 'Vergabe', zeichen: 'preisspiegel', objekt: 'lv', brauchtProjekt: true,
      hilfe: 'Links ein LV wählen: die Positionen mit den Preisen aller Bieter:innen nebeneinander, das günstigste Angebot je Position markiert, unten die Summen mit Nachlass und der Rang. Preise direkt eintragen; „Vergeben an …“ beauftragt das Angebot.' },
    { id: 'besprechungen', titel: 'Besprechung & Vergabe', abschnitt: 'Vergabe', zeichen: 'vertrag', objekt: 'besprechung', baum: ['lv'], brauchtProjekt: true,
      hilfe: 'Links ein LV wählen: oben das LV mit dem Auftragnehmer, darunter die Bieter:innen mit Rang, Wertung und Stand ihres Protokolls – Klick zeigt das Protokoll rechts (Am Bildschirm · Auf Papier · Zurück in die Plattform) oder legt es an. Unten die Vergabe; der Bauvertrag erst danach.' },
    { id: 'auftraege', titel: 'Aufträge', abschnitt: 'Prüfung und Abrechnung', zeichen: 'vertrag', objekt: 'lv', brauchtProjekt: true,
      hilfe: 'Links ein vergebenes LV wählen: Hauptauftrag und Nachträge mit Stand und Betrag, darunter Prognose (Auftrag + Nachträge) und abgerechnet. Nachtragspositionen mit EP direkt eintragen.' },
    { id: 'aufmass', titel: 'Aufmaßprüfung', abschnitt: 'Prüfung und Abrechnung', zeichen: 'aufmass', objekt: 'lv', brauchtProjekt: true,
      hilfe: 'Links ein LV wählen: je Position Menge laut Firma und dein Rechenweg (z. B. „Wand Nord: 2,5*3,1 - 0,8*2“, je Zeile ein Ansatz). Daneben ✓ stimmt, ✗ weicht ab, ○ noch offen, und der Betrag mit dem EP des Auftrags. „Übernehmen“ setzt die Menge der Firma als Rechenweg.' },
    { id: 'rechnungen', titel: 'Rechnungen', abschnitt: 'Prüfung und Abrechnung', zeichen: 'rechnung', objekt: 'lv', brauchtProjekt: true,
      hilfe: 'Links ein vergebenes LV wählen, oben eine Rechnung: Kopf mit Prüffrist, wie geprüft wird (nach Aufmaß oder ohne), Leistung, Abzüge mit Rechenleiter und Freigabe. „Rechnung“ legt eine neue an – eine offene derselben Kette erst fertig prüfen. „Schritt für Schritt“ führt durch die Prüfung.' },
    { id: 'kostenkontrolle', titel: 'Kostenkontrolle', abschnitt: 'Kostenübersicht', zeichen: 'kosten', objekt: 'lv', brauchtProjekt: true,
      hilfe: 'Alle Vergabeeinheiten des Projekts in einer Tabelle: Schätzung, bestes Angebot, Auftrag, beauftragte Nachträge, abgerechnet, noch offen und die Abweichung zur Schätzung.' },
    { id: 'lvs', imMenue: false, titel: 'Leistungsverzeichnisse', abschnitt: 'Ausschreibung', zeichen: 'liste_aufgaben', objekt: 'lv', baum: ['status'], brauchtProjekt: true,
      hilfe: 'Je Gewerk ein Leistungsverzeichnis (Vergabeeinheit) mit Stand, Kostenansatz und Terminen. Die Positionen stehen unter „Positionen“; rechts in der Karte die Summen: geschätzt, Angebote, Auftrag, abgerechnet.' },
    { id: 'positionen', imMenue: false, titel: 'Positionen', abschnitt: 'Ausschreibung', zeichen: 'liste', objekt: 'lv_position', baum: ['lv', 'nachtrag'], brauchtProjekt: true,
      hilfe: 'Die Positionen aller LVs, links nach LV gegliedert. Ordnungszahl (OZ) wie 01.02.0010: Titel enthalten Positionen. Rechts in der Karte der Gesamtpreis (Menge × EP).' },
    { id: 'angebote', imMenue: false, titel: 'Angebote', abschnitt: 'Vergabe', zeichen: 'personen', objekt: 'angebot', baum: ['lv'], brauchtProjekt: true },
    { id: 'bauvertraege', imMenue: false, titel: 'Bauverträge', abschnitt: 'Vergabe', zeichen: 'vertrag', objekt: 'bauvertrag', baum: ['lv'], brauchtProjekt: true,
      hilfe: 'Bauvertrag je Auftrag – anlegen an der Karte des beauftragten Angebots. Er entsteht einmal aus Auftrag und Protokoll der Angebotsbesprechung (alle Regelungen ausgeschrieben) und lässt sich danach ändern. Drucken als PDF zum Unterschreiben.' },
    // keine eigene Seite mehr im Menü (Entscheidung 10.12.2026): Fragen stehen als To-do und in Versand/Nachverfolgen bei der Bieter:in
    { id: 'bieterfragen', imMenue: false, titel: 'Bieterfragen', abschnitt: 'Vergabe', zeichen: 'frage', objekt: 'bieterfrage', baum: ['lv'], brauchtProjekt: true,
      hilfe: 'Fragen der Firmen zur Ausschreibung und die Antworten des Büros. Beantwortete Fragen gehen über Versand → „Bieterfragen beantworten“ an alle angeschriebenen Bieter:innen – ohne zu nennen, wer gefragt hat.' },
    { id: 'nachtraege', imMenue: false, titel: 'Nachträge', abschnitt: 'Prüfung und Abrechnung', zeichen: 'nachtrag', objekt: 'nachtrag', baum: ['lv', 'stand'], brauchtProjekt: true },
  ],
};
