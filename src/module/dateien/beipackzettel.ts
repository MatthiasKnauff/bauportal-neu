// Modul Pläne und Dateien: der Projektordner auf dem Dateiserver – die Ansicht dazu bringt die Oberfläche mit (ui/dateien.tsx).
import type { Ablagerolle } from '../../kern/ablageordner';
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { ALLE, PROJEKTARBEIT } from '../../kern/rechte';
import { FORMEN, FORM_TITEL } from '../../kern/skizze';

const SKIZZIEREN = ['bueroleitung', 'bauleitung', 'mitarbeiter'];
const rechte = PROJEKTARBEIT;

/** Ein abgelegtes Dokument (PDF, Scan, Foto): Das Original liegt im Projektordner (auf dem Testserver im Speicher des Bauportals),
 *  im Bauportal nur das Vorschaubild. Gehört es zu einem Eintrag (Rechnung, Angebot …), steht der als Bezug dabei. */
export const dokument: ObjektModell = {
  name: 'dokument', titel: 'Dokument', titelMehrzahl: 'Dokumente', anzeigeFeld: 'name', projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'name', titel: 'Dateiname', art: 'text', pflicht: true, inListe: true, breite: 320, gruppe: 'Dokument' },
    { name: 'art', titel: 'Art', art: 'text', inListe: true, breite: 160, gruppe: 'Dokument' },
    { name: 'eingang', titel: 'Eingang', art: 'datum', inListe: true, breite: 110, gruppe: 'Dokument' },
    { name: 'ort', titel: 'Original liegt', art: 'auswahl', inListe: true, breite: 170, gruppe: 'Ablage', nurLesen: true, optionen: [{ wert: 'ablage', titel: 'im Projektordner' }, { wert: 'bauportal', titel: 'im Bauportal' }] },   // setzt der Server beim Ablegen – umstellen hieße das Original am falschen Ort suchen (15.12.2026)
    { name: 'pfad', titel: 'Pfad des Originals', art: 'text', gruppe: 'Ablage', nurLesen: true },
    { name: 'groesse', titel: 'Größe (Bytes)', art: 'zahl', gruppe: 'Ablage', nurLesen: true },
    { name: 'quelle', titel: 'Aus dem Eingangsordner', art: 'text', verborgen: true },
    { name: 'bezug_objekt', titel: 'Gehört zu (Art)', art: 'text', verborgen: true },
    { name: 'bezug', titel: 'Gehört zu', art: 'text', verborgen: true },
  ],
};

/** Ein Strich einer Skizze (E3/E4, 27.11.2026): eigene Ebene über einem Ausdruck oder einer PDF-Datei, je Strich ein Eintrag mit
 *  Absender und Zeit – so gilt Rückgängig je Strich und mehrere skizzieren gleichzeitig über den Abgleich. Maße: kern/skizze.ts. */
/** Einladung zum gemeinsamen Skizzieren (wie bisher): die eingeladene Person sieht in jeder App einen Hinweis „Mitmachen · Später“ –
 *  nur für sie (eigenFeld); angelegt vom Programm im Namen der einladenden Person (server/skizze.ts). */
