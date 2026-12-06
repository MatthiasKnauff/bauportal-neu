// Modul Bautagebuch: Tagesberichte mit Einträgen und Fotos, projektweite Mängel-, Aufgaben- und Weisungslisten, Ausdruck.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { ALLE } from '../../kern/rechte';

const rechte = { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung'] };

// Je Projekt eine Liste nummerierter Berichte mit Datum – ohne Versionen.
// Der Bericht selbst trägt Kopf, Wetter und Kontrollen; was auf der Baustelle war, steht als einzelne Einträge darunter.
/** Uhrzeiten zum Wählen (wie bisher): Viertelstunden von 5 bis 21:45 Uhr, „Andere Zeit …“ zum Eintippen – Bericht und Frist. */
export const UHRZEITEN = [{ wert: '', titel: '–' }, ...Array.from({ length: 68 }, (_, i) => { const t = `${String(5 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`; return { wert: t, titel: t }; })];
export const tagesbericht: ObjektModell = {
  name: 'tagesbericht',
  titel: 'Tagesbericht',
  titelMehrzahl: 'Tagesberichte',
  anzeigeFeld: 'titel',
  ersatzName: ['nummer', 'datum'],
  projektFeld: 'projekt',
  rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'nummer', titel: 'Nr.', art: 'zahl', inListe: true, breite: 70, gruppe: 'Bericht' },
    { name: 'datum', titel: 'Datum', art: 'datum', pflicht: true, inListe: true, breite: 120, gruppe: 'Bericht' },
    // wie bisher: Viertelstunden von 5 bis 21:45 Uhr zum Wählen, „Andere Zeit …“ zum Eintippen
    { name: 'uhrzeit', titel: 'Uhrzeit', art: 'auswahl', eigeneWerte: true, eigenerWert: { titel: 'Andere Zeit …', beispiel: 'Uhrzeit, z. B. 7:20' }, inListe: true, breite: 90, gruppe: 'Bericht',
      optionen: UHRZEITEN },
    { name: 'titel', titel: 'Kurzbeschreibung', art: 'text', verborgen: true },   // braucht der Tagesbericht nicht (26.11.2026) – bleibt für alte Einträge in der Datenbank
    // wie bisher mehrere Personen (entschieden 28.11.2026): die Benutzer:innen vor Ort, gespeichert als „a,b“
    { name: 'bauleitung', titel: 'Bauleitung vor Ort', art: 'mehrfach', ziel: 'benutzer', inListe: true, breite: 200, gruppe: 'Bericht' },
    { name: 'wetter', titel: 'Wetter', art: 'auswahl', inListe: true, breite: 120, gruppe: 'Wetter', optionen: [
      { wert: '', titel: 'keine Angabe' },
      { wert: 'sonnig', titel: 'Sonnig' },
      { wert: 'bewoelkt', titel: 'Bewölkt' },
      { wert: 'regen', titel: 'Regen' },
      { wert: 'schnee', titel: 'Schnee' },
      { wert: 'frost', titel: 'Frost' },
      { wert: 'sturm', titel: 'Sturm' },
    ] },
    { name: 'temperatur', spalte: true, titel: 'Temperatur in °C', art: 'zahl', gruppe: 'Wetter' },
    { name: 'luftfeuchte', titel: 'Luftfeuchte in %', art: 'zahl', gruppe: 'Wetter' },
    { name: 'wind', titel: 'Wind in km/h', art: 'zahl', gruppe: 'Wetter' },
    { name: 'niederschlag', titel: 'Niederschlag in mm', art: 'zahl', gruppe: 'Wetter' },
    { name: 'aufgeraeumt', titel: 'Baustelle aufgeräumt', art: 'ja_nein', gruppe: 'Kontrollen' },
    { name: 'masskontrolle', titel: 'Maßkontrolle', art: 'ja_nein', gruppe: 'Kontrollen' },
    { name: 'fotodoku', titel: 'Fotodokumentation', art: 'ja_nein', gruppe: 'Kontrollen' },
    { name: 'pdf', titel: 'Als PDF exportiert', art: 'text', verborgen: true },
    { name: 'soll_aus', titel: 'Ausgeblendete Vorschläge laut Bauzeitenplan', art: 'langtext', verborgen: true },   // je Zeile eine Firmen-Kennung bzw. „g:Gewerk“
    { name: 'firmen_angesprochen', titel: 'Alle Firmen angesprochen', art: 'ja_nein', gruppe: 'Kontrollen' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Ein neuer Bericht (wie bisher): nächste Nummer im Projekt, heutiges Datum und Uhrzeit, Bauleitung: wer ihn anlegt. */
export function neuerBericht(vorhandene: { werte: Record<string, unknown> }[], wer: string): Record<string, string | number> {
  const jetzt = new Date();
  return { nummer: Math.max(0, ...vorhandene.map((z) => Number(z.werte.nummer) || 0)) + 1, datum: jetzt.toLocaleDateString('sv'),
    uhrzeit: jetzt.toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' }), bauleitung: wer };
}

// Was in einem Bericht steht: Anwesende, Notizen, Mängel, Aufgaben, Weisungen – je ein Eintrag.
// Mängel, Aufgaben und Weisungen sind zugleich die projektweiten Listen (Ansichten unten).
export const EINTRAGSARTEN = [
  { wert: 'anwesend', titel: 'Anwesend', mehrzahl: 'Anwesende' }, { wert: 'notiz', titel: 'Notiz', mehrzahl: 'Notizen' }, { wert: 'mangel', titel: 'Mangel', mehrzahl: 'Mängel' },
  { wert: 'aufgabe', titel: 'Zu erledigen', mehrzahl: 'Zu erledigen' }, { wert: 'weisung', titel: 'Weisung', mehrzahl: 'Weisungen' },
];
export const MIT_FRIST = ['notiz', 'mangel', 'aufgabe', 'weisung'];
/** Einträge, die sich abhaken lassen (Schalter „Erledigt“) – überall dieselbe Liste. */
export const MIT_ERLEDIGT = ['mangel', 'aufgabe', 'weisung'];
export const berichtEintrag: ObjektModell = {
  name: 'bericht_eintrag',
  titel: 'Eintrag',
  titelMehrzahl: 'Einträge',
  anzeigeFeld: 'text',
  projektFeld: 'projekt',
  rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'bericht', titel: 'Tagesbericht', art: 'verweis', ziel: 'tagesbericht', pflicht: true, inListe: true, breite: 220, gruppe: 'Eintrag' },
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: EINTRAGSARTEN.map(({ wert, titel }) => ({ wert, titel })), gruppe: 'Eintrag' },
    { name: 'text', titel: 'Text', art: 'langtext', inListe: true, breite: 380, gruppe: 'Eintrag' },
    // beim Tippen: Firmen des Projekts zuerst (frühere Einträge, Beteiligte); was es nicht gibt, wird wie bisher als Kontakt angelegt
    { name: 'firma', titel: 'Firma', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 220, gruppe: 'Eintrag', wenn: { art: ['anwesend', 'mangel', 'weisung'] },
      imProjekt: [{ objekt: 'projekt_kontakt', feld: 'kontakt' }], neuAnlegen: { art: 'firma' } },
    { name: 'personen', titel: 'Personen', art: 'zahl', gruppe: 'Eintrag', wenn: { art: ['anwesend'] } },
    // erwartet laut Bauzeitenplan, aber nicht gekommen – der Text ist dann die Begründung; zählt für die Terminrüge
    { name: 'nicht_da', titel: 'Nicht da', art: 'ja_nein', gruppe: 'Eintrag', wenn: { art: ['anwesend'] } },
    // wie bisher: Heute · Morgen · +1 Woche zum Antippen
    { name: 'frist', titel: 'Frist', art: 'datum', inListe: true, breite: 120, gruppe: 'Erledigung', wenn: { art: MIT_FRIST },
      datumVorschlaege: [{ titel: 'Heute', tage: 0 }, { titel: 'Morgen', tage: 1 }, { titel: '+1 Woche', wochen: 1 }] },
    // wie bisher mit Uhrzeit (02.12.2026): dann kommt die Erinnerung genau dann – ohne Uhrzeit mit der Sammelmail am Morgen
    { name: 'frist_uhrzeit', titel: 'um (Uhrzeit)', art: 'auswahl', eigeneWerte: true, eigenerWert: { titel: 'Andere Zeit …', beispiel: 'Uhrzeit, z. B. 7:20' }, breite: 80, kartenBreite: 1,
      gruppe: 'Erledigung', wenn: { art: MIT_FRIST }, optionen: UHRZEITEN },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein', inListe: true, breite: 100, gruppe: 'Erledigung', wenn: { art: MIT_ERLEDIGT } },
    // vorbelegt beim Abhaken (Regel in server/erinnerung.ts), von Hand änderbar (Entscheidung 06.12.2026)
    { name: 'erledigt_am', titel: 'Erledigt am', art: 'datum', breite: 110, kartenBreite: 2, gruppe: 'Erledigung', wenn: { erledigt: ['true'] } },
    { name: 'erinnern', titel: 'Erinnerung zur Frist an', art: 'verweis', ziel: 'benutzer', verborgen: true },   // wer die Frist gesetzt hat (server/erinnerung.ts)
    { name: 'reihe', titel: 'Reihenfolge im Bericht', art: 'zahl', verborgen: true },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

// Fotos zum Bericht. Das Original liegt im Projektordner auf dem Dateiserver (oder, wo das nicht geht, im Speicher des
// Bauportals); im Bauportal selbst liegt nur ein Vorschaubild. Angelegt werden Fotos über das Hochladen (server/foto.ts).
export const foto: ObjektModell = {
  name: 'foto',
  titel: 'Foto',
  titelMehrzahl: 'Fotos',
  anzeigeFeld: 'name',
  projektFeld: 'projekt',
  rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'bericht', titel: 'Tagesbericht', art: 'verweis', ziel: 'tagesbericht', inListe: true, breite: 220, gruppe: 'Foto' },
    // Foto zu einem Eintrag (Mangel, Notiz …) – wie bisher: klein am Eintrag, groß unter „Bilder“
    { name: 'eintrag', titel: 'Zum Eintrag', art: 'verweis', ziel: 'bericht_eintrag', spalte: true, breite: 200, gruppe: 'Foto' },
    { name: 'name', titel: 'Dateiname', art: 'text', pflicht: true, inListe: true, breite: 260, gruppe: 'Foto' },
    { name: 'beschriftung', titel: 'Beschriftung', art: 'text', inListe: true, breite: 300, gruppe: 'Foto' },
    { name: 'ort', titel: 'Original liegt', art: 'auswahl', inListe: true, breite: 170, gruppe: 'Ablage', optionen: [{ wert: 'ablage', titel: 'im Projektordner' }, { wert: 'bauportal', titel: 'im Bauportal' }] },
    { name: 'pfad', titel: 'Pfad des Originals', art: 'text', gruppe: 'Ablage' },
    { name: 'reihe', titel: 'Reihenfolge im Bericht', art: 'zahl', verborgen: true },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
    // Foto zu einem anderen Eintrag als einem Tagesbericht (z. B. einer Abnahme) – und darin zu welchem Teil (z. B. Mangel)
    { name: 'bezug_objekt', titel: 'Gehört zu (Art)', art: 'text', verborgen: true },
    { name: 'bezug', titel: 'Gehört zu', art: 'text', verborgen: true },
    { name: 'teil', titel: 'Zum Teil', art: 'text', verborgen: true },
  ],
};

