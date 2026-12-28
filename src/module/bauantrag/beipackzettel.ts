// Modul Bauantrag (wie im bisherigen Bauportal): holt, was das Bauportal zum Projekt schon weiß (Projektdaten, Adressen, Büro,
// Gebäudemodell), zeigt es Schritt für Schritt mit Herkunft und sammelt die Bauvorlagen. Mehrere Anträge eines Projekts sind Versionen
// (Hauptantrag, Änderung, Ergänzung …). Am Antrag steht nur, was nur ihn betrifft – alles andere bleibt, wo es hingehört: Wer im Antrag
// die Anschrift der Bauherrschaft ändert, ändert sie in den Adressen (wie bisher „zurück in die Quelle“). Die Felder je Schritt: antrag.ts.
// Stufe 2: amtliche Vordrucke je Land ausfüllen · Stufe 3: Antragspaket als PDF und Einreichen.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { OHNE_GAST, PROJEKTARBEIT_BUERO } from '../../kern/rechte';
import { BUNDESLAENDER } from '../verwaltung/beipackzettel';
import { ANRECHNUNG } from './berechnungen';
import { BAUVORLAGEN } from './antrag';

const rechte = PROJEKTARBEIT_BUERO;
const basis = [
  { name: 'projekt', titel: 'Projekt', art: 'verweis' as const, ziel: 'projekt', pflicht: true },
  { name: 'version', titel: 'Antrag', art: 'verweis' as const, ziel: 'version', pflicht: true },
];
export const VERFAHREN = [{ wert: 'baugenehmigung', titel: 'Antrag auf Baugenehmigung' }, { wert: 'vorbescheid', titel: 'Antrag auf Vorbescheid' }, { wert: 'freistellung', titel: 'Genehmigungsfreistellung – Bauvorlagen' }];
export const ARTEN = ['Errichtung', 'Änderung', 'Nutzungsänderung', 'Erweiterung', 'Abbruch'];

