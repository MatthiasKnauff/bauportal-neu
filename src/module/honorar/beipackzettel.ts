// Honorar (wie bisher): die Aufträge des Büros je Projekt – von der Anfrage über Angebot, Auftrag und Vertrag bis zur Abrechnung.
// Honorar nach HOAI (Honorartafel, Leistungsphasen), nach Aufwand oder pauschal; Rechnung in rechnen.ts. Nur für die Büroleitung.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { ARTEN, FREMD_LEISTUNGEN, LPH, STATUS, ZONEN } from './rechnen';
import { NUR_BUEROLEITUNG } from '../../kern/rechte';

const opt = (l: [string, string][]) => l.map(([wert, titel]) => ({ wert, titel }));

export const honorarAuftrag: ObjektModell = {
  // 16.12.2026: am Anfang ist es noch kein Auftrag – der Titel folgt der Stufe (Anfrage, Angebot, danach Auftrag)
  name: 'honorar_auftrag', titel: 'Auftrag', titelMehrzahl: 'Anfragen & Aufträge', artTitel: { feld: 'status', titel: { anfrage: 'Anfrage', angebot: 'Angebot', abgelehnt: 'Angebot' } }, anzeigeFeld: 'name', sortierFeld: 'datum', projektFeld: 'projekt',
  rechte: NUR_BUEROLEITUNG,
  // die Angaben je Stufe stehen oben im Schritt (wie bisher „Honorar in Schritten“), nicht noch einmal unten in der Karte
  eigeneFenster: ['Anfrage', 'Angebot', 'Auftrag', 'Vertrag', 'Abrechnung'], neuOhne: ['Angebot', 'Auftrag', 'Vertrag', 'Abrechnung', 'Notiz'],
  // die Auftraggeber:in ist ohne eigenen Wert die Bauherr:in des Projekts (wie bisher: „vom Projekt“, eigener Wert mit ↺ zurück)
  erben: { praefix: '', ebenen: [{ objekt: 'projekt', ueber: 'projekt', titel: 'vom Projekt' }] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt' },   // Anfrage und Angebot auch ohne Projekt (Entscheidung 15.12.2026) – das Projekt kommt mit dem Auftrag
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 260, kartenBreite: 6 },
    { name: 'status', titel: 'Stufe', art: 'auswahl', inListe: true, breite: 120, alsListe: true, optionen: opt(STATUS) },
    { name: 'art', titel: 'Honorar', art: 'auswahl', inListe: true, breite: 160, optionen: opt(ARTEN) },
    { name: 'auftraggeber', titel: 'Auftraggeber:in', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 200, imProjekt: [{ objekt: 'honorar_auftrag', feld: 'auftraggeber' }], erbt: true, erbtVon: 'bauherrschaft' },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 100 },
    // Grundlagen des Honorars
    { name: 'kosten', titel: 'Anrechenbare Kosten (€ netto)', art: 'zahl', geld: true, kartenBreite: 2, gruppe: 'Grundlagen', wenn: { art: ['hoai'] } },
    { name: 'zone', titel: 'Honorarzone', art: 'auswahl', alsKnoepfe: true, kartenBreite: 2, gruppe: 'Grundlagen', wenn: { art: ['hoai'] }, optionen: ZONEN.map((titel, i) => ({ wert: String(i + 1), titel })) },   // wie bisher I … V nebeneinander
    { name: 'umbau', titel: 'Umbauzuschlag § 36 (%)', art: 'zahl', gruppe: 'Grundlagen', kartenBreite: 2, wenn: { art: ['hoai'] } },
    { name: 'satz', titel: 'Honorarsatz (% der Spanne zwischen Basis und oberem Satz)', art: 'zahl', kartenBreite: 6, gruppe: 'Grundlagen', wenn: { art: ['hoai'] }, regler: { min: 0, max: 100, schritt: 5, links: 'Basis', rechts: 'oben', einheit: '%' } },   // wie bisher als Schieber
    { name: 'kosten_info', titel: 'Woher die Kosten kommen', art: 'text', kartenBreite: 6, gruppe: 'Grundlagen', wenn: { art: ['hoai'] } },
    { name: 'pauschal', titel: 'Pauschalhonorar (€ netto)', art: 'zahl', geld: true, gruppe: 'Grundlagen', wenn: { art: ['pauschal'] } },
    { name: 'satz_h', titel: 'Stundensatz (€; leer: je Person)', art: 'zahl', gruppe: 'Grundlagen', kartenBreite: 2, wenn: { art: ['stunden'] } },
    { name: 'einheit', titel: 'Abrechnungseinheit (Minuten)', art: 'zahl', gruppe: 'Grundlagen', kartenBreite: 2, wenn: { art: ['stunden'] } },
    { name: 'nk_art', titel: 'Nebenkosten', art: 'auswahl', alsKnoepfe: true, gruppe: 'Grundlagen', optionen: [{ wert: 'pauschal', titel: 'pauschal in %' }, { wert: 'aufwand', titel: 'nach Aufwand' }] },
    { name: 'nk_p', titel: 'Nebenkosten (% des Honorars)', art: 'zahl', gruppe: 'Grundlagen', kartenBreite: 2, wenn: { nk_art: ['pauschal'] } },
    { name: 'lph', titel: 'Leistungsphasen', art: 'langtext', verborgen: true },
    // Ablauf (wie bisher je Stufe eine Karte)
    { name: 'anfrage_von', titel: 'Anfrage von', art: 'text', gruppe: 'Anfrage' },
    { name: 'anfrage_datum', titel: 'eingegangen', art: 'datum', gruppe: 'Anfrage' },
    { name: 'anfrage_weg', titel: 'Weg', art: 'auswahl', alsKnoepfe: true, gruppe: 'Anfrage', optionen: opt([['', '–'], ['mail', 'Mail'], ['telefon', 'Telefon'], ['persoenlich', 'persönlich'], ['brief', 'Brief']]) },
    { name: 'anfrage_leistung', titel: 'Leistung', art: 'text', gruppe: 'Anfrage' },
    { name: 'angebot_gesendet', titel: 'Angebot gesendet am', art: 'datum', gruppe: 'Angebot' },
    { name: 'angebot_bindefrist', titel: 'Bindefrist', art: 'datum', gruppe: 'Angebot', datumVorschlaege: [{ titel: '+4 Wochen', wochen: 4, ab: 'angebot_gesendet' }, { titel: '+6 Wochen', wochen: 6, ab: 'angebot_gesendet' }, { titel: '+3 Monate', monate: 3, ab: 'angebot_gesendet' }] },
    { name: 'angebot_nachfassen', titel: 'Nachfassen am', art: 'datum', gruppe: 'Angebot', datumVorschlaege: [{ titel: '+1 Woche', wochen: 1, ab: 'angebot_gesendet' }, { titel: '+2 Wochen', wochen: 2, ab: 'angebot_gesendet' }, { titel: '+1 Monat', monate: 1, ab: 'angebot_gesendet' }] },
    { name: 'nachfassen_erledigt', titel: 'nachgefasst', art: 'ja_nein', gruppe: 'Angebot' },
    { name: 'auftrag_datum', titel: 'beauftragt am', art: 'datum', gruppe: 'Auftrag' },
    { name: 'auftrag_durch', titel: 'durch', art: 'auswahl', alsKnoepfe: true, gruppe: 'Auftrag', optionen: opt([['', '–'], ['schreiben', 'Schreiben'], ['mail', 'Mail'], ['muendlich', 'mündlich'], ['vertrag', 'mit Vertrag']]) },
    { name: 'auftrag_umfang', titel: 'Umfang', art: 'text', gruppe: 'Auftrag' },
    { name: 'vertrag_datum', titel: 'Vertrag vom', art: 'datum', gruppe: 'Vertrag', kartenBreite: 2 },
    { name: 'vertrag_bh', titel: 'unterschrieben Bauherr:in', art: 'ja_nein', gruppe: 'Vertrag', kartenBreite: 2 },
    { name: 'vertrag_buero', titel: 'unterschrieben Büro', art: 'ja_nein', gruppe: 'Vertrag', kartenBreite: 2 },
    { name: 'vertrag_ablage', titel: 'Vertrag zuletzt (gedruckt, abgelegt, per Mail)', art: 'text', gruppe: 'Vertrag', kartenBreite: 3 },
    { name: 'widerruf_vermerk', titel: 'Widerrufsbelehrung zuletzt (gedruckt, abgelegt, per Mail)', art: 'text', gruppe: 'Vertrag', kartenBreite: 3 },
    { name: 'vertrag_verbraucher', titel: 'Auftraggeber:in ist Verbraucher:in', art: 'ja_nein', gruppe: 'Vertrag', kartenBreite: 3 },
    { name: 'vertrag_vorzeitig', titel: 'Beginn vor Ablauf der Widerrufsfrist gewünscht (Verbraucher:in)', art: 'ja_nein', gruppe: 'Vertrag', kartenBreite: 3 },
    { name: 'vertrag_ort', titel: 'Vertrag geschlossen (bei Verbraucher:innen wichtig für das Widerrufsrecht)', art: 'auswahl', gruppe: 'Vertrag', optionen: opt([['', 'noch offen'], ['buero', 'in unseren Geschäftsräumen'], ['ausserhalb', 'außerhalb unserer Geschäftsräume'], ['fern', 'per Mail / Post (Fernabsatz)']]), kartenBreite: 6 },
    { name: 'vertrag_termine', titel: 'Termine (im Vertrag)', art: 'langtext', gruppe: 'Vertrag', kartenBreite: 3, zeilen: 2 },
    { name: 'vertrag_besonderes', titel: 'Besondere Vereinbarungen (im Vertrag)', art: 'langtext', gruppe: 'Vertrag', kartenBreite: 3, zeilen: 2 },
    { name: 'abrechnung_notiz', titel: 'Notiz zur Abrechnung', art: 'text', gruppe: 'Abrechnung', kartenBreite: 6 },
    { name: 'abgelehnt_datum', titel: 'abgelehnt am', art: 'datum', gruppe: 'Angebot', wenn: { status: ['abgelehnt'] } },
    { name: 'abgelehnt_grund', titel: 'Grund der Absage', art: 'text', gruppe: 'Angebot', wenn: { status: ['abgelehnt'] } },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Versionen eines Angebots (wie bisher, Matthias 03.12.2026: eigene Versionen je Auftrag): „Jetzigen Stand speichern“ hält die
 *  Berechnung fest (z. B. „Angebot 1“), eine Version „gilt“ (die beauftragte), je Version ein PDF, „Laden“ holt sie zurück. */
