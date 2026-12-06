// Modul Projekte: Projekte, ihre Mitglieder (wer sieht was), Beteiligte aus den Adressen und die Versionen aller Module.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { ALLE, OHNE_GAST } from '../../kern/rechte';

const auswahl = (...t: string[]) => [{ wert: '', titel: '–' }, ...t.map((x) => ({ wert: x, titel: x }))];
export const MASSNAHMEN = auswahl('Neubau', 'Umbau', 'Erweiterung', 'Sanierung / Modernisierung', 'Instandsetzung', 'Abbruch', 'Außenanlagen');
export const NUTZUNGEN = auswahl('Wohnen', 'Büro / Verwaltung', 'Gewerbe', 'Einzelhandel', 'Gastronomie', 'Hotel / Beherbergung', 'Schule / Kita', 'Pflege / betreutes Wohnen',
  'Praxis / Gesundheit', 'Lager / Logistik', 'Produktion / Werkstatt', 'Sport / Freizeit', 'Kultur / Versammlung', 'Landwirtschaft / Tierhaltung');
export const GEBIETE = auswahl('Wohngebiet (WA)', 'reines Wohngebiet (WR)', 'Mischgebiet (MI)', 'urbanes Gebiet (MU)', 'Gewerbegebiet (GE)', 'Industriegebiet (GI)', 'Sondergebiet (SO)', 'Außenbereich');

