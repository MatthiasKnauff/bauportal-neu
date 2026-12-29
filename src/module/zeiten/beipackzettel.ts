// Modul Zeiten (wie bisher, App „Zeiten“): Arbeitszeit (Kommen, Gehen, Pause, Urlaub/Krank) und Projektzeiten je Tätigkeit.
// Jede:r sieht und bearbeitet nur die eigenen Tage (eigenFeld); gezählt wird erst, was bestätigt ist. Das Arbeitszeitmodell je Person
// (Soll, Arbeitstage, Urlaub, Startsaldo) pflegt die Büroleitung; die eigene Zeile liefert der Server (/api/zeiten/ich).
// Die Rechnung: rechnen.ts.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { ALLE, OHNE_GAST } from '../../kern/rechte';
import { ABW, ARTEN, TAKTE } from './rechnen';
/** Woher die eigenen Tätigkeiten kommen (Einstellungen Zeiten) */
const TAETIGKEITEN = { objekt: 'zeit_einstellung', feld: 'taetigkeiten' };

const eigen = { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST };
const benutzer = { name: 'benutzer', titel: 'Für', art: 'verweis' as const, ziel: 'benutzer', pflicht: true, verborgen: true };

/** Ein Tag einer Person: Kommen, Gehen, Pause (leer: aus den Zeiten bzw. gesetzlich), Abwesenheit, bestätigt. */
export const zeitTag: ObjektModell = {
  kiNurBuero: true,
  name: 'zeit_tag', titel: 'Tag', titelMehrzahl: 'Tage', anzeigeFeld: 'tag', sortierFeld: 'tag', eigenFeld: 'benutzer', rechte: eigen,
  felder: [
    benutzer,
    { name: 'tag', titel: 'Tag', art: 'datum', pflicht: true },
    { name: 'kommen', titel: 'Kommen', art: 'text' },
    { name: 'gehen', titel: 'Gehen', art: 'text' },
    { name: 'pause', titel: 'Pause in Minuten (leer: aus den Zeiten)', art: 'zahl' },
    { name: 'pausen', titel: 'Pausen (Zeiträume)', art: 'text', verborgen: true },   // [[von, bis], …] in Minuten – im Zeitstrahl gesetzt; leer: Vorgabe
    { name: 'abw', titel: 'Abwesenheit', art: 'auswahl', optionen: [{ wert: '', titel: '–' }, ...ABW.map(([wert, titel]) => ({ wert, titel }))] },
    { name: 'vertretung', titel: 'Vertretung', art: 'text' },   // bei jeder Abwesenheit gefragt, vorgeschlagen die Standardvertretung (07.12.2026)
    { name: 'notiz', titel: 'Notiz', art: 'text' },
    { name: 'bestaetigt', titel: 'Bestätigt am', art: 'text', minute: true },
    { name: 'verworfen', titel: 'Verworfene Vorschläge', art: 'text', verborgen: true },   // [[von, bis], …] in Minuten
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};
/** Eine Zeit: von–bis, Projekt (leer: ohne Projekt), Tätigkeit (Leistungsphase, Fahrt, Büro …), Notiz, woher. */
export const zeitEintrag: ObjektModell = {
  kiNurBuero: true,
  name: 'zeit_eintrag', titel: 'Zeit', titelMehrzahl: 'Zeiten', anzeigeFeld: 'von', sortierFeld: 'von', eigenFeld: 'benutzer', rechte: eigen,
  felder: [
    benutzer,
    { name: 'tag', titel: 'Tag', art: 'datum', pflicht: true },
    { name: 'von', titel: 'Von', art: 'text', pflicht: true },
    { name: 'bis', titel: 'Bis', art: 'text', pflicht: true },
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt' },
    { name: 'art', titel: 'Tätigkeit', art: 'auswahl', optionen: ARTEN.map(([wert, titel]) => ({ wert, titel })), optionenAus: TAETIGKEITEN },
    { name: 'notiz', titel: 'Notiz', art: 'text' },
    { name: 'quelle', titel: 'Woher', art: 'auswahl', verborgen: true, optionen: [{ wert: 'hand', titel: 'von Hand' }, { wert: 'puls', titel: 'Arbeit in der Plattform' }, { wert: 'vorort', titel: 'vor Ort' }, { wert: 'fahrt', titel: 'Fahrt (geschätzt)' }, { wert: 'unterwegs', titel: 'Fahrt' }, { wert: 'stoppuhr', titel: 'Stoppuhr' }] },
    { name: 'km', titel: 'km', art: 'zahl', verborgen: true },   // Fahrt: Abstand Einsteigen–Aussteigen
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};
/** Urlaubsantrag (wie bisher): Urlaub, Frei, Fortbildung … werden beantragt; über den Antrag entscheidet, wer die Arbeitszeitmodelle
 *  pflegt (ab Werk die Büroleitung) – genehmigt trägt das Programm die Abwesenheit an den Arbeitstagen ein. Die Person sieht ihre Anträge;
 *  die Entscheidenden bekommen sie vom Server (/api/zeiten/antraege). */
export const ANTRAG_ARTEN = ['urlaub', 'urlaub_halb', 'frei', 'schule', 'sonderurlaub', 'elternzeit', 'unbezahlt'];   // Krank, Kind krank, Berufsschule direkt
export const ANTRAG_STATUS = [{ wert: 'offen', titel: 'beantragt' }, { wert: 'genehmigt', titel: 'genehmigt' }, { wert: 'abgelehnt', titel: 'abgelehnt' }, { wert: 'zurueckgezogen', titel: 'zurückgezogen' }];
export const zeitAntrag: ObjektModell = {
  kiNurBuero: true,
  name: 'zeit_antrag', titel: 'Urlaubsantrag', titelMehrzahl: 'Urlaubsanträge', anzeigeFeld: 'von', sortierFeld: 'von', eigenFeld: 'benutzer', rechte: eigen,
  felder: [
    benutzer,
    { name: 'von', titel: 'Von', art: 'datum', pflicht: true },
    { name: 'bis', titel: 'Bis', art: 'datum', pflicht: true },
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: ABW.filter(([w]) => ANTRAG_ARTEN.includes(w)).map(([wert, titel]) => ({ wert, titel })) },
    { name: 'tage', titel: 'Arbeitstage', art: 'zahl' },
    { name: 'notiz', titel: 'Notiz', art: 'text' },
    { name: 'vertretung', titel: 'Vertretung', art: 'text' },
    { name: 'status', titel: 'Stand', art: 'auswahl', optionen: ANTRAG_STATUS },
    { name: 'beantragt', titel: 'Beantragt am', art: 'datum' },   // für den Hinweis „noch keine Antwort“ (wie bisher)
    { name: 'antwort', titel: 'Antwort', art: 'text' },
    { name: 'entschieden_von', titel: 'Entschieden von', art: 'text' },
    { name: 'entschieden', titel: 'Entschieden am', art: 'text', minute: true },
    { name: 'rueckzug', titel: 'Zurückziehen erbeten', art: 'ja_nein' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};
/** Vor Ort (wie bisher, iPhone-Kurzbefehl): je Person die Einstellungen – an, Arbeitszeitfenster, Tage, Radius, Tagesbericht anlegen,
 *  Erinnerung. Den Schlüssel für die Adresse im Kurzbefehl kennt nur der Server (kern_vorort). */
/** Vor Ort erkennen ab Werk (wie bisher): Mo–Fr 7–18 Uhr, 250 m um die Baustelle, Tagesbericht anlegen und abends erinnern. */
export const VORORT_AB_WERK = { an: true, von: '07:00', bis: '18:00', tage: '0,1,2,3,4', radius: 250, bericht: true, erinnern: true };
export const vorortEinstellung: ObjektModell = {
  name: 'vorort_einstellung', titel: 'Vor Ort erkennen', titelMehrzahl: 'Vor Ort erkennen', anzeigeFeld: 'an', eigenFeld: 'benutzer', rechte: eigen,
  felder: [
    benutzer,
    { name: 'an', titel: 'Vor Ort erkennen', art: 'ja_nein' },
    { name: 'von', titel: 'Arbeitszeit von', art: 'text', kartenBreite: 2 },
    { name: 'bis', titel: 'bis', art: 'text', kartenBreite: 2 },
    { name: 'tage', titel: 'Tage', art: 'mehrfach', optionen: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((titel, i) => ({ wert: String(i), titel })) },
    { name: 'radius', titel: 'Baustelle im Umkreis von (Metern)', art: 'zahl', kartenBreite: 2 },
    { name: 'bericht', titel: 'Tagesbericht anlegen, wenn es noch keinen gibt', art: 'ja_nein' },
    { name: 'erinnern', titel: 'Am Abend erinnern, wenn der Tagesbericht fehlt', art: 'ja_nein' },
  ],
};
/** Ein Besuch auf der Baustelle (erste und letzte Meldung des Tages) – die Koordinaten selbst werden nie gespeichert. */
export const vorortBesuch: ObjektModell = {
  kiNurBuero: true,
  name: 'vorort_besuch', titel: 'Vor Ort', titelMehrzahl: 'Vor Ort', anzeigeFeld: 'tag', sortierFeld: 'tag', eigenFeld: 'benutzer', rechte: eigen,
  felder: [benutzer, { name: 'tag', titel: 'Tag', art: 'datum', pflicht: true }, { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt' },
    { name: 'von', titel: 'Von', art: 'text' }, { name: 'bis', titel: 'Bis', art: 'text' }, { name: 'bericht', titel: 'Tagesbericht angelegt', art: 'ja_nein' }],
};
/** Laufende Zeit (wie bisher): Stoppuhr oder Fahrt – beim Anhalten wird daraus eine Zeit. Bei Fahrten nur der Abstand in km, keine Orte. */
export const zeitLauf: ObjektModell = {
  kiNurBuero: true,
  name: 'zeit_lauf', titel: 'Laufende Zeit', titelMehrzahl: 'Laufende Zeiten', anzeigeFeld: 'start', eigenFeld: 'benutzer', rechte: eigen,
  felder: [benutzer, { name: 'start', titel: 'Seit', art: 'text', pflicht: true }, { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt' },
    { name: 'art', titel: 'Tätigkeit', art: 'auswahl', optionen: ARTEN.map(([wert, titel]) => ({ wert, titel })), optionenAus: TAETIGKEITEN }, { name: 'notiz', titel: 'Notiz', art: 'text' },
    { name: 'fahrt', titel: 'Fahrt', art: 'text', verborgen: true }],   // {richtung, ab:{lat,lng}} – der Start nur bis zum Aussteigen (für die km)
};
/** Arbeitszeitmodell je Person (wie bisher) – pflegt die Büroleitung. */
export const zeitPerson: ObjektModell = {
  kiNurBuero: true,
  name: 'zeit_person', titel: 'Arbeitszeitmodell', titelMehrzahl: 'Arbeitszeitmodelle', anzeigeFeld: 'benutzer',
  rechte: { lesen: ['bueroleitung'], schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'benutzer', titel: 'Person', art: 'verweis', ziel: 'benutzer', pflicht: true, eindeutig: true, inListe: true, breite: 220 },
    { name: 'soll_woche', titel: 'Wochenstunden', art: 'zahl', inListe: true, kartenBreite: 2, gruppe: 'Arbeitszeit' },
    { name: 'tage', titel: 'Arbeitstage', art: 'mehrfach', inListe: true, gruppe: 'Arbeitszeit',
      optionen: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((titel, i) => ({ wert: String(i), titel })) },
    { name: 'arbeitszeit', titel: 'Arbeitszeit je Wochentag (leer: wie das Büro)', art: 'langtext', verborgen: true, gruppe: 'Arbeitszeit' },
    { name: 'urlaub', titel: 'Urlaubstage im Jahr', art: 'zahl', inListe: true, kartenBreite: 2, gruppe: 'Urlaub' },
    { name: 'uebertrag', titel: 'Resturlaub aus dem Vorjahr', art: 'zahl', kartenBreite: 2, gruppe: 'Urlaub' },
    { name: 'saldo_start', titel: 'Startsaldo in Stunden', art: 'zahl', kartenBreite: 2, gruppe: 'Zeitkonto' },
    { name: 'ab', titel: 'Zeiterfassung ab', art: 'datum', inListe: true, gruppe: 'Zeitkonto' },
    { name: 'aus', titel: 'Keine Zeiterfassung (z. B. Externe)', art: 'ja_nein', inListe: true, gruppe: 'Zeitkonto' },
    { name: 'satz', titel: 'Stundensatz (€; aus dem Gehalt, wenn eins in Personal steht; leer: der des Büros)', art: 'zahl', gruppe: 'Honorar' },   // wie bisher: Kosten der Zeiten im Honorar
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};
/** Einstellungen des Büros (wie bisher Verwaltung → Zeiten): Takt, Pause, Arbeitszeit je Wochentag. */
export const ZEIT_EINSTELLUNG_ID = '00000000-0000-4000-8000-0000000e2e17';
export const zeitEinstellung: ObjektModell = {
  name: 'zeit_einstellung', titel: 'Einstellungen Zeiten', titelMehrzahl: 'Einstellungen Zeiten', anzeigeFeld: 'takt', einzeln: ZEIT_EINSTELLUNG_ID,
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: [] },
  felder: [
    { name: 'takt', titel: 'Takt: alle Zeiten auf so viele Minuten runden', art: 'auswahl', gruppe: 'Zeiten', optionen: TAKTE.map((t) => ({ wert: String(t), titel: `${t} Minuten` })) },
    { name: 'arbeitszeit', titel: 'Arbeitszeit je Wochentag', art: 'langtext', verborgen: true, gruppe: 'Zeiten' },
    // wie bisher „＋ Neue Tätigkeit …“: eigene Tätigkeiten für alle – anlegen darf, wer die Einstellungen ändern darf (Admin, Geschäftsführung)
    { name: 'taetigkeiten', titel: 'Weitere Tätigkeiten (je Zeile eine, z. B. „Akquise“, „Wettbewerb“)', art: 'langtext', gruppe: 'Tätigkeiten' },
    { name: 'antrag_pflicht', titel: 'Urlaub, Frei und Fortbildung müssen beantragt werden', art: 'ja_nein', gruppe: 'Urlaub' },
    // wie bisher: ein Hinweis an die Person, wenn nach so vielen Tagen niemand geantwortet hat (leer: 3, 0 = nie)
    { name: 'antrag_erinnern', titel: 'Hinweis an die Person, wenn nach … Tagen niemand geantwortet hat (0 = nie, leer = 3)', art: 'zahl', gruppe: 'Urlaub' },
    // arbeitsfreie Tage des Büros (Wunsch 14.12.2026) über die Feiertage des Bundeslands hinaus – ohne Soll, für alle
    { name: 'freie_tage', titel: 'Arbeitsfreie Tage (je Zeile „24.12.2026 Heiligabend“ oder „27.12.2026 – 30.12.2026 Betriebsruhe“)', art: 'langtext', gruppe: 'Zeiten' },
  ],
};

export const zeiten: Beipackzettel = {
  id: 'zeiten',
  zeichen: 'uhr',
  farbe: '#0e7490',
  name: 'Zeiten',
  version: '0.1.0',
  beschreibung: 'Arbeitszeit und Projektzeiten je Leistungsphase – jede:r nur die eigenen; Zeitkonto, Urlaub und Abwesenheiten.',
  braucht: ['projekte', 'verwaltung'],
  handy: 'eigen',
  objekte: [zeitTag, zeitEintrag, zeitAntrag, zeitPerson, zeitEinstellung, vorortEinstellung, vorortBesuch, zeitLauf],
  // Urlaubsantrag als PDF (Wunsch 08.12.2026): Angaben, Stand der Entscheidung, Unterschriften – für die Personalakte oder zum Vorlegen auf Papier
  ausdrucke: [{
    id: 'zeiten.antrag', skizzieren: true, titel: 'Urlaubsantrag', objekt: 'zeit_antrag', dateiname: 'Urlaubsantrag {benutzer} {von}', fuss: '{buero} · Urlaubsantrag {benutzer}',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Urlaubsantrag', unter: '{benutzer} · {heute}' },
      { id: 'angaben', art: 'felder', felder: ['art', 'von', 'bis', 'tage', 'vertretung', 'notiz'], einspaltig: true, titel: 'Antrag' },
      { id: 'entscheidung', art: 'felder', felder: ['status', 'entschieden_von', 'entschieden', 'antwort'], einspaltig: true, titel: 'Entscheidung' },
      { id: 'unterschrift', art: 'unterschriften', parteien: ['Antragsteller:in', 'Vorgesetzte:r'] },
    ],
  }, {
    // Stundennachweis je Monat (Entscheidung 08.12.2026, Zeiten → Monat): gedruckt wird ein Tag des Monats, die Tabellen rechnet nachweisdruck.ts
    id: 'zeiten.nachweis', skizzieren: true, titel: 'Stundennachweis', objekt: 'zeit_tag', dateiname: 'Stundennachweis {benutzer} {tag}', fuss: '{buero} · Stundennachweis {benutzer}',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Stundennachweis', unter: '{benutzer} · {heute}' },
      { id: 'zeiten', art: 'berechnet', quelle: 'zeiten.nachweis', titel: 'Arbeitszeit und Projekte' },
      { id: 'unterschrift', art: 'unterschriften', parteien: ['Mitarbeiter:in', 'Vorgesetzte:r'] },
    ],
  }],
  ansichten: [
    { id: 'tag', titel: 'Mein Tag', abschnitt: 'Zeiten', zeichen: 'uhr', objekt: 'zeit_eintrag',
      hilfe: 'Kommen, Gehen und Pause des Tages und die Zeiten je Projekt und Tätigkeit (Leistungsphase).\n\nZeiten eintippen wie „8“, „830“ oder „8:30“ – sie werden auf den Takt des Büros gerundet; überschneiden sie sich, behält die zuletzt geänderte ihre Zeit. Ohne Kommen und Gehen gelten die erste und letzte Zeit, ohne Pause die Lücken ab 15 Minuten, mindestens die gesetzliche Pause (über 6 Stunden 30, über 9 Stunden 45 Minuten).\n\nGezählt wird erst, was bestätigt ist. „Bestätigen“ hält den Tag fest; „Noch einmal bearbeiten“ öffnet ihn wieder.' },
    { id: 'woche', titel: 'Woche', abschnitt: 'Zeiten', zeichen: 'kalender', objekt: 'zeit_tag',
      hilfe: 'Die Woche auf einen Blick: je Tag Soll, Ist und offene Tage, dazu die Projektzeiten je Projekt. Ein Klick auf einen Tag öffnet ihn.' },
    { id: 'monat', titel: 'Monat & Urlaub', abschnitt: 'Zeiten', zeichen: 'kalender', objekt: 'zeit_tag',
      hilfe: 'Der Monat mit Abwesenheiten (Urlaub, Krank, Ausgleich …) und das Zeitkonto: Saldo bis heute, Urlaub im Jahr (genommen, geplant, Rest) und die offenen Tage.\n\nAbwesenheit eintragen: Tage im Kalender wählen (mit gedrückter Maus oder Umschalt für mehrere) und die Art wählen. Urlaub zählt nur an Arbeitstagen.' },
    { id: 'team', titel: 'Mitarbeiter:innen', abschnitt: 'Zeiten', zeichen: 'personen', objekt: 'zeit_tag',
      hilfe: 'Wer ist wann weg? Der Monat mit allen aktiven Personen. Den Grund, offene Urlaubsanträge und das Urlaubskonto sehen, wer Urlaub entscheidet, und die Person selbst – bei Kolleg:innen steht sonst nur, dass sie nicht da sind.' },
    { id: 'antraege', titel: 'Urlaubsanträge', abschnitt: 'Büro', zeichen: 'kalender', objekt: 'zeit_person',
      hilfe: 'Offene Anträge mit dem Resturlaub der Person und wer sonst in der Zeit weg ist – genehmigen oder mit Begründung ablehnen. Genehmigt trägt das Programm die Abwesenheit an den Arbeitstagen ein (Krank bleibt stehen). Wünscht jemand, einen genehmigten Urlaub zurückzuziehen, steht das hier ebenfalls.\n\nEntscheiden darf, wer die Arbeitszeitmodelle pflegt (ab Werk die Büroleitung).' },
    { id: 'auswertung', titel: 'Auswertung', abschnitt: 'Büro', zeichen: 'kosten', objekt: 'zeit_person',
      hilfe: 'Stunden je Projekt und Leistungsphase aus der Zeiterfassung aller Personen, mit Kosten nach Stundensatz (Arbeitszeitmodell, sonst der des Büros). Spalten wählen und sortieren wie in jeder Tabelle; „Excel“ in der Menüleiste.\n\nSehen darf, wer die Arbeitszeitmodelle pflegt (ab Werk die Büroleitung).' },
    { id: 'personen', titel: 'Arbeitszeitmodelle', abschnitt: 'Büro', zeichen: 'personen', objekt: 'zeit_person',
      hilfe: 'Je Person: Wochenstunden, Arbeitstage, Urlaubstage, Resturlaub aus dem Vorjahr, Startsaldo und ab wann die Zeiterfassung zählt. Ohne Eintrag gilt 40 Stunden, Mo–Fr, 30 Tage Urlaub.' },
    // die Einstellungen stehen unter Verwaltung → Apps (Entscheidung 05.12.2026, wie bisher) – ⚙ in der App führt dorthin
  ],
};