export const VERSION_FELDER = ['art', 'auftraggeber', 'kosten', 'kosten_info', 'zone', 'satz', 'umbau', 'pauschal', 'satz_h', 'einheit', 'nk_art', 'nk_p', 'lph', 'notiz', 'angebot_bindefrist'] as const;
export const honorarVersion: ObjektModell = {
  name: 'honorar_version', titel: 'Version', titelMehrzahl: 'Versionen', anzeigeFeld: 'name', sortierFeld: 'datum', projektFeld: 'projekt', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt' },   // wie am Auftrag: auch ohne Projekt
    { name: 'auftrag', titel: 'Auftrag', art: 'verweis', ziel: 'honorar_auftrag', pflicht: true },
    { name: 'name', titel: 'Version', art: 'text', pflicht: true, inListe: true },
    { name: 'datum', titel: 'gespeichert', art: 'datum', inListe: true },
    { name: 'gilt', titel: 'gilt', art: 'ja_nein', inListe: true },
    { name: 'netto', titel: 'Honorar netto', art: 'zahl', inListe: true },
    // der Stand der Berechnung (die Felder VERSION_FELDER des Auftrags), für Laden und PDF; der Empfänger fürs PDF als Verweis
    { name: 'stand', titel: 'Stand', art: 'langtext', verborgen: true },
    { name: 'auftraggeber', titel: 'Auftraggeber:in', art: 'verweis', ziel: 'kontakt', verborgen: true },
    // je Projekt (wie bisher umstellbar): eine Version des Projekts ist je Auftrag eine Zeile mit derselben Gruppe – so hat jeder Auftrag sein PDF
    { name: 'gruppe', titel: 'Version des Projekts', art: 'text', verborgen: true },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Versionen je Auftrag oder je Projekt (wie bisher, jederzeit umstellbar): eine Zeile je Projekt hält die Wahl; ohne Zeile je Auftrag.
 *  Die Versionen der anderen Art bleiben beim Umstellen erhalten. */
export const honorarProjekt: ObjektModell = {
  name: 'honorar_projekt', titel: 'Honorar im Projekt', titelMehrzahl: 'Honorar je Projekt', anzeigeFeld: 'versionen', projektFeld: 'projekt', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'versionen', titel: 'Versionen', art: 'auswahl', optionen: [{ wert: 'auftrag', titel: 'je Auftrag' }, { wert: 'projekt', titel: 'je Projekt' }] },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Einstellungen der App (einmal im Büro, wie bisher unter ⚙ → Diese App): Stundensatz des Büros, Rechnungsnummer, Zahlungsziel. */
export const HONORAR_EINSTELLUNG_ID = '00000000-0000-4000-8000-0000000b0a01';
export const honorarEinstellung: ObjektModell = {
  name: 'honorar_einstellung', titel: 'Einstellungen Honorar', titelMehrzahl: 'Einstellungen Honorar', anzeigeFeld: 're_muster', einzeln: HONORAR_EINSTELLUNG_ID, rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'satz', titel: 'Stundensatz des Büros (€, wenn bei der Person keiner steht)', art: 'zahl', gruppe: 'Zeiten' },
    { name: 'satz_inhaber', titel: 'Stundensatz Inhaber:in für zusätzliche Arbeiten (€)', art: 'zahl', gruppe: 'Zeiten' },
    { name: 're_muster', titel: 'Rechnungsnummer ({jahr}, {jahr2}, {lfd:03})', art: 'text', gruppe: 'Rechnungen' },
    { name: 'zahlungsziel', titel: 'Zahlungsziel (Tage)', art: 'zahl', gruppe: 'Rechnungen', kartenBreite: 2 },
    { name: 'haftpflicht', titel: 'Berufshaftpflichtversicherung (für den Vertrag, z. B. Versicherer und Deckungssummen)', art: 'text', gruppe: 'Vertrag' },
    { name: 'vertrag_text', titel: 'Weitere Vereinbarungen im Architektenvertrag (je Zeile eine) – vor der ersten Verwendung prüfen', art: 'langtext', gruppe: 'Vertrag' },
    { name: 'fremd_zuschlag', titel: 'Zuschlag auf Fachplaner-Rechnungen (%, Vorgabe)', art: 'zahl', gruppe: 'Fachplaner', kartenBreite: 2 },
  ],
};