export const projekt: ObjektModell = {
  name: 'projekt',
  titel: 'Projekt',
  titelMehrzahl: 'Projekte',
  anzeigeFeld: 'name',
  projektFeld: 'id',
  // Anlegen können nur Rollen, die alle Projekte sehen. Ändern: wer schreiben darf UND Mitglied ist.
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung'], loeschen: ['bueroleitung'] },
  eingeklappt: ['Beteiligte', 'Grundstück', 'Bauantrag', 'Termine', 'Ablage'],
  felder: [
    { name: 'name', titel: 'Projektname', art: 'text', pflicht: true, inListe: true, breite: 280, gruppe: 'Projekt' },
    { name: 'nummer', titel: 'Projektnummer', art: 'text', inListe: true, breite: 130, kartenBreite: 2, gruppe: 'Projekt' },
    { name: 'status', titel: 'Status', art: 'auswahl', inListe: true, breite: 120, kartenBreite: 4, gruppe: 'Projekt', optionen: [
      { wert: 'aktiv', titel: 'Aktiv' },
      { wert: 'ruht', titel: 'Ruht' },
      { wert: 'archiviert', titel: 'Archiviert' },
    ] },
    { name: 'beschreibung', titel: 'Projektbeschreibung (kurz: was wird gebaut – z. B. auf dem LV-Deckblatt)', art: 'langtext', gruppe: 'Projekt' },
    { name: 'massnahme', spalte: true, titel: 'Art der Maßnahme', art: 'auswahl', optionen: MASSNAHMEN, kartenBreite: 3, gruppe: 'Projekt' },
    { name: 'nutzung', spalte: true, titel: 'Nutzung', art: 'auswahl', optionen: NUTZUNGEN, eigeneWerte: true, kartenBreite: 3, gruppe: 'Projekt' },
    { name: 'kostenrahmen', titel: 'Kostenrahmen brutto in €', art: 'zahl', kartenBreite: 3, gruppe: 'Projekt' },
    { name: 'ki_extern_aus', titel: 'Keine externe KI (Vorgabe der Bauherrschaft)', art: 'ja_nein', kartenBreite: 3, gruppe: 'Projekt', nurMit: 'ki_extern' },   // erst, wenn eine externe KI eingerichtet ist
    // Bauherr:in und Beteiligte (wie bisher): Kontakte aus den Adressen – keine Rollen an der Beteiligtenliste
    { name: 'bauherrschaft', titel: 'Bauherr:in', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 200, gruppe: 'Bauherr:in' },
    { name: 'bh_vertreter', titel: 'Vertreten durch (z. B. Hausverwaltung, Geschäftsführung)', art: 'verweis', ziel: 'kontakt', gruppe: 'Bauherr:in' },
    { name: 'bh_ansprech', titel: 'Ansprechpartner:in', art: 'verweis', ziel: 'kontakt', gruppe: 'Bauherr:in' },
    { name: 'bauherr', titel: 'Bauherr:in (Text aus der Übernahme)', art: 'text', verborgen: true },   // wird einmal einem Kontakt zugeordnet (server/grundausstattung)
    ...([['projektsteuerung', 'Projektsteuerung'], ['objektplanung', 'Objektplanung / Architekt:in'], ['tragwerk', 'Tragwerksplanung'], ['sigeko', 'SiGeKo'],
      ['bauleitung', 'Bauleiter:in (nach Landesbauordnung)'], ['nw_waerme', 'Wärmeschutz- / Energienachweis (GModG)'], ['nw_schall', 'Schallschutznachweis'], ['nw_brand', 'Brandschutznachweis']] as const)
      .map(([name, titel]) => ({ name, titel, art: 'verweis' as const, ziel: 'kontakt', gruppe: 'Beteiligte' })),
    { name: 'strasse', spalte: true, titel: 'Straße und Hausnummer', art: 'text', gruppe: 'Baustelle' },
    { name: 'plz', spalte: true, titel: 'PLZ', art: 'text', kartenBreite: 2, gruppe: 'Baustelle' },
    { name: 'ort', titel: 'Ort', art: 'text', inListe: true, breite: 150, kartenBreite: 4, gruppe: 'Baustelle' },
    // Grundstück: „Aus dem Kataster holen“ (ALKIS und Geländemodell von Geobasis NRW) oder von Hand
    { name: 'gemarkung', spalte: true, titel: 'Gemarkung', art: 'text', kartenBreite: 2, gruppe: 'Grundstück' },
    { name: 'flur', spalte: true, titel: 'Flur', art: 'text', kartenBreite: 1, gruppe: 'Grundstück' },
    { name: 'flurstueck', spalte: true, titel: 'Flurstück(e)', art: 'text', kartenBreite: 3, gruppe: 'Grundstück' },
    { name: 'flaeche', titel: 'Grundstücksfläche in m²', art: 'zahl', kartenBreite: 3, gruppe: 'Grundstück' },
    { name: 'hoehe_nhn', titel: 'Geländehöhe in m über NHN', art: 'zahl', kartenBreite: 3, gruppe: 'Grundstück' },
    // Bauantrag (wie bisher: gilt für alle Anträge des Projekts)
    { name: 'behoerde', titel: 'Untere Bauaufsichtsbehörde', art: 'verweis', ziel: 'kontakt', gruppe: 'Bauantrag' },
    { name: 'genehmigung_az', spalte: true, titel: 'Baugenehmigung – Aktenzeichen', art: 'text', kartenBreite: 3, gruppe: 'Bauantrag' },
    { name: 'genehmigung_datum', spalte: true, titel: 'Baugenehmigung vom', art: 'datum', kartenBreite: 3, gruppe: 'Bauantrag' },
    { name: 'bplan', titel: 'Bebauungsplan (leer: Innenbereich)', art: 'text', gruppe: 'Bauantrag' },
    { name: 'gebiet', titel: 'Gebietsart', art: 'auswahl', optionen: GEBIETE, kartenBreite: 3, gruppe: 'Bauantrag' },
    { name: 'baulasten', titel: 'Baulasten', art: 'auswahl', optionen: auswahl('keine bekannt', 'vorhanden', 'angefragt'), kartenBreite: 3, gruppe: 'Bauantrag' },
    { name: 'denkmal', titel: 'Denkmalschutz', art: 'auswahl', optionen: auswahl('ja', 'nein'), kartenBreite: 2, gruppe: 'Bauantrag' },
    { name: 'gebaeudeklasse', titel: 'Gebäudeklasse', art: 'auswahl', optionen: auswahl('1', '2', '3', '4', '5'), kartenBreite: 2, gruppe: 'Bauantrag' },
    { name: 'sonderbau', titel: 'Sonderbau', art: 'auswahl', optionen: auswahl('ja', 'nein'), kartenBreite: 2, gruppe: 'Bauantrag' },
    ...([['grf', 'Grundfläche GR in m²'], ['bgf', 'Brutto-Grundfläche BGF in m²'], ['bri', 'Brutto-Rauminhalt BRI in m³'], ['geschosse', 'Vollgeschosse'], ['hoehe', 'Höhe OK Gebäude in m'],
      ['we', 'Wohneinheiten'], ['st_notw', 'Stellplätze notwendig'], ['st_nachg', 'Stellplätze nachgewiesen']] as const)
      .map(([name, titel]) => ({ name, titel, art: 'zahl' as const, kartenBreite: 2, gruppe: 'Bauantrag' })),
    { name: 'grz', titel: 'GRZ vorhanden', art: 'text', kartenBreite: 2, gruppe: 'Bauantrag' },
    { name: 'gfz', titel: 'GFZ vorhanden', art: 'text', kartenBreite: 2, gruppe: 'Bauantrag' },
    // Termine (wie bisher; Baubeginn kann aus dem Bauzeitenplan kommen)
    { name: 'baubeginn', spalte: true, titel: 'Baubeginn', art: 'datum', kartenBreite: 2, gruppe: 'Termine' },
    { name: 'fertigstellung', spalte: true, titel: 'voraussichtliche Fertigstellung', art: 'datum', kartenBreite: 2, gruppe: 'Termine' },
    { name: 'uebergabe', titel: 'Übergabe an die Bauherr:in', art: 'datum', kartenBreite: 2, gruppe: 'Termine' },
    { name: 'ordner', titel: 'Ordner auf dem Dateiserver', art: 'text', verborgen: true },   // gepflegt in Verwaltung → Ablage & Server (Entscheidung 01.12.2026); leer: gefunden nach der Projektnummer
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

// Favoriten und „Zuletzt benutzt“ der Projektwahl – je Benutzer, nur für ihn sichtbar
export const projektMerker: ObjektModell = {
  name: 'projekt_merker',
  titel: 'Projekt-Merker',
  titelMehrzahl: 'Projekt-Merker',
  anzeigeFeld: 'projekt',
  projektFeld: 'projekt',
  eigenFeld: 'benutzer',
  rechte: { lesen: ALLE, schreiben: ALLE, loeschen: ALLE },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'benutzer', titel: 'Benutzer', art: 'verweis', ziel: 'benutzer', pflicht: true },
    { name: 'favorit', titel: 'Favorit', art: 'ja_nein' },
    { name: 'zuletzt', titel: 'Zuletzt benutzt', art: 'text' },   // Zeitpunkt (ISO) – sortiert richtig
  ],
};

