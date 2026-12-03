// Personal (wie bisher): Mitarbeiter:innen und Personalakte – Daten je Person, die nicht schon im Benutzerkonto oder im Arbeitszeitmodell
// stehen (Arbeitszeit und Urlaub: dieselben Felder wie in „Zeiten“, nichts doppelt). Steuer-ID, Sozialversicherungsnummer und IBAN
// liegen verschlüsselt außerhalb der Einträge (server/personal.ts) und erscheinen verdeckt – Aufdecken steht im Protokoll (Entscheidung
// 03.12.2026: wie bisher). Fristen je Person (Ersthelfer:in, Unterweisung …) erinnern vorab in „Alles offen“. Sehen: ab Werk die Büroleitung.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';

const NUR_BUEROLEITUNG = { lesen: ['bueroleitung'], schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] };
export const VERTRAGSARTEN = ['unbefristet', 'befristet', 'Minijob', 'Werkstudent:in', 'Ausbildung', 'Praktikum', 'freie Mitarbeit'];
/** Angaben, die nie in einem Eintrag stehen – verschlüsselt, verdeckt, Aufdecken protokolliert. */
export const GEHEIM: [string, string][] = [['steuer_id', 'Steuer-ID'], ['sv_nr', 'Sozialversicherungsnummer'], ['iban', 'IBAN']];
/** Ordner der Personalakte (wie bisher, auf dem Dateiserver unter „Büro/Personal/<Name>“). */
export const AKTE_ORDNER = ['01 Vertrag & Nachträge', '02 Bewerbung, Zeugnisse, Nachweise', '03 Lohn & Gehalt', '04 Arbeitsschutz & Unterweisungen', '05 Datenschutz & Einwilligungen', '06 Schriftverkehr', '07 Austritt'];

export const personalPerson: ObjektModell = {
  name: 'personal_person', titel: 'Person', titelMehrzahl: 'Personal', anzeigeFeld: 'benutzer', rechte: NUR_BUEROLEITUNG,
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
    { name: 'personalnr', titel: 'Personalnummer (Lohn)', art: 'text', gruppe: 'Person' },
    { name: 'geburt', titel: 'Geburtsdatum', art: 'datum', gruppe: 'Person' },
    { name: 'anschrift', titel: 'Anschrift', art: 'text', gruppe: 'Person', kartenBreite: 6 },
    { name: 'tel_privat', titel: 'Telefon privat', art: 'telefon', gruppe: 'Person' },
    { name: 'mail_privat', titel: 'E-Mail privat', art: 'email', gruppe: 'Person' },
    { name: 'notfall', titel: 'Notfallkontakt', art: 'text', gruppe: 'Person', kartenBreite: 6 },
    { name: 'gehalt', titel: 'Gehalt (brutto/Monat, €)', art: 'zahl', gruppe: 'Vergütung' },
    { name: 'gehalt_ab', titel: 'Gehalt gültig ab', art: 'datum', gruppe: 'Vergütung' },
    { name: 'steuerklasse', titel: 'Steuerklasse', art: 'text', gruppe: 'Vergütung', kartenBreite: 2 },
    { name: 'krankenkasse', titel: 'Krankenkasse', art: 'text', gruppe: 'Vergütung' },
    { name: 'kontoinhaber', titel: 'Kontoinhaber:in', art: 'text', gruppe: 'Vergütung' },
    { name: 'bic', titel: 'BIC', art: 'text', gruppe: 'Vergütung', kartenBreite: 2 },
    { name: 'kein_personal', titel: 'Kein Personalstatus (z. B. Admin-Konto, Extern) – nicht in Kalender und Urlaub', art: 'ja_nein', gruppe: 'Notiz' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
  ],
};

/** Fristen je Person (wie bisher): Ersthelfer:in, Unterweisung, G25 … – mit Wiederholung in Monaten und Erinnerung vorab. */
export const personalFrist: ObjektModell = {
  name: 'personal_frist', titel: 'Frist', titelMehrzahl: 'Fristen', anzeigeFeld: 'titel', sortierFeld: 'bis', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'benutzer', titel: 'Person', art: 'verweis', ziel: 'benutzer', pflicht: true, inListe: true, breite: 180 },
    { name: 'titel', titel: 'Was', art: 'text', pflicht: true, vorschlagen: true, inListe: true, breite: 220 },
    { name: 'bis', titel: 'fällig am', art: 'datum', pflicht: true, inListe: true, breite: 110 },
    { name: 'intervall', titel: 'Wiederholen alle … Monate (0 = einmalig)', art: 'zahl', inListe: true, breite: 120 },
    { name: 'vorab', titel: 'Tage vorher erinnern', art: 'zahl', inListe: true, breite: 110 },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein', inListe: true, breite: 90 },
    { name: 'notiz', titel: 'Notiz', art: 'text' },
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
  objekte: [personalPerson, personalFrist],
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
