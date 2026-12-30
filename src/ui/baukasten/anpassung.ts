// Stellschrauben: Hier steht, was ein Modul an den fertigen Bausteinen verändern darf.
// Ein Modul baut nichts über einen Baustein drüber – es stellt nur an diesen vorgesehenen Stellen.
// Fehlt eine Stellschraube, kommt sie HIER dazu (und gilt dann für alle Module), nicht im Modul.
import type { AngabenReiter } from './detailkarte';
import type { KartenReiter } from './kartenrahmen';
import type { Auswahl, AuswahlBefehl } from './auswahl';
import type { Spaltensatz } from './spalten';
/** Was der Baustein für die Auswahl bereitstellt: Excel, Drucken (wo es ein Verzeichnis gibt), ein Feld für alle setzen. */
export interface AuswahlHilfen { excel: (ids: string[]) => void; drucken?: (ids: string[]) => void; aendern: (ids: string[]) => void }
import type { JSX } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import type { Feld, Wert, Werte } from '../../kern/modell';
import type { Menuepunkt } from './kontextmenue';
import type { Knopf } from './menueleiste';
import type { Schritt } from './abfolgeleiste';

export interface Mitte {
  alle: () => Zeile[];                  // alle Einträge im Zusammenhang (Projekt, Version)
  zeilen: () => Zeile[];                // davon, was Suche und Baum gerade zeigen
  fest: () => Record<string, string | number | boolean | null>;
  gewaehlt: () => string | null;
  onWahl: (id: string | null) => void;
  onOeffnen: () => void;                // Karte zeigen, ins erste Feld
  setReihe: (ids: string[]) => void;    // Reihenfolge, in der die Mitte die Einträge zeigt – danach blättert die Karte
  setKnoepfe: (k: Knopf[]) => void;
  detailsZeigen?: () => void;           // die rechte Seite zeigen, wenn sie eingeklappt ist (z. B. ein Knopf öffnet einen Reiter rechts)
  auswahl?: Auswahl;                    // mehrere gewählt (Strg-Klick) – dieselbe Auswahl wie in der Tabelle, mit der Leiste unten („Gemeinsam bearbeiten …“)
  suchfeld?: () => JSX.Element;         // das Suchfeld der Ansicht (mit Zähler) – für „sucheInMitte“
  setNeu: (f: () => void) => void;      // „Neu“ in der Menüleiste legt so an (z. B. Balkenplan: unterhalb der markierten Leistung)     // Befehle der Mitte für die Menüleiste (z. B. Kritischer Weg, Zoom im Balkenplan)
}

/** Was ein Objekt in jeder Karte bringt, als Eigenschaften der Detailkarte – für Ansichten, die ihre Karte selbst zeichnen. */
export type Kartenteile = (objekt: string) => { zusatz: (z: Zeile) => JSX.Element; gesperrtWenn: Anpassung['kartenGesperrt']; oben: Anpassung['kartenOben']; seite: Anpassung['kartenSeite'];
  einschub: Anpassung['kartenEinschub']; reiter: Anpassung['kartenReiter']; angabenTitel: Anpassung['kartenAngabenTitel']; feldKontext: Anpassung['kartenFeldKontext'] };

