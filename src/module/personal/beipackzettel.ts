// Personal (wie bisher): Mitarbeiter:innen und Personalakte – Daten je Person, die nicht schon im Benutzerkonto oder im Arbeitszeitmodell
// stehen (Arbeitszeit und Urlaub: dieselben Felder wie in „Zeiten“, nichts doppelt). Steuer-ID, Sozialversicherungsnummer und IBAN
// liegen verschlüsselt außerhalb der Einträge (server/personal.ts) und erscheinen verdeckt – Aufdecken steht im Protokoll (Entscheidung
// 03.12.2026: wie bisher). Fristen je Person (Ersthelfer:in, Unterweisung …) erinnern vorab in „Alles offen“. Sehen: ab Werk die Büroleitung.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import type { Ausdruck } from '../../kern/druck';
import { NUR_BUEROLEITUNG } from '../../kern/rechte';

/** Einstellungen der App (wie bisher Verwaltung → Einstellungen → Personal): woraus der Kostensatz je Stunde aus dem Gehalt rechnet
 *  (module/personal/kostensatz.ts) – leere Felder gelten wie ab Werk (21 %, 5 %, 10 Tage). */
export const PERSONAL_EINSTELLUNG_ID = '00000000-0000-4000-8000-0000000a5e11';
export const personalEinstellung: ObjektModell = {
  name: 'personal_einstellung', titel: 'Einstellungen Personal', titelMehrzahl: 'Einstellungen Personal', anzeigeFeld: 'ag_pct', einzeln: PERSONAL_EINSTELLUNG_ID, rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'gehalt_feld', titel: 'Gehalt als Feld in den Daten (sehen nur, wer Personal pflegt) – sonst nur als Dokument in der Akte', art: 'ja_nein', gruppe: 'Gehalt' },
    { name: 'ag_pct', titel: 'Arbeitgeberanteil (Sozialversicherung, Umlagen …) in % (leer: 21)', art: 'zahl', gruppe: 'Kostensatz aus dem Gehalt' },
    { name: 'ausfall_pct', titel: 'Ausfall (Krankheit, Fortbildung, Büroarbeit ohne Projekt) in % (leer: 5)', art: 'zahl', gruppe: 'Kostensatz aus dem Gehalt' },
    { name: 'feiertage', titel: 'Feiertage im Jahr (leer: 10)', art: 'zahl', gruppe: 'Kostensatz aus dem Gehalt' },
    { name: 'frist_jahre', titel: 'Personalakte aufbewahren: Jahre nach dem Austritt (1–30, leer: 3)', art: 'zahl', gruppe: 'Personalakte' },
  ],
};

export const VERTRAGSARTEN = ['unbefristet', 'befristet', 'Minijob', 'Werkstudent:in', 'Ausbildung', 'Praktikum', 'freie Mitarbeit'];
/** Angaben, die nie in einem Eintrag stehen – verschlüsselt, verdeckt, Aufdecken protokolliert. */
export const GEHEIM: [string, string][] = [['steuer_id', 'Steuer-ID'], ['sv_nr', 'Sozialversicherungsnummer'], ['iban', 'IBAN']];
/** Ordner der Personalakte (wie bisher, auf dem Dateiserver unter „Büro/Personal/<Name>“). */
export const AKTE_ORDNER = ['01 Vertrag & Nachträge', '02 Bewerbung, Zeugnisse, Nachweise', '03 Lohn & Gehalt', '04 Arbeitsschutz & Unterweisungen', '05 Datenschutz & Einwilligungen', '06 Schriftverkehr', '07 Austritt'];