export const skizzeEinladung: ObjektModell = {
  name: 'skizze_einladung', titel: 'Einladung zum Skizzieren', titelMehrzahl: 'Einladungen zum Skizzieren', anzeigeFeld: 'name', sortierFeld: 'zeit', eigenFeld: 'an',
  rechte: { lesen: ALLE, schreiben: ALLE, loeschen: ALLE },
  felder: [
    { name: 'an', titel: 'An', art: 'verweis', ziel: 'benutzer', pflicht: true },
    { name: 'von', titel: 'Von', art: 'verweis', ziel: 'benutzer' },
    { name: 'ziel', titel: 'Skizziert auf', art: 'text', pflicht: true },
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt' },
    { name: 'name', titel: 'Was', art: 'text' },
    { name: 'zeit', titel: 'Zeit', art: 'text' },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein' },
  ],
};
export const skizzenstrich: ObjektModell = {
  name: 'skizzenstrich', titel: 'Skizzenstrich', titelMehrzahl: 'Skizzenstriche', anzeigeFeld: 'form', sortierFeld: 'zeit', projektFeld: 'projekt',
  rechte: { lesen: ALLE, schreiben: SKIZZIEREN, loeschen: SKIZZIEREN },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'ziel', titel: 'Skizziert auf', art: 'text', pflicht: true, inListe: true, breite: 240 },
    { name: 'anker', titel: 'Hängt an', art: 'text', pflicht: true },
    { name: 'form', titel: 'Form', art: 'auswahl', inListe: true, breite: 100, optionen: FORMEN.map((f) => ({ wert: f, titel: FORM_TITEL[f] })) },
    { name: 'farbe', titel: 'Farbe', art: 'text' },
    { name: 'punkte', titel: 'Punkte', art: 'langtext', verborgen: true },
    { name: 'text', titel: 'Text', art: 'text' },
    { name: 'bild', titel: 'Unterschrift (Bild)', art: 'text', verborgen: true },
    { name: 'von', titel: 'Von', art: 'verweis', ziel: 'benutzer', inListe: true, breite: 160 },
    { name: 'partner', titel: 'Von (Partnerportal)', art: 'verweis', ziel: 'freigabe', inListe: true, breite: 160 },   // Strich einer Partner:in über ihren Link
    { name: 'partner_name', titel: 'Name (Partnerportal)', art: 'text', verborgen: true },   // beim Öffnen des Links eingetragen (18.12.2026)
    { name: 'zeit', titel: 'Zeit', art: 'text', inListe: true, breite: 150 },
  ],
};

// Planversand (wie bisher, 02.12.2026): Einstellungen der Plannummerierung (planname.ts), Gewerk je Plan von Hand, Planversandliste.
export const PLAN_EINSTELLUNG_ID = '00000000-0000-4000-8000-0000000b1a17';
export const planEinstellung: ObjektModell = {
  name: 'plan_einstellung', titel: 'Einstellungen Planversand', titelMehrzahl: 'Einstellungen Planversand', anzeigeFeld: 'stellen', einzeln: PLAN_EINSTELLUNG_ID,
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: [] },
  felder: [
    { name: 'stellen', titel: 'Bedeutung der Stellen der Plannummer, z. B. 5.1.1.2 (leer: phase, variante, planart, lfd)', art: 'text', gruppe: 'Plannummer' },
    { name: 'phasen', titel: 'Phasen (je Zeile „Ziffer = Name“, leer: ab Werk)', art: 'langtext', gruppe: 'Plannummer' },
    { name: 'planarten', titel: 'Planarten (je Zeile „Ziffer = Name“, leer: ab Werk)', art: 'langtext', gruppe: 'Plannummer' },
    { name: 'kennungen', titel: 'Kennungen → Gewerk (je Zeile „ELT = Elektro“, leer: ab Werk)', art: 'langtext', gruppe: 'Gewerk erkennen' },
    { name: 'stichworte', titel: 'Stichworte im Plantitel → Gewerk (je Zeile „Gewerk = wort, wort“, leer: ab Werk)', art: 'langtext', gruppe: 'Gewerk erkennen' },
    { name: 'max_mb', titel: 'Anhänge höchstens (MB, leer: 20)', art: 'zahl', kartenBreite: 2, gruppe: 'Versand' },
    { name: 'betreff', titel: 'Betreff der Mail (leer: ab Werk)', art: 'text', gruppe: 'Versand' },
    { name: 'text', titel: 'Text der Mail (leer: ab Werk; {planliste} {anrede} {bauvorhaben} {projekt} {signatur})', art: 'langtext', gruppe: 'Versand' },
  ],
};
/** Gewerk eines Plans von Hand (wie bisher „zugeordnet“) – je Projekt und Plan (Schlüssel aus Projekt, Kennung und Nummer). */
export const planGewerk: ObjektModell = {
  name: 'plan_gewerk', titel: 'Gewerk eines Plans', titelMehrzahl: 'Gewerke der Pläne', anzeigeFeld: 'gewerk', projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'plan', titel: 'Plan', art: 'text', pflicht: true, inListe: true, breite: 220 },
    { name: 'gewerk', titel: 'Gewerk', art: 'text', inListe: true, breite: 180 },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },   // Umzug aus dem bisherigen Bauportal (altplaene.ts)
  ],
};
/** Planfreigabe (08.12.2026 – neu): je Plan und Index der Prüfvermerk des Büros – freigegeben, mit Anmerkungen oder zurückgewiesen,
 *  mit Tag und Person. Ein neuer Index beginnt ohne Vermerk. */