const liste = (art: string, spalten: string[]) => ({ id: art, art: 'liste' as const, objekt: 'bericht_eintrag', ueber: 'bericht', filter: { art }, titel: EINTRAGSARTEN.find((e) => e.wert === art)!.mehrzahl, spalten });

export const bautagebuch: Beipackzettel = {
  id: 'bautagebuch',
  handy: 'eigen',
  zeichen: 'bericht',
  farbe: '#1c7ed6',
  name: 'Bautagebuch',
  version: '0.2.0',
  beschreibung: 'Nummerierte Tagesberichte je Projekt: Wetter, Anwesende, Notizen, Mängel, Aufgaben, Weisungen – mit Ausdruck.',
  braucht: ['projekte', 'adressen'],
  objekte: [tagesbericht, berichtEintrag, foto],
  ansichten: [
    { id: 'berichte', titel: 'Berichte', abschnitt: 'Bautagebuch', zeichen: 'bericht', objekt: 'tagesbericht', brauchtProjekt: true },
    { id: 'maengel', titel: 'Mängel', abschnitt: 'Im Projekt', zeichen: 'mangel', objekt: 'bericht_eintrag', brauchtProjekt: true, filter: { art: 'mangel' }, baum: ['erledigt', 'firma'] },
    { id: 'aufgaben', titel: 'Zu erledigen', abschnitt: 'Im Projekt', zeichen: 'aufgabe', objekt: 'bericht_eintrag', brauchtProjekt: true, filter: { art: 'aufgabe' }, baum: ['erledigt'] },
    { id: 'weisungen', titel: 'Weisungen', abschnitt: 'Im Projekt', zeichen: 'weisung', objekt: 'bericht_eintrag', brauchtProjekt: true, filter: { art: 'weisung' }, baum: ['firma'] },
    { id: 'fotos', titel: 'Fotos', abschnitt: 'Im Projekt', zeichen: 'foto', objekt: 'foto', brauchtProjekt: true, baum: ['bericht'] },
    // Kontakte wie bisher im Bautagebuch: zuerst die des Projekts (Beteiligte und wer in den Berichten vorkommt), filtern nach Gewerk, Excel und Drucken
    { id: 'kontakte', titel: 'Kontakte', abschnitt: 'Im Projekt', zeichen: 'adressen', objekt: 'kontakt',
      linksFilter: [
        { titel: 'Projekte', art: 'Projekt', suche: true, beteiligt: { objekt: 'projekt_kontakt', feld: 'kontakt', titel: 'Kontakte', auch: [{ objekt: 'bericht_eintrag', feld: 'firma' }] } },
        { feld: 'gewerk', titel: 'Gewerke', art: 'Gewerk', suche: true, nur: { art: ['firma', 'plotdienst', 'bauherr', 'eigen'] } },
      ],
      hilfe: 'Die Kontakte wie bisher im Bautagebuch: zuerst die des gewählten Projekts – Beteiligte und alle Firmen, die in seinen Berichten vorkommen –, links nach Projekt und Gewerk filtern. Dieselben Kontakte wie in den Adressen; Excel und Drucken in der Menüleiste.' },
    { id: 'suche', titel: 'Suche', abschnitt: 'Bautagebuch', zeichen: 'zielen',
      hilfe: 'Suche über alle Projekte (wie bisher): Projekte, Berichte (Datum, Bauleitung, Wetter), Mängel, Notizen, Anwesende, Weisungen, Zu erledigen, Fotobeschreibungen und Kontakte. Alle Wörter müssen vorkommen; Groß-/Kleinschreibung und Umlaute spielen keine Rolle („haeser“ findet „Häser“). „Nur dieses Projekt“ grenzt ein.' },
  ],
  ausdrucke: [{
    // Mängelliste zum Weitergeben (wie bisher in „Alles offen“): die gewählten bzw. gefilterten Einträge als Tabelle – auch in den
    // Listen des Bautagebuchs (Mängel, Zu erledigen, Weisungen) über „Drucken“
    id: 'bautagebuch.maengelliste', titel: 'Mängelliste', objekt: 'bericht_eintrag', verzeichnis: true, format: 'quer',
    dateiname: 'Mängelliste {filter} {datum}', fuss: '{buero} · Mängelliste vom {datum}', rolle: 'bautagebuch',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Mängelliste', unter: '{filter} · {anzahl}' },
      { id: 'liste', art: 'verzeichnis', titel: 'Mängel', spalten: ['projekt', 'text', 'firma', 'frist', 'bericht', 'erledigt'] },
    ],
  }, {
    id: 'bautagebuch.tagesbericht', titel: 'Tagesbericht', objekt: 'tagesbericht',
    dateiname: 'Tagesbericht {nummer} {datum} {projekt}', rolle: 'bautagebuch', vermerk: 'pdf', beimErzeugen: true,
    teile: [{ titel: 'Fotos', bloecke: ['a_fotos', 'c_fotos', 'fotos'] }],   // wie bisher „mit Fotos“ beim Drucken
    // Ab Werk das Formular des bisherigen Bauportals (Entscheidung 27.11.2026): Kästen, 25 mm Heftrand, Fotos auf eigener Seite
    vorlageTitel: 'Wie bisher (Formular)', stil: 'formular', rand: { oben: 14, links: 25, rechts: 12, unten: 18 },
    fuss: `{projekt} · Bautagebuch Nr. {nummer} · {datum}\n{buero}[ · {buero.strasse}][ · {buero.plz} {buero.ort}][ · Tel. {buero.telefon}][ · {buero.email}][ · {buero.web}]`,
    bloecke: [
      { id: 'a_kopf', art: 'formularkopf', text: 'BAUTAGEBUCH' },
      { id: 'a_vorhaben', art: 'raster', zeilen: [{ zellen: [{ titel: 'Bauvorhaben', text: '{projekt}', unter: ['[{projekt.strasse}, ][{projekt.plz} ]{projekt.ort}'], gross: true, grau: true }] }] },
      { id: 'a_angaben', art: 'raster', zeilen: [
        { kopf: 'links', zellen: [{ titel: 'Bauherrschaft', text: '{projekt.bauherrschaft}' }] },
        { kopf: 'zeile', zellen: [{ titel: 'Datum', text: '{datum}', breite: 22 }, { titel: 'Uhrzeit', text: '{uhrzeit}', breite: 16.4, mitte: true },
          { titel: 'Wetter (°C / Bewölkung / Regen)', text: '[{temperatur} °C ]{wetter}[ / {niederschlag} mm]', unter: ['[Luftfeuchtigkeit {luftfeuchte} %]', '[Wind {wind} km/h]'], breite: 34.9 },
          { titel: 'Bauleitung vor Ort', text: '{bauleitung}', breite: 26.7 }] }] },
      { id: 'a_kontrollen', art: 'haken', gross: true, felder: ['aufgeraeumt', 'masskontrolle', 'fotodoku', 'firmen_angesprochen'] },
      { id: 'a_bemerkungen', art: 'kasten', objekt: 'bericht_eintrag', ueber: 'bericht', titel: 'Bemerkungen / Anweisungen', immer: true, erledigt: 'erledigt', quellen: [
        { wenn: { art: 'notiz' }, text: '{text}[ (bis {frist})]' },
        { wenn: { art: 'weisung' }, vorne: 'Anweisung[ an {firma}]:', text: '{text}[ (bis {frist})]' }] },
      { id: 'a_aufgaben', art: 'kasten', objekt: 'bericht_eintrag', ueber: 'bericht', titel: 'Zu erledigen von {buero.kurzname|buero}:', immer: true, erledigt: 'erledigt', quellen: [
        { wenn: { art: 'aufgabe' }, text: '{text}[ (bis {frist})]' }] },
      { id: 'a_maengel', art: 'kasten', objekt: 'bericht_eintrag', ueber: 'bericht', titel: 'Mängel', erledigt: 'erledigt', quellen: [
        { wenn: { art: 'mangel' }, vorne: '[{firma}:]', text: '{text}[ (bis {frist})]' }] },
      { id: 'a_anwesend', art: 'liste', objekt: 'bericht_eintrag', ueber: 'bericht', filter: { art: 'anwesend' }, titel: '', spalten: ['firma', 'text', 'personen'], leerzeile: true,
        spaltenTitel: { firma: 'Anwesende Firmen', text: 'Art der Tätigkeit', personen: 'Anz. Mitarb.' } },
      { id: 'a_fotos', art: 'bilder', objekt: 'foto', ueber: 'bericht', titel: 'Fotodokumentation', unter: '{projekt} · Bautagebuch Nr. {nummer} · {datum}', beschriftung: 'beschriftung', spalten: 3, neueSeite: true, nummern: true },
    ],
    vorlagen: [{
      // Tagesblatt nach den üblichen Vorlagen (Entscheidung 27.11.2026): nummerierte Abschnitte, Unterschriften von Bauleitung und Bauherrschaft
      id: 'tagesblatt', titel: 'Tagesblatt mit Unterschriften', stil: 'formular', rand: { links: 25, rechts: 12 },
      fuss: '{buero} · Tagesblatt Nr. {nummer} vom {datum}',
      bloecke: [
        { id: 'c_kopf', art: 'formularkopf', text: 'Bautagebuch – Tagesblatt' },
        { id: 'c_angaben', art: 'raster', zeilen: [
          { zellen: [{ titel: 'Bauvorhaben', text: '{projekt}', unter: ['[{projekt.strasse}, ][{projekt.plz} ]{projekt.ort}'], breite: 45 }, { titel: 'Bauherrschaft', text: '{projekt.bauherrschaft}', breite: 35 }, { titel: 'Blatt-Nr.', text: '{nummer}', breite: 20 }] },
          { zellen: [{ titel: 'Bauleitung', text: '{bauleitung}', breite: 45 }, { titel: 'Datum', text: '{datum}[, {uhrzeit} Uhr]', breite: 35 }, { titel: 'Wochentag', text: '{datum:wochentag}', breite: 20 }] }] },
        { id: 'c_wetter', art: 'raster', zeilen: [{ zellen: [{ titel: '1 · Witterung', text: '{wetter}[ · {temperatur} °C][ · Niederschlag {niederschlag} mm][ · Wind {wind} km/h][ · Luftfeuchte {luftfeuchte} %]' }] }] },
        { id: 'c_anwesend', art: 'liste', objekt: 'bericht_eintrag', ueber: 'bericht', filter: { art: 'anwesend' }, titel: '2 · Anwesende Firmen und ausgeführte Arbeiten', spalten: ['firma', 'personen', 'text'], leerzeile: true,
          spaltenTitel: { firma: 'Firma / Gewerk', personen: 'Personal', text: 'Ausgeführte Arbeiten / Bauteil' } },
        { id: 'c_anordnungen', art: 'kasten', objekt: 'bericht_eintrag', ueber: 'bericht', titel: '3 · Anordnungen und Absprachen', immer: true, erledigt: 'erledigt', quellen: [
          { wenn: { art: 'weisung' }, vorne: '[an {firma}:]', text: '{text}[ (bis {frist})]' }, { wenn: { art: 'notiz' }, text: '{text}[ (bis {frist})]' }] },
        { id: 'c_maengel', art: 'kasten', objekt: 'bericht_eintrag', ueber: 'bericht', titel: '4 · Mängel, Vorkommnisse, Behinderungen', immer: true, erledigt: 'erledigt', quellen: [
          { wenn: { art: 'mangel' }, vorne: '[{firma}:]', text: '{text}[ (bis {frist})]' }] },
        { id: 'c_aufgaben', art: 'kasten', objekt: 'bericht_eintrag', ueber: 'bericht', titel: '5 · Zu erledigen von {buero.kurzname|buero}', erledigt: 'erledigt', quellen: [
          { wenn: { art: 'aufgabe' }, text: '{text}[ (bis {frist})]' }] },
        { id: 'c_doku', art: 'haken', titel: '6 · Dokumentation', felder: ['fotodoku', 'masskontrolle', 'aufgeraeumt', 'firmen_angesprochen'] },
        { id: 'c_unterschrift', art: 'unterschriften', parteien: ['Bauleitung', 'Kenntnisnahme Bauherrschaft'] },
        { id: 'c_fotos', art: 'bilder', objekt: 'foto', ueber: 'bericht', titel: 'Fotos', unter: '{projekt} · Tagesblatt Nr. {nummer} · {datum}', beschriftung: 'beschriftung', neueSeite: true },
      ],
    }, {
      // der Ausdruck dieses Neuaufbaus bis 27.11.2026: Briefkopf, Angaben, je Abschnitt eine Tabelle
      id: 'neu', titel: 'Briefkopf und Tabellen', fuss: '{buero} · Tagesbericht Nr. {nummer} vom {datum}',
      bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Tagesbericht Nr. {nummer}', unter: '{datum}' },
      { id: 'angaben', art: 'felder', felder: ['datum', 'uhrzeit', 'nummer', 'bauleitung', 'wetter', 'temperatur', 'luftfeuchte', 'wind', 'niederschlag'] },
      { id: 'kontrollen', art: 'felder', felder: ['aufgeraeumt', 'masskontrolle', 'fotodoku', 'firmen_angesprochen'] },
      liste('anwesend', ['firma', 'text', 'personen']),
      liste('notiz', ['text', 'frist']),
      liste('mangel', ['text', 'firma', 'frist', 'erledigt']),
      liste('aufgabe', ['text', 'frist', 'erledigt']),
      liste('weisung', ['text', 'firma', 'frist', 'erledigt']),
      { id: 'fotos', art: 'bilder', objekt: 'foto', ueber: 'bericht', titel: 'Fotos', beschriftung: 'beschriftung' },
      ],
    }],
  }],
};
