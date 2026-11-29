// Modul Post & Vorgänge (wie im bisherigen Bauportal, App „Aufgaben“): was auf der Baustelle mit wem besprochen, angeordnet oder
// festgestellt wurde – je Vorgang ein Eintrag mit Art, Firma, Text und Dokumenten (Fotos, Scans über die Dokumentablage), auf Wunsch
// als PDF an die Firma (per Mail über den Postausgang). Verlauf und „Alles offen“ bringt die Oberfläche mit.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { OHNE_GAST } from '../../kern/rechte';

/** Arten wie bisher – mit dem Satz, der im Schreiben an die Firma vor dem Text steht ({projekt} wird eingesetzt). */
export const VORGANGSARTEN: { wert: string; titel: string; satz: string }[] = [
  { wert: 'telefon', titel: 'Telefonnotiz', satz: '' },
  { wert: 'gespraech', titel: 'Gesprächsnotiz', satz: '' },
  { wert: 'akten', titel: 'Aktennotiz', satz: '' },
  { wert: 'anordnung', titel: 'Anordnung', satz: 'zum Bauvorhaben {projekt} ordnen wir Folgendes an (§ 4 Abs. 1 Nr. 3 VOB/B):' },
  { wert: 'behinderung', titel: 'Behinderung (§ 6 VOB/B)', satz: 'zum Bauvorhaben {projekt} halten wir folgende Behinderung des Bauablaufs fest:' },
  { wert: 'bedenken', titel: 'Bedenken (§ 4 Abs. 3 VOB/B)', satz: 'zum Bauvorhaben {projekt} halten wir folgende Bedenken gegen die vorgesehene Art der Ausführung fest:' },
  { wert: 'begehung', titel: 'Begehung', satz: 'anbei das Protokoll der Begehung zum Bauvorhaben {projekt}:' },
  { wert: 'sonst', titel: 'Sonstiges', satz: '' },
];

const rechte = { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung'] };

// Name „postvorgang“: „vorgang“ ist der Vorgang im Bauzeitenplan
export const postvorgang: ObjektModell = {
  name: 'postvorgang', titel: 'Vorgang', titelMehrzahl: 'Vorgänge', anzeigeFeld: 'betreff', ersatzName: ['art', 'datum'], sortierFeld: 'datum',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'art', titel: 'Art', art: 'auswahl', pflicht: true, inListe: true, breite: 190, kartenBreite: 3, gruppe: 'Vorgang', optionen: VORGANGSARTEN.map(({ wert, titel }) => ({ wert, titel })) },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Vorgang' },
    { name: 'uhrzeit', titel: 'Uhrzeit', art: 'text', spalte: true, kartenBreite: 1, gruppe: 'Vorgang' },
    { name: 'firma', titel: 'Firma / Beteiligte:r', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 220, gruppe: 'Vorgang' },
    { name: 'person', titel: 'Gesprochen mit', art: 'text', spalte: true, breite: 160, gruppe: 'Vorgang' },
    { name: 'betreff', titel: 'Betreff', art: 'text', inListe: true, breite: 320, gruppe: 'Vorgang' },
    { name: 'text', titel: 'Was war', art: 'langtext', gruppe: 'Vorgang' },
    // Satz im Schreiben an die Firma – ab Werk der Satz der Art (VORGANGSARTEN), änderbar
    { name: 'einleitung', titel: 'Einleitung im Schreiben an die Firma', art: 'langtext', gruppe: 'Schreiben an die Firma' },
    { name: 'frist', titel: 'Frist (bis wann)', art: 'datum', spalte: true, breite: 110, gruppe: 'Folgen' },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein', spalte: true, breite: 80, gruppe: 'Folgen' },
    { name: 'von', titel: 'Festgehalten von', art: 'verweis', ziel: 'benutzer', spalte: true, breite: 160, gruppe: 'Herkunft' },
    { name: 'pdf', titel: 'Als PDF', art: 'text', spalte: true, breite: 200, gruppe: 'Herkunft' },
  ],
};

export const post: Beipackzettel = {
  id: 'post',
  zeichen: 'post',
  farbe: '#c2185b',
  name: 'Post & Vorgänge',
  version: '0.1.0',
  beschreibung: 'Vorgänge auf der Baustelle festhalten (Telefonat, Gespräch, Anordnung, Behinderung, Bedenken, Begehung …), als PDF an die Firma und im Verlauf je Projekt und Kontakt.',
  braucht: ['projekte', 'adressen', 'dateien'],
  handy: 'voll',
  objekte: [postvorgang],
  ansichten: [
    { id: 'vorgaenge', titel: 'Vorgänge', abschnitt: 'Post & Vorgänge', zeichen: 'vorgang', objekt: 'postvorgang', brauchtProjekt: true, baum: ['art'],
      hilfe: 'Was auf der Baustelle mit wem besprochen, angeordnet oder festgestellt wurde – Telefonnotiz, Gesprächs- und Aktennotiz, Anordnung, Behinderung (§ 6 VOB/B), Bedenken (§ 4 Abs. 3 VOB/B), Begehung.\n\nFotos und Scans hängen über „Dokumente“ an der Karte. Drucken macht das Schreiben an die Firma (mit dem passenden Satz der VOB/B); „Per Mail senden …“ schickt es über den Postausgang.' },
  ],
  ausdrucke: [{
    id: 'post.vorgang', titel: 'Vorgang', objekt: 'postvorgang', dateiname: '{art} {datum} {firma}', rolle: 'protokolle', vermerk: 'pdf',
    fuss: '{buero} · {projekt} · {art} vom {datum}',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: '{art}', unter: '{projekt}' },
      { id: 'angaben', art: 'felder', felder: ['datum', 'uhrzeit', 'firma', 'person', 'betreff', 'frist'] },
      { id: 'einleitung', art: 'absatz', text: '{einleitung}' },
      { id: 'text', art: 'text', feld: 'text', titel: 'Was war' },
    ],
  }],
};