export const PLAN_FREIGABEN = [{ wert: 'frei', titel: 'freigegeben', kurz: '✓' }, { wert: 'anmerkung', titel: 'freigegeben mit Anmerkungen', kurz: '✓*' }, { wert: 'zurueck', titel: 'zurückgewiesen', kurz: '✗' }];
export const planFreigabe: ObjektModell = {
  name: 'plan_freigabe', titel: 'Planfreigabe', titelMehrzahl: 'Planfreigaben', anzeigeFeld: 'plan', projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'plan', titel: 'Plan', art: 'text', pflicht: true },
    { name: 'index', titel: 'Index', art: 'text' },
    { name: 'stand', titel: 'Prüfvermerk', art: 'auswahl', optionen: PLAN_FREIGABEN.map(({ wert, titel }) => ({ wert, titel })), pflicht: true },
    { name: 'am', titel: 'am', art: 'datum' },
    { name: 'von', titel: 'durch', art: 'verweis', ziel: 'benutzer' },
    { name: 'notiz', titel: 'Anmerkung', art: 'text' },
  ],
};
/** Pläne eines Projekts (wie bisher „plaene:<Projekt>“ und „plaene:stand“): welche Ordner die Planliste nicht liest (ab Werk die
 *  Foto- und Bautagebuch-Ordner) und der Stand der letzten Einlesung – je Plan der neueste PDF-Stand (planStandText) für die
 *  Zu-tun-Regel „Pläne nicht versendet“. Den Stand schreibt die Ansicht Pläne, wenn er sich geändert hat. */
export const planProjekt: ObjektModell = {
  name: 'plan_projekt', titel: 'Pläne des Projekts', titelMehrzahl: 'Pläne der Projekte', anzeigeFeld: 'projekt', projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'aus_eigen', titel: 'Ordner selbst gewählt', art: 'ja_nein' },   // nein: ab Werk (Fotos, Bautagebuch, Papierkorb)
    { name: 'aus', titel: 'Ordner ohne Pläne (je Zeile ein Pfad)', art: 'langtext' },
    { name: 'plaene', titel: 'Pläne (neuester PDF-Stand je Plan)', art: 'langtext', grenze: 2_000_000 },   // führt das Programm (je Plan eine Zeile) – bei vielen Hundert Plänen weit über 20000 Zeichen
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },   // Umzug aus dem bisherigen Bauportal (altplaene.ts)
  ],
};
/** Ein Planversand (wie bisher die Planversandliste): wer wann welche Pläne mit welchem Index an wen geschickt hat. */
export const planversand: ObjektModell = {
  name: 'planversand', titel: 'Planversand', titelMehrzahl: 'Planversandliste', anzeigeFeld: 'betreff', sortierFeld: 'datum', projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 110 },
    { name: 'art', titel: 'Art', art: 'auswahl', inListe: true, breite: 120, optionen: [{ wert: 'plaene', titel: 'Pläne' }, { wert: 'plot', titel: 'Plotauftrag' }] },
    { name: 'empfaenger', titel: 'Empfänger:innen', art: 'text', inListe: true, breite: 260 },
    { name: 'betreff', titel: 'Betreff', art: 'text', inListe: true, breite: 260 },
    { name: 'plaene', titel: 'Pläne', art: 'langtext', inListe: true, breite: 360 },   // je Zeile ein Plan (planzeile)
    { name: 'dateien', titel: 'Dateien', art: 'langtext', verborgen: true },   // je Zeile der Dateiname des PDFs – für „versendet“ in der Planliste
    { name: 'von', titel: 'Von', art: 'verweis', ziel: 'benutzer', inListe: true, breite: 150 },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },   // Umzug aus dem bisherigen Bauportal (altplaene.ts)
  ],
};