/** Abschlags- und Schlussrechnungen (§ 15 HOAI, wie bisher): Entwurf → gestellt (die Berechnung ist dann eingefroren) → bezahlt,
 *  oder storniert. Betrag = erbrachte Leistung kumuliert − bisherige Rechnungen. Je Auftrag höchstens ein Entwurf. */
export const RE_TEXT = 'Bitte überweisen Sie den Rechnungsbetrag innerhalb von {ziel} Tagen nach Erhalt ohne Abzug auf das unten genannte Konto.';
export const honorarRechnung: ObjektModell = {
  name: 'honorar_rechnung', titel: 'Rechnung', titelMehrzahl: 'Rechnungen', anzeigeFeld: 'titel', ersatzName: ['nr'], sortierFeld: 'datum', projektFeld: 'projekt', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'auftrag', titel: 'Auftrag', art: 'verweis', ziel: 'honorar_auftrag', pflicht: true, inListe: true, breite: 220 },
    { name: 'titel', titel: 'Rechnung', art: 'text', inListe: true, breite: 190 },
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: opt([['abschlag', 'Abschlagsrechnung'], ['schluss', 'Schlussrechnung']]) },
    { name: 'nr', titel: 'Rechnungsnummer', art: 'text', inListe: true, breite: 120 },
    { name: 'datum', titel: 'Rechnungsdatum', art: 'datum', inListe: true, breite: 110 },
    { name: 'status', titel: 'Stand', art: 'auswahl', inListe: true, breite: 100, optionen: opt([['entwurf', 'Entwurf'], ['gestellt', 'gestellt'], ['bezahlt', 'bezahlt'], ['storniert', 'storniert']]) },
    { name: 'empfaenger', titel: 'An', art: 'verweis', ziel: 'kontakt' },
    { name: 'anteil', titel: 'Erbrachter Anteil (% – bei Pauschalhonorar)', art: 'zahl' },
    { name: 'betrag', titel: 'netto', art: 'zahl', inListe: true, breite: 110 },
    { name: 'mwst', titel: 'MwSt.', art: 'zahl' },
    { name: 'brutto', titel: 'brutto', art: 'zahl', inListe: true, breite: 110 },
    { name: 'text', titel: 'Text unter der Rechnung', art: 'langtext' },
    // Zahlungserinnerung (Ablauf Honorar, 07.12.2026): wann erinnert wurde und bis wann zu zahlen ist – steht im Ausdruck „Zahlungserinnerung“
    { name: 'mahnung_am', spalte: true, titel: 'Zahlungserinnerung vom', art: 'datum', kartenBreite: 3, wenn: { status: ['gestellt'] } },
    { name: 'mahnung_frist', titel: 'Zahlung erbeten bis', art: 'datum', kartenBreite: 3, wenn: { status: ['gestellt'] } },
    { name: 'bezahlt_am', titel: 'bezahlt am', art: 'datum', gruppe: 'Zahlung' },
    { name: 'bezahlt', titel: 'bezahlt (€)', art: 'zahl', gruppe: 'Zahlung' },
    { name: 'stand', titel: 'Berechnung', art: 'langtext', verborgen: true, grenze: 200_000 },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Fachplaner & Fremdleistungen je Auftrag (wie bisher): über uns beauftragt (wird weiterberechnet) oder vom Bauherrn direkt (nur Koordination). */
