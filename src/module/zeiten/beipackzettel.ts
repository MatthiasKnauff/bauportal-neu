// Modul Zeiten (wie bisher, App „Zeiten“): Arbeitszeit (Kommen, Gehen, Pause, Urlaub/Krank) und Projektzeiten je Tätigkeit.
// Jede:r sieht und bearbeitet nur die eigenen Tage (eigenFeld); gezählt wird erst, was bestätigt ist. Das Arbeitszeitmodell je Person
// (Soll, Arbeitstage, Urlaub, Startsaldo) pflegt die Büroleitung; die eigene Zeile liefert der Server (/api/zeiten/ich).
// Die Rechnung: rechnen.ts.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { ALLE, OHNE_GAST } from '../../kern/rechte';
import { ABW, ARTEN, TAKTE } from './rechnen';

const eigen = { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST };
const benutzer = { name: 'benutzer', titel: 'Für', art: 'verweis' as const, ziel: 'benutzer', pflicht: true, verborgen: true };

/** Ein Tag einer Person: Kommen, Gehen, Pause (leer: aus den Zeiten bzw. gesetzlich), Abwesenheit, bestätigt. */
export const zeitTag: ObjektModell = {
  name: 'zeit_tag', titel: 'Tag', titelMehrzahl: 'Tage', anzeigeFeld: 'tag', sortierFeld: 'tag', eigenFeld: 'benutzer', rechte: eigen,
  felder: [
    benutzer,
    { name: 'tag', titel: 'Tag', art: 'datum', pflicht: true },
    { name: 'kommen', titel: 'Kommen', art: 'text' },
    { name: 'gehen', titel: 'Gehen', art: 'text' },
    { name: 'pause', titel: 'Pause in Minuten (leer: aus den Zeiten)', art: 'zahl' },
    { name: 'abw', titel: 'Abwesenheit', art: 'auswahl', optionen: [{ wert: '', titel: '–' }, ...ABW.map(([wert, titel]) => ({ wert, titel }))] },
    { name: 'notiz', titel: 'Notiz', art: 'text' },
    { name: 'bestaetigt', titel: 'Bestätigt am', art: 'text' },
    { name: 'verworfen', titel: 'Verworfene Vorschläge', art: 'text', verborgen: true },   // [[von, bis], …] in Minuten
  ],
};
/** Eine Zeit: von–bis, Projekt (leer: ohne Projekt), Tätigkeit (Leistungsphase, Fahrt, Büro …), Notiz, woher. */
export const zeitEintrag: ObjektModell = {
  name: 'zeit_eintrag', titel: 'Zeit', titelMehrzahl: 'Zeiten', anzeigeFeld: 'von', sortierFeld: 'von', eigenFeld: 'benutzer', rechte: eigen,
  felder: [
    benutzer,
    { name: 'tag', titel: 'Tag', art: 'datum', pflicht: true },
    { name: 'von', titel: 'Von', art: 'text', pflicht: true },
    { name: 'bis', titel: 'Bis', art: 'text', pflicht: true },
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt' },
    { name: 'art', titel: 'Tätigkeit', art: 'auswahl', optionen: ARTEN.map(([wert, titel]) => ({ wert, titel })) },
    { name: 'notiz', titel: 'Notiz', art: 'text' },
    { name: 'quelle', titel: 'Woher', art: 'auswahl', verborgen: true, optionen: [{ wert: 'hand', titel: 'von Hand' }, { wert: 'puls', titel: 'Arbeit in der Plattform' }, { wert: 'vorort', titel: 'vor Ort' }, { wert: 'fahrt', titel: 'Fahrt' }] },
  ],
};
/** Arbeitszeitmodell je Person (wie bisher) – pflegt die Büroleitung. */
export const zeitPerson: ObjektModell = {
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
  objekte: [zeitTag, zeitEintrag, zeitPerson, zeitEinstellung],
  ansichten: [
    { id: 'tag', titel: 'Mein Tag', abschnitt: 'Zeiten', zeichen: 'uhr', objekt: 'zeit_eintrag',
      hilfe: 'Kommen, Gehen und Pause des Tages und die Zeiten je Projekt und Tätigkeit (Leistungsphase).\n\nZeiten eintippen wie „8“, „830“ oder „8:30“ – sie werden auf den Takt des Büros gerundet; überschneiden sie sich, behält die zuletzt geänderte ihre Zeit. Ohne Kommen und Gehen gelten die erste und letzte Zeit, ohne Pause die Lücken ab 15 Minuten, mindestens die gesetzliche Pause (über 6 Stunden 30, über 9 Stunden 45 Minuten).\n\nGezählt wird erst, was bestätigt ist. „Bestätigen“ hält den Tag fest; „Noch einmal bearbeiten“ öffnet ihn wieder.' },
    { id: 'woche', titel: 'Woche', abschnitt: 'Zeiten', zeichen: 'kalender', objekt: 'zeit_tag',
      hilfe: 'Die Woche auf einen Blick: je Tag Soll, Ist und offene Tage, dazu die Projektzeiten je Projekt. Ein Klick auf einen Tag öffnet ihn.' },
    { id: 'monat', titel: 'Monat & Urlaub', abschnitt: 'Zeiten', zeichen: 'kalender', objekt: 'zeit_tag',
      hilfe: 'Der Monat mit Abwesenheiten (Urlaub, Krank, Ausgleich …) und das Zeitkonto: Saldo bis heute, Urlaub im Jahr (genommen, geplant, Rest) und die offenen Tage.\n\nAbwesenheit eintragen: Tage im Kalender wählen (mit gedrückter Maus oder Umschalt für mehrere) und die Art wählen. Urlaub zählt nur an Arbeitstagen.' },
    { id: 'personen', titel: 'Arbeitszeitmodelle', abschnitt: 'Büro', zeichen: 'personen', objekt: 'zeit_person',
      hilfe: 'Je Person: Wochenstunden, Arbeitstage, Urlaubstage, Resturlaub aus dem Vorjahr, Startsaldo und ab wann die Zeiterfassung zählt. Ohne Eintrag gilt 40 Stunden, Mo–Fr, 30 Tage Urlaub.' },
    { id: 'einstellungen', titel: 'Einstellungen', abschnitt: 'Büro', zeichen: 'einstellungen', objekt: 'zeit_einstellung', einstellungen: 'zeit_einstellung',
      hilfe: 'Takt (auf so viele Minuten werden alle Zeiten gerundet) und die Arbeitszeit des Büros je Wochentag mit Pause – sie gilt, wenn bei einer Person nichts eigenes steht, und ist die Vorgabe für Kommen und Gehen.' },
  ],
};