// Rollen im Projektordner (Entscheidung 27.11.2026): ab Werk wie im Projektordner A481 des bisherigen Bauportals –
// „{projekt}“ ist die Projektnummer, mit der dort jeder Hauptordner beginnt. Alle Apps nennen diese Rollen.
export const ABLAGEROLLEN: Ablagerolle[] = [
  { id: 'baugenehmigung', titel: 'Baugenehmigung und Bescheide', ordner: '{projekt} 1. Leistungsphasen 1-4/Baugenehmigung' },
  { id: 'kosten', titel: 'Kostenermittlungen', ordner: '{projekt} 1. Leistungsphasen 1-4/Kosten' },
  { id: 'lv', titel: 'Leistungsverzeichnisse je Gewerk', ordner: '{projekt} 2. Ausschreibung/Leistungsverzeichnisse/LV {gewerk}' },
  { id: 'ausschreibung', titel: 'Ausschreibung (Listen)', ordner: '{projekt} 2. Ausschreibung' },
  { id: 'angebote', titel: 'Angebote je Gewerk', ordner: '{projekt} 2. Ausschreibung/Angebote/Angebote {gewerk}' },
  // Entscheidung 07.12.2026: was bisher feste Ordner anlegte, geht über diese Rollen (Unterlagen und Unterschrift aus dem Partnerportal …)
  { id: 'angebot_unterlagen', titel: 'Unterlagen zum Angebot (Partnerportal)', ordner: '{projekt} 2. Ausschreibung/Angebote/Angebote {gewerk}/{firma}' },
  { id: 'fotos_lv', titel: 'Fotos an LV-Positionen', ordner: '{projekt} 2. Ausschreibung/Leistungsverzeichnisse/LV {gewerk}/Fotos' },
  { id: 'vertraege', titel: 'Aufträge und Bauverträge', ordner: '{projekt} 3. Aufträge -Bauverträge' },
  { id: 'rechnungspruefung', titel: 'Rechnungsprüfung je Firma', ordner: '{projekt} 4. Durchführung/Rechnungsprüfung/{firma}' },
  { id: 'nachtraege', titel: 'Nachträge je Firma', ordner: '{projekt} 4. Durchführung/Rechnungsprüfung/{firma}/Nachträge' },
  { id: 'abnahmen', titel: 'Abnahmen und Mängel', ordner: '{projekt} 4. Durchführung/Abnahmen + Mängel' },
  { id: 'brandschutz', titel: 'Brandschutzunterlagen je Firma', ordner: '{projekt} 4. Durchführung/Brandschutzunterlagen/{firma}' },
  { id: 'bauzeitenplan', titel: 'Bauzeitenplan', ordner: '{projekt} 4. Durchführung/Bauzeitenplan' },
  { id: 'gespraechsnotizen', titel: 'Gesprächsnotizen', ordner: '{projekt} 4. Durchführung/Gesprächsnotizen' },   // Wunsch 15.12.2026
  { id: 'protokolle', titel: 'Protokolle', ordner: '{projekt} 5. Protokolle' },
  { id: 'bautagebuch', titel: 'Bautagebuch', ordner: '{projekt} 8. Fotos + Bautagebuch/Bautagebuch' },
  { id: 'fotos_bautagebuch', titel: 'Fotos im Bautagebuch (je Bericht)', ordner: '{projekt} 8. Fotos + Bautagebuch/Fotos/{datum} Bericht {nr}' },
  { id: 'fotos', titel: 'Fotos an anderen Einträgen (je Art)', ordner: '{projekt} 8. Fotos + Bautagebuch/Fotos/{art}' },
  { id: 'plaene', titel: 'Pläne', ordner: '{projekt} 9. Pläne' },
  { id: 'skizzen', titel: 'Skizzen (ohne Original im Projekt)', ordner: '{projekt} 9. Pläne/Skizzen' },
  { id: 'waermeschutz', titel: 'Wärmeschutznachweise', ordner: '{projekt} 10. Statik, Bodengutachten, EnEV/EnEV' },
  { id: 'statik', titel: 'Statik und Bescheinigungen', ordner: '{projekt} 10. Statik, Bodengutachten, EnEV/Statik/Bescheinigungen' },
  { id: 'honorar', titel: 'Honorarrechnungen und Architektenvertrag', ordner: '{projekt} Honorar + Vertrag' },
  { id: 'eingang', titel: 'Sonstiges (Eingang)', ordner: 'Eingang' },
];