export const projektMitglied: ObjektModell = {
  name: 'projekt_mitglied',
  titel: 'Projektmitglied',
  titelMehrzahl: 'Projektmitglieder',
  anzeigeFeld: 'benutzer',
  projektFeld: 'projekt',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'teamleitung'], loeschen: ['bueroleitung', 'teamleitung'] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'benutzer', titel: 'Benutzer', art: 'verweis', ziel: 'benutzer', pflicht: true },
    // über ein Projektteam beteiligt (05.12.2026): der Server legt diese Einträge an und nimmt sie weg (server/teams.ts) – leer: einzeln Mitglied
    { name: 'team', titel: 'über Team', art: 'verweis', ziel: 'projektteam' },
  ],
};

/** Projektteams (05.12.2026): Leitung und Mitglieder sind an allen Projekten des Teams beteiligt – sehen sie und bekommen ihre
 *  Benachrichtigungen. Zugeordnet von beiden Seiten: am Team die Projekte, am Projekt (Wer arbeitet mit) die Teams – gespeichert ist es einmal, am Team. */
export const projektteam: ObjektModell = {
  name: 'projektteam',
  titel: 'Projektteam',
  titelMehrzahl: 'Projektteams',
  anzeigeFeld: 'name',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'teamleitung'], loeschen: ['bueroleitung', 'teamleitung'] },
  felder: [
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, inListe: true, breite: 220 },
    { name: 'leitung', titel: 'Teamleitung', art: 'verweis', ziel: 'benutzer', inListe: true, breite: 160 },
    { name: 'mitglieder', titel: 'Mitglieder', art: 'mehrfach', ziel: 'benutzer', inListe: true, breite: 260 },
    { name: 'projekte', titel: 'Projekte', art: 'mehrfach', ziel: 'projekt', inListe: true, breite: 260 },
    { name: 'notiz', titel: 'Notiz', art: 'langtext' },
  ],
};

