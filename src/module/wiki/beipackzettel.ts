// Modul Wiki (wie im bisherigen Bauportal, besprochen am 13.11.2026): was das Büro auf Baustellen und beim Planen gelernt hat.
// Ablauf eines Eintrags: gesammelt (aus jeder App über „?“ → „Erkenntnis fürs Wiki“, oder hier angelegt) → fachlich geprüft durch
// eine Person mit dem Recht, Prüfungen anzulegen (Rechte in der Datenbank, ab Werk die Büroleitung). Ändert jemand Titel oder Text
// eines geprüften Eintrags, ist er wieder zu prüfen – die Prüfung gilt für die Fassung, die geprüft wurde (wiki.ts).
// Später (eigene Stufen): Hinweise aus geprüften Einträgen in den Apps, Runden mit KI (Sammeln, Vorsichten, Auswerten).
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { OHNE_GAST } from '../../kern/rechte';

/** Kapitel ab Werk (wie bisher); ein neuer Eintrag ist zunächst nicht eingeordnet. */
export const OHNE_KAPITEL = 'offen';
export const KAPITEL = ['Abdichtung', 'Ausbau', 'Ausschreibung & Vergabe', 'Bauablauf', 'Brandschutz', 'Fenster & Türen', 'Haustechnik', 'Planung',
  'Recht & VOB', 'Tragwerk', 'Wärmeschutz', 'Sonstiges'];

export const wikiEintrag: ObjektModell = {
  name: 'wiki_eintrag', titel: 'Wiki-Eintrag', titelMehrzahl: 'Wiki-Einträge', anzeigeFeld: 'titel', ersatzName: ['text'], sortierFeld: 'titel',
  rechte: { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: ['bueroleitung'] },
  felder: [
    // ab Werk „noch nicht eingeordnet“; eigene Kapitel wie bisher möglich
    { name: 'kapitel', titel: 'Kapitel', art: 'auswahl', eigeneWerte: true, inListe: true, breite: 180, kartenBreite: 3, gruppe: 'Eintrag',
      optionen: [{ wert: OHNE_KAPITEL, titel: 'noch nicht eingeordnet' }, ...KAPITEL.map((k) => ({ wert: k, titel: k }))] },
    { name: 'titel', titel: 'Titel', art: 'text', inListe: true, breite: 320, gruppe: 'Eintrag' },
    { name: 'text', titel: 'Was wir gelernt haben', art: 'langtext', pflicht: true, gruppe: 'Eintrag' },
    { name: 'stichworte', titel: 'Stichwörter', art: 'schlagworte', spalte: true, breite: 220, gruppe: 'Eintrag' },
    { name: 'projekte', titel: 'Aus den Projekten', art: 'mehrfach', ziel: 'projekt', spalte: true, breite: 220, gruppe: 'Herkunft' },
    { name: 'quelle', titel: 'Woher (App, Bericht, Mail …)', art: 'text', spalte: true, breite: 200, gruppe: 'Herkunft' },
    { name: 'von', titel: 'Festgehalten von', art: 'verweis', ziel: 'benutzer', spalte: true, breite: 160, gruppe: 'Herkunft' },
    { name: 'am', titel: 'Festgehalten am', art: 'datum', spalte: true, breite: 110, gruppe: 'Herkunft' },
    // Ordner der Dateien (wie bisher): „Büro/Wiki/<Ordner>“ – beim ersten Öffnen der Dateien aus dem Titel festgelegt, danach fest
    { name: 'ordner', titel: 'Ordner der Dateien', art: 'text', verborgen: true },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Fachliche Prüfung eines Eintrags: gilt für die geprüfte Fassung (Prüfsumme über Titel und Text). Anlegen dürfen ab Werk nur Büroleitung
 *  (und Administrator:innen) – in der Verwaltung änderbar. */
export const wikiPruefung: ObjektModell = {
  name: 'wiki_pruefung', titel: 'Prüfung', titelMehrzahl: 'Prüfungen', anzeigeFeld: 'am', sortierFeld: 'am',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'eintrag', titel: 'Eintrag', art: 'verweis', ziel: 'wiki_eintrag', pflicht: true, inListe: true, breite: 300 },
    { name: 'fassung', titel: 'Geprüfte Fassung', art: 'text', verborgen: true },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
    { name: 'von', titel: 'Geprüft von', art: 'verweis', ziel: 'benutzer', inListe: true, breite: 160 },
    { name: 'am', titel: 'Geprüft am', art: 'datum', inListe: true, breite: 110 },
  ],
};

export const wiki: Beipackzettel = {
  id: 'wiki',
  zeichen: 'wiki',
  farbe: '#ca8a04',
  name: 'Wiki',
  version: '0.1.0',
  beschreibung: 'Was das Büro gelernt hat – nach Kapiteln, fachlich geprüft, aus jeder App über „?“ → „Erkenntnis fürs Wiki“.',
  braucht: ['projekte'],
  handy: 'ansicht',   // wie bisher: ansehen und Handgriffe, Neues am Rechner
  objekte: [wikiEintrag, wikiPruefung],
  ansichten: [
    { id: 'eintraege', titel: 'Wiki', abschnitt: 'Wiki', zeichen: 'wiki', objekt: 'wiki_eintrag', baum: ['kapitel'], baumZiehen: true,   // wie bisher: Einträge in ein anderes Kapitel ziehen
      hilfe: 'Was das Büro auf Baustellen und beim Planen gelernt hat – nach Kapiteln. Neue Erkenntnisse kommen aus jeder App über „?“ → „Erkenntnis fürs Wiki“ oder hier über „Neu“. In ein anderes Kapitel: Einträge per Drag & Drop auf das Kapitel links ziehen.\n\nEin Eintrag ist „zu prüfen“, bis ihn jemand mit Prüfrecht (ab Werk die Büroleitung) in seiner Karte fachlich prüft. Ändert sich danach Titel oder Text, ist er wieder zu prüfen.' },
    // Dateien eines Eintrags (wie bisher): auf dem Dateiserver unter „Büro/Wiki/<Ordner>“ – geöffnet aus der Karte
    { id: 'dateien', titel: 'Dateien des Eintrags', abschnitt: 'Wiki', zeichen: 'dateien', imMenue: false,
      hilfe: 'Fotos, Skizzen und Unterlagen zu einem Wiki-Eintrag – auf dem Dateiserver unter „Büro/Wiki/<Titel>“. Dokumente hineinziehen legt sie ab.' },
  ],
  ausdrucke: [{
    // das ganze Wiki (bzw. die gefilterte Liste) zum Weitergeben
    id: 'wiki.liste', titel: 'Wiki', objekt: 'wiki_eintrag', verzeichnis: true,
    dateiname: 'Wiki {filter} {datum}', fuss: '{buero} · Wiki vom {datum}',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Wiki', unter: '{filter} · {anzahl}' },
      { id: 'liste', art: 'verzeichnis', titel: 'Einträge', spalten: ['kapitel', 'titel', 'text', 'stichworte'] },
    ],
  }],
};