/** Was nur diesen Antrag betrifft – je Antrag (Version) ein Eintrag. */
export const bauantrag: ObjektModell = {
  name: 'bauantrag', titel: 'Bauantrag', titelMehrzahl: 'Bauanträge', anzeigeFeld: 'verfahren', projektFeld: 'projekt', versionsBereich: 'bauantrag', rechte,
  felder: [
    ...basis,
    { name: 'verfahren', titel: 'Verfahren', art: 'auswahl', alsListe: true, optionen: VERFAHREN, gruppe: 'Verfahren' },
    { name: 'verfahrensart', titel: 'Verfahrensart', art: 'auswahl', alsListe: true, gruppe: 'Verfahren',
      optionen: [{ wert: '', titel: '–' }, { wert: 'vereinfacht', titel: 'vereinfachtes Genehmigungsverfahren' }, { wert: 'sonderbau', titel: 'Genehmigungsverfahren für Sonderbauten' }] },
    { name: 'bundesland', titel: 'Bundesland (leer: wie das Büro)', art: 'auswahl', alsListe: true, gruppe: 'Verfahren', optionen: [{ wert: '', titel: '–' }, ...BUNDESLAENDER.map((b) => ({ wert: b, titel: b }))] },
    // Stand, Aktenzeichen und Datum gehören zum eingereichten Antrag: eine neue Version daraus (Nachtrag, 11.12.2026) beginnt wieder als Entwurf
    { name: 'stand', titel: 'Stand', art: 'auswahl', gruppe: 'Stand', nichtKopieren: true, optionen: [{ wert: 'entwurf', titel: 'Entwurf' }, { wert: 'eingereicht', titel: 'eingereicht' },
      { wert: 'genehmigt', titel: 'genehmigt' }, { wert: 'abgelehnt', titel: 'abgelehnt' }, { wert: 'zurueckgenommen', titel: 'zurückgenommen' }] },
    { name: 'bezug', titel: 'Art des Antrags', art: 'auswahl', gruppe: 'Stand', optionen: [{ wert: 'neu', titel: 'eigenständig' },
      { wert: 'aenderung', titel: 'Änderung (Tektur)' }, { wert: 'ergaenzung', titel: 'Ergänzung (Unterlagen nachreichen)' }] },
    { name: 'ursprung', titel: 'zum Antrag', art: 'verweis', ziel: 'version', gruppe: 'Stand', wenn: { bezug: ['aenderung', 'ergaenzung'] } },
    { name: 'aenderung', titel: 'Was ändert sich?', art: 'langtext', gruppe: 'Stand', wenn: { bezug: ['aenderung'] } },
    { name: 'aktenzeichen', titel: 'Aktenzeichen der Behörde', art: 'text', kartenBreite: 3, gruppe: 'Stand', nichtKopieren: true },
    { name: 'eingereicht_am', titel: 'eingereicht am', art: 'datum', kartenBreite: 3, gruppe: 'Stand', nichtKopieren: true },
    { name: 'ev_wahl', titel: 'Entwurfsverfasser:in', art: 'auswahl', gruppe: 'Entwurfsverfasser:in', optionen: [{ wert: 'persoenlich', titel: 'persönlich' }, { wert: 'buero', titel: 'das Büro' }] },
    { name: 'entwurf', titel: 'Bauvorlageberechtigt (Person)', art: 'verweis', ziel: 'benutzer', gruppe: 'Entwurfsverfasser:in' },
    { name: 'bezeichnung', titel: 'Genaue Bezeichnung des Vorhabens', art: 'langtext', gruppe: 'Vorhaben' },
    { name: 'art', titel: 'Art des Vorhabens', art: 'auswahl', alsListe: true, gruppe: 'Vorhaben', optionen: [{ wert: '', titel: '–' }, ...ARTEN.map((a) => ({ wert: a, titel: a }))] },
    { name: 'rohbau', titel: 'Rohbaukosten in €', art: 'zahl', kartenBreite: 3, gruppe: 'Kosten' },
    { name: 'herstellung', titel: 'Herstellungskosten in €', art: 'zahl', kartenBreite: 3, gruppe: 'Kosten' },
    { name: 'vordrucke', titel: 'Vordrucke (leer: wie vorgeschlagen)', art: 'text', verborgen: true },   // Kennungen der gewählten Vordrucke, mit Komma
    // Antragspaket (wie bisher, 30.11.2026): die Zahl zählt alle Exemplare – mit Anschreiben an die Bauherrschaft geht eines davon an sie
    { name: 'ausfertigungen', titel: 'Ausfertigungen insgesamt', art: 'zahl', verborgen: true },
    { name: 'ohne_bh_anschreiben', titel: 'Kein Anschreiben an die Bauherrschaft', art: 'ja_nein', verborgen: true },
    // Antragspaket (wie bisher): Reihenfolge der Stücke mit Trennblättern, was nicht hinein soll, eigene Titel der Trennblätter (module/bauantrag/paket.ts)
    { name: 'paket_reihe', titel: 'Reihenfolge im Antragspaket', art: 'langtext', verborgen: true },   // JSON [Schlüssel]
    { name: 'paket_aus', titel: 'Nicht im Antragspaket', art: 'langtext', verborgen: true },   // JSON [Schlüssel]
    { name: 'trennblaetter', titel: 'Titel der Trennblätter', art: 'langtext', verborgen: true },   // JSON [5 Titel, „“ = Standard]
    { name: 'ohne_deckblatt', titel: 'Ohne Deckblatt mit Inhaltsverzeichnis', art: 'ja_nein', verborgen: true },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Stand einer Bauvorlage (wie bisher): liegt vor · fehlt · wird nachgereicht · entfällt. Ohne Eintrag: liegt vor, wenn eine Datei passt. */
export const BV_STAENDE = [{ wert: 'da', titel: 'liegt vor' }, { wert: 'offen', titel: 'fehlt' }, { wert: 'nachgereicht', titel: 'wird nachgereicht' }, { wert: 'entfaellt', titel: 'entfällt' }];
export const bauvorlage: ObjektModell = {
  name: 'bauvorlage', titel: 'Bauvorlage', titelMehrzahl: 'Bauvorlagen', anzeigeFeld: 'schluessel', projektFeld: 'projekt', versionsBereich: 'bauantrag', rechte,
  felder: [
    ...basis,
    { name: 'schluessel', titel: 'Bauvorlage', art: 'auswahl', alsListe: true, pflicht: true, optionen: BAUVORLAGEN.map((b) => ({ wert: b.schluessel, titel: b.titel })), gruppe: 'Bauvorlage' },
    { name: 'stand', titel: 'Stand', art: 'auswahl', optionen: BV_STAENDE, gruppe: 'Bauvorlage' },
    { name: 'dateien', titel: 'Dateien (von Hand zugeordnet, Pfade im Projektordner)', art: 'langtext', verborgen: true },
    { name: 'ohne', titel: 'Dateien, die nicht dazugehören (im Projektordner erkannt, von Hand herausgenommen)', art: 'langtext', verborgen: true },   // 11.12.2026
    { name: 'liefert', titel: 'Liefert', art: 'verweis', ziel: 'kontakt', gruppe: 'Wird nachgereicht', wenn: { stand: ['nachgereicht'] } },
    { name: 'bis', titel: 'Bis (festes Datum)', art: 'datum', kartenBreite: 3, gruppe: 'Wird nachgereicht', wenn: { stand: ['nachgereicht'] } },
    { name: 'vorgang', titel: 'oder vor Beginn von (Bauzeitenplan)', art: 'text', verborgen: true },   // Kennung der Leistung im gültigen Bauzeitenplan
    { name: 'vorlauf', titel: 'Tage vorher', art: 'zahl', kartenBreite: 2, gruppe: 'Wird nachgereicht', wenn: { stand: ['nachgereicht'] } },
    { name: 'notiz', titel: 'Notiz', art: 'text', gruppe: 'Bauvorlage' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Amtlicher Vordruck des Büros (je Land, wie bisher): das PDF liegt im Datenordner des Bauportals (Name = Prüfsumme), am Eintrag
 *  stehen Anlage-Nummer, Titel, Fassung und die Formularfelder (vom Dateidienst gelesen) – ausgefüllt wird beim Ansehen und Drucken. */
export const vordruck: ObjektModell = {
  name: 'vordruck', titel: 'Vordruck', titelMehrzahl: 'Vordrucke', anzeigeFeld: 'titel', sortierFeld: 'nr',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'land', titel: 'Bundesland', art: 'auswahl', alsListe: true, inListe: true, breite: 180, optionen: BUNDESLAENDER.map((b) => ({ wert: b, titel: b })), gruppe: 'Vordruck' },
    { name: 'nr', titel: 'Anlage (z. B. I/2)', art: 'text', inListe: true, breite: 90, kartenBreite: 2, gruppe: 'Vordruck' },
    { name: 'titel', titel: 'Titel', art: 'text', pflicht: true, inListe: true, breite: 320, gruppe: 'Vordruck' },
    { name: 'fassung', titel: 'Fassung vom', art: 'datum', inListe: true, breite: 110, kartenBreite: 3, gruppe: 'Vordruck' },
    { name: 'datei', titel: 'Datei (Prüfsumme)', art: 'text', verborgen: true },
    { name: 'dateiname', titel: 'Dateiname', art: 'text', spalte: true, breite: 220, gruppe: 'Vordruck' },
    { name: 'felder', titel: 'Formularfelder', art: 'langtext', verborgen: true, grenze: 2_000_000 },   // ein großer Vordruck hat leicht über 20 000 Zeichen
    { name: 'seiten', titel: 'Seitengrößen (pt)', art: 'text', verborgen: true, grenze: 200_000 },
    { name: 'platzierungen', titel: 'Platzierte Werte', art: 'langtext', verborgen: true, grenze: 2_000_000 },   // für Vordrucke ohne Formularfelder (formular.ts Platzierung)
    { name: 'entfallen', titel: 'nicht mehr verwenden', art: 'ja_nein', spalte: true, breite: 90, gruppe: 'Vordruck' },
    // aus dem Netz (wie bisher NRW täglich von der AKNW-Seite): Adresse, Stand des Abgleichs – „neu“/„geändert“ steht in „Alles offen“, bis jemand „gesehen“ drückt
    { name: 'url', titel: 'Quelle (Adresse)', art: 'text', spalte: true, breite: 240, gruppe: 'Herkunft' },
    { name: 'schluessel', titel: 'Kennung in der Quelle', art: 'text', verborgen: true },
    { name: 'abgleich', titel: 'Stand', art: 'auswahl', spalte: true, breite: 110, gruppe: 'Herkunft', optionen: [{ wert: 'aktuell', titel: 'aktuell' },
      { wert: 'neu', titel: 'neu' }, { wert: 'geaendert', titel: 'neue Fassung' }, { wert: 'entfallen', titel: 'nicht mehr veröffentlicht' }] },
  ],
};
/** Einstellungen der App Bauantrag (wie bisher ⚙ in der App) – gelten fürs ganze Büro. */
export const BAUANTRAG_EINSTELLUNG_ID = '00000000-0000-4000-8000-0000000ba0e1';
export const bauantragEinstellung: ObjektModell = {
  name: 'bauantrag_einstellung', titel: 'Einstellungen Bauantrag', titelMehrzahl: 'Einstellungen Bauantrag', anzeigeFeld: 'vordrucke_quelle', einzeln: BAUANTRAG_EINSTELLUNG_ID,
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung'], loeschen: [] },
  felder: [
    // je Bundesland die Seite mit den Vordrucken (JSON { Land: Adresse }) – eingetragen in der Tabelle der Einstellungsseite (ui/vordruckquellen.tsx)
    { name: 'vordrucke_quellen', titel: 'Vordrucke aus dem Netz je Bundesland', art: 'langtext', verborgen: true },
    { name: 'vordrucke_quelle', titel: 'Seite der Vordrucke NRW (früher; jetzt in der Tabelle je Bundesland)', art: 'text', verborgen: true },
  ],
};
/** Angabe eines Vordrucks, die nicht aus dem Antrag kommt (wie bisher): einmal eingetragen, gilt sie in jedem Vordruck mit derselben
 *  Beschriftung – auch im nächsten Antrag des Projekts. */
export const vordruckAngabe: ObjektModell = {
  name: 'vordruck_angabe', titel: 'Angabe im Vordruck', titelMehrzahl: 'Angaben der Vordrucke', anzeigeFeld: 'schluessel', projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'schluessel', titel: 'Angabe', art: 'text', pflicht: true, inListe: true, breite: 300 },
    { name: 'wert', titel: 'Wert', art: 'text', inListe: true, breite: 300 },
  ],
};

/** Einreichung eines Antrags (wie bisher, besprochen am 13.11.2026): Weg, Datum, Aktenzeichen, Notiz – jede steht im Verlauf des Antrags. */
export const WEGE = [{ wert: 'papier', titel: 'auf Papier (Post oder persönlich)' }, { wert: 'bauportal', titel: 'über das Bauportal des Landes' }, { wert: 'email', titel: 'per E-Mail' }];
export const einreichung: ObjektModell = {
  name: 'einreichung', titel: 'Einreichung', titelMehrzahl: 'Einreichungen', anzeigeFeld: 'datum', sortierFeld: 'datum', projektFeld: 'projekt', versionsBereich: 'bauantrag', nichtInKopie: true, rechte,
  felder: [
    ...basis,
    { name: 'weg', titel: 'Eingereicht', art: 'auswahl', optionen: WEGE, gruppe: 'Einreichung' },
    { name: 'datum', titel: 'am', art: 'datum', pflicht: true, kartenBreite: 3, gruppe: 'Einreichung' },
    { name: 'aktenzeichen', titel: 'Aktenzeichen (falls schon bekannt)', art: 'text', kartenBreite: 3, gruppe: 'Einreichung' },
    { name: 'notiz', titel: 'Notiz', art: 'text', gruppe: 'Einreichung' },
    { name: 'von', titel: 'Von', art: 'verweis', ziel: 'benutzer', verborgen: true },
    { name: 'stand_json', titel: 'Festgehaltener Stand', art: 'langtext', verborgen: true },   // die Angaben beim Einreichen (gelten, solange eingereicht)
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Was nach der Einreichung von der Behörde kommt (08.12.2026): Nachforderungen (mit Frist) und Auflagen der Genehmigung (Nebenbestimmungen) –
 *  je Punkt Frist und „erledigt“; offene stehen wie die Bauvorlagen „wird nachgereicht“ in „Alles offen“. */
export const PUNKT_ARTEN = [{ wert: 'nachforderung', titel: 'Nachforderung' }, { wert: 'auflage', titel: 'Auflage' }];
export const antragspunkt: ObjektModell = {
  name: 'antragspunkt', titel: 'Nachforderung / Auflage', titelMehrzahl: 'Nachforderungen & Auflagen', anzeigeFeld: 'text', sortierFeld: 'frist', projektFeld: 'projekt', versionsBereich: 'bauantrag', rechte,
  felder: [
    ...basis,
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: PUNKT_ARTEN, pflicht: true, kartenBreite: 2, gruppe: 'Punkt' },
    { name: 'text', titel: 'Was verlangt die Behörde?', art: 'text', pflicht: true, gruppe: 'Punkt' },
    { name: 'datum', titel: 'Schreiben vom', art: 'datum', kartenBreite: 2, gruppe: 'Punkt' },
    { name: 'frist', titel: 'Frist', art: 'datum', kartenBreite: 2, gruppe: 'Punkt' },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein', kartenBreite: 2, gruppe: 'Punkt' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Punkt' },
  ],
};

export const bauantragModul: Beipackzettel = {
  id: 'bauantrag',
  zeichen: 'bauantrag',
  farbe: '#7c3aed',
  name: 'Bauantrag',
  version: '0.1.0',
  beschreibung: 'Bauantrag Schritt für Schritt aus dem, was das Bauportal schon weiß – mit Bauvorlagen und was noch fehlt.',
  braucht: ['projekte', 'adressen', 'verwaltung'],
  handy: 'lesen',   // wie bisher: am Handy nur ansehen
  objekte: [bauantrag, bauvorlage, vordruck, vordruckAngabe, einreichung, antragspunkt, bauantragEinstellung],
  versionen: [{ bereich: 'bauantrag', titel: 'Bauantrag', wege: ['kopie', 'leer', 'projekt'] }],
  // Datei zu einer Bauvorlage (wie bisher „📎 ablegen / hochladen“): ins Projektordner zur Baugenehmigung, an der Bauvorlage nur der Verweis
  dokumentarten: [{ art: 'bauvorlage', titel: 'Bauvorlage', rolle: 'baugenehmigung', merkmale: [] },   // nur über die Zeile der Bauvorlage
    { art: 'bauantrag_unterlage', titel: 'Eigene Unterlage zum Bauantrag', rolle: 'baugenehmigung', merkmale: [] }],   // nur über „Eigene Unterlagen“ (Schritt 1)
  // Bauvorlageberechtigung (wie bisher Mein Konto bzw. das Büro; an der Karte in der Verwaltung nicht – 07.12.2026) und Netto-Raumfläche am Projekt
  ergaenzt: [
    { objekt: 'benutzer', felder: [
      { name: 'bauvorlage', titel: 'bauvorlageberechtigt', art: 'ja_nein', gruppe: 'Bauvorlage', verborgen: true },
      { name: 'beruf', titel: 'Berufsbezeichnung', art: 'text', gruppe: 'Bauvorlage', verborgen: true },
      { name: 'kammer', titel: 'Kammer', art: 'text', gruppe: 'Bauvorlage', verborgen: true },
      { name: 'kammernr', titel: 'Mitgliedsnummer', art: 'text', gruppe: 'Bauvorlage', verborgen: true }] },
    { objekt: 'buero', felder: [{ name: 'bauvorlage_von', titel: 'Bauvorlageberechtigte:r des Büros', art: 'verweis', ziel: 'benutzer', gruppe: 'Bauantrag' }] },
    { objekt: 'projekt', felder: [{ name: 'nrf', titel: 'Netto-Raumfläche NRF in m²', art: 'zahl', kartenBreite: 2, gruppe: 'Bauantrag' },
      // Berechnungen zum Antrag (21.12.2026): Stellplätze und Regenrückhaltung am Grundstück
      { name: 'versiegelt', titel: 'Zufahrten, Stellplätze, Wege in m² (versiegelt, ohne Gebäude)', art: 'zahl', kartenBreite: 3, gruppe: 'Grundstück' },
      { name: 'stellplatz_je_we', titel: 'Stellplätze je Wohnung (örtliche Satzung; leer: 1)', art: 'zahl', kartenBreite: 3, gruppe: 'Grundstück' },
      { name: 'stellplaetze', titel: 'Nachgewiesene Stellplätze', art: 'zahl', kartenBreite: 3, gruppe: 'Grundstück' },
      { name: 'regen_volumen', titel: 'Regenrückhaltung der Anlage in l', art: 'zahl', kartenBreite: 3, gruppe: 'Grundstück' },
      { name: 'regen_abfluss', titel: 'Gedrosselter Abfluss in l/s', art: 'zahl', kartenBreite: 3, gruppe: 'Grundstück' }] },
    // Gebäudemodell: was die Berechnungen zum Antrag zusätzlich brauchen (Vollgeschoss nach § 2 Abs. 6 BauO NRW, Anrechnung nach WoFlV)
    { objekt: 'gebaeude', felder: [{ name: 'grundflaeche', titel: 'Überbaute Grundfläche in m²', art: 'zahl', gruppe: 'Größe' }] },
    { objekt: 'geschoss', felder: [{ name: 'flaeche_230', titel: 'Fläche mit lichter Höhe ≥ 2,30 m in m² (leer: ganze Fläche)', art: 'zahl', gruppe: 'Geschoss' }] },
    { objekt: 'raum', felder: [
      { name: 'woflv', titel: 'Anrechnung nach WoFlV', art: 'auswahl', gruppe: 'Maße', spalte: true, breite: 150, optionen: ANRECHNUNG.map((a) => ({ wert: a.wert, titel: a.titel })) },
      { name: 'flaeche_schraege', titel: 'davon unter Dachschräge 1–2 m (zur Hälfte) in m²', art: 'zahl', gruppe: 'Maße' },
      { name: 'flaeche_niedrig', titel: 'davon unter 1 m lichter Höhe (zählt nicht) in m²', art: 'zahl', gruppe: 'Maße' }] },
  ],
  ausdrucke: [{
    // Anschreiben mit Anlagenliste – erste Seiten des Antragspakets (Stufe 3)
    id: 'bauantrag.anschreiben', skizzieren: true, titel: 'Anschreiben', objekt: 'bauantrag', rolle: 'baugenehmigung',
    dateiname: 'Bauantrag {projekt} {heute}', fuss: '{buero} · {projekt}',
    anschrift: { block: 'an' },   // Fensterbrief: die Behörde steht im Anschriftfeld (18.12.2026)
    teile: [{ titel: 'Anlagen', bloecke: ['anlagen'] }],   // die Liste der Anlagen lässt sich weglassen (der Brief selbst nicht)
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'an', art: 'berechnet', quelle: 'bauantrag.empfaenger', titel: '' },
      { id: 'brief', art: 'berechnet', quelle: 'bauantrag.brief', titel: '' },
      // wie bisher: Gruß, Platz für die Unterschrift, Büro – danach die Anlagen (18.12.2026 übernommen)
      { id: 'gruss', art: 'absatz', mitNaechstem: true, text: 'Mit freundlichen Grüßen' },
      { id: 'ab', art: 'absatz', text: '\n\n{buero}' },
      { id: 'anlagen', art: 'berechnet', quelle: 'bauantrag.anlagen', titel: '' },
    ],
  }, {
    // Anschreiben an die Bauherrschaft (wie bisher): begleitet ihre Ausfertigung – einmal vorne im Paket
    id: 'bauantrag.anschreiben_bh', skizzieren: true, titel: 'Anschreiben an die Bauherrschaft', objekt: 'bauantrag', rolle: 'baugenehmigung',
    dateiname: 'Bauantrag {projekt} Bauherrschaft {heute}', fuss: '{buero} · {projekt}', anschrift: { block: 'an' },
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'an', art: 'berechnet', quelle: 'bauantrag.empfaenger_bh', titel: '' },
      { id: 'brief', art: 'berechnet', quelle: 'bauantrag.brief_bh', titel: '' },
      { id: 'gruss', art: 'absatz', mitNaechstem: true, text: 'Mit freundlichen Grüßen' },
      { id: 'ab', art: 'absatz', text: '\n\n{buero}' },
      { id: 'anlage', art: 'absatz', text: 'Anlage\nAntragsunterlagen in einer Ausfertigung' },   // wie bisher
    ],
  }, {
    // Berechnungen zum Antrag (21.12.2026): BRI, Wohnflächen, GRZ/GFZ/Vollgeschosse, Stellplätze, Regenrückhaltung – jede lässt sich weglassen
    id: 'bauantrag.berechnungen', titel: 'Berechnungen zum Bauantrag', objekt: 'bauantrag', rolle: 'baugenehmigung',
    dateiname: 'Berechnungen {projekt} {heute}', fuss: '{buero} · {projekt} · Berechnungen zum Bauantrag',
    teile: [{ titel: 'Brutto-Rauminhalt', bloecke: ['bri'] }, { titel: 'Wohn- und Zubehörflächen', bloecke: ['wohnflaeche'] }, { titel: 'GRZ, GFZ, Vollgeschosse', bloecke: ['nutzung'] },
      { titel: 'Stellplatznachweis', bloecke: ['stellplaetze'] }, { titel: 'Regenrückhaltung', bloecke: ['regen'] }],
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'absatz', text: 'Berechnungen zum Bauantrag\n{projekt}' },
      { id: 'bri', art: 'berechnet', quelle: 'bauantrag.bri', titel: '' },
      { id: 'wohnflaeche', art: 'berechnet', quelle: 'bauantrag.wohnflaeche', titel: '' },
      { id: 'nutzung', art: 'berechnet', quelle: 'bauantrag.nutzung', titel: '' },
      { id: 'stellplaetze', art: 'berechnet', quelle: 'bauantrag.stellplaetze', titel: '' },
      { id: 'regen', art: 'berechnet', quelle: 'bauantrag.regen', titel: '' },
      { id: 'unterschrift', art: 'absatz', text: '\n\nAufgestellt: {heute}\n\n\n{buero}' },
    ],
  }],
  ansichten: [
    { id: 'verfahren', titel: 'Verfahren & Formulare', abschnitt: '1 · Formulare wählen', zeichen: 'bauantrag', objekt: 'bauantrag', brauchtProjekt: true,
      hilfe: 'Mehrere Anträge eines Projekts sind Versionen (links oben): Hauptantrag, Änderung, Ergänzung. Oben führt die Abfolge durch die Schritte; rot mit Zahl heißt: dort fehlen noch Pflichtangaben.' },
    { id: 'beteiligte', titel: 'Beteiligte', abschnitt: '2 · Ausfüllen', zeichen: 'adressen', objekt: 'bauantrag', brauchtProjekt: true,
      hilfe: 'Bauherrschaft, Entwurfsverfasser:in und Fachplaner:innen. Die Werte stehen dort, wo sie hingehören – eine Änderung hier ändert sie in den Adressen, den Projektdaten, am Büro oder an deinem Konto.' },
    { id: 'grundstueck', titel: 'Grundstück', abschnitt: '2 · Ausfüllen', zeichen: 'projekte', objekt: 'bauantrag', brauchtProjekt: true,
      hilfe: 'Lage und Planungsrecht – aus den Projektdaten (Grundstück auch „Aus dem Kataster holen“ in den Projektdaten).' },
    { id: 'vorhaben', titel: 'Vorhaben & Kenndaten', abschnitt: '2 · Ausfüllen', zeichen: 'gebaeude', objekt: 'bauantrag', brauchtProjekt: true,
      hilfe: 'Bezeichnung, Art und Kennzahlen des Vorhabens. Leere Felder zeigen, was das Gebäudemodell oder die Projektdaten dazu wissen – das gilt, bis du etwas Eigenes einträgst.' },
    { id: 'berechnungen', titel: 'Berechnungen', abschnitt: '2 · Ausfüllen', zeichen: 'kosten', objekt: 'bauantrag', brauchtProjekt: true,
      hilfe: 'Brutto-Rauminhalt, Wohn- und Zubehörflächen, GRZ/GFZ mit Vollgeschossen, Stellplätze und Regenrückhaltung – gerechnet aus Gebäudemodell und Projektdaten, zum Drucken als Bauvorlage. Was fehlt, steht als Hinweis dabei.' },
    { id: 'vordrucke', titel: 'Angaben der Vordrucke', abschnitt: '2 · Ausfüllen', zeichen: 'pdf', objekt: 'bauantrag', brauchtProjekt: true,
      hilfe: 'Die amtlichen Vordrucke des Landes, ausgefüllt aus dem Antrag. Vorgeschlagen ist, was zum Verfahren passt (NRW: Anlage I/1, I/2 oder I/3). Was kein Antragsfeld ist, steht darunter als „Angabe“ – einmal eingetragen, gilt sie in jedem Vordruck mit derselben Beschriftung, auch im nächsten Antrag. Neue Vordrucke lädt das Büro hier hoch.' },
    { id: 'statistik', titel: 'Statistikbogen', abschnitt: '2 · Ausfüllen', zeichen: 'tabelle', objekt: 'bauantrag', brauchtProjekt: true,
      hilfe: 'Der Erhebungsbogen zur Baugenehmigung, Frage für Frage: was gemeint ist, was das Bauportal schon weiß (Gebäudemodell, Kostenermittlung) und – wenn eine KI eingerichtet ist – ein Vorschlag mit Begründung. Am Ende die Übersicht zum Abschreiben in das Online-Formular der Statistischen Ämter (oder „Platzieren …“ auf dem leeren Bogen).' },
    { id: 'bauvorlagen', titel: 'Bauvorlagen & Dokumente', abschnitt: '3 · Dokumente', zeichen: 'dateien', objekt: 'bauantrag', brauchtProjekt: true,
      hilfe: 'Welche Unterlagen das Verfahren verlangt. Dateien im Projektordner werden am Namen erkannt. Je Vorlage: liegt vor · fehlt · wird nachgereicht · entfällt. Bei „wird nachgereicht“: wer liefert und bis wann – als Datum oder so viele Tage vor einer Leistung des Bauzeitenplans (die Frist wandert mit). Fristen stehen in „Alles offen“.' },
    { id: 'pruefen', titel: 'Prüfen & Ausdruck', abschnitt: '4 · Ausdruck', zeichen: 'pruefung', objekt: 'bauantrag', brauchtProjekt: true,
      hilfe: 'Was vor dem Einreichen noch fehlt – mit Sprung an die Stelle. Darunter das Antragspaket als ein PDF (Anschreiben mit Anlagenliste, Vordrucke, Bauvorlagen) und das Einreichen mit Weg, Datum und Aktenzeichen – jede Einreichung steht im Verlauf.' },
    { id: 'alle_vordrucke', titel: 'Alle Vordrucke', abschnitt: 'Vorlagen', zeichen: 'kataloge', objekt: 'vordruck', baum: ['land'],
      hilfe: 'Die amtlichen Vordrucke des Büros je Bundesland. Hochladen in „Vordrucke“ eines Antrags; hier Anlage-Nummer, Titel und Fassung pflegen oder einen Vordruck ausmustern.' },
  ],
};