export const projektKontakt: ObjektModell = {
  name: 'projekt_kontakt',
  titel: 'Beteiligte:r',
  titelMehrzahl: 'Projektbeteiligte',
  anzeigeFeld: 'kontakt',
  projektFeld: 'projekt',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung'], loeschen: ['bueroleitung', 'bauleitung'] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'kontakt', titel: 'Kontakt', art: 'verweis', ziel: 'kontakt', pflicht: true },
    { name: 'aufgabe', spalte: true, titel: 'Aufgabe im Projekt (z. B. das Gewerk)', art: 'text' },
    { name: 'vergabe', spalte: true, titel: 'Vergabe', art: 'auswahl', optionen: [
      { wert: '', titel: '–' }, { wert: 'offen', titel: 'offen' }, { wert: 'angefragt', titel: 'angefragt' }, { wert: 'angebot', titel: 'Angebot liegt vor' },
      { wert: 'beauftragt', titel: 'beauftragt' }, { wert: 'abgeschlossen', titel: 'abgeschlossen' },
    ] },
    { name: 'notiz', titel: 'Notiz', art: 'text' },
  ],
};

// Versionen: benannte, unabhängig bearbeitbare Stände je Projekt und Bereich (z. B. Bauzeitenplan „Startversion“).
// Genau eine Version je Projekt und Bereich ist gültig – darauf zeigen später die Verknüpfungen.
export const version: ObjektModell = {
  name: 'version',
  titel: 'Version',
  titelMehrzahl: 'Versionen',
  anzeigeFeld: 'name',
  projektFeld: 'projekt',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung'], loeschen: ['bueroleitung', 'bauleitung'] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'bereich', titel: 'Bereich', art: 'text', pflicht: true },
    { name: 'name', titel: 'Name der Version', art: 'text', pflicht: true },
    { name: 'gueltig', titel: 'Gültige Version', art: 'ja_nein' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
    { name: 'netz', titel: '3D-Ansicht gerechnet', art: 'text', verborgen: true },   // Stand des 3D-Netzes (Zeit) – setzt der Server, offene 3D-Ansichten laden dann neu
  ],
};

// Partnerportal (entschieden 30.11.2026): Freigaben für Bauherr:innen, Fachplaner:innen und Firmen – je Person ein persönlicher Link
// ohne Anmeldung, mit Ablaufdatum, jederzeit zurückziehbar; läuft im selben Programm unter /partner, streng getrennt: der Link zeigt
// nur, was diese Freigabe nennt (server/partner.ts). Inhalt: Bauzeitenplan (mitlaufend oder fester Stand), Pläne, Dokumente und Fotos.
// Kostenermittlung und Tagesbericht (Entscheidung 04.12.2026, Tagesbericht wie bisher „Für Bauherr:in“ mit gewählten Teilen): je Stand freigeben – immer ein fester Stand (Zusammenfassung und Kosten nach DIN 276).
export const FREIGABE_INHALTE = [{ wert: 'bauzeitenplan', titel: 'Bauzeitenplan' }, { wert: 'plaene', titel: 'Pläne' }, { wert: 'dokumente', titel: 'Dokumente und Fotos' }, { wert: 'kosten', titel: 'Kostenermittlung' }, { wert: 'tagesbericht', titel: 'Tagesbericht' }, { wert: 'gebaeude', titel: 'Gebäude (3D)' }, { wert: 'angebot', titel: 'Online-Angebot' }];
export const freigabe: ObjektModell = {
  name: 'freigabe', titel: 'Freigabe', titelMehrzahl: 'Freigaben', anzeigeFeld: 'name', projektFeld: 'projekt', sortierFeld: 'erstellt',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung'] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'name', titel: 'Für wen', art: 'text', pflicht: true, inListe: true, breite: 220 },
    { name: 'kontakt', titel: 'Kontakt', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 200 },
    // dauerhafte Partner:in mit Anmeldung (Entscheidung 06.12.2026): die Freigabe steht in ihrer Übersicht und öffnet sich nur angemeldet
    { name: 'konto', titel: 'Konto im Partnerportal (mit Anmeldung)', art: 'verweis', ziel: 'partner_konto', inListe: true, breite: 200 },
    { name: 'inhalt', titel: 'Was', art: 'auswahl', optionen: FREIGABE_INHALTE, pflicht: true, inListe: true, breite: 150 },
    { name: 'ziel', titel: 'Welcher Stand / welche Dateien', art: 'text', verborgen: true },   // Bauzeitenplan: Version; Pläne/Dokumente: Kennungen „a,b“
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: [{ wert: 'mitlaufend', titel: 'mitlaufend (immer der aktuelle Stand)' }, { wert: 'fest', titel: 'fester Stand (wie beim Freigeben)' }] },
    { name: 'optionen', titel: 'Was zu sehen ist', art: 'text', verborgen: true },            // JSON je Inhalt, z. B. { fortschritt, meilensteine, gewerk }
    { name: 'stand', titel: 'Fester Stand', art: 'langtext', verborgen: true },              // bei „fest“: die Daten beim Freigeben (JSON)
    { name: 'gueltig_bis', titel: 'Gültig bis', art: 'datum', inListe: true, breite: 110 },
    { name: 'zurueckgezogen', titel: 'Zurückgezogen', art: 'ja_nein', inListe: true, breite: 110 },
    { name: 'schluessel', titel: 'Schlüssel des Links', art: 'text', verborgen: true, eindeutig: true },
    { name: 'erstellt', titel: 'Erstellt', art: 'text', verborgen: true },
    { name: 'geoeffnet', titel: 'Zuletzt geöffnet', art: 'text', verborgen: true },           // setzt der Server (höchstens stündlich)
    // wie im bisherigen Bauherrenportal: an das Büro schreiben und Dateien schicken (Vorgabe aus) – kommt als To-do an die Person, die den Link anlegte
    { name: 'nachrichten', titel: 'Darf Nachrichten schreiben', art: 'ja_nein' },
    { name: 'hochladen', titel: 'Darf Dateien schicken', art: 'ja_nein' },
  ],
};