export const honorarFremd: ObjektModell = {
  name: 'honorar_fremd', titel: 'Fachplaner', titelMehrzahl: 'Fachplaner & Fremdleistungen', anzeigeFeld: 'leistung', projektFeld: 'projekt', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'auftrag', titel: 'Auftrag', art: 'verweis', ziel: 'honorar_auftrag', pflicht: true, inListe: true, breite: 200 },
    { name: 'leistung', titel: 'Leistung', art: 'auswahl', alsListe: true, eigeneWerte: true, pflicht: true, inListe: true, breite: 220, optionen: FREMD_LEISTUNGEN.map((t) => ({ wert: t, titel: t })) },
    { name: 'kontakt', titel: 'Firma', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 200 },
    { name: 'beauftragt', titel: 'beauftragt', art: 'auswahl', inListe: true, breite: 140, optionen: opt([['buero', 'über uns'], ['bauherr', 'Bauherr:in direkt']]) },
    { name: 'auftrag_netto', titel: 'Auftrag netto (€)', art: 'zahl', inListe: true, breite: 120 },
    { name: 'vertrag', titel: 'Vertrag', art: 'text' },
    { name: 'weiter', titel: 'Weiterberechnen', art: 'auswahl', wenn: { beauftragt: ['buero'] }, optionen: opt([['zuschlag', 'mit Zuschlag'], ['durch', 'durchgereicht'], ['keine', 'nicht weiterberechnen']]) },
    { name: 'zuschlag_p', titel: 'Zuschlag (%)', art: 'zahl', kartenBreite: 2, wenn: { weiter: ['zuschlag'] } },
    { name: 'notiz', titel: 'Notiz', art: 'langtext' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};
/** Rechnungen der Fachplaner an uns (wie bisher): eingegangen → geprüft → freigegeben → bezahlt (oder abgelehnt); „in Rechnung“: in welcher
 *  unserer Rechnungen weiterberechnet (beim Stellen gesetzt, ein Storno gibt sie wieder frei). */