/** Was die Verwaltung je Rolle eingestellt hat: eigener Ordner (Platzhalter wie ab Werk), auf Wunsch fest. */
export const ablageregel: ObjektModell = {
  name: 'ablageregel', titel: 'Ablageordner', titelMehrzahl: 'Ablageordner', anzeigeFeld: 'rolle',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'rolle', titel: 'Rolle', art: 'text', pflicht: true, inListe: true, breite: 220 },
    { name: 'ordner', titel: 'Ordner im Projektordner', art: 'text', inListe: true, breite: 360 },
    { name: 'fest', titel: 'fest (nicht nur Vorschlag)', art: 'ja_nein', inListe: true, breite: 90 },
  ],
};
/** Eine andere Wahl beim Ablegen: das Projekt merkt sie sich je Dokumentart (und je Firma/Gewerk) und schlägt sie wieder vor. */
export const ablagewahl: ObjektModell = {
  name: 'ablagewahl', titel: 'Gemerkter Ablageordner', titelMehrzahl: 'Gemerkte Ablageordner', anzeigeFeld: 'ordner', projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'art', titel: 'Dokumentart', art: 'text', pflicht: true, inListe: true, breite: 160 },
    { name: 'bezug', titel: 'Firma bzw. Gewerk', art: 'text', inListe: true, breite: 160 },
    { name: 'ordner', titel: 'Ordner', art: 'text', pflicht: true, inListe: true, breite: 360 },
  ],
};

