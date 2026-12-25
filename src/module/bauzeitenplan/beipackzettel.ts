// Modul Bauzeitenplan: Vorgänge eines Projekts mit Dauer in Arbeitstagen und Verknüpfungen, in benannten Versionen.
// Anfang und Ende werden nicht gespeichert, sondern gerechnet (rechnung.ts) – aus Projektanfang, Kalender und Kette.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { ALLE, OHNE_GAST } from '../../kern/rechte';
import { BUNDESLAENDER } from './kalender';
import { ARTEN } from './rechnung';
import { FOLGT_MODELL } from '../gebaeudewissen/gefuehrt';

const rechte = { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung'], loeschen: ['bueroleitung', 'bauleitung'] };
const basis = { projektFeld: 'projekt', versionsBereich: 'bauzeitenplan', rechte };
const zusammenhang = [
  { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
  { name: 'version', titel: 'Version', art: 'verweis', ziel: 'version', pflicht: true },
] as const;

/** Angaben zum Plan einer Version: Projektanfang und Kalender. Je Version genau einer (legt die Oberfläche an). */
export const zeitplan: ObjektModell = {
  ...basis, name: 'zeitplan', titel: 'Kalender', titelMehrzahl: 'Kalender', anzeigeFeld: 'anfang',
  erben: { praefix: 'lv_', ebenen: [{ objekt: 'projekt', ueber: 'projekt', titel: 'vom Projekt' }, { objekt: 'buero', titel: 'vom Büro' }] },   // nur, ob er dem Gebäudemodell folgt – dieselbe Vorgabe wie fürs LV
  felder: [
    ...zusammenhang,
    { name: 'anfang', titel: 'Projektanfang', art: 'datum', pflicht: true, inListe: true, gruppe: 'Plan' },
    { name: 'arbeitswoche', titel: 'Arbeitswoche', art: 'auswahl', inListe: true, gruppe: 'Arbeitszeit',
      optionen: [{ wert: '5', titel: '5 Tage (Mo–Fr)' }, { wert: '6', titel: '6 Tage (Mo–Sa)' }, { wert: '7', titel: '7 Tage' }] },
    { name: 'bundesland', titel: 'Feiertage', art: 'auswahl', inListe: true, gruppe: 'Arbeitszeit', optionen: [{ wert: '', titel: 'wie die Baustelle' }, ...BUNDESLAENDER] },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    // Terminplan aus dem Gebäudemodell (24.12.2026, planfolgen.ts): folgt er von selbst, was aus dem Leistungskatalog dazukommt, was entfallen ist, bis es jemand gesehen hat
    { name: 'folgt_modell', titel: 'Folgt dem Gebäudemodell', art: 'auswahl', optionen: FOLGT_MODELL, erbt: true, verborgen: true },
    { name: 'dazu', titel: 'Aus dem Leistungskatalog dazu', art: 'langtext', verborgen: true },
    { name: 'modell_entfallen', titel: 'Mit dem Gebäudemodell entfallen', art: 'langtext', verborgen: true },
    { name: 'gewerkfarben', titel: 'Farben der Gewerke', art: 'langtext', verborgen: true },   // {Gewerk: Farbe} – „Gewerke & Farben“
  ],
};

export const freierTag: ObjektModell = {
  ...basis, name: 'freier_tag', titel: 'Freier Tag', titelMehrzahl: 'Freie Tage', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 220, gruppe: 'Freie Tage' },
    { name: 'von', titel: 'von', art: 'datum', pflicht: true, inListe: true, gruppe: 'Freie Tage' },
    { name: 'bis', titel: 'bis', art: 'datum', inListe: true, gruppe: 'Freie Tage' },
    { name: 'jaehrlich', titel: 'jedes Jahr', art: 'ja_nein', inListe: true, gruppe: 'Freie Tage' },
    { name: 'kennung', titel: 'Kennung (Übernahme)', art: 'text', verborgen: true },
  ],
};