export interface Anpassung {
  /** Was am Handy auf der Standardkarte steht (Feldnamen) – ohne: die ersten vier Spalten der Liste, die etwas zeigen */
  karteFelder?: string[];
  /** Doppelklick auf einen Eintrag – statt ihn im beweglichen Fenster zu öffnen (z. B. ein Dokument: das Original ansehen, 15.12.2026). */
  doppelklick?: (z: Zeile) => void;
  // --- Details (rechts) ---
  /** Weitere Abschnitte unter den Feldern der Detailkarte. */
  kartenZusatz?: (z: Zeile) => JSX.Element;
  /** Zahl der Einträge hinter der Ansicht in der Liste links zeigen (wie bisher „Planversandliste 7“). */
  anzahlLinks?: boolean;
  /** Nach „Anlegen“ im Neu-Fenster (z. B. Projekt: Projektordner nach der Vorlage anlegen). */
  nachNeu?: (id: string) => void;
  /** Über den Angaben der Karte (z. B. Anrufen, E-Mail, Route) und nach einer Gruppe eingeschoben (z. B. weitere Kontaktwege nach „Kontakt“). */
  kartenOben?: (z: Zeile) => JSX.Element;
  kartenSeite?: (z: Zeile) => JSX.Element;   // Ergebnis neben den Angaben (z. B. Ansicht des Fensters), im breiten Fenster links und stehend
  /** Kacheln statt Tabelle als erste Form (z. B. Fotos als Vorschaubilder) und ihre Mindestbreite in px. */
  kachelnZuerst?: boolean; kachelBreite?: number; /** Kacheln mit wenig Innenabstand (Baustein Kacheln, Stellschraube dicht) */ kachelDicht?: boolean;
  kartenEinschub?: Record<string, (z: Zeile) => JSX.Element>;
  /** Karte nur ansehen für diesen Eintrag (Detailkarte gesperrtWenn) */
  kartenGesperrt?: (z: Zeile) => boolean;
  /** Kontextmenü an einem langen Text der Karte (Feldname), z. B. Bietertextergänzung im Langtext */
  kartenFeldKontext?: Record<string, (z: Zeile, e: MouseEvent, el: HTMLTextAreaElement) => void>;
  /** Weitere Reiter der Detailkarte neben den Angaben (z. B. „Projekte“ eines Kontakts). */
  /** im Fenster (Karte im Fenster, z. B. Eigenschaften einer Position): die Angaben in Reitern wie bisher – je Reiter Felder und Zusatz */
  fensterReiter?: (z: Zeile) => AngabenReiter[] | undefined;
  /** im Fenster statt kartenEinschub (z. B. „Zuschlag auf“ unter der Positionsart wie bisher) */
  fensterEinschub?: Record<string, (z: Zeile) => JSX.Element>;
  /** im schwebenden Fenster: hineingezogene Dateien (Drag & Drop) gehören zu diesem Eintrag (z. B. Fotos zur Position) – titel steht im Rahmen beim Ziehen */
  fensterDateien?: (z: Zeile) => { titel: string; dateien: (f: File[]) => void };
  /** feste Größe des Fensters (wie bisher, z. B. 760 × 640) */
  fensterGroesse?: { breite: number; hoehe: number };
  kartenReiter?: (z: Zeile) => { titel: string; inhalt: () => JSX.Element }[];
  /** Titel des ersten Reiters (die Angaben), wenn es weitere Reiter gibt – ab Werk der Name des Objekts (z. B. Angebotsbesprechung: „Am Bildschirm“). */
  kartenAngabenTitel?: string;
  // --- Ganz oben (über der Menüleiste) ---
  /** Kopf der Ansicht über Abfolge und Menüleiste (z. B. das gewählte LV mit Stand und Vergabe). */
  kopf?: (p: Mitte) => JSX.Element;
  /** Mitte der Menüleiste statt Suchfeld und Zähler (z. B. Kennzahlen der AVA, wenn die eigene Mitte selbst sucht). */
  menueMitte?: (p: Mitte) => JSX.Element;
  /** das Suchfeld nicht in der Menüleiste, sondern in der Mitte (Mitte.suchfeld) – dort, wo es hingehört (z. B. über dem Leistungskatalog) */
  sucheInMitte?: boolean;
  /** Abfolge-Leiste: die Schritte (id = Ansicht der App, die der Schritt öffnet), wie weit der Eintrag ist (stand) und welcher Schritt
   *  zur offenen Ansicht gehört (hier). Ein Klick öffnet die Ansicht des Schritts. */
  abfolge?: (p: Mitte, ansicht: string) => { schritte: Schritt[]; stand: string; hier?: string } | undefined;
  /** Zusammenhang der Ansicht, zusätzlich zu Projekt und Version: nur Einträge mit diesen Werten, neue bekommen sie (z. B. das gewählte LV). */
  fest?: () => Record<string, string>;
  /** Nur Einträge, auf die das zutrifft – für eine Unterscheidung, die kein einzelner Wert ist (z. B. Fensterliste: alle Fensterarten). */
  nur?: (w: Werte) => boolean;
  /** Worauf `nur` außer den Einträgen selbst hört (z. B. der über der Liste gewählte Zustand des Gebäudes) – gelesen, damit die Liste folgt. */
  nurFolgt?: () => unknown;
  // --- Oben (unter der Menüleiste) ---
  /** Einstellungen, die für alle Einträge der Ansicht gelten (z. B. Arbeitszeit des Plans). Bekommt den Zusammenhang (Projekt, Version). */
  oben?: (zusammenhang: Record<string, string | number | boolean | null>) => JSX.Element;
  // --- Inhalt (Mitte) ---
  /** Statt der Tabelle eine eigene Darstellung in der Mitte (z. B. der Balkenplan) – Rahmen, Suche, Karte und Anlegen bleiben. */
  mitte?: (p: Mitte) => JSX.Element;
  /** Beschriftung des Neu-Knopfs, wenn die eigene Mitte etwas anderes anlegt (z. B. „Gewerk“ statt „Beteiligte:r“) – mit setNeu der Mitte. */
  neuTitel?: string;
  /** ohne das „Drucken“ der Liste (Verzeichnis) – wenn die Mitte ihre eigene Ausgabe hat (z. B. Alles offen: ein „Drucken“ mit Wahl) */
  ohneDrucken?: boolean;
  /** kein allgemeiner „Neu“-Knopf (die eigene Mitte bringt ihre eigenen, z. B. „Bieter:in“) */
  ohneNeu?: boolean;
  /** im Fenster „… anlegen“ nur diese Felder, in dieser Reihenfolge – alles andere trägt man danach in der Karte ein (z. B. das Gebäude mit seinen vielen Angaben) */
  neuFelder?: string[];
  /** „Neu“ legt den Eintrag sofort mit der Vorgabe an und zeigt seine Karte – ohne das Fenster „… anlegen“ davor (z. B. Fenster-/Türliste: gleich in den Fenster- bzw. Türbauer) */
  neuSofort?: boolean;
  /** Die Einträge auch als Kacheln: was in einer Kachel steht. Die Ansicht bietet dann Tabelle oder Kacheln zum Umschalten (am Handy zuerst Kacheln). */
  kachel?: (z: Zeile) => JSX.Element;
  /** Die Tabelle wie eine Liste zum Ausfüllen (z. B. die Türliste): Spaltensätze als Reiter über der Tabelle (der letzte ohne Spalten
   *  = alle Felder in ihrer Reihenfolge), Gruppen über den Spaltenköpfen, Zeilennummern, feste Spalten, ohne Filterzeile, Hinweis darunter. */
  tabelle?: { saetze?: Spaltensatz[]; excel?: boolean /* Bedienung wie in Excel */; gruppenKopf?: boolean; zeilenNummern?: boolean; festeSpalten?: string[]; ohneFilterzeile?: boolean; /** festgehaltene Filter rechts in der Reiterzeile statt links (Tür- und Fensterliste, 09.12.2026) */ filterOben?: boolean; hinweis?: string };
  /** Spalten, die aus anderen Daten folgen (nur in der Tabelle: sortieren, filtern, Spaltenwahl wie gewohnt; nicht änderbar) –
   *  z. B. bei den Adressen die Projekte, an denen ein Kontakt beteiligt ist (16.12.2026). */
  rechenSpalten?: { feld: Feld; wert: (z: Zeile) => Wert }[];
  /** Eigene Darstellung einer Tabellenzelle; ohne Rückgabe gilt die übliche. */
  zelle?: (f: Feld, z: Zeile) => JSX.Element | undefined;
  /** Ein weiteres Zeichen vor dem Namen eines Eintrags in der Tabelle, hinter dem Objektzeichen (z. B. zu welchem Gebäudeteil ein Bauteil gehört). */
  vorName?: (z: Zeile) => JSX.Element;
  /** Zusätzliche Punkte im Kontextmenü einer Zeile (insgesamt bleiben es höchstens 9). */
  /** Mehrere wählen (Haken, schwebende Leiste unten): die Befehle des Moduls für die Gewählten – dazu kommen Excel und Papierkorb. */
  auswahl?: (h: AuswahlHilfen) => AuswahlBefehl[];
  zeilenMenue?: (z: Zeile) => Menuepunkt[];
  // --- Links ---
  /** Statt des Baums eine eigene Darstellung links (z. B. Kalender und Abschnitte im Bautagebuch). */
  links?: (p: Mitte) => JSX.Element;
  linksTitel?: string | ((p: Mitte) => string);   // Überschrift links (Funktion: z. B. Projekt und Anzahl)
  /** Die eigene Darstellung links steht über den Ansichten der App (wie im bisherigen Bautagebuch: Kalender und Berichte oben). */
  linksZuerst?: boolean;
  // --- Details (rechts), eigene ---
  /** Statt der Detailkarte des gewählten Eintrags etwas anderes rechts; ohne Rückgabe bleibt der Platz rechts leer. */
  /** Rechts, solange keine Zeile der Ansicht gewählt ist – z. B. ein Eintrag aus einer anderen Objektart, den die Mitte zeigt (Alles offen); undefined: der Hinweis. */
  detailsOhneWahl?: (heftzwecke: () => JSX.Element) => JSX.Element | undefined;
  /** rechts nur mit Inhalt (Wunsch 18.12.2026, Mails): ohne Auswahl kein Hinweis „… anklicken“ – der rechte Bereich ist weg, die Mitte bekommt den Platz */
  rechtsNurMitInhalt?: true;
  /** gewählt ist ein Eintrag einer anderen Objektart, als die Ansicht führt (z. B. im Verlauf eine Mail, Nachricht oder Abnahme): seine Karte rechts; zu: die Wahl aufheben */
  detailsFremd?: (id: string, heftzwecke: () => JSX.Element, zu: () => void) => JSX.Element | undefined;
  /** was zugeklappt an der Schiene steht (ab Werk der Name des Gewählten bzw. das Objekt), z. B. „Adresse“ (Wunsch 12.12.2026) */
  detailsTitel?: string;
  details?: (z: Zeile, heftzwecke: () => JSX.Element, standard: () => JSX.Element) => JSX.Element | undefined;   // heftzwecke: die eine Heftzwecke der rechten Seite (in den eigenen Kopf setzen); standard: die Karte, die sonst stünde
  /** keine rechte Seite – die Mitte braucht die ganze Breite (wie bisher die Kostenkontrolle: ein Klick öffnet das LV) */
  ohneDetails?: boolean;
  /** Was rechts steht, solange nichts gewählt ist (Vorgabe: „Einen Eintrag anklicken …“). */
  detailsHinweis?: string;
  /** Breite der Details rechts ab Werk (px) – z. B. die Karte der Rechnung breit wie bisher; ziehen am Griff bleibt gemerkt */
  rechtsBreite?: number;
  /** Breiten links/rechts in allen Ansichten der App gleich (eine Abfolge wie im Bauantrag: einmal eingestellt, in jeder Stufe so – 18.12.2026) */
  breiteJeApp?: boolean;
  /** Weitere Reiter rechts neben „Details“ (wie bisher im Bauzeitenplan „Planung“) – auch ohne gewählten Eintrag da; wahl/onWahl: welcher gilt.
   *  Wird ein Eintrag gewählt, springt die Ansicht auf „Details“. */
  detailsReiter?: (p: Mitte) => { reiter: KartenReiter[]; wahl: () => string | null; onWahl: (titel: string | null) => void;
    /** ohne den Reiter „Details“ mit dem Hinweis – nur diese Reiter (z. B. Bauantrag wie bisher: PDF · Im PDF ausfüllen) */
    ohneHinweis?: boolean };   // wahl: Titel des Reiters, null = Details
  // --- Baum (links) ---
  // --- Anlegen ---
  /** Vorbelegung für einen neuen Eintrag (z. B. nächste Nummer, heutiges Datum). Bekommt die Einträge, die gerade zur Auswahl gehören. */
  neuVorgabe?: (vorhandene: Zeile[], schon: Record<string, unknown>, nach?: Zeile) => Record<string, string | number | boolean | null>;   // schon: was der neue Eintrag ohnehin bekommt (Zusammenhang, Ast des Baums); nach: der aktivierte Eintrag – der neue gehört darunter
  /** Vor jedem Anlegen in der Ansicht (Neu, Zeile einfügen, Zeilen aus Excel): anlegen, was der Eintrag braucht und noch fehlt –
   *  z. B. die erste Fenster- & Türliste (Wunsch 07.12.2026). Danach wird „fest“ neu gelesen. */
  vorNeu?: () => void;
  // --- Menüleiste ---
  /** Zusätzliche Knöpfe in der Menüleiste dieser Ansicht. Bekommt den Zusammenhang (Projekt, Version). */
  /** auswahl: die angehakten Zeilen der Tabelle (z. B. „In LV übernehmen“ nur für diese, 09.12.2026) */
  knoepfe?: (zusammenhang: Record<string, string | number | boolean | null>, auswahl?: Auswahl) => Knopf[];
  /** Seite statt der leeren Liste (wie im bisherigen Bauportal: großer Titel, ein Satz, Knöpfe); neu = „von Hand anlegen“. */
  leer?: (zusammenhang: Record<string, string | number | boolean | null>, neu: () => void) => JSX.Element;
}