// Die Originale bleiben auf dem Dateiserver. Dieses Modul zeigt den Ordner des gewählten Projekts;
// es bringt keine eigenen Objekte mit. Sichtbar ist, was der Benutzer am Projekt sehen darf.
export const dateien: Beipackzettel = {
  id: 'dateien',
  handy: 'ansicht',
  zeichen: 'dateien',
  farbe: '#0c9c8c',
  name: 'Pläne und Dateien',
  kurzname: 'Pläne',
  version: '0.1.0',
  beschreibung: 'Der Projektordner auf dem Dateiserver: durchblättern, ansehen, herunterladen.',
  braucht: ['projekte'],
  objekte: [dokument, ablageregel, ablagewahl, skizzenstrich, skizzeEinladung, planEinstellung, planGewerk, planFreigabe, planProjekt, planversand],
  ablagerollen: ABLAGEROLLEN,
  // Planversandliste wie bisher als PDF (quer): wer wann welche Pläne an wen
  ausdrucke: [{
    id: 'dateien.planversandliste', titel: 'Planversandliste', objekt: 'planversand', verzeichnis: true, format: 'quer',
    dateiname: 'Planversandliste {filter} {datum}', fuss: '{buero} · Planversandliste vom {datum}', rolle: 'plaene',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Planversandliste', unter: '{filter} · {anzahl}' },
      { id: 'liste', art: 'verzeichnis', titel: 'Versand', spalten: ['datum', 'empfaenger', 'plaene', 'art', 'von'] },
    ],
  }],
  // Arten ohne eigene App (Entscheidung E2, 27.11.2026) – „Schaden / Versicherung“ bleibt Sonstiges Dokument mit Ordnerwahl
  dokumentarten: [
    { art: 'dokument', titel: 'Sonstiges Dokument', rolle: 'eingang', ansichten: ['alle', 'dokumente'], merkmale: [] },
    { art: 'bescheid', titel: 'Bescheid der Behörde', rolle: 'baugenehmigung',
      merkmale: ['baugenehmigung', 'gebührenbescheid', 'bescheid', 'zwangsgeld', 'bauzustandsbesichtigung', 'bauaufsicht', 'rechtsbehelfsbelehrung'] },
    { art: 'protokoll', titel: 'Protokoll', rolle: 'protokolle', merkmale: ['protokoll', 'baubesprechung', 'niederschrift', 'teilnehmer', 'verteiler'] },
    { art: 'pruefbericht', titel: 'Prüfbericht / Bescheinigung Statik', rolle: 'statik',
      merkmale: ['prüfbericht', 'standsicherheit', 'stichprobenhafte kontrolle', 'prüfingenieur', 'prüfsachverständig', 'tragwerk'] },
    { art: 'skizze', titel: 'Skizze / Detail der Firma', rolle: 'plaene', merkmale: ['skizze', '\\bdetail\\b', 'werkplan', 'montageplan', 'maßstab'] },
  ],
  ansichten: [
    // „Ordner“ und „Alle Dateien“ zusammengelegt (Entscheidung 18.12.2026): Ordnerbaum links, die Liste mit allen Filtern, „Neu“ für Datei und Ordner
    { id: 'alle', titel: 'Dateien', abschnitt: 'Dateien', zeichen: 'dateien', brauchtProjekt: true,
      hilfe: 'Alle Dateien des Projektordners mit allen Unterordnern – links filtern nach Art, Zeitraum und Ordner – mehrere Werte verknüpfen (ODER, UND), ein Klick auf einen Filter im Kasten schließt ihn aus (NICHT); oben suchen (Name oder Ordner) oder beim Tippen einen Filter vorschlagen lassen. Neueste zuerst. Ein Klick zeigt rechts die Datei, ein Doppelklick öffnet sie.' },
    { id: 'eingang', titel: 'Eingang (Scans)', abschnitt: 'Dateien', zeichen: 'datei_hoch',
      hilfe: 'Der Eingangsordner auf dem Dateiserver (Verwaltung → Ablage), z. B. Scans vom Kopierer: je Datei „Ablegen“ – erkannt wird wie beim Hineinziehen; danach wandert der Scan in den Unterordner „verarbeitet“.' },
    { id: 'doppelt', titel: 'Doppelte Dateien', abschnitt: 'Dateien', zeichen: 'liste', brauchtProjekt: true,
      hilfe: 'Aufräumliste: Dateien mit gleichem Inhalt im Projektordner und was am Portal vorbei geändert wurde. „Projektordner abgleichen“ liest den Ordner neu – umbenannte oder verschobene Dateien erkennt das Bauportal am Inhalt, die Einträge folgen ihnen.' },
    { id: 'dokumente', titel: 'Abgelegte Dokumente', abschnitt: 'Dateien', zeichen: 'datei_hoch', objekt: 'dokument', baum: ['art'], brauchtProjekt: true,
      hilfe: 'Alles, was ins Fenster gezogen oder aus dem Eingangsordner übernommen wurde – mit Vorschau und Original.' },
    { id: 'plaene', titel: 'Pläne', abschnitt: 'Pläne', zeichen: 'plan', brauchtProjekt: true,
      hilfe: 'Die Pläne aus dem Projektordner nach der Plannummerierung des Büros (wie bisher): je Plan der neueste Index vorn, ältere Stände mit „ältere Stände zeigen“, CAD-Dateien gleicher Nummer dazu. Das Gewerk kommt aus der Kennung (ELT, FL …) oder aus Stichworten im Titel – in der Spalte Gewerk von Hand ändern. Pläne anhaken, dann „Versenden …“: die Firmen des Projekts mit passendem Gewerk sind vorgewählt; oder „Plotauftrag …“ an einen Plotdienst. Jeder Versand steht in der Planversandliste.' },
    { id: 'planversand', titel: 'Planversandliste', abschnitt: 'Pläne', zeichen: 'senden', objekt: 'planversand', brauchtProjekt: true,
      hilfe: 'Wer wann welche Pläne mit welchem Index bekommen hat – je Projekt, neueste zuerst. Drucken über die Menüleiste.' },
    // „Mein Ordner“ (wie bisher, GO 19.11.2026): der eigene Ordner unter den Benutzerordnern – unabhängig vom Projekt, nur für die Person selbst;
    // seit 18.12.2026 im Abschnitt Dateien (der eigene Kasten „Benutzerordner – Name“ war doppelt)
    { id: 'ich', titel: 'Mein Ordner', abschnitt: 'Dateien', zeichen: 'dateien',
      hilfe: 'Dein eigener Ordner auf dem Dateiserver (unter Mein Konto gewählt) – nur du siehst ihn, auch Administrator:innen nicht. Wie „Alle Dateien“: ansehen, kopieren und verschieben – auch in ein Projekt und aus einem Projekt hierher –, Papierkorb mit Wiederherstellen.' },
  ],
};