export const vorgang: ObjektModell = {
  ...basis, name: 'vorgang', titel: 'Leistung', titelMehrzahl: 'Leistungen', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'name', titel: 'Leistung', art: 'text', pflicht: true, vorschlagen: true, inListe: true, breite: 280, gruppe: 'Leistung' },
    { name: 'dauer', titel: 'Dauer in Arbeitstagen', art: 'zahl', inListe: true, breite: 90, gruppe: 'Termine' },
    // aus dem Gebäudemodell: Stunden der Positionen; Dauer = Stunden ÷ (Leute × 8), angefangene Tage zählen ganz (24.12.2026)
    // zu sehen als Spalten im Balkenplan und an der Leistung unter „Woher die Dauer kommt“ – dort rechnen andere Leute die Dauer gleich mit
    { name: 'stunden', titel: 'Stunden', art: 'zahl', verborgen: true },
    { name: 'leute', titel: 'Leute', art: 'zahl', verborgen: true },
    { name: 'anfang_nicht_vor', titel: 'Anfang nicht früher als', art: 'datum', gruppe: 'Termine' },
    { name: 'unterbrechung', titel: 'Abschnitte (z. B. 3+(2)+4: 3 Tage, 2 Tage Pause, 4 Tage)', art: 'text', gruppe: 'Termine' },
    { name: 'fortschritt', titel: '% abgeschlossen', art: 'zahl', inListe: true, breite: 80, gruppe: 'Termine' },
    // Zeit und Stand wie bisher: fertig später als geplant, mit Grund (Auswahl oder eigener Text)
    { name: 'ueberzug', titel: 'Später fertig um … Arbeitstage', art: 'zahl', gruppe: 'Termine' },
    { name: 'ueberzug_grund', titel: 'Grund', art: 'auswahl', eigeneWerte: true, alsListe: true, gruppe: 'Termine', optionen: [
      { wert: '', titel: '–' }, { wert: 'leistung', titel: 'liegt an der Leistung' }, { wert: 'wetter', titel: 'Wetter' },
      { wert: 'firma', titel: 'Firma kam nicht / zu wenig Leute' }, { wert: 'bauherr', titel: 'Bauherrschaft / Änderungen' }, { wert: 'anders', titel: 'anderes' }] },
    { name: 'gewerk', titel: 'Gewerk', art: 'text', inListe: true, breite: 150, gruppe: 'Ausführung', vorschlagen: true },
    { name: 'vob', spalte: true, titel: 'Gewerk nach VOB/C', art: 'verweis', ziel: 'gewerk', gruppe: 'Ausführung' },
    { name: 'unternehmer', titel: 'Unternehmer', art: 'text', gruppe: 'Ausführung', vorschlagen: true },
    { name: 'firma', spalte: true, titel: 'Firma', art: 'verweis', ziel: 'kontakt', zuerst: { feld: 'gewerk', ziel: 'gewerk' }, gruppe: 'Ausführung' },
    { name: 'farbe', titel: 'Eigene Balkenfarbe', art: 'text', gruppe: 'Ausführung' },
    { name: 'abschnitt', spalte: true, titel: 'Bauphase', art: 'text', gruppe: 'Einordnung', vorschlagen: true },
    { name: 'teil', spalte: true, titel: 'Gebäudeteil', art: 'text', gruppe: 'Einordnung', vorschlagen: true },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'reihe', titel: 'Reihenfolge', art: 'zahl', verborgen: true },
    { name: 'ebene', titel: 'Gliederungsebene', art: 'zahl', verborgen: true },
    { name: 'kennung', titel: 'Kennung (Übernahme, Assistent)', art: 'text', verborgen: true },
    { name: 'aus_modell', titel: 'Woher die Stunden kommen', art: 'langtext', verborgen: true },
    { name: 'modell_vorher', titel: 'Vor der Änderung am Gebäudemodell', art: 'langtext', verborgen: true },
    { name: 'vorschlag', titel: 'Richtdauer laut Katalog', art: 'zahl', verborgen: true },   // für das Lernen des Leistungskatalogs (lernen.ts)
    { name: 'master', titel: 'Master (hat Kopien)', art: 'ja_nein', verborgen: true },
    { name: 'kopie_von', titel: 'Kopie von (Gegenstück im Master)', art: 'text', verborgen: true },
  ],
};

export const verknuepfung: ObjektModell = {
  ...basis, name: 'verknuepfung', titel: 'Verknüpfung', titelMehrzahl: 'Verknüpfungen', anzeigeFeld: 'art',
  felder: [
    ...zusammenhang,
    { name: 'von', titel: 'Vorgänger', art: 'verweis', ziel: 'vorgang', pflicht: true, inListe: true, gruppe: 'Verknüpfung' },
    { name: 'nach', titel: 'Nachfolger', art: 'verweis', ziel: 'vorgang', pflicht: true, inListe: true, gruppe: 'Verknüpfung' },
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: ARTEN, inListe: true, gruppe: 'Verknüpfung' },
    { name: 'abstand', titel: 'Zeitabstand in Arbeitstagen', art: 'zahl', inListe: true, gruppe: 'Verknüpfung' },
    { name: 'von_abschnitt', titel: 'ab Abschnitt des Vorgängers', art: 'zahl', verborgen: true },
    { name: 'nach_abschnitt', titel: 'zum Abschnitt des Nachfolgers', art: 'zahl', verborgen: true },
    { name: 'grund', titel: 'Warum', art: 'text', verborgen: true },
    { name: 'kennung', titel: 'Kennung', art: 'text', verborgen: true },
  ],
};