export const personalPerson: ObjektModell = {
  kiNurBuero: true,
  name: 'personal_person', titel: 'Person', titelMehrzahl: 'Personen', anzeigeFeld: 'benutzer', rechte: NUR_BUEROLEITUNG,
  eingeklappt: ['Vergütung'],
  felder: [
    { name: 'benutzer', titel: 'Person (Benutzerkonto)', art: 'verweis', ziel: 'benutzer', pflicht: true, eindeutig: true, inListe: true, breite: 200 },
    { name: 'taetigkeit', titel: 'Tätigkeit / Position', art: 'text', inListe: true, breite: 180, gruppe: 'Vertrag' },
    { name: 'eintritt', titel: 'Eintritt', art: 'datum', inListe: true, breite: 100, gruppe: 'Vertrag' },
    { name: 'austritt', titel: 'Austritt', art: 'datum', inListe: true, breite: 100, gruppe: 'Vertrag' },
    { name: 'vertragsart', titel: 'Vertragsart', art: 'auswahl', alsListe: true, inListe: true, breite: 130, gruppe: 'Vertrag', optionen: VERTRAGSARTEN.map((t) => ({ wert: t, titel: t })) },
    { name: 'befristet_bis', titel: 'befristet bis', art: 'datum', gruppe: 'Vertrag', wenn: { vertragsart: ['befristet', 'Werkstudent:in', 'Ausbildung', 'Praktikum'] } },
    { name: 'probezeit_bis', titel: 'Probezeit bis', art: 'datum', gruppe: 'Vertrag' },
    { name: 'kuendigungsfrist', titel: 'Kündigungsfrist', art: 'text', gruppe: 'Vertrag' },
    { name: 'austritt_grund', titel: 'Austrittsgrund', art: 'text', gruppe: 'Vertrag' },
    // nach der Aufbewahrungsfrist (wie bisher ab Werk 3 Jahre nach dem Austritt) erinnert „Alles offen“; gelöscht wird auf dem Dateiserver von Hand
    { name: 'akte_geloescht', titel: 'Akte auf dem Dateiserver gelöscht am', art: 'datum', gruppe: 'Vertrag' },
    // vom Benutzerkonto hierher (Entscheidung 07.12.2026): wer über Urlaub entscheidet, wer standardmäßig vertritt (bei jeder Abwesenheit vorgeschlagen)
    { name: 'vorgesetzt', titel: 'Vorgesetzt (entscheidet Urlaub)', art: 'verweis', ziel: 'benutzer', gruppe: 'Urlaub & Vertretung' },
    { name: 'vertretung', titel: 'Standardvertretung', art: 'verweis', ziel: 'benutzer', gruppe: 'Urlaub & Vertretung' },
    { name: 'personalnr', titel: 'Personalnummer (Lohn)', art: 'text', gruppe: 'Person' },
    { name: 'geburt', titel: 'Geburtsdatum', art: 'datum', gruppe: 'Person' },
    { name: 'anschrift', titel: 'Anschrift', art: 'text', gruppe: 'Person', kartenBreite: 6 },
    { name: 'tel_privat', titel: 'Telefon privat', art: 'telefon', gruppe: 'Person' },
    { name: 'mail_privat', titel: 'E-Mail privat', art: 'email', gruppe: 'Person' },
    { name: 'notfall', titel: 'Notfallkontakt', art: 'text', gruppe: 'Person', kartenBreite: 6 },
    // wie bisher nur mit dem Schalter „Gehalt als Feld“ (Einstellungen Personal) – sonst liegt das Gehalt als Dokument in der Akte
    { name: 'gehalt', titel: 'Gehalt (brutto/Monat, €)', art: 'zahl', gruppe: 'Vergütung', nurMit: 'gehalt_feld' },
    { name: 'gehalt_ab', titel: 'Gehalt gültig ab', art: 'datum', gruppe: 'Vergütung', nurMit: 'gehalt_feld' },
    { name: 'steuerklasse', titel: 'Steuerklasse', art: 'text', gruppe: 'Vergütung', kartenBreite: 2 },
    { name: 'krankenkasse', titel: 'Krankenkasse', art: 'text', gruppe: 'Vergütung' },
    { name: 'kontoinhaber', titel: 'Kontoinhaber:in', art: 'text', gruppe: 'Vergütung' },
    { name: 'bic', titel: 'BIC', art: 'text', gruppe: 'Vergütung', kartenBreite: 2 },
    // Datenschutzhinweise und Einwilligung (wie bisher): gedruckt (Vermerk des PDFs), unterschrieben zurück (Datum) – bis dahin „offen“ in Alles offen
    { name: 'einw_gedruckt', titel: 'Datenschutzhinweise gedruckt', art: 'text', gruppe: 'Datenschutz' },
    { name: 'einw_zurueck', titel: 'Unterschrieben zurück am (Blatt in die Akte, Ordner 05)', art: 'datum', gruppe: 'Datenschutz' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Fristen je Person (wie bisher): Ersthelfer:in, Unterweisung, G25 … – mit Wiederholung in Monaten und Erinnerung vorab. */
export const personalFrist: ObjektModell = {
  kiNurBuero: true,
  name: 'personal_frist', titel: 'Frist', titelMehrzahl: 'Fristen', anzeigeFeld: 'titel', sortierFeld: 'bis', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'benutzer', titel: 'Person', art: 'verweis', ziel: 'benutzer', pflicht: true, inListe: true, breite: 180 },
    { name: 'titel', titel: 'Was', art: 'text', pflicht: true, vorschlagen: true, inListe: true, breite: 220 },
    { name: 'bis', titel: 'fällig am', art: 'datum', pflicht: true, inListe: true, breite: 110 },
    { name: 'intervall', titel: 'Wiederholen alle … Monate (0 = einmalig)', art: 'zahl', inListe: true, breite: 120 },
    { name: 'vorab', titel: 'Tage vorher erinnern', art: 'zahl', inListe: true, breite: 110 },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein', inListe: true, breite: 90 },
    { name: 'notiz', titel: 'Notiz', art: 'text' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Text der Datenschutzhinweise ab Werk (wie bisher ein Entwurf): eine eigene Variable des Büros {eigen.datenschutzhinweise} –
 *  ändern unter Verwaltung → Eigene Variablen. Absätze mit kurzer erster Zeile werden Überschriften. */
export const DATENSCHUTZ_AB_WERK = `Entwurf ab Werk
Vor Gebrauch von der bzw. dem Datenschutzbeauftragten oder einer Anwältin bzw. einem Anwalt prüfen lassen – und diesen Absatz dann löschen (Verwaltung → Eigene Variablen „datenschutzhinweise“).

Wer verantwortlich ist
{buero.name}[, {buero.strasse}][, {buero.plz} {buero.ort}]. Fragen zum Datenschutz richten Sie an die Geschäftsführung.

Welche Daten das Bauportal über Sie speichert
Ihr Konto (Name, E-Mail, Rolle, Anmeldungen), Arbeitszeiten und Abwesenheiten, was Sie im Bauportal anlegen oder ändern (Berichte, Fotos, Diktate, Mails, Notizen, Pläne) und wer wann was geändert hat (Verlauf). In der Personalakte liegen Vertrag, Nachweise und Schriftverkehr.

Wozu
Für das Arbeitsverhältnis und die Arbeit in den Projekten: Planung, Bauleitung, Abrechnung, Nachweise gegenüber Bauherrschaft und Behörden, Sicherheit des Bauportals.

Rechtsgrundlage
Art. 6 Abs. 1 Buchst. b DSGVO (Arbeitsvertrag), Buchst. c (gesetzliche Pflichten, z. B. Aufbewahrung), Buchst. f (berechtigtes Interesse: Sicherheit, Nachweis). Wo Sie freiwillig einwilligen: Art. 6 Abs. 1 Buchst. a und Art. 7 DSGVO.

Wie lange
Solange es für den Zweck nötig ist und gesetzliche Fristen es verlangen. Die Personalakte wird drei Jahre nach dem Austritt gelöscht.

Wer die Daten sieht
Kolleg:innen nur nach ihren Rollen und Rechten; die Personalakte nur, wer Personal pflegt. Dienstleister für Server und Mail arbeiten in unserem Auftrag (Art. 28 DSGVO).

Künstliche Intelligenz
Die KI im Büro läuft auf eigenen Servern. Externe KI-Dienste nutzt das Bauportal nur, wenn die Verwaltung sie freigibt, und nur anonymisiert: Namen, Adressen, E-Mail-Adressen und Telefonnummern werden vorher durch Kennungen ersetzt.

Ihre Rechte
Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung (Art. 18), Datenübertragbarkeit (Art. 20), Widerspruch (Art. 21) und Beschwerde bei einer Aufsichtsbehörde (Art. 77).

Freiwillige Einwilligung
☐ Mein Foto darf im Profil des Bauportals erscheinen.
☐ Mein Name darf in Unterlagen stehen, die die Bauherrschaft im Bauherrenportal sieht.
Die Einwilligung ist freiwillig und jederzeit für die Zukunft widerruflich; ohne sie entstehen Ihnen keine Nachteile.`;
export const EINWILLIGUNG_ROT_NACH = 14;   // Tage nach dem Druck, bis „Einwilligung offen“ fällig ist (wie bisher rot)

const einwilligungAusdruck: Ausdruck = {
  id: 'personal.einwilligung', skizzieren: true, titel: 'Datenschutzhinweise und Einwilligung', objekt: 'personal_person', dateiname: 'Datenschutzhinweise und Einwilligung {benutzer}',
  fuss: '{buero.name} · Datenschutzhinweise und Einwilligung · {benutzer}', briefbogen: 'erste', vermerk: 'einw_gedruckt',
  bloecke: [
    { id: 'titel', art: 'titel', text: 'Datenschutzhinweise und Einwilligung', unter: '{buero.name} · für: {benutzer}' },
    { id: 'text', art: 'absatz', text: '{eigen.datenschutzhinweise}', kapitel: true },
    { id: 'kenntnis', art: 'absatz', text: 'Ich habe diese Hinweise erhalten und zur Kenntnis genommen. Die angekreuzten Einwilligungen erteile ich freiwillig.' },
    { id: 'unterschrift', art: 'unterschriften', parteien: ['Unterschrift {benutzer}'] },
  ],
};

export const personalModul: Beipackzettel = {
  id: 'personal',
  zeichen: 'personen',
  farbe: '#0f766e',
  name: 'Personal',
  version: '0.1.0',
  beschreibung: 'Mitarbeiter:innen und Personalakte – Vertrag, Person, Vergütung (Steuer-ID, SV-Nummer, IBAN verdeckt), Fristen mit Erinnerung.',
  braucht: ['verwaltung', 'zeiten'],
  handy: 'ansicht',   // wie bisher (Handyansicht je App, 22.11.2026): ansehen und kleine Handgriffe
  objekte: [personalPerson, personalFrist, personalEinstellung],
  ausdrucke: [einwilligungAusdruck],
  ansichten: [
    { id: 'personen', titel: 'Mitarbeiter:innen', abschnitt: 'Personal', zeichen: 'personen', objekt: 'personal_person',
      hilfe: 'Je Person Vertrag, persönliche Angaben und Vergütung – was im Benutzerkonto (Name, Rolle) und im Arbeitszeitmodell (Arbeitszeit, Urlaub) steht, steht nur dort.\n\nSteuer-ID, Sozialversicherungsnummer und IBAN liegen verschlüsselt und erscheinen verdeckt; „Aufdecken“ zeigt sie und steht im Protokoll, ebenso jede Änderung (nur, dass sie geändert wurden – nie die Werte).\n\nDie Personalakte (Dokumente) bleibt auf dem Dateiserver unter „Büro/Personal/<Name>“.' },
    { id: 'fristen', titel: 'Fristen', abschnitt: 'Personal', zeichen: 'kalender', objekt: 'personal_frist',
      hilfe: 'Fristen je Person, z. B. Ersthelfer:in, Unterweisung, arbeitsmedizinische Vorsorge – fällig am, Wiederholung in Monaten, so viele Tage vorher erscheint die Erinnerung in „Alles offen“. Erledigt mit Wiederholung: die nächste Frist wird gleich angelegt.' },
    // Überblick (wie bisher): der Abwesenheitskalender aller (Grund nur bei sich selbst und für wer Urlaub entscheidet) – darin ziehen trägt
    // ein bzw. beantragt; die Urlaubsanträge zum Entscheiden. Dieselben Bausteine wie in Zeiten.
    { id: 'abwesenheiten', titel: 'Abwesenheiten', abschnitt: 'Überblick', zeichen: 'kalender', objekt: 'zeit_tag',
      hilfe: 'Wer wann weg ist – in einer Zeile von Tag zu Tag ziehen (oder einen freien Tag anklicken): Abwesenheit eintragen bzw. beantragen; Klick auf eine Abwesenheit: zurücknehmen oder löschen. Für andere trägt ein, wer Urlaub entscheidet.' },
    { id: 'antraege', titel: 'Urlaubsanträge', abschnitt: 'Überblick', zeichen: 'kalender', objekt: 'zeit_person',
      hilfe: 'Offene Anträge entscheiden – mit Resturlaub und wer sonst weg ist; darunter, was entschieden ist.' },
    // Personalakte (wie bisher, 🔒): Dokumente der Person auf dem Dateiserver unter „Büro/Personal/<Name>“ – geöffnet aus der Karte der Person
    { id: 'akte', titel: 'Personalakte', abschnitt: 'Personal', zeichen: 'dateien', imMenue: false,
      hilfe: 'Die Dokumente der Person auf dem Dateiserver (Büro/Personal/Name) in den Ordnern 01 Vertrag … 07 Austritt – beim ersten Öffnen angelegt. Dokumente hineinziehen legt sie im links gewählten Ordner ab. Sehen nur, wer Personal pflegt; jedes Öffnen steht im Einsichtsprotokoll.' },
  ],
};