export const honorarFremdRe: ObjektModell = {
  name: 'honorar_fremd_re', titel: 'Fachplaner-Rechnung', titelMehrzahl: 'Fachplaner-Rechnungen', anzeigeFeld: 'nr', ersatzName: ['datum'], sortierFeld: 'datum', projektFeld: 'projekt', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'fremd', titel: 'Fachplaner', art: 'verweis', ziel: 'honorar_fremd', pflicht: true, inListe: true, breite: 220 },
    { name: 'nr', titel: 'Rechnungsnummer', art: 'text', inListe: true, breite: 130 },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 100 },
    { name: 'netto', titel: 'netto (€)', art: 'zahl', inListe: true, breite: 110 },
    { name: 'status', titel: 'Stand', art: 'auswahl', inListe: true, breite: 120, optionen: opt([['eingang', 'eingegangen'], ['geprueft', 'geprüft'], ['freigegeben', 'freigegeben'], ['bezahlt', 'bezahlt'], ['abgelehnt', 'abgelehnt']]) },
    { name: 'weiter', titel: 'weiterberechnen', art: 'ja_nein', inListe: true, breite: 110 },
    { name: 're', titel: 'in unserer Rechnung', art: 'verweis', ziel: 'honorar_rechnung', inListe: true, breite: 160 },
    { name: 'notiz', titel: 'Notiz', art: 'langtext' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Honorar überschlagen (wie bisher, ohne Projekt): schnell rechnen und ablegen – später in ein Projekt übernehmen (wird ein Auftrag
 *  im Stand Angebot) oder löschen. */
export const honorarUeberschlag: ObjektModell = {
  name: 'honorar_ueberschlag', titel: 'Überschlag', titelMehrzahl: 'Überschläge', anzeigeFeld: 'wofuer', sortierFeld: 'datum', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'wofuer', titel: 'Wofür', art: 'text', pflicht: true, inListe: true, breite: 260, kartenBreite: 6 },
    { name: 'kosten', titel: 'Anrechenbare Kosten (€ netto)', art: 'zahl', inListe: true, breite: 150 },
    { name: 'zone', titel: 'Honorarzone', art: 'auswahl', inListe: true, breite: 90, optionen: ZONEN.map((titel, i) => ({ wert: String(i + 1), titel })) },
    { name: 'satz', titel: 'Honorarsatz (0 Basis … 100 oberer Satz)', art: 'zahl', kartenBreite: 2 },
    { name: 'umbau', titel: 'Umbauzuschlag (%)', art: 'zahl', kartenBreite: 2 },
    { name: 'nk_p', titel: 'Nebenkosten (%)', art: 'zahl', kartenBreite: 2 },
    { name: 'lph', titel: 'Leistungsphasen', art: 'langtext', verborgen: true },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 100 },
    { name: 'akquise', titel: 'Akquise', art: 'verweis', ziel: 'akquise', inListe: true, breite: 200 },   // wie bisher: an eine Akquise gehängt – beim Umwandeln ein Auftrag des Projekts
    { name: 'notiz', titel: 'Notiz', art: 'langtext' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Nebenkosten nach Aufwand (§ 14): Plotaufträge, Fahrten, Sonstiges – je Auftrag. */
export const honorarNk: ObjektModell = {
  name: 'honorar_nk', titel: 'Nebenkosten', titelMehrzahl: 'Nebenkosten', anzeigeFeld: 'text', sortierFeld: 'datum', projektFeld: 'projekt', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'auftrag', titel: 'Auftrag', art: 'verweis', ziel: 'honorar_auftrag', pflicht: true },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 100 },
    { name: 'art', titel: 'Art', art: 'auswahl', inListe: true, breite: 120, optionen: opt([['plot', 'Plotauftrag'], ['fahrt', 'Fahrt'], ['sonst', 'Sonstiges']]) },
    { name: 'text', titel: 'Was', art: 'text', inListe: true, breite: 240 },
    { name: 'betrag', titel: 'Betrag (€ netto)', art: 'zahl', inListe: true, breite: 110 },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Zusätzliche Arbeiten je Auftrag (Wunsch 17.12.2026, Rechnung wie A494 A10): Leistungen außerhalb der Leistungsphasen, z. B. Laborkosten,
 *  Stunden der Inhaber:in oder Mitarbeiter:in – kumuliert in jeder Rechnung ab ihrem Datum, „ohne Berechnung“ nur genannt. Ohne Preis gilt bei
 *  Stunden der Stundensatz aus den Einstellungen. Die pauschalen Nebenkosten gelten auch für sie. */
export const honorarZusatz: ObjektModell = {
  name: 'honorar_zusatz', titel: 'Zusätzliche Arbeit', titelMehrzahl: 'Zusätzliche Arbeiten', anzeigeFeld: 'text', sortierFeld: 'datum', projektFeld: 'projekt', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'auftrag', titel: 'Auftrag', art: 'verweis', ziel: 'honorar_auftrag', pflicht: true, inListe: true, breite: 200 },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 100 },
    { name: 'art', titel: 'Art', art: 'auswahl', inListe: true, breite: 170, optionen: opt([['leistung', 'Leistung / Auslage'], ['inhaber', 'Stunden Inhaber:in'], ['mitarbeiter', 'Stunden Mitarbeiter:in']]) },
    { name: 'text', titel: 'Was', art: 'text', pflicht: true, inListe: true, breite: 280 },
    { name: 'menge', titel: 'Menge', art: 'zahl', inListe: true, breite: 80 },
    { name: 'ep', titel: 'Preis (€ netto; leer bei Stunden: Stundensatz)', art: 'zahl', geld: true, inListe: true, breite: 120 },
    { name: 'ohne', titel: 'ohne Berechnung', art: 'ja_nein', inListe: true, breite: 120 },
  ],
};

export const LPH_TITEL = Object.fromEntries(LPH.map(([k, t]) => [k, t]));