// Leistungskatalog: über den Katalog-Kanal, vom Büro ergänzbar. Der Terminplan nimmt von ihm Gewerk, Bauphase und Reihenfolge – und was nicht im Gebäudemodell steht (Trocknung, Abnahmen), mit seiner Dauer.
const katalogRechte = { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] };
export const leistungsvorlage: ObjektModell = {
  name: 'leistungsvorlage', titel: 'Leistung im Katalog', titelMehrzahl: 'Leistungskatalog', anzeigeFeld: 'name', rechte: katalogRechte,
  felder: [
    { name: 'name', titel: 'Leistung', art: 'text', pflicht: true, inListe: true, breite: 320, gruppe: 'Leistung' },
    { name: 'abschnitt', titel: 'Abschnitt', art: 'text', inListe: true, breite: 200, gruppe: 'Leistung' },
    { name: 'gewerk', titel: 'Gewerk', art: 'text', inListe: true, breite: 150, gruppe: 'Leistung' },
    { name: 'din', titel: 'VOB/C (ATV DIN)', art: 'text', inListe: true, breite: 110, gruppe: 'Leistung' },
    { name: 'dauer', titel: 'Richtdauer in Arbeitstagen', art: 'zahl', inListe: true, breite: 100, gruppe: 'Dauer' },
    { name: 'meilenstein', titel: 'Meilenstein', art: 'ja_nein', gruppe: 'Dauer' },
    { name: 'nicht_lernen', titel: 'Aus den Plänen keine Dauer mehr vorschlagen', art: 'ja_nein', gruppe: 'Dauer' },
    { name: 'wartezeit', titel: 'Wartezeit (Trocknung)', art: 'ja_nein', gruppe: 'Dauer' },
    { name: 'vorgaenger', titel: 'folgt auf (Kennungen, z. B. „mauer dach:aa:2“)', art: 'text', gruppe: 'Ablauf' },
    { name: 'gelernt_aus', titel: 'Pläne, aus denen die Richtdauer schon übernommen ist', art: 'text', verborgen: true },
    { name: 'nicht_lernen_vor', titel: 'nicht mehr als Vorgänger vorschlagen (Kennungen)', art: 'text', verborgen: true },
    { name: 'ohne_bruecke', titel: 'nicht überbrücken, wenn nicht gewählt', art: 'ja_nein', gruppe: 'Ablauf' },
    { name: 'info', titel: 'Hinweis', art: 'langtext', gruppe: 'Hinweis' },
    { name: 'reihe', titel: 'Reihenfolge', art: 'zahl', verborgen: true },
    { name: 'kennung', titel: 'Kennung', art: 'text', gruppe: 'Aus dem Katalog' },
  ],
};
/** Festgehaltenes Soll eines Plans (wie im bisherigen Bauzeitenplan): der Stand der Termine an einem Tag, blass unter dem
 *  laufenden Plan (Ist). Je Version gilt höchstens eines; ein neues ersetzt es (das alte bleibt, nicht mehr gültig).
 *  Festhalten und Zurücknehmen darf jede Rolle außer Gästen – in den Rechten der Rolle einschränkbar. Nicht Teil des
 *  Versionsbereichs: eine Kopie der Version beginnt ohne Soll. */
export const soll: ObjektModell = {
  name: 'soll', titel: 'Soll', titelMehrzahl: 'Soll-Stände', anzeigeFeld: 'name', projektFeld: 'projekt',
  rechte: { lesen: ALLE, schreiben: OHNE_GAST, loeschen: [] },
  felder: [
    ...zusammenhang,
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, inListe: true, breite: 220 },
    { name: 'begruendung', titel: 'Begründung', art: 'langtext' },
    { name: 'gilt', titel: 'Gilt', art: 'ja_nein', inListe: true, breite: 70 },
    { name: 'zurueck_grund', titel: 'Zurückgenommen, weil', art: 'langtext' },
    { name: 'stand', titel: 'Termine (JSON)', art: 'langtext', verborgen: true },   // [{ id, name, reihe, anfang, ende, gruppe }] – gerechnet beim Festhalten
  ],
};