/** Konto im Partnerportal (Entscheidung 06.12.2026, wie bisher das Bauherrenportal mit Anmeldung): für dauerhafte Partner:innen – Anmeldung
 *  per Link an die Adresse, wahlweise Kennwort mit zweitem Faktor, Handy per QR-Code koppeln (server/partnerkonto.ts). Nach der Anmeldung
 *  sieht sie alle Freigaben, die ihrem Konto zugeordnet sind. Kennwort, zweiter Faktor und Sitzungen liegen außerhalb der Einträge. */
export const partnerKonto: ObjektModell = {
  name: 'partner_konto', titel: 'Partner:in', titelMehrzahl: 'Partner:innen', anzeigeFeld: 'name', sortierFeld: 'name',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung'] },
  felder: [
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, inListe: true, breite: 220 },
    { name: 'email', titel: 'E-Mail (meldet sich damit an)', art: 'email', pflicht: true, eindeutig: true, inListe: true, breite: 240 },
    { name: 'kontakt', titel: 'Kontakt', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 200 },
    { name: 'gesperrt', titel: 'Gesperrt (kann sich nicht mehr anmelden)', art: 'ja_nein', inListe: true, breite: 100 },
    { name: 'zweiter_faktor', titel: 'Zweiter Faktor eingerichtet', art: 'ja_nein', nurLesen: true, inListe: true, breite: 100 },   // setzt der Server
    { name: 'angemeldet', titel: 'Zuletzt angemeldet', art: 'text', nurLesen: true, inListe: true, breite: 150 },                // setzt der Server
  ],
};

export const projekte: Beipackzettel = {
  id: 'projekte',
  zeichen: 'projekte',
  farbe: '#9a9c9e',
  name: 'Projekte',
  version: '0.1.0',
  beschreibung: 'Projekte und wer daran mitarbeitet. Daran hängen später Bautagebuch, Termine und Kosten.',
  braucht: ['verwaltung', 'adressen'],
  objekte: [projekt, projektMitglied, projektteam, projektKontakt, projektMerker, version, freigabe, partnerKonto],
  ansichten: [],   // Projekte stehen wie im bisherigen Bauportal in der Verwaltung (Büro → Projekte), gewählt wird oben in der Kopfleiste
};