export const honorar: Beipackzettel = {
  id: 'honorar',
  zeichen: 'euro',
  farbe: '#7c3aed',
  name: 'Honorar',
  version: '0.1.0',
  beschreibung: 'Die Aufträge des Büros je Projekt – Anfrage, Angebot, Auftrag, Vertrag und Abrechnung; Honorar nach HOAI, nach Aufwand oder pauschal, mit dem Abgleich der Zeiten.',
  braucht: ['projekte', 'adressen', 'zeiten'],
  handy: 'ansicht',
  objekte: [honorarAuftrag, honorarVersion, honorarProjekt, honorarRechnung, honorarFremd, honorarFremdRe, honorarNk, honorarZusatz, honorarUeberschlag, honorarEinstellung],
  // Rechnung wie bisher: Blatt 1 auf dem Briefbogen, Blatt 2 die Erläuterung (Grundlagen, Leistungsstand je Phase, Nebenkosten, bisherige Rechnungen)
  ausdrucke: [{
    // Architektenvertrag (wie bisher) aus dem Stand des Auftrags – in der Vorschau unterschreiben (auch am Handy mit dem Finger)
    id: 'honorar.vertrag', skizzieren: true, mailMit: [{ ausdruck: 'honorar.widerruf', wenn: { vertrag_verbraucher: ['true'], vertrag_ort: ['', 'ausserhalb', 'fern'] } }],   // wie bisher: Verbraucher:in außerhalb/fern → Belehrung als Anlage
    titel: 'Architektenvertrag', objekt: 'honorar_auftrag', rolle: 'honorar', beimErzeugen: true, vermerk: 'vertrag_ablage', kennwort: 'honorar_einstellung',
    dateiname: 'Architektenvertrag {name} {projekt} {heute}', fuss: '{buero} · {projekt} · Architektenvertrag', kopf: { links: 'Architektenvertrag', rechts: '{projekt.nummer} {projekt.name}' },
    bloecke: [
      { id: 'titel', art: 'titel', text: 'Architektenvertrag', unter: 'Vertrag über Architektenleistungen (§§ 650p ff. BGB, HOAI 2021)' },
      { id: 'parteien', art: 'berechnet', quelle: 'honorar.vertrag_parteien', titel: '' },
      { id: 'vertrag', art: 'berechnet', quelle: 'honorar.vertrag', titel: '' },
      { id: 'unterschrift', art: 'unterschriften', parteien: ['Auftraggeber:in', 'Architekt:in'] },
    ],
  }, {
    // Widerrufsbelehrung (wie bisher, eigene Datei): bei Verbraucher:innen und Vertrag außerhalb der Geschäftsräume oder im Fernabsatz
    // (§§ 312b, 312c, 312g, 355 BGB) – das gesetzliche Muster (Anlage 1 zu Art. 246a § 1 Abs. 2 Satz 2 EGBGB), nur die Platzhalter gefüllt,
    // das Muster-Widerrufsformular (Anlage 2), Empfangsbestätigung und auf Wunsch das Verlangen des vorzeitigen Beginns (§ 357a Abs. 2 BGB)
    id: 'honorar.widerruf', skizzieren: true, titel: 'Widerrufsbelehrung', objekt: 'honorar_auftrag', rolle: 'honorar', vermerk: 'widerruf_vermerk', briefbogen: 'erste',
    dateiname: 'Widerrufsbelehrung {name} {projekt} {heute}', fuss: 'Widerrufsbelehrung · {projekt}',
    bloecke: [
      { id: 'titel', art: 'titel', text: 'Widerrufsbelehrung', unter: 'zum Architektenvertrag {projekt} – {name}' },
      { id: 'belehrung', art: 'berechnet', quelle: 'honorar.widerruf', titel: '' },
      { id: 'umbruch1', art: 'umbruch' },
      { id: 'formular_titel', art: 'titel', text: 'Muster-Widerrufsformular' },
      { id: 'formular', art: 'berechnet', quelle: 'honorar.widerruf_formular', titel: '' },
      { id: 'umbruch2', art: 'umbruch' },
      { id: 'empfang_titel', art: 'titel', text: 'Empfangsbestätigung' },
      { id: 'empfang', art: 'absatz', text: 'Ich/wir habe(n) die Widerrufsbelehrung und das Muster-Widerrufsformular zum Architektenvertrag {projekt} – {name} erhalten.' },
      { id: 'vorzeitig', art: 'berechnet', quelle: 'honorar.vorzeitig', titel: '' },
      { id: 'unterschrift', art: 'unterschriften', parteien: ['Ort, Datum', 'Unterschrift Auftraggeber:in'] },
    ],
  }, {
    id: 'honorar.angebot', skizzieren: true, titel: 'Honorarangebot', objekt: 'honorar_auftrag', rolle: 'honorar', briefbogen: 'erste',
    dateiname: 'Honorarangebot {name} {projekt} {heute}', fuss: '{buero} · {projekt} · Honorarangebot', kopf: { links: 'Honorarangebot {name}', rechts: '{projekt.nummer} {projekt.name}' },
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'an', art: 'berechnet', quelle: 'honorar.angebot_an', titel: '' },
      { id: 'titel', art: 'titel', text: 'Honorarangebot: {name}', unter: '{projekt} · {heute}' },
      { id: 'einleitung', art: 'absatz', text: 'Gern bieten wir Ihnen unsere Leistungen wie folgt an. Die Werte der Honorartafel sind Orientierungswerte der HOAI 2021; das Honorar ist frei vereinbar.' },
      { id: 'honorar', art: 'berechnet', quelle: 'honorar.angebot', titel: '' },
      { id: 'notiz', art: 'text', feld: 'notiz', titel: 'Erläuterungen' },
      { id: 'bindefrist', art: 'berechnet', quelle: 'honorar.bindefrist', titel: '' },
      { id: 'gruss', art: 'absatz', text: 'Mit freundlichen Grüßen' },
      { id: 'ab', art: 'absatz', text: '{buero}' },
    ],
  }, {
    // dasselbe Angebot aus einer gespeicherten Version (wie bisher „PDF“ je Version)
    id: 'honorar.angebot_version', skizzieren: true, titel: 'Honorarangebot (Version)', objekt: 'honorar_version', rolle: 'honorar', briefbogen: 'erste',
    dateiname: 'Honorarangebot {auftrag.name} {name} {projekt} {heute}', fuss: '{buero} · {projekt} · Honorarangebot {name}', kopf: { links: 'Honorarangebot {auftrag.name}', rechts: '{projekt.nummer} {projekt.name}' },
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'an', art: 'berechnet', quelle: 'honorar.angebot_an', titel: '' },
      { id: 'titel', art: 'titel', text: 'Honorarangebot: {auftrag.name}', unter: '{projekt} · {name} · {heute}' },
      { id: 'einleitung', art: 'absatz', text: 'Gern bieten wir Ihnen unsere Leistungen wie folgt an. Die Werte der Honorartafel sind Orientierungswerte der HOAI 2021; das Honorar ist frei vereinbar.' },
      { id: 'honorar', art: 'berechnet', quelle: 'honorar.angebot_version', titel: '' },
      { id: 'bindefrist', art: 'berechnet', quelle: 'honorar.bindefrist_version', titel: '' },
      { id: 'gruss', art: 'absatz', text: 'Mit freundlichen Grüßen' },
      { id: 'ab', art: 'absatz', text: '{buero}' },
    ],
  }, {
    id: 'honorar.rechnung', skizzieren: true, titel: 'Rechnung', objekt: 'honorar_rechnung', rolle: 'honorar', beimErzeugen: true, kennwort: 'honorar_einstellung', briefbogen: 'erste',
    dateiname: '{titel} {nr} {projekt}', fuss: '{buero} · {projekt} · {titel} {nr}', kopf: { links: '{titel} {nr}', rechts: '{projekt.nummer} {projekt.name}' },
    // wie bisher: Blatt 1 die Rechnung, Blatt 2 die Erläuterung – nur die lässt sich weglassen (mit ihrem Seitenumbruch)
    teile: [{ titel: 'Erläuterung (Blatt 2)', bloecke: ['umbruch', 'erlaeuterung_titel', 'erlaeuterung'] }],
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'an', art: 'berechnet', quelle: 'honorar.empfaenger', titel: '' },
      { id: 'titel', art: 'titel', text: '{titel} Nr. {nr}', unter: '{projekt} · Rechnungsdatum {datum}' },
      { id: 'betrag', art: 'berechnet', quelle: 'honorar.betrag', titel: '' },
      { id: 'text', art: 'text', feld: 'text', titel: '' },
      { id: 'steuer', art: 'absatz', text: 'Steuernummer / USt-IdNr.: {buero.steuernummer}' },
      { id: 'umbruch', art: 'umbruch' },
      { id: 'erlaeuterung_titel', art: 'titel', text: 'Erläuterung zur {titel} Nr. {nr}', unter: '{projekt}' },
      { id: 'erlaeuterung', art: 'berechnet', quelle: 'honorar.erlaeuterung', titel: '' },
    ],
  }, {
    // Zahlungserinnerung zu einer gestellten Rechnung – höflich, mit Betrag und neuer Frist; verschickt wird sie wie jeder Ausdruck über das Mail-Fenster
    id: 'honorar.mahnung', skizzieren: true, titel: 'Zahlungserinnerung', objekt: 'honorar_rechnung', rolle: 'honorar', kennwort: 'honorar_einstellung', briefbogen: 'erste',
    dateiname: 'Zahlungserinnerung {nr} {projekt}', fuss: '{buero} · {projekt} · Zahlungserinnerung zu {titel} {nr}',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'an', art: 'berechnet', quelle: 'honorar.empfaenger', titel: '' },
      { id: 'titel', art: 'titel', text: 'Zahlungserinnerung', unter: '{titel} Nr. {nr} vom {datum} · {projekt}' },
      { id: 'anrede', art: 'absatz', text: 'Sehr geehrte Damen und Herren,\n\nzu unserer {titel} Nr. {nr} vom {datum} konnten wir bisher keinen Zahlungseingang feststellen. Sicher ist das nur übersehen worden.' },
      { id: 'betrag', art: 'berechnet', quelle: 'honorar.betrag', titel: '' },
      { id: 'frist', art: 'absatz', text: 'Wir bitten Sie, den offenen Betrag[ bis zum {mahnung_frist}] zu überweisen. Sollte sich Ihre Zahlung mit diesem Schreiben überschnitten haben, betrachten Sie es bitte als gegenstandslos.\n\nMit freundlichen Grüßen' },
    ],
  }],
  ansichten: [
    { id: 'auftraege', titel: 'Aufträge', abschnitt: 'Honorar', zeichen: 'euro', objekt: 'honorar_auftrag', brauchtProjekt: true,
      hilfe: 'Je Projekt die Aufträge des Büros – wie bisher der Auftrag groß in der Mitte, links die Aufträge nach Stufe, rechts das PDF. Im Auftrag: oben die Stufen (Anfrage → Angebot → Auftrag → Vertrag → Abrechnung → Abgeschlossen), darunter die Grundlagen und die Berechnung.\n\nNach HOAI: anrechenbare Kosten, Honorarzone und Honorarsatz (0 = Basishonorarsatz, 100 = oberer Honorarsatz) ergeben das Honorar für 100 % der Leistungen; die Leistungsphasen tragen ihren Anteil nach § 34 Abs. 3 (LPh 1 2 % · 2 7 % · 3 15 % · 4 3 % · 5 25 % · 6 10 % · 7 4 % · 8 32 % · 9 2 %). Nicht beauftragte Phasen fallen weg. Seit 2021 ist die HOAI kein verbindliches Preisrecht mehr – die Werte sind die übliche Orientierung.\n\nJe Phase steht, wie viel erbracht ist (für Abschläge) und was die Zeiterfassung dafür zeigt; übersteigt der Aufwand das Honorar, steht ein Hinweis da.' },
    // Übersicht über alle Projekte (Entscheidung 15.12.2026, Variante B): Anfragen, Angebote, Aufträge nach Stufen – auch ohne Projekt
    { id: 'uebersicht', titel: 'Übersicht', abschnitt: 'Honorar', zeichen: 'liste', objekt: 'honorar_auftrag',
      hilfe: 'Alle Honoraraufträge aller Projekte nach Stufen: Anfragen, Angebote, Aufträge, in Abrechnung, abgeschlossen, abgelehnt – mit Hinweisen (seit wann angefragt, nachfassen, Bindefrist, Vertrag fehlt). Eine Anfrage lässt sich auch ohne Projekt anlegen; das Projekt trägst du am Auftrag ein, sobald es ihn gibt. Ein Klick zeigt den Auftrag rechts, ein Doppelklick öffnet ihn im Projekt.' },
    { id: 'rechnungen', titel: 'Rechnungen', abschnitt: 'Honorar', zeichen: 'rechnung', objekt: 'honorar_rechnung', brauchtProjekt: true,
      hilfe: 'Abschlags- und Schlussrechnungen (§ 15 HOAI). Angelegt werden sie am Auftrag („Abschlag anlegen“, „Schlussrechnung“): der Betrag ist die bis heute erbrachte Leistung kumuliert (Leistungsstand je Phase, mit Umbauzuschlag und Nebenkosten) abzüglich der bisherigen Rechnungen.\n\nDer Entwurf rechnet mit dem Leistungsstand des Auftrags („Neu rechnen“); „Stellen“ vergibt die Rechnungsnummer und hält die Berechnung fest, danach „Bezahlt“ oder „Stornieren“. Blatt 1 ist die Rechnung auf dem Briefbogen, Blatt 2 die Erläuterung.\n\nAuf die Rechnung gehören Steuernummer oder USt-IdNr. des Büros (§ 14 Abs. 4 UStG) – sie stehen im Briefbogen.' },
    { id: 'fachplaner', titel: 'Fachplaner', abschnitt: 'Honorar', zeichen: 'personen', objekt: 'honorar_fremd', brauchtProjekt: true,
      hilfe: 'Fachplaner, die über uns beauftragt sind (Tragwerk, TGA, Brandschutz, Vermessung …): Leistung, Firma, Auftrag netto, Vertrag. Über uns beauftragte werden weiterberechnet – durchgereicht oder mit Zuschlag (Vorgabe unter Einstellungen). Vom Bauherrn direkt beauftragte stehen nur zur Koordination dabei.' },
    { id: 'fremdrechnungen', titel: 'Fachplaner-Rechnungen', abschnitt: 'Honorar', zeichen: 'rechnung', objekt: 'honorar_fremd_re', brauchtProjekt: true,
      hilfe: 'Rechnungen der Fachplaner an uns: eingegangen → geprüft → freigegeben → bezahlt (oder abgelehnt). Freigegebene und bezahlte mit „weiterberechnen“ gehen in unsere nächste Abschlags- bzw. Schlussrechnung; beim Stellen steht dann, in welcher. Übersteigen die Rechnungen den Auftrag, steht ein Hinweis am Fachplaner.' },
    { id: 'nebenkosten', titel: 'Nebenkosten', abschnitt: 'Honorar', zeichen: 'liste', objekt: 'honorar_nk', brauchtProjekt: true, handy: 'voll',   // wie bisher: unterwegs erfassen
      hilfe: 'Nebenkosten nach Aufwand (§ 14 HOAI) je Auftrag: Plotaufträge, Fahrten, Sonstiges. Sie zählen bei Aufträgen mit „Nebenkosten nach Aufwand“.' },
    { id: 'zusatz', titel: 'Zusätzliche Arbeiten', abschnitt: 'Honorar', zeichen: 'liste', objekt: 'honorar_zusatz', brauchtProjekt: true,
      hilfe: 'Arbeiten außerhalb der Leistungsphasen je Auftrag – Leistungen, Auslagen wie Laborkosten, Stunden der Inhaber:in oder Mitarbeiter:in. Sie stehen ab ihrem Datum in jeder Rechnung des Auftrags (kumuliert), „ohne Berechnung“ nur zur Information; die pauschalen Nebenkosten gelten auch für sie.' },
    { id: 'ueberschlag', titel: 'Honorar überschlagen', abschnitt: 'Büro', zeichen: 'kosten', objekt: 'honorar_ueberschlag', handy: 'voll',   // Wunsch 09.12.2026: unterwegs schnell rechnen
      hilfe: 'Schnell ein Honorar überschlagen – ohne Projekt: anrechenbare Kosten, Honorarzone, Honorarsatz, Umbau und Nebenkosten, Leistungsphasen wie bei einem Auftrag. Abgelegt bleibt der Überschlag hier, bis er in ein Projekt übernommen (dann ein Auftrag im Stand „Angebot“) oder gelöscht wird.' },
    // die Einstellungen stehen unter Verwaltung → Apps (Entscheidung 05.12.2026, wie bisher) – ⚙ in der App führt dorthin
  ],
};