export const bauzeitenplan: Beipackzettel = {
  id: 'bauzeitenplan',
  handy: 'ansicht',
  zeichen: 'plan',
  farbe: '#2f9e44',
  name: 'Bauzeitenplan',
  kurzname: 'Bauzeiten',
  version: '0.2.0',
  beschreibung: 'Balkenplan eines Projekts: Leistungen mit Dauer in Arbeitstagen, Verknüpfungen, Gruppen, Unterbrechungen, Arbeitskalender mit Feiertagen, kritischer Weg – in benannten Versionen.',
  braucht: ['projekte', 'kataloge', 'adressen'],
  objekte: [zeitplan, freierTag, vorgang, verknuepfung, soll, leistungsvorlage],
  ansichten: [
    { id: 'plan', titel: 'Balkenplan', abschnitt: 'Terminplan', zeichen: 'plan', objekt: 'vorgang', brauchtProjekt: true, hilfe: `Links die Leistungen, rechts die Balken. Anfang und Ende rechnet das Bauportal aus Projektanfang, Arbeitswoche, Feiertagen und den Vorgängern.

Eingeben wie gewohnt: Zelle anklicken und lostippen oder F2; Enter übernimmt, Tab geht zur nächsten Spalte, Esc bricht ab. Dauer „5“, „5t“, „2w“, „0“ = Meilenstein. Vorgänger „3;4AA+2t;5EE-1t“ (Zeilennummer, Art EA/AA/EE/AE, Abstand). Ein Datum bei Anfang setzt „nicht früher als“.

Einfg fügt unter der Markierung ein, ebenso „Leistung“ in der Menüleiste; auf freier Fläche im Balkenplan ziehen legt eine Leistung genau dort an, Entf löscht – mit „Autom. verknüpfen“ rückt die Kette nach. Alt+Umschalt+→/← gliedert ein und aus, Alt+Umschalt+↑/↓ verschiebt.

Mit der Maus: Balken ziehen verschiebt, rechte Kante ziehen ändert die Dauer, den Punkt am Balkenende auf eine andere Leistung ziehen verknüpft. Rechtsklick auf einen Balken: unterbrechen, Anfang wieder automatisch; auf einen Pfeil: Art ändern, löschen. Strg+Mausrad zoomt.

„Gebäudemodell“ macht den Plan aus dem Gebäudemodell: je Arbeit eines Gewerks ein Balken, die Dauer aus den Stunden der Positionen (zwei Leute, acht Stunden am Tag – änderbar). Ändert sich das Modell, folgt der Plan; was du selbst setzt, bleibt.

 „Drucken / PDF“ bis A0; „Export / Import“ für Excel, MS Project und Sicherungen.` },
    { id: 'ablauf', titel: 'Ablauf der Teile', abschnitt: 'Terminplan', zeichen: 'ablauf', objekt: 'vorgang', brauchtProjekt: true, hilfe: 'Je Gebäudeteil eine Kiste mit Zeitraum und Leistungen; Pfeile zeigen, welcher Teil auf welchen folgt. Vom Punkt rechts an einer Kiste auf eine andere ziehen verknüpft sie (Ende → Anfang), Rechtsklick auf einen Pfeil löst ihn. Klick auf eine Kiste zeigt ihre erste Leistung.' },
    { id: 'beteiligte', titel: 'Gewerke & Firmen', abschnitt: 'Beteiligte', zeichen: 'personen', objekt: 'projekt_kontakt', brauchtProjekt: true },
    { id: 'leistungen', titel: 'Leistungskatalog', abschnitt: 'Vorlagen', zeichen: 'katalog', objekt: 'leistungsvorlage', baum: ['abschnitt'] },
    { id: 'abhaengigkeiten', titel: 'Abhängigkeiten', abschnitt: 'Vorlagen', zeichen: 'ablauf', objekt: 'leistungsvorlage',
      hilfe: 'Eine Leistung des Katalogs in der Mitte – links ihre Vorgänger, rechts ihre Nachfolger. Eine Leistung aus der Liste links auf eine Seite ziehen oder „＋ Vorgänger …“ / „＋ Nachfolger …“ verknüpft; ✕ löst; ein Klick auf den Pfeil wechselt Ende → Anfang / Anfang → Anfang. Unten die Probe: die Gesamtbauzeit für ein Beispielgebäude.' },
    // wie bisher: beide öffnen ein Fenster über dem Plan (ui/arbeitszeit.tsx)
    { id: 'projektinfo', titel: 'Projektinformationen', abschnitt: 'Projekt', zeichen: 'info', brauchtProjekt: true, fenster: true },
    { id: 'frei', titel: 'Arbeitszeit & Feiertage', abschnitt: 'Projekt', zeichen: 'arbeitszeit', brauchtProjekt: true, fenster: true },
  ],
  kataloge: [{ id: 'leistungen', titel: 'Leistungen für den Bauzeitenplan', objekt: 'leistungsvorlage' }],
  versionen: [{ bereich: 'bauzeitenplan', titel: 'Bauzeitenplan', wege: ['kopie', 'leer', 'projekt'], danach: 'Aus dem Gebäudemodell entsteht der Terminplan danach mit einem Klick: „Gebäudemodell“ in der Menüleiste, dann „Terminplan erzeugen“.' }],
};
