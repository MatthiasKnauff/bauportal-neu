// Schrift: Arial bzw. die maßgleiche Liberation Sans (im Druckdienst) – so brechen Vorschau und PDF gleich um.
// Druckwerk: EIN Weg vom Objekt zum Ausdruck – dieselbe Seite für die Vorschau im Browser und für das PDF.
// Ein Modul beschreibt seinen Ausdruck im Beipackzettel als Folge von Blöcken; das Büro stellt daran, was es will
// (Beschriftungen, Texte, ein/aus, Schriftgröße) – jede Einstellung ist ein Eintrag „druckeinstellung“ und damit
// ein Befehl wie alles andere (Rückgängig, Abgleich). Reine Textfunktion: läuft im Browser und auf dem Server gleich.
import { abweichungHtml } from './abweichung';
import { uebertragSetzen, type UebertragMasse } from './uebertrag';
import { zumDrucken } from './textergaenzung';
import type { Feld, ObjektModell, Wert, Werte } from './modell';
import { nachOz } from './oz';
import { skizzenEinsetzen, type Angeheftet, type BildAdresse } from './skizze';
import { ansichtImDruck, bezuege, elementGattung, istHinweis, istZuschlag, lvMenge, mengeVon, merktext, nachKennung, zaehltZurSumme, zuschlagAuf } from './lvarten';
import { epText, geld, mitProjektnummer, jsonAus, anschriftText, rund2, vergleich } from './werttext';
import { htmlText as sicher } from './xml';
import { KARTE_CSS, karteHtml, kartenMass, angabenAn, legendeWo, type KartenDruck } from './kartendruck';
import { datumText, minuteText } from './datum';

/** Jeder Block kann nurMit haben: die Kennung eines Listenblocks – der Block steht nur da, wenn diese Liste Einträge hat (z. B. das Blatt
 *  „Mängelliste“ hinter der Abnahme nur mit Mängeln, 15.12.2026). */
export type Druckblock = { nurMit?: string } & (
  | { id: string; art: 'briefkopf' }                                   // Büro links, Projekt rechts
  | { id: string; art: 'titel'; text: string; unter?: string }         // Überschrift; {feld} wird ersetzt
  | { id: string; art: 'felder'; felder: string[]; linien?: string[]; titel?: string; einspaltig?: boolean }   // Beschriftung + Wert, nebeneinander; linien: diese Felder als Linie zum Ausfüllen (Blanko); titel: Überschrift (einstellbar); einspaltig: eine Angabe je Zeile, darf über die Seite laufen (wie ein Protokoll)
  | { id: string; art: 'text'; feld: string; titel?: string; linien?: number; kapitel?: boolean /* Absätze, deren erste Zeile kurz ist und nicht mit Punkt endet, bekommen sie als Überschrift (wie bisher die Vorbemerkungen) */ }   // langer Text mit Überschrift (ab Werk die des Felds, titel '' ohne), über mehrere Seiten; linien: statt des Texts so viele Linien (Blanko)
  | { id: string; art: 'absatz'; text: string; strich?: boolean; kapitel?: boolean; mitNaechstem?: boolean /* bleibt mit dem nächsten Block auf einer Seite (Gruß und Unterschrift) */ }      // fester Text (z. B. Anrede und Gruß eines Briefs); {feld} wird ersetzt, einstellbar; strich: mit Linie links (Hinweis); kapitel: Absätze mit Überschrift wie beim Text (z. B. Datenschutzhinweise aus {eigen.…})
  // Kapitelüberschrift mit Linie darunter (wie bisher im LV-Ausdruck „Projekt“, „Angebotsabgabe“ …); {feld} wird ersetzt
  | { id: string; art: 'kapitel'; text: string }
  // neue Seite (z. B. nach dem Deckblatt)
  | { id: string; art: 'umbruch' }
  // Angaben mit Platzhaltern: je Zeile Beschriftung und Text, oder zwei Paare nebeneinander (Beschriftung klein in Großbuchstaben, wie bisher);
  // eine Zeile ohne Text fällt weg, außer immer; im Paar steht ohne Text „–“
  | { id: string; art: 'angaben'; zeilen: ({ titel: string; text: string; immer?: boolean } | { paar: [{ titel: string; text: string }, { titel: string; text: string }] })[] }
  // Kasten mit Zeilen zum Ausfüllen (z. B. Angebotssumme netto, USt, brutto) und unten Beschriftungen für Ort/Datum und Unterschrift
  | { id: string; art: 'summenkasten'; titel: string; zeilen: { text: string; fett?: boolean }[]; unten: string[] }
  // Schreiblinien mit Beschriftung darunter unter einer Kapitelüberschrift (z. B. „Erklärung der Bieterin / des Bieters“)
  | { id: string; art: 'schreiblinien'; titel: string; linien: string[] }
  // Tabelle der Einträge, die am Objekt hängen (z. B. die Mängel eines Berichts): objekt.ueber verweist auf das gedruckte Objekt
  // spaltenTitel: eigene Beschriftung je Spalte ab Werk; leerzeile: eine freie Zeile zum Nachtragen; titel '' – ohne Überschrift
  | { id: string; art: 'liste'; objekt: string; ueber: string; filter?: Werte; titel: string; spalten: string[]; spaltenTitel?: Record<string, string>; leerzeile?: boolean }
  // Bilder, die am Objekt hängen – ab Werk zwei nebeneinander (spalten), nie beschnitten, mit Beschriftung; neueSeite: beginnt auf einer neuen Seite
  // aus: statt am Objekt selbst die Bilder der Einträge, deren Kennungen in diesem Feld des Objekts stehen (z. B. die Fotos der Mängel einer Rüge)
  | { id: string; art: 'bilder'; objekt: string; ueber: string; titel: string; beschriftung: string; spalten?: 1 | 2 | 3; neueSeite?: boolean; unter?: string; nummern?: boolean /* „Foto 1“, „Foto 2“ … vor der Beschriftung */; aus?: string }
  // Formularkopf: großer Titel links, rechts das Logo (sonst der Name des Büros), darunter eine kräftige Linie
  | { id: string; art: 'formularkopf'; text: string }
  // Raster aus beschrifteten Zellen (Zeilen × Zellen, breite in %), Text mit Platzhaltern; je Zeile die Art der Beschriftung (RasterZeile)
  | { id: string; art: 'raster'; zeilen: RasterZeile[] }
  // Häkchen (ja/nein-Felder): in einer Reihe, wahlweise mit Beschriftung davor; gross: je Feld eine gleich breite Spalte,
  // Beschriftung oben, darunter ein großes Kästchen mit ✓ (Formular wie bisher)
  | { id: string; art: 'haken'; felder: string[]; titel?: string; gross?: boolean }
  // Beschrifteter Kasten mit den Einträgen, die am Objekt hängen, als Text: je Quelle (welche Einträge, wenn) ein fetter Vorspann und der Text;
  // erledigt: Feld, mit dem ein Eintrag durchgestrichen und „(erledigt)“ dasteht. Unten eine freie Zeile zum Nachtragen. Ohne Einträge
  // steht der Kasten nur da, wenn immer gesetzt ist.
  | { id: string; art: 'kasten'; objekt: string; ueber: string; titel: string; quellen: { wenn: Werte; vorne?: string; text: string }[]; erledigt?: string; immer?: boolean }
  // Verzeichnis: die gewählten bzw. gefilterten Einträge des Objekts selbst als Tabelle (z. B. Adressverzeichnis)
  | { id: string; art: 'verzeichnis'; titel: string; spalten: string[]; /** Stellschraube: nur diese Spalten zur Wahl (ab Werk alle eigenen Felder und die kurzen der verwiesenen Einträge) */ waehlbar?: string[] }
  // Leistungsverzeichnis: Titel und Positionen nach OZ mit Kurz- und Langtext, Menge, Einheit, EP/GP – zum Ausfüllen durch die
  // Bieter:in oder mit den geschätzten Preisen (Stelle „<block>.preise“); Titelsummen, Zusammenstellung, Angebotssumme.
  // Die Einträge brauchen oz, art (titel, normal, bedarf, alternativ, pauschal, stundenlohn, hinweis), kurztext, langtext, menge, einheit, ep;
  // ohne: Einträge, bei denen dieses Feld gesetzt ist, gehören nicht dazu (z. B. Nachtragspositionen).
  // LV: Positionen nach OZ mit Summen und Zusammenstellung; bilder: Einträge (z. B. Dokumente), deren Feld „bezug“ auf die Position zeigt –
  // ihre Vorschaubilder stehen unter dem Langtext (wie bisher Fotos und Skizzen je Position)
  | { id: string; art: 'lv'; objekt: string; ueber: string; ohne?: string; titel: string; bilder?: { objekt: string; bezug: string } }
  // Unterschriften (z. B. Bauvertrag): je Partei eine Linie mit „Ort, Datum“ und der Rolle darunter; {feld} wird ersetzt.
  // Als Partei mit Feldern (z. B. Abnahme): bild = Feld mit der gesetzten Unterschrift (über der Linie), name = wer, fehlt = „nicht anwesend“
  | { id: string; art: 'unterschriften'; parteien: (string | { text: string; bild?: string; name?: string; fehlt?: string })[] }
  // Berechnete Tabellen (z. B. Rechenleiter und Prüfblatt einer Rechnung): eine Druckquelle des Moduls rechnet sie aus den Daten,
  // die sie braucht – im Browser aus der Sicht, auf dem Server aus der Datenbank, mit derselben Rechnung
  | { id: string; art: 'berechnet'; quelle: string; titel: string }
  // Anlage: ein Dokument, das am Eintrag hängt, mit Anmerkungen einer Anlagequelle des Moduls (z. B. die Rechnung der Firma mit den
  // Korrekturen der Prüfung) – im PDF hinten angehängt, in der Vorschau als Zeile „Anlage: …“; weglassen wie jeder Block
  | { id: string; art: 'anlage'; quelle: string; titel: string }
  // Karte (Grundstückskarte): den Ausschnitt bringt der Druckauftrag mit (kern/kartendruck.ts); rechts Angaben und Legende, einstellbar
  | { id: string; art: 'karte'; titel: string });

/** Eine Anmerkung auf einer Seite eines angehängten Dokuments (Anteile der Seite, oben links; Seite ab 1). */
export interface Marke { seite: number; art: 'text' | 'strich' | 'haken' | 'kreuz' | 'rahmen' | 'notiz'; x0: number; y0: number; x1: number; y1: number; text?: string; farbe: string; gross?: boolean }
/** Anlagequelle eines Moduls: welches Dokument (Dokumente mit diesem bezug_objekt am Eintrag), was sie braucht und welche Anmerkungen sie rechnet.
 *  ueber: Feld des Eintrags, auf dessen Wert die Dokumente zeigen (sonst der Eintrag selbst) – z. B. der Schriftverkehr, auf den sich eine Rüge
 *  bezieht; alle: alle PDFs dieses Bezugs (älteste zuerst, höchstens ANLAGEN_HOECHSTENS) statt nur das jüngste; bilder: auch Fotos und
 *  Bilder (je eine Seite mit dem Dateinamen, wie bisher). */
export interface Anlagequelle { bezug: string; ueber?: string; alle?: boolean; bilder?: boolean; braucht: Druckquelle['braucht']; marken: (hole: Hole, eintrag: { id: string; werte: Werte }) => Marke[] }
export const ANLAGEN_HOECHSTENS = 12;
/** Welche Dateien eine Anlagequelle anhängt: PDFs, mit „bilder“ auch JPEG/PNG. */
export const ANLAGE_BILD = /\.(jpe?g|png)$/i;
export const alsAnlage = (q: Anlagequelle, name: unknown): boolean => /\.pdf$/i.test(String(name ?? '')) || (!!q.bilder && ANLAGE_BILD.test(String(name ?? '')));
/** Eine Seite für ein Bild als Anlage: oben der Dateiname, darunter das Bild so groß es passt (A4 hoch). */
export const bildAnlageHtml = (name: string, src: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:18mm 20mm}body{font:11pt Helvetica,Arial,sans-serif;margin:0}h1{font-size:11pt;margin:0 0 6mm}img{display:block;max-width:100%;max-height:240mm;object-fit:contain}</style></head><body><h1>Anlage – ${name.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</h1><img src="${src}" alt=""></body></html>`;
/** Worauf die Dokumente einer Anlagequelle zeigen: der Eintrag selbst oder der Wert seines Felds „ueber“ (leer: keine Anlage). */
export const anlageBezug = (q: Anlagequelle, eintrag: { id: string; werte: Werte }): string => (q.ueber ? String(eintrag.werte[q.ueber] ?? '') : eintrag.id);

/** Zelle eines Rasters: Beschriftung, Text, kleine Zeile darunter, Breite in %, groß (z. B. das Bauvorhaben), grau hinterlegt. */
export interface RasterZelle { titel: string; text: string; unter?: string[] /* Teile, leere fallen weg, verbunden mit „ · “ */; breite?: number; gross?: boolean; grau?: boolean; mitte?: boolean }
/** Zeile eines Rasters. kopf: 'oben' (ab Werk) kleine Beschriftung über dem Wert; 'links' Beschriftung vor dem Wert in einer Zeile;
 *  'zeile' die Beschriftungen als eigene Kopfzeile (grau hinterlegt) über einer Zeile mit den Werten. */
export interface RasterZeile { zellen: RasterZelle[]; kopf?: 'oben' | 'links' | 'zeile' }
/** Eine Vorlage: dieselben Daten, anders angeordnet. Das Büro wählt sie in der Vorschau (Stelle „seite.vorlage“). */
export interface Vorlage { id: string; titel: string; bloecke: Druckblock[]; fuss?: string; kopf?: Kopfzeile; stil?: 'formular'; rand?: Partial<Rand> }
/** Kopfzeile ab Seite 2 (wie bisher im LV: links das LV, rechts das Projekt); {feld} wird ersetzt. */
export interface Kopfzeile { links: string; rechts: string }
export interface Rand { oben: number; links: number; rechts: number; unten: number }

/** Eine berechnete Tabelle: Spalten und Zeilen als fertiger Text (summe fett mit Linie, hinweis kursiv, titel als Zwischenzeile). */
/** eng: kleine Schrift, feste Spaltenbreiten (breite in % der Seite), Text in Spalten mit zweizeilig auf zwei Zeilen gekürzt (z. B. der Preisspiegel
 *  mit vielen Bieter:innen); gruppen: eine Kopfzeile darüber, die mehrere Spalten zusammenfasst (z. B. je Bieter:in „EP | GP“). */
export interface DruckTabelle { titel?: string; /** die letzten n Zeilen bleiben auf einer Seite zusammen (z. B. Summe, Nachlass, Rang mit der letzten Position) */ zusammen?: number; fliesstext?: boolean /* Zeilen als Absätze, ohne Linien (z. B. ein Brief) */; eng?: boolean; gruppen?: { titel: string; spalten: number }[];
  spalten: { titel: string; rechts?: boolean; breite?: number; zweizeilig?: boolean }[]; zeilen: { zellen: string[]; art?: 'summe' | 'hinweis' | 'titel' | 'lang' /* Langtext unter der Zeile darüber */;
    /** je Zelle eine Abweichung in % (Baustein kern/abweichung.ts) – unter dem Wert als kleiner Balken mit Zahl */ abweichung?: (number | null)[] }[] }
/** Zeilen einer berechneten Tabelle in zwei Teile: der Rest und die letzten „zusammen“, die als eigener Block nicht umbrechen. */
const teileZusammen = (t: DruckTabelle): DruckTabelle['zeilen'][] => (t.zusammen && t.zeilen.length > t.zusammen ? [t.zeilen.slice(0, -t.zusammen), t.zeilen.slice(-t.zusammen)] : [t.zeilen]);
/** Eine Titelzeile läuft über die leeren Zellen rechts von ihr – sonst machte ihr Text die Spalte breit, in der er steht (28.12.2026). */
const zellenVon = (z: DruckTabelle['zeilen'][number]): string[] => (z.art === 'titel' ? z.zellen.slice(0, z.zellen.findLastIndex((c) => c !== '') + 1) : z.zellen);
const spanne = (z: DruckTabelle['zeilen'][number], i: number, l: string[]): string => (z.art === 'titel' && i === l.length - 1 && z.zellen.length > l.length ? ` colspan="${z.zellen.length - i}"` : '');
/** Einträge eines Objekts, deren Feld (oder „id“) den Wert hat. */
/** Ein Eintrag für eine berechnete Quelle – mit Herkunft und Beleg je Feld (wie auf dem Gerät), wo eine Quelle danach fragt. */
export type Geholt = { id: string; werte: Werte; herkunft?: Record<string, string>; beleg?: Record<string, string> };
export type Hole = (objekt: string, feld: string, wert: string) => Geholt[];
/** Druckquelle eines Moduls: was sie braucht (Objekt, Feld, und welches Feld des gedruckten Eintrags den Wert liefert – „id“ für ihn
 *  selbst; „fest“: ein fester Wert, z. B. die Kennung des Büros; „aus“: die Werte eines Felds der schon geholten Einträge eines
 *  anderen Objekts, z. B. die Firmen der Angebote) und wie sie daraus rechnet. */
export interface Wahl { an: (schalter: string) => boolean; ohne: (eintrag: string) => boolean }
export interface Druckquelle { braucht: ({ objekt: string; feld: string; wert: string; fest?: never; aus?: never } | { objekt: string; feld: string; fest: string; wert?: never; aus?: never }
  | { objekt: string; feld: string; aus: { objekt: string; feld: string }; wert?: never; fest?: never })[];
  /** wahl.an: ob ein Schalter der Quelle (unten) in der Druckvorschau eingeschaltet ist; wahl.ohne: ob ein Eintrag für diesen Ausdruck
   *  weggelassen ist (z. B. „angebot:<Kennung>“, gewählt vor dem Druck) */
  tabellen: (hole: Hole, eintrag: { id: string; werte: Werte }, wahl?: Wahl) => DruckTabelle[];
  /** Schalter in der Druckvorschau (z. B. „Mit Langtexten“) – gespeichert unter „<block>.<name>“ */
  schalter?: { name: string; titel: string; /** oben in der Vorschau unter „Was mitdrucken?“ statt bei den Stellschrauben des Abschnitts */ oben?: boolean }[];
  /** Einträge, die für diesen Ausdruck weggelassen werden können (wahl.ohne „<objekt>:<Kennung>“) – in der Vorschau als Auswahlliste mit
   *  Häkchen (z. B. die Bieter:innen im Preisspiegel); ohne: ab Werk weggelassen (z. B. ausgeschlossene Angebote) */
  waehlbar?: { titel: string; objekt: string; feld: string; name: (werte: Werte, zu: (objekt: string, id: string) => Werte | undefined) => string; ohne?: (werte: Werte) => boolean };
  /** Papier nach dem Inhalt (wie bisher „Ab 7 Bieter:innen auf A3 quer“) – abschaltbar je Ausdruck unter „<block>.papier.aus“ */
  papier?: { titel: string; wenn: (t: DruckTabelle[]) => Format | undefined } }

export interface Ausdruck {
  id: string;              // eindeutig, z. B. "bautagebuch.tagesbericht"
  titel: string;           // Name des Ausdrucks in der Oberfläche
  objekt: string;          // was gedruckt wird
  dateiname: string;       // Vorschlag für die PDF-Datei; {feld} wird ersetzt
  fuss: string;            // Fußzeile links; {feld} wird ersetzt. Rechts steht immer „Seite x von y“.
  kopf?: Kopfzeile;        // Kopfzeile ab Seite 2
  rolle?: string;          // Ablagerolle (kern/ablageordner): wohin „Im Projektordner ablegen“ das PDF legt – ohne Rolle wird nicht abgelegt
  /** eine andere Rolle je Wert eines Felds (z. B. je Art des Vorgangs: die Gesprächsnotiz unter „Durchführung“, 15.12.2026) – sonst gilt „rolle“ */
  rolleJe?: { feld: string; rollen: Record<string, string> };
  /** beim Erzeugen gleich in den Projektordner (Entscheidung 04.12.2026 „je Ausdruck wie bisher“: Tagesbericht, Vertrag, Rechnung) –
   *  nur der ganze Ausdruck, und nur wenn er sich seit dem letzten Ablegen geändert hat; der Testserver legt nie ab */
  beimErzeugen?: boolean;
  /** Deckblätter bis zu diesem Umbruch (Kennung) – sonst bis zum ersten; was darauf steht, muss vor dem Versand da sein (kern/deckblatt, 15.12.2026) */
  deckblattBis?: string;
  /** Felder der Deckblätter, die leer bleiben dürfen (leer heißt „keine“, z. B. keine Vertragsstrafe) */
  deckblattOhne?: string[];
  ersetzen?: boolean;      // gleichnamige ältere Fassung ersetzen (die alte wandert in den Papierkorb), statt „ (2)“ anzuhängen – z. B. GEPRÜFT
  /** Briefbogen des Büros (Verwaltung → Büro) unterlegen ab Werk: 'erste' Seite (wie bisher das LV-Deckblatt) oder 'alle'; einstellbar: „seite.briefbogen“ */
  briefbogen?: 'erste' | 'alle';
  vermerk?: string;        // Feld des Objekts, in das nach dem PDF „Datei · Zeitpunkt“ geschrieben wird (z. B. „Als PDF exportiert“)
  /** Per Mail mit: weitere Ausdrucke desselben Eintrags als Anhang, wenn ihre Bedingung gilt (wie „wenn“ an Feldern) – z. B. zum Vertrag die Widerrufsbelehrung */
  mailMit?: { ausdruck: string; wenn?: Record<string, string[]> }[];
  /** Im Projektordner mit Kennwort (wie bisher Verträge und Rechnungen, AES-256): das Einstellungsobjekt der App – wer es ändern darf,
   *  setzt das Kennwort (server/druck.ts, nie wieder angezeigt). Ohne gesetztes Kennwort wird offen abgelegt. */
  kennwort?: string;
  /** Elektronisch unterschreiben (sign-me, wie bisher bei Rügen): in der Druckvorschau „Unterschreiben (sign-me) …“ – das PDF als PDF/A laden,
   *  bei sign-me unterschreiben, zurückgeben (geprüft: Signatur und Text) und per Mail schicken. Nur, wenn das Büro sign-me eingeschaltet hat. */
  signieren?: boolean;
  /** Skizzieren in der Druckvorschau (Entscheidung 09.12.2026): nur bei Schriftstücken, die als fester Stand bleiben und unterschrieben,
   *  gestempelt oder kommentiert werden (Verträge, Protokolle, Abnahme, Freigabe, Schreiben). Nicht bei dem, was aus den Daten entsteht
   *  (LV, Preisspiegel, Listen) – dort ändert man die Daten; eine Skizze passte beim nächsten Ausdruck nicht mehr. */
  skizzieren?: boolean;
  bloecke: Druckblock[];
  /** Verzeichnis statt eines einzelnen Eintrags: gedruckt werden viele Einträge (die gefilterte Liste oder die Auswahl).
   *  Platzhalter dann: {anzahl}, {filter}, {datum}, {buero}. */
  verzeichnis?: boolean;
  /** kein Knopf „Drucken / PDF“ unter der Karte des Objekts – gedruckt wird aus der eigenen App (z. B. Kostenkontrolle, Grundstückskarte am Projekt, 07.12.2026) */
  ohneKarte?: boolean;
  /** Hoch- oder Querformat ab Werk (einstellbar: Stelle „seite.format“). */
  format?: Format;
  /** Weitere Vorlagen zur Wahl (Stelle „seite.vorlage“); ab Werk gilt die des Ausdrucks selbst (bloecke, fuss, stil, rand) mit dem Namen vorlageTitel. */
  vorlagen?: Vorlage[];
  vorlageTitel?: string;
  stil?: 'formular';       // Formular: Tabellen mit Rahmen und grauem Kopf, Zeilen abwechselnd hinterlegt
  /** ohne Eintrag druckbar (z. B. die Karte einer Anschrift ohne Projekt) – Platzhalter dann nur Büro, Datum und extra */
  frei?: boolean;
  rand?: Partial<Rand>;    // Seitenränder in mm, wenn anders als ab Werk (z. B. 25 mm links zum Abheften)
  /** Stellschraube anschrift (18.12.2026): Fensterbrief nach DIN 5008 (Form B) auch ohne eigenes Layout – der berechnete Block steht im
   *  Anschriftfeld (z. B. die Behörde beim Bauantrag), Datum rechts daneben, der Brief beginnt darunter. Ein Layout des Büros geht vor. */
  anschrift?: { block: string };
  /** Teile, die man für einen einzelnen Ausdruck weglassen kann (wie bisher „mit Fotos“) – je Teil die Blöcke aller Vorlagen. */
  teile?: { titel: string; bloecke: string[] }[];
  /** Fassungen desselben Inhalts zur Wahl in der Druckvorschau (12.12.2026: ausgefüllt/blanko) – je Fassung ihr Ausdruck, auch dieser selbst. */
  fassungen?: { titel: string; ausdruck: string }[];
}

/** Einstellungen für diesen einen Ausdruck: die weggelassenen Teile aus (das Büro behält seine Einstellungen). */
/** Schalter und weggelassene Einträge eines berechneten Blocks aus den Einstellungen dieses Ausdrucks. */
export const wahlVon = (e: Einstellungen, block: string): Wahl => ({ an: (n) => e[`${block}.${n}`] === 'ja', ohne: (k) => e[`ohne.${k}`] === 'ja' });
/** Was bei der Auswahl in der Druckvorschau (wie in ORCA, 12.12.2026) je LV-Block nur für diesen Ausdruck gilt – Stelle `<block>.<name>`. */
export const LV_WAHL = ['preise', 'kurz', 'titelseite', 'fenster', 'tueren', 'fenster_ohne_mass', 'tueren_ohne_mass', 'ohne_fotos'] as const;
const WAHL_WERT = /^(ja|nein|alle|keine|)$/;
/** Die Stellen, die ein Ausdruck für die Auswahl kennt (nur sie gelten aus der Liste „ohne“ als `stelle=wert`). */
export const wahlStellen = (a: Ausdruck): string[] => a.bloecke.flatMap((b) => (b.art === 'lv' ? LV_WAHL.map((n) => `${b.id}.${n}`) : []));

/** Die Teile eines Ausdrucks zum An- und Abwählen (12.12.2026: für alle Ausdrucke wie in ORCA): die festgelegten (a.teile) und die
 *  Abschnitte aus dem Aufbau – getrennt an jedem Seitenumbruch und vor jedem Block mit eigener Überschrift (Leistungen, Anlagen …).
 *  Der erste Abschnitt vor einem Umbruch heißt „Deckblatt“. Ohne Umbruch nur die Blöcke mit eigener Überschrift; nur ab zwei Abschnitten. */
export function teileVon(a: Ausdruck): { titel: string; bloecke: string[] }[] {
  const fest = a.teile ?? [], vergeben = new Set(fest.flatMap((t) => t.bloecke));
  // ein eigener, abwählbarer Teil – außer er steht ausdrücklich ohne Überschrift im Fluss (titel: '', z. B. Betrag und Empfänger mitten in
  // einer Rechnung; vorher wurde jeder davon ein Teil „Abschnitt n“, 17.12.2026)
  const eigen = (b: Druckblock) => !('titel' in b && b.titel === '') && (b.art === 'lv' || b.art === 'berechnet' || b.art === 'bilder' || b.art === 'liste'
    || b.art === 'verzeichnis' || b.art === 'schreiblinien' || b.art === 'anlage' || (b.art === 'text' && !!b.kapitel));
  const name = (b: Druckblock): string => ('titel' in b && typeof b.titel === 'string' && b.titel ? b.titel : b.art === 'titel' || b.art === 'kapitel' ? b.text : b.art === 'text' ? b.feld.charAt(0).toUpperCase() + b.feld.slice(1).replace(/_/g, ' ') : '');
  const ab: { bloecke: Druckblock[]; umbruch: boolean }[] = [];
  for (const b of a.bloecke) {
    if (vergeben.has(b.id)) continue;
    // der Umbruch gehört zum Abschnitt davor – fällt der weg, entsteht keine leere Seite
    if (b.art === 'umbruch') { if (ab.length) { ab[ab.length - 1]!.umbruch = true; ab[ab.length - 1]!.bloecke.push(b); } ab.push({ bloecke: [], umbruch: false }); continue; }
    if (!ab.length || (eigen(b) && ab[ab.length - 1]!.bloecke.length)) ab.push({ bloecke: [], umbruch: false });
    ab[ab.length - 1]!.bloecke.push(b);
  }
  // ohne Seitenumbruch (ein Protokoll, eine Liste) gehören Kopf und Schluss fest dazu: wählbar sind nur die Blöcke mit eigener Überschrift
  const umbruch = a.bloecke.some((b) => b.art === 'umbruch');
  const da = umbruch ? ab.filter((x) => x.bloecke.length) : a.bloecke.filter((b) => eigen(b) && !vergeben.has(b.id)).map((b) => ({ bloecke: [b], umbruch: false }));
  if (da.length < 2) return fest;
  return [...da.map((x, i) => {
    const t = i === 0 && x.umbruch && x.bloecke.some((b) => b.art === 'briefkopf') ? 'Deckblatt' : name(x.bloecke.find((b) => name(b)) ?? x.bloecke[0]!) || `Abschnitt ${i + 1}`;
    return { titel: t, bloecke: x.bloecke.map((b) => b.id) };
  }), ...fest];
}
export function ohneTeile(a: Ausdruck, ohne: string[]): Einstellungen {
  const stellen = new Set(wahlStellen(a));
  return { ...Object.fromEntries(teileVon(a).filter((t) => ohne.includes(t.titel)).flatMap((t) => t.bloecke.map((b) => [`${b}.aus`, 'ja']))),
    // Auswahl nur für diesen Ausdruck (z. B. „positionen.kurz=ja“, „positionen.fenster=keine“) – nur die Stellen, die der Ausdruck kennt
    ...Object.fromEntries(ohne.map((o) => o.split('=')).filter((x): x is [string, string] => x.length === 2 && stellen.has(x[0]!) && WAHL_WERT.test(x[1]!)).map(([st, w]) => [st, w === 'nein' ? '' : w])),
    // weggelassene Einträge (z. B. „angebot:<Kennung>“: diese Bieter:in nicht im Preisspiegel) – die Druckquelle fragt sie mit wahl.ohne ab
    ...Object.fromEntries(ohne.filter((o) => /^[a-z_]+:[\w-]+$/.test(o)).map((o) => [`ohne.${o}`, 'ja'])) };
}

// Layouts des Büros (Layouteditor, entschieden 29.11.2026): je Ausdruck benannte Layouts auf Grundlage einer Vorlage – Felder der
// Seite frei auf einem mm-Raster (Logo, Absender, Empfänger, Datum, Betreff …, je ein Platzhalter-Text), darunter fließt der Inhalt
// ab „inhaltOben“, seine Blöcke in eigener Reihenfolge. Gewählt wie eine Vorlage: Stelle „seite.vorlage“ = „layout:<Kennung>“.
export interface Layoutfeld {
  id: string; art: 'text' | 'logo' | 'linie';
  inhalt?: string;               // Text mit Platzhaltern ({datum}, {projekt.ort}, {eigen.gruss} …)
  x: number; y: number; w: number; h: number;   // mm ab der linken oberen Ecke des Papiers
  groesse?: number; fett?: boolean; ausrichtung?: 'links' | 'mitte' | 'rechts';
  seiten?: 'erste' | 'alle';
}
// ohne: Blöcke der Grundlage, die das Layout als eigene Felder zeigt (Briefkopf, Titel) – sie fließen nicht noch einmal im Inhalt
export interface Layout { id: string; name: string; grundlage: string; felder: Layoutfeld[]; inhaltOben?: number; folgeOben?: number; reihenfolge?: string[]; ohne?: string[] }
export const LAYOUT = 'layout:';
/** Ein gespeichertes Layout (Werte des Eintrags „drucklayout“) – Unlesbares fällt weg. */
export function layoutAus(id: string, w: Werte): Layout {
  const f = jsonAus<unknown>(w.felder, []);
  const felder: Layoutfeld[] = Array.isArray(f) ? f.filter((x) => x && typeof x.id === 'string' && ['text', 'logo', 'linie'].includes(x.art) && [x.x, x.y, x.w, x.h].every((n) => typeof n === 'number' && Number.isFinite(n))) : [];
  const oben = Number(w.inhalt_oben), folge = Number(w.folge_oben);
  return { id, name: String(w.name ?? ''), grundlage: String(w.grundlage ?? ''), felder, inhaltOben: Number.isFinite(oben) && oben > 0 ? oben : undefined,
    folgeOben: Number.isFinite(folge) && folge > 0 ? folge : undefined,
    reihenfolge: String(w.reihenfolge ?? '').split(',').filter(Boolean), ohne: String(w.ohne ?? '').split(',').filter(Boolean) };
}

/** Ein neues Layout ab Werk (entschieden 29.11.2026, L2): jede Angabe des Kopfs ein eigenes Feld auf Seite 1 – Logo, Büro, Absender,
 *  Empfänger (wenn der Ausdruck an eine Firma geht), Datum, Betreff; Briefkopf und Titel der Grundlage fließen dann nicht mehr im Inhalt,
 *  der Inhalt beginnt unter dem Betreff. breite: Papierbreite (mm), rand: Ränder der Grundlage. */
export function layoutAbWerk(a: Ausdruck, m: ObjektModell, e: Einstellungen, breite: number, neueId: () => string): { felder: Layoutfeld[]; ohne: string[]; inhaltOben: number } {
  const g = vorlageVon(a, e), r = g.rand, rechts = breite - r.rechts, felder: Layoutfeld[] = [], ohne: string[] = [];
  const kopf = g.bloecke.find((b) => b.art === 'briefkopf'), titel = g.bloecke.find((b): b is Extract<Druckblock, { art: 'titel' }> => b.art === 'titel');
  const firma = m.felder.find((f) => f.art === 'verweis' && f.ziel === 'kontakt' && !f.verborgen);
  const datum = m.felder.find((f) => f.name === 'datum' && f.art === 'datum') ? '{datum}' : '{heute}';
  const text = (inhalt: string, x: number, y: number, w: number, h: number, mehr: Partial<Layoutfeld> = {}): Layoutfeld => ({ id: neueId(), art: 'text', inhalt, x, y, w, h, groesse: 10, ...mehr });
  let unten = r.oben;
  const formkopf = g.bloecke.find((b): b is Extract<Druckblock, { art: 'formularkopf' }> => b.art === 'formularkopf');
  if (formkopf) {   // Formular (z. B. Tagesbericht wie bisher): großer Titel links, Logo rechts
    felder.push(text(formkopf.text, r.links, r.oben, rechts - r.links - 50, 10, { groesse: 16, fett: true }));
    felder.push({ id: neueId(), art: 'logo', x: rechts - 45, y: r.oben - 4, w: 45, h: 16 });
    felder.push({ id: neueId(), art: 'linie', x: r.links, y: r.oben + 13, w: rechts - r.links, h: 0 });
    ohne.push(formkopf.id); unten = r.oben + 15;
  }
  if (kopf) {
    felder.push({ id: neueId(), art: 'logo', x: r.links, y: 10, w: 45, h: 18 });
    felder.push(text('{buero}\n{buero.strasse}\n{buero.plz} {buero.ort}\n[Tel. {buero.telefon}]\n{buero.email}', rechts - 75, 10, 75, 24, { groesse: 8.5, ausrichtung: 'rechts' }));
    ohne.push(kopf.id); unten = 34;
  }
  // Brief (DIN 5008, Form B): Rücksendeangabe, Anschrift, Datum auf Höhe der Anschrift – die Firma des Eintrags oder ein berechneter Block (Stellschraube anschrift)
  const anschrift = a.anschrift ? `{block.${a.anschrift.block}}` : firma ? `{${firma.name}}\n{${firma.name}.strasse}\n{${firma.name}.plz} {${firma.name}.ort}` : '';
  const brief = !!anschrift;
  if (brief) {
    felder.push(text('{buero} · {buero.strasse} · {buero.plz} {buero.ort}', 25, 45, 85, 4, { groesse: 7 }));
    felder.push(text(anschrift, 25, 50, 85, 30));
    felder.push(text(datum, rechts - 50, 50, 50, 5, { ausrichtung: 'rechts' }));
    if (a.anschrift) ohne.push(a.anschrift.block);
    unten = 98;
  }
  const datumNeben = !brief && !!kopf;   // ohne Anschrift steht das Datum rechts in der Zeile des Titels (Kopf enger, 18.12.2026)
  // die Angaben unter dem Titel (z. B. Frist, Uhrzeit): je Angabe ein eigenes Feld – was schon oben steht (Firma, Datum), nicht doppelt
  const angaben = titel ? g.bloecke[g.bloecke.indexOf(titel) + 1] : undefined;
  if (angaben?.art === 'felder' && !angaben.linien?.length) {
    const rest = angaben.felder.filter((n) => n !== firma?.name && n !== 'datum' && !(titel!.text + (titel!.unter ?? '')).includes(`{${n}}`) && m.felder.some((f) => f.name === n));
    const x = brief ? rechts - 75 : r.links, w = 75;
    let y = brief ? 57 : unten + 2;
    for (const n of rest) { felder.push(text(`[${m.felder.find((f) => f.name === n)!.titel}: {${n}}]`, x, y, w, 4.5, { groesse: 9, ausrichtung: brief ? 'rechts' : 'links' })); y += 5; }
    if (!brief) unten = y;
    ohne.push(angaben.id);
  }
  if (titel) {
    const h = titel.unter ? 11 : 6, oben = unten + (brief ? 0 : 2);
    felder.push(text(`${titel.text}${titel.unter ? `\n${titel.unter}` : ''}`, r.links, oben, rechts - r.links - (datumNeben ? 55 : 0), h, { groesse: 12, fett: true }));
    if (datumNeben) felder.push(text(datum, rechts - 50, oben + .5, 50, 5, { ausrichtung: 'rechts' }));
    ohne.push(titel.id); unten = oben + h + 1;
  } else if (datumNeben) { felder.push(text(datum, rechts - 50, unten, 50, 5, { ausrichtung: 'rechts' })); unten += 6; }
  return { felder, ohne, inhaltOben: Math.max(r.oben, unten + 3) };
}

/** Das Layout eines Ausdrucks: das gewählte des Büros – sonst bei einem Fensterbrief (Stellschraube anschrift) das ab Werk, damit die Anschrift im Fenster steht. */
export function layoutFuer(a: Ausdruck, m: ObjektModell, e: Einstellungen, gewaehlt: Layout | undefined): Layout | undefined {
  if (gewaehlt || !a.anschrift) return gewaehlt;
  let n = 0;
  const l = layoutAbWerk(a, m, e, papier(a, e).breite, () => `abwerk-${++n}`);
  return { id: 'abwerk', name: 'ab Werk', grundlage: '', felder: l.felder, ohne: l.ohne, inhaltOben: l.inhaltOben };
}

/** Die gewählte Vorlage eines Ausdrucks: Blöcke, Fußzeile, Stil, Ränder – mit einem Layout des Büros auf dessen Grundlage, die Blöcke in seiner Reihenfolge. */
/** Mit Layout beginnt die Seite oben am Papierrand (rand.oben 0): wo der Inhalt beginnt, legt das Layout fest – auf der ersten Seite
 *  „inhaltOben“, auf den Folgeseiten „folgeOben“ (beide hier aufgelöst, mm ab Papierkante); satzspiegel: die Ränder der Grundlage. */
export function vorlageVon(a: Ausdruck, e: Einstellungen, layout?: Layout): { bloecke: Druckblock[]; fuss: string; kopf?: Kopfzeile; stil?: 'formular'; rand: Rand; layout?: Layout & { inhaltOben: number; folgeOben: number }; satzspiegel?: Rand } {
  const l = layout && e['seite.vorlage'] === LAYOUT + layout.id ? layout : undefined;
  if (l) {
    const g = vorlageVon(a, { ...e, 'seite.vorlage': l.grundlage });
    const reihe = l.reihenfolge ?? [], platz = (b: Druckblock) => { const i = reihe.indexOf(b.id); return i < 0 ? reihe.length : i; };
    return { ...g, bloecke: g.bloecke.filter((b) => !l.ohne?.includes(b.id)).sort((x, y) => platz(x) - platz(y)), rand: { ...g.rand, oben: 0 }, satzspiegel: g.rand,
      layout: { ...l, inhaltOben: l.inhaltOben ?? g.rand.oben, folgeOben: folgeOben(l, g.rand) } };
  }
  const v = a.vorlagen?.find((x) => x.id === e['seite.vorlage']);
  const r = { oben: RAND.oben, links: RAND.seite, rechts: RAND.seite, unten: RAND.unten, ...(v ? v.rand : a.rand) };
  return v ? { bloecke: v.bloecke, fuss: v.fuss ?? a.fuss, kopf: v.kopf ?? a.kopf, stil: v.stil, rand: r } : { bloecke: a.bloecke, fuss: a.fuss, kopf: a.kopf, stil: a.stil, rand: r };
}
/** Platz der Karte eines Kartenblocks in mm: Papier minus Ränder und Fuß, rechte Spalte (Angaben oder Legende), Legende unten */
export function kartenFlaeche(a: Ausdruck, e: Einstellungen, d: Druckdaten | undefined, blockId: string): { breite: number; hoehe: number } {
  const p = papier(a, e, d), r = vorlageVon(a, e, d?.layout).rand, lw = legendeWo(e, blockId);
  return kartenMass({ breite: p.breite - r.links - r.rechts, hoehe: p.hoehe - r.oben - r.unten - 6 }, angabenAn(e, blockId) || lw === 'rechts', lw === 'unten');
}
/** Alle Blöcke aller Vorlagen – zum Nachschlagen eines Blocks über seine Kennung (die ist über alle Vorlagen eindeutig). */
export const alleBloecke = (a: Ausdruck): Druckblock[] => [...a.bloecke, ...(a.vorlagen ?? []).flatMap((v) => v.bloecke)];
/** Gehört ein Eintrag zu einem Block mit Einträgen? (Liste: alle Werte des Filters; Kasten: eine seiner Quellen) */
export function passt(b: Druckblock, w: Werte): boolean {
  const gleich = (f: Werte) => Object.entries(f).every(([n, x]) => w[n] === x);
  return b.art === 'liste' ? gleich(b.filter ?? {}) : b.art === 'kasten' ? b.quellen.some((q) => gleich(q.wenn)) : true;
}

/** Querformat? Die Einstellung des Büros geht vor, sonst gilt, was der Ausdruck ab Werk hat. */
/** Papier wie im bisherigen Bauportal: A4 oder A3, hoch oder quer – ab Werk je Ausdruck, das Büro stellt es unter „Seite“ um. */
export type Format = 'hoch' | 'quer' | 'a3' | 'a3quer';
export const FORMATE: { wert: Format; titel: string; breite: number; hoehe: number }[] = [
  { wert: 'hoch', titel: 'A4 hoch', breite: 210, hoehe: 297 }, { wert: 'quer', titel: 'A4 quer', breite: 297, hoehe: 210 },
  { wert: 'a3', titel: 'A3 hoch', breite: 297, hoehe: 420 }, { wert: 'a3quer', titel: 'A3 quer', breite: 420, hoehe: 297 }];
export const papier = (a: Ausdruck, e: Einstellungen, d?: Druckdaten) =>
  FORMATE.find((f) => f.wert === e['seite.format']) ?? FORMATE.find((f) => f.wert === d?.papier) ?? FORMATE.find((f) => f.wert === a.format) ?? FORMATE[0]!;
/** Papier nach dem Inhalt: der erste berechnete Block, dessen Druckquelle eins vorschlägt (und bei dem es nicht abgeschaltet ist). */
export function papierNachInhalt(a: Ausdruck, e: Einstellungen, d: Druckdaten, quellen: Record<string, Druckquelle>): Format | undefined {
  for (const b of vorlageVon(a, e, d.layout).bloecke) {
    const q = b.art === 'berechnet' ? quellen[b.quelle]?.papier : undefined;
    if (q && e[`${b.id}.papier.aus`] !== 'ja') { const f = q.wenn(d.berechnet?.(b.id, wahlVon(e, b.id)) ?? []); if (f) return f; }
  }
  return undefined;
}
/** Die Spalten eines Verzeichnisses: wie eingestellt (Stelle „<block>.spalten“, Feldnamen mit Komma) oder ab Werk. */
/** Feld einer Verzeichnis-Spalte: ein eigenes Feld („telefon“) oder ein Feld des verwiesenen Eintrags („bieter.telefon“). */
export function spaltenFeld(m: ObjektModell, name: string, modell: (o: string) => ObjektModell | undefined): Feld | undefined {
  const [a, b] = name.split('.');
  if (b === undefined) return m.felder.find((f) => f.name === a);
  const v = m.felder.find((f) => f.name === a && f.art === 'verweis'), z = v?.ziel ? modell(v.ziel)?.felder.find((f) => f.name === b && !f.verborgen) : undefined;
  return z ? { ...z, name } : undefined;
}
/** Die verwiesenen Felder, die als Spalten wählbar sind (je Verweis die sichtbaren, kurzen Felder des Ziels). */
export const verweisSpalten = (m: ObjektModell, modell: (o: string) => ObjektModell | undefined): { verweis: Feld; felder: Feld[] }[] =>
  m.felder.filter((f) => f.art === 'verweis' && !f.verborgen && f.ziel && f.ziel !== 'projekt' && modell(f.ziel))
    .map((f) => ({ verweis: f, felder: modell(f.ziel!)!.felder.filter((z) => !z.verborgen && z.art !== 'langtext' && z.art !== 'verweis' && z.name !== modell(f.ziel!)!.anzeigeFeld) }));

export function verzeichnisSpalten(b: { id: string; spalten: string[] }, m: ObjektModell, e: Einstellungen, modell: (o: string) => ObjektModell | undefined): string[] {
  const eigen = (e[`${b.id}.spalten`] ?? '').split(',').filter((n) => n && spaltenFeld(m, n, modell));
  return eigen.length ? eigen : b.spalten;
}

/** Reihenfolge der Einträge einer Liste: wie eingetragen (Feld „reihe“, wenn das Objekt eins hat) – im Browser und auf dem Server gleich. */
export const listenfolge = (a: { id: string; werte: Werte }, b: { id: string; werte: Werte }): number =>
  (Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Die Einstellungen eines Ausdrucks: Stelle -> Wert. Stellen: „seite.schrift“, „titel.text“, „<block>.aus“, „<block>.<feld>.titel“ … */
export type Einstellungen = Record<string, string>;
export interface Druckdaten {
  werte: Werte;                                    // das Objekt
  buero: Werte;
  logo?: string;                                   // Büro-Logo für den Briefkopf (im Browser eine Adresse, im PDF das Bild selbst)
  projekt: string;                                 // Name des Projekts, '' wenn es keins gibt
  verweis: (ziel: string, id: string) => string;   // Anzeigename eines verwiesenen Objekts
  zielwerte?: (ziel: string, id: string) => Werte | undefined;   // Werte eines verwiesenen Objekts (Spalten „verweis.feld“ im Verzeichnis)
  kinder: (blockId: string) => { id: string; werte: Werte }[];   // die Einträge eines Listen- oder Bilder-Blocks, in der Reihenfolge des Ausdrucks
  bild: (id: string, objekt?: string) => string;   // Adresse des Vorschaubilds eines Fotos (oder Eintrags des Objekts; „bild“: Unterschrift aus server/bild.ts) – im Browser ein Verweis, im PDF das Bild selbst
  modell: (objekt: string) => ObjektModell;        // Modell der Einträge
  extra?: Record<string, string>;                  // weitere Platzhalter (Verzeichnis: anzahl, filter, datum)
  projektwerte?: Werte;                            // das Projekt des Objekts (Platzhalter {projekt.feld})
  berechnet?: (blockId: string, wahl?: Wahl) => DruckTabelle[];  // die Tabellen eines berechneten Blocks
  anlage?: (blockId: string) => string | undefined; // Name des Dokuments, das als Anlage angehängt wird (ohne: keine Anlage)
  papier?: Format;                                 // Papier nach dem Inhalt (Druckquelle), wenn das Büro keins fest eingestellt hat
  layout?: Layout;                                 // das Layout des Büros, wenn „seite.vorlage“ eines wählt
  variablen?: Record<string, string>;              // eigene Variablen des Büros: {eigen.name} → ihr Text (mit Platzhaltern)
  karte?: (blockId: string, mm: { breite: number; hoehe: number }) => KartenDruck | undefined;   // Kartenblock: Bilder, Angaben, Legende für diesen Platz
}
/** Kapitel aus den Absätzen (wie bisher die Vorbemerkungen): kurze erste Zeile ohne Punkt am Ende wird Überschrift. */
function kapitelHtml(text: string): string {
  return text.split(/\n\s*\n/).filter((x) => x.trim()).map((ab) => { const z = ab.trim().split('\n');
    return z.length > 1 && z[0]!.length < 80 && !/[.,]$/.test(z[0]!.trim()) ? `<h3>${sicher(z[0]!.trim())}</h3><p>${sicher(z.slice(1).join('\n'))}</p>` : `<p>${sicher(ab.trim())}</p>`; }).join('');
}
export const SCHRIFT: Record<string, { titel: string; pt: number }> = { klein: { titel: 'klein', pt: 9 }, normal: { titel: 'normal', pt: 10.5 }, gross: { titel: 'groß', pt: 12 } };
/** Seitenränder in mm – in der Vorschau der Rand des Blatts, im PDF der Rand der Seite. */
export const RAND = { oben: 18, seite: 18, unten: 20 };

/** Name eines Objekts, wie er überall dasteht (Karte, Suche, Verweise, Rückgängig): das Anzeigefeld, sonst der Ersatzname. */
export function benennen(m: ObjektModell, w: Werte, verweis: (ziel: string, id: string) => string): string {
  const feld = (n: string) => m.felder.find((f) => f.name === n)!;
  // Einstellungen, die es einmal gibt und deren Anzeigefeld kein Text ist (z. B. ein Schalter): sie heißen wie das Objekt
  if (m.einzeln && feld(m.anzeigeFeld).art !== 'text') return m.titel;
  // ein verborgenes Namensfeld (z. B. die frühere Kurzbeschreibung des Tagesberichts) steht nirgends – dann die Ersatzbenennung
  const haupt = feld(m.anzeigeFeld).verborgen ? '' : feldtext(feld(m.anzeigeFeld), w[m.anzeigeFeld], verweis);
  if (haupt || !m.ersatzName) return haupt;
  return m.ersatzName.map((n) => { const f = feld(n), t = feldtext(f, w[n], verweis); return t && f.art !== 'datum' ? `${f.titel} ${t}` : t; }).filter(Boolean).join(' · ');
}

/** Wert so, wie er für Menschen dasteht – in Tabellen, Karten und Ausdrucken gleich. */
export function feldtext(f: Feld, w: Wert | undefined, verweis: (ziel: string, id: string) => string): string {
  if (w === null || w === undefined) return '';
  if (f.art === 'auswahl') return f.optionen?.find((o) => o.wert === w)?.titel ?? String(w);
  if (f.art === 'mehrfach' && f.ziel) return String(w).split(',').filter(Boolean)   // mit Teams: „Team Hochbau, ohne Pagano“
    .map((id) => (id.startsWith('t:') ? verweis('projektteam', id.slice(2)) : id.startsWith('-') ? (verweis(f.ziel!, id.slice(1)) ? `ohne ${verweis(f.ziel!, id.slice(1))}` : '') : verweis(f.ziel!, id))).filter(Boolean).join(', ');
  if (f.art === 'mehrfach') return f.optionen!.filter((o) => String(w).split(',').includes(o.wert)).map((o) => o.titel).join(', ');
  if (f.art === 'ja_nein') return w ? 'Ja' : '';
  if (f.art === 'datum') { const t = String(w); return t ? datumText(t) : ''; }
  if (f.minute) return minuteText(w);
  if (f.art === 'zeitpunkt') { const d = new Date(String(w)); return String(w) && !Number.isNaN(d.getTime()) ? d.toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' ·') : ''; }
  if (f.art === 'verweis') return verweis(f.ziel!, String(w));
  if (typeof w === 'number') return f.geld ? w.toLocaleString('de', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : w.toLocaleString('de', { maximumFractionDigits: 3, useGrouping: f.name !== 'nummer' });
  return String(w);
}
/** Womit eine Spalte sortiert wird: Zahlen, Daten und Uhrzeiten nach ihrem Wert – „28.12.2026“ stünde als Text hinter „01.01.2027“,
 *  „1.200“ vor „99“ –, alles andere so, wie es angezeigt wird. Leeres steht vorn. */
export const sortierwert = (f: Feld, w: Wert | undefined, verweis: (ziel: string, id: string) => string): string | number =>
  (typeof w === 'number' ? w : f.art === 'datum' || f.art === 'zeitpunkt' || f.minute ? String(w ?? '') : feldtext(f, w, verweis));
export const nachSortierwert = (a: string | number, b: string | number): number =>
  (typeof a === 'number' ? (typeof b === 'number' ? a - b : 1) : typeof b === 'number' ? -1 : vergleich.compare(a, b));


const WOCHENTAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
/**
 * Ersetzt {feld} durch den Wert des Objekts, {buero} und {projekt} durch Büro- und Projektnamen, {buero.feld} und {projekt.feld}
 * durch Felder des Büros bzw. Projekts, {datum:wochentag} durch den Wochentag. {a|b}: der erste Platzhalter mit Wert.
 * [ … ] fällt weg, wenn ein Platzhalter darin leer ist (z. B. „[ (bis {frist})]“), ebenso eine Klammer, in der nichts steht. werte: ab Werk die des gedruckten Objekts.
 */
/** marke: jeden eingesetzten Wert aus den Daten kennzeichnen (Vorschau – „direkt im Ausdruck bearbeiten“ wie bisher), siehe wertMarken. */
/** zeilen: Zeilenumbrüche bleiben (Absätze eines Briefs, Kapitel) – sonst wird alles eine Zeile (Titel, Dateiname, Zellen). */
export function einsetzen(vorlage: string, m: ObjektModell, d: Druckdaten, werte: Werte = d.werte, marke = false, zeilen = false): string {
  const eins = (k: string): string => {
    const [name, form] = k.split(':') as [string, string | undefined];
    if (name === 'buero') return String(d.buero.name ?? '');
    if (name === 'projekt') return d.projekt;
    if (d.extra && name in d.extra) return d.extra[name]!;
    if (name === 'heute') return new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });   // Datum des Ausdrucks (z. B. im Briefkopf)
    const [ebene, feldname] = name.includes('.') ? name.split('.') as [string, string] : ['', name];
    if (ebene === 'buero') return String(d.buero[feldname] ?? '');
    // {block.<id>}: der Text eines berechneten Blocks (z. B. die Anschrift im Fenster des Briefs, Stellschraube anschrift)
    if (ebene === 'block') return (d.berechnet?.(feldname) ?? []).flatMap((t) => t.zeilen.map((z) => z.zellen.join(' ').trim())).filter(Boolean).join('\n');
    // Angabe des verwiesenen Eintrags, z. B. {firma.strasse} – Feld des Ziels mit dessen Anzeige
    const ref = ebene && ebene !== 'projekt' && ebene !== 'eigen' ? m.felder.find((x) => x.name === ebene && x.art === 'verweis' && x.ziel) : undefined;
    if (ref) { const id = werte[ref.name], zm = d.modell(ref.ziel!), zf = zm?.felder.find((x) => x.name === feldname), zw = id ? d.zielwerte?.(ref.ziel!, String(id)) : undefined;
      return zf && zw && zw[feldname] != null && zw[feldname] !== '' ? feldtext(zf, zw[feldname], d.verweis) : ''; }
    if (ebene === 'eigen') return einsetzen(d.variablen?.[feldname] ?? '', m, { ...d, variablen: {} }, werte, false, zeilen);   // eine Ebene tief – keine Schleifen
    // {projekt.nummer}: ohne den Schalter „Projektnummer verwenden“ leer – die Köpfe „{projekt.nummer} {projekt.name}“ zeigen dann nur den Namen
    const mm = ebene === 'projekt' ? d.modell('projekt') : m, ww = ebene === 'projekt' ? (mitProjektnummer() ? d.projektwerte ?? {} : { ...d.projektwerte, nummer: null }) : werte;
    const f = mm?.felder.find((x) => x.name === feldname);
    if (!f) return '';
    if (form === 'wochentag') { const t = String(ww[feldname] ?? ''); return /^\d{4}-\d{2}-\d{2}/.test(t) ? WOCHENTAGE[new Date(`${t.slice(0, 10)}T12:00:00Z`).getUTCDay()]! : ''; }
    const v = ww[feldname];
    const t = v == null || v === '' ? '' : feldtext(f, v, d.verweis);   // leer bleibt leer (nicht der Titel der leeren Auswahl, z. B. „keine Angabe“)
    // {feld:klammerzu}: „)“, wenn das Feld einen Wert hat – schließt eine Klammer, die „[{feld} (]“ geöffnet hat (z. B. „laut Bauzeitenplan (…)“)
    if (form === 'klammerzu') return t ? ')' : '';
    return t;
  };
  const wert = (k: string) => k.split('|').map(eins).find((x) => x !== '') ?? '';
  // gekennzeichnet wird, was aus einem Feld kommt (Objekt, Projekt, Büro, verwiesener Eintrag) – der erste Platzhalter mit Wert
  const markiert = (k: string) => { const n = k.split('|').find((x) => eins(x) !== ''); const name = n?.split(':')[0] ?? '';
    const v = n ? eins(n) : ''; return v && name && name !== 'buero' && name !== 'projekt' && name !== 'heute' && !name.startsWith('eigen.') && !(d.extra && name in d.extra) ? `${MARKE[0]}${name}${MARKE[1]}${v}${MARKE[2]}` : v; };
  const fertig = vorlage.replace(/\[([^\[\]]*\{[^\[\]]*)\]/g, (_g, innen: string) => ([...innen.matchAll(/\{([a-z0-9_.:|]+)\}/g)].every((x) => wert(x[1]!) !== '') ? innen : ''))
    .replace(/\{([a-z0-9_.:|]+)\}/g, (_g, k: string) => (marke ? markiert(k) : wert(k))).replace(/ ?\(\)/g, '');
  return (zeilen ? fertig.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n') : fertig.replace(/\s+/g, ' ')).trim();
}

/** Zeichen, die einen eingesetzten Wert umschließen (Name, Wert) – nach dem Maskieren zu <span class="wert" data-wert="…"> (wertMarken). */
const MARKE = ['\u0001', '\u0002', '\u0003'] as const;
/** Gekennzeichnete Werte im fertigen HTML zu anklickbaren Stellen machen (data-wert: Feld, projekt.feld, buero.feld oder verweis.feld). */
export const wertMarken = (html: string): string => html.replace(/\u0001([a-z0-9_.]+)\u0002([^\u0001-\u0003]*)\u0003/g, '<span class="wert" data-wert="$1">$2</span>');

/** Platzhalter, die ein Text dieses Ausdrucks verwenden kann – für die Erklärung im Einstellfeld. */
export const platzhalter = (m: ObjektModell): string[] => ['buero', 'projekt', ...m.felder.filter((f) => f.art !== 'verweis' && f.art !== 'langtext' && !f.verborgen).map((f) => f.name)];

export const CSS = (schrift: number) => `${KARTE_CSS}
  .seite { font: ${schrift}pt/1.4 Arial, "Liberation Sans", Helvetica, sans-serif; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .seite * { box-sizing: border-box; }
  .seite { position: relative; }
  .lf { position: absolute; overflow: hidden; line-height: 1.25; }
  .lf-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .lf-linie { border-top: .3mm solid #111; height: 0 !important; }
  @media print { .lf.alle { position: fixed; } }
  table.folgeseiten { width: 100%; border-collapse: collapse; } table.folgeseiten > * > tr > td { padding: 0; border: 0; }
  [data-skizze] { position: relative; }
  .briefkopf { display: flex; justify-content: space-between; align-items: center; gap: 12mm; padding-bottom: 2mm; border-bottom: .4mm solid #111; margin-bottom: 4mm; }   /* Kopf enger (18.12.2026) */
  .briefkopf .logo { max-height: 16mm; max-width: 45mm; object-fit: contain; margin-right: -6mm; }
  .briefkopf .buero { flex: 1; }
  .briefkopf b { display: block; font-size: 1.15em; }
  .briefkopf .rechts { text-align: right; }
  .briefkopf small, .unter { color: #444; font-size: .9em; }
  h1 { font-size: 1.45em; line-height: 1.2; margin: 0 0 .5mm; }
  .titelblock { margin-bottom: 3mm; }
  .felder { display: grid; grid-template-columns: 1fr 1fr; gap: 2mm 10mm; margin-bottom: 6mm; break-inside: avoid; }
  .felder div { display: flex; gap: 3mm; border-bottom: .2mm solid #ccc; padding-bottom: 1mm; }
  .felder dt { flex: 0 0 38%; color: #444; }
  .felder dd { margin: 0; flex: 1; font-weight: 600; }
  .felder > h2 { grid-column: 1 / -1; font-size: 1.05em; margin: 2mm 0 0; break-after: avoid; }
  .felder.einspaltig { grid-template-columns: 1fr; break-inside: auto; } .felder.einspaltig > div { break-inside: avoid; } .felder.einspaltig dt { flex-basis: 30%; }
  .textblock { margin-bottom: 5mm; }
  .absatz { margin-bottom: 5mm; } .absatz p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .unterschriften { display: flex; gap: 14mm; margin-top: 16mm; margin-bottom: 5mm; break-inside: avoid; }
  .unterschriften > div { flex: 1; }
  /* Unterschrift etwa doppelt so groß (Wunsch 11./12.12.2026, so groß wie unterschrieben), Name und Datum dicht darunter links */
  .unterschriften .linie { display: flex; align-items: flex-end; border-bottom: .3mm solid #111; min-height: 28mm; }
  .unterschriften .linie img { max-height: 26mm; max-width: 100%; } .unterschriften .linie em { color: #666; font-size: .9em; padding-bottom: 1mm; }
  .unterschriften small { display: block; margin-top: .6mm; line-height: 1.15; color: #444; }
  .textblock h2 { font-size: 1.05em; margin: 0 0 1mm; break-after: avoid; }
  .textblock p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .textblock.linien .linie, .felder dd .linie { display: block; height: 7mm; border-bottom: .2mm solid #555; }
  .liste { margin-bottom: 5mm; }
  .liste h2 { font-size: 1.05em; margin: 0 0 1mm; break-after: avoid; }
  .liste table { width: 100%; border-collapse: collapse; }
  .liste th { text-align: left; font-weight: 400; color: #444; font-size: .9em; border-bottom: .3mm solid #111; padding: .8mm 2mm .8mm 0; }
  .liste td { vertical-align: top; border-bottom: .2mm solid #ccc; padding: 1.2mm 2mm 1.2mm 0; white-space: pre-wrap; overflow-wrap: break-word; }   /* nicht „anywhere“: das ließe die Spalten bis auf ein Zeichen schrumpfen (PLZ „4532 / 9“) */
  .liste tr { break-inside: avoid; }
  .liste .schmal { width: 1%; white-space: nowrap; }
  .bilder h2 { font-size: 1.05em; margin: 0 0 2mm; break-after: avoid; }
  .bildraster { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; align-items: start; }
  .bilder.eins .bildraster { grid-template-columns: 1fr; }
  .bildraster figure { margin: 0; break-inside: avoid; }
  .bildraster img { display: block; width: 100%; height: auto; max-height: 110mm; object-fit: contain; object-position: left top; }
  .bilder.eins .bildraster img { max-height: 200mm; }
  .bildraster figcaption { font-size: .9em; color: #333; padding-top: 1mm; min-height: 1em; }
  .fuss { color: #444; font-size: .85em; white-space: pre-line; }
  .bilder.drei .bildraster { grid-template-columns: 1fr 1fr 1fr; gap: 4mm; }
  .bilder.drei .bildraster img { max-height: 52mm; }
  .bilder.neueseite { break-before: page; }
  .bilder .bildunter { margin: -1mm 0 3mm; padding-bottom: 2mm; border-bottom: .3mm solid #4a5056; }
  .formkopf { display: flex; justify-content: space-between; align-items: center; border-bottom: .6mm solid #1f2326; padding-bottom: 2mm; margin-bottom: 5mm; }
  .formkopf .formtitel { font-size: 2em; font-weight: 700; letter-spacing: .02em; }
  .formkopf .logo { max-height: 20mm; max-width: 55mm; object-fit: contain; }
  .raster { border: .3mm solid #4a5056; border-radius: 1mm; margin-bottom: 4mm; break-inside: avoid; overflow: hidden; }
  .rasterzeile { display: flex; }
  .rasterzeile + .rasterzeile { border-top: .2mm solid #4a5056; }
  .raster .zelle { padding: 1.2mm 2.5mm; min-width: 0; box-sizing: border-box; }
  .raster .zelle + .zelle { border-left: .2mm solid #4a5056; }
  .raster .zelle.grau { background: #eef0f2; }
  .raster small { display: block; color: #6b7177; font-size: .7em; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; }
  .raster .zelle > span { display: block; overflow-wrap: anywhere; }
  .raster .gross > span { font-size: 1.45em; font-weight: 700; line-height: 1.2; }
  .raster em { display: block; font-style: normal; color: #444; font-size: .8em; }
  .raster .zelle.mitte { text-align: center; }
  .formular .raster { margin-bottom: 7mm; } .formular .raster .zelle { display: flex; flex-direction: column; justify-content: center; }
  .formular .raster .gross { min-height: 19mm; padding-left: 3mm; } .formular .rasterzeile.links .zelle { min-height: 9.5mm; flex-direction: row; justify-content: flex-start; align-items: center; }
  .formular .rasterzeile.kopfzeile .zelle { min-height: 8mm; } .formular .rasterzeile:not(.kopfzeile):not(.links) .zelle:not(.gross) { min-height: 11.5mm; font-size: 1.05em; }
  .rasterzeile.links .zelle { display: flex; align-items: baseline; gap: 3mm; background: #f6f7f8; }
  .rasterzeile.links small { display: inline; flex: none; }
  .rasterzeile.kopfzeile { background: #eef0f2; color: #6b7177; font-weight: 700; font-size: .8em; text-align: center; }
  .rasterzeile.kopfzeile .zelle { padding: 1.6mm 2mm; }
  .haken.gross { display: grid; grid-template-columns: 21.8fr 15.2fr 28.8fr 34.2fr; gap: 0; margin: 0 0 6mm; }
  .haken.gross > span { display: block; padding-left: 5mm; }
  .haken.gross small { display: block; color: #6b7177; font-weight: 700; font-size: .72em; margin-bottom: 1.5mm; }
  .haken.gross .kaestchen { display: grid; place-items: center; width: 6.5mm; height: 6.5mm; border-radius: 1.5mm; border-width: .35mm; font-size: 1.9em; font-weight: 400; line-height: 1; font-style: normal; }
  .haken.gross .kaestchen.an { background: none; box-shadow: none; color: #1f2326; }
  .haken { display: flex; flex-wrap: wrap; gap: 2mm 7mm; margin: 0 0 5mm; break-inside: avoid; }
  .haken b { margin-right: 2mm; }
  .haken > span { display: flex; align-items: center; gap: 1.8mm; }
  .kaestchen { display: inline-block; width: 3.6mm; height: 3.6mm; border: .3mm solid #4a5056; border-radius: .5mm; }
  .kaestchen.an { background: #1f2326; box-shadow: inset 0 0 0 .6mm #fff; }
  .kasten { border: .3mm solid #4a5056; border-radius: 1mm; margin-bottom: 3mm; break-inside: avoid; overflow: hidden; }
  .kasten h2 { margin: 0; padding: 1.6mm 2.5mm; background: #eef0f2; border-bottom: .2mm solid #4a5056; color: #6b7177; font-size: .75em; }
  .kasteninhalt { padding: 1mm 2.5mm 0; }
  .kasteninhalt p { margin: 0 0 1mm; white-space: pre-wrap; overflow-wrap: anywhere; }
  .kasteninhalt p.frei { height: 7mm; margin: 0; }
  .kasteninhalt s { color: #777; }
  .formular .liste table { border: .3mm solid #4a5056; border-collapse: separate; border-spacing: 0; border-radius: 1mm; overflow: hidden; }
  .formular .liste th { background: #eef0f2; color: #6b7177; font-weight: 700; font-size: .75em; border: 0; border-bottom: .2mm solid #4a5056; padding: 2mm 2.5mm; }
  .formular .liste td { border: 0; padding: 1.2mm 2.5mm; }
  .formular .liste :is(th, td) + :is(th, td) { border-left: .2mm solid #4a5056; }   /* nur Spaltenlinien, keine Striche zwischen den Zeilen */
  .formular .liste tbody tr:nth-child(even) td { background: #f6f7f8; }   /* feine Streifen statt Linien */
  .formular .liste .schmal { text-align: center; }
  .liste tr.frei td { height: 7mm; }
  .mit-briefbogen .briefkopf, .mit-briefbogen .formkopf > .logo, .mit-briefbogen .formkopf > b { display: none; }   /* der Briefbogen bringt Kopf und Logo mit */
  /* wie bisher im LV-Ausdruck (ava_lvdruck.py): Kapitel mit Linie, Angaben mit kleiner Beschriftung in Großbuchstaben, Hinweis mit Strich links */
  .kapitel h2 { font-size: 1.35em; font-weight: 400; margin: 4mm 0 2.5mm; padding-bottom: 1mm; border-bottom: .2mm solid #bbb; break-after: avoid; }
  .angaben { margin-bottom: 2mm; } .angaben > div { display: flex; gap: 3mm; padding: .8mm 0; break-inside: avoid; }
  .angaben dt { flex: 0 0 40mm; font-size: .78em; font-weight: 700; text-transform: uppercase; color: #333; padding-top: .3mm; }
  .angaben dd { margin: 0; flex: 1; white-space: pre-wrap; }
  .angaben .paar > span { flex: 1; display: flex; gap: 3mm; } .angaben .paar dt { flex: 0 0 27mm; }
  .absatz.mit-naechstem, .absatz:has(+ .unterschriften) { break-after: avoid; }   /* die Linien zum Unterschreiben stehen nie ohne den Satz davor auf einem Blatt */
  .absatz.strich p { border-left: .7mm solid #bbb; padding: .5mm 0 .5mm 3mm; margin: 4mm 0; }
  .umbruch { break-after: page; height: 0; }
  .summenkasten { border: .25mm solid #111; padding: 1.5mm 3mm 2mm; margin: 6mm 0; break-inside: avoid; }
  .summenkasten h2 { font-size: 1.35em; font-weight: 400; margin: 0 0 1.5mm; padding-bottom: 1mm; border-bottom: .2mm solid #bbb; }
  .summenkasten > div:not(.unten) { display: flex; justify-content: space-between; padding: .6mm 0; } .summenkasten > div > span:first-child { flex: 0 0 55%; }
  .summenkasten .fett { font-weight: 700; } .summenkasten .punkte { flex: 1; font-weight: 700; }
  .summenkasten .unten { display: flex; gap: 6mm; margin-top: 12mm; } .summenkasten .unten small { flex: 1; border-top: .2mm solid #777; padding-top: .8mm; color: #666; font-size: .75em; }
  .schreiblinien { break-inside: avoid; margin-top: 6mm; } .schreiblinien h2 { font-size: 1.35em; font-weight: 400; margin: 0 0 2mm; padding-bottom: 1mm; border-bottom: .2mm solid #bbb; }
  .schreiblinien > div { margin-top: 9mm; } .schreiblinien .linie { display: block; border-bottom: .2mm solid #777; } .schreiblinien small { color: #666; font-size: .75em; }
  .textblock.kapitel h3, .lv .zusammen-titel { color: #c4511f; font-size: 1.1em; margin: 4mm 0 1.5mm; break-after: avoid; }
  .textblock.kapitel p { margin: 0 0 2mm; white-space: pre-wrap; }
  .lv h2 { font-size: 1.05em; margin: 0 0 1mm; break-after: avoid; }
  .lv table { width: 100%; border-collapse: collapse; }
  .lv th { text-align: left; font-weight: 400; color: #444; font-size: .9em; border-bottom: .3mm solid #111; padding: .8mm 2mm .8mm 0; }
  .lv td { vertical-align: top; padding: 1.4mm 2mm 1.4mm 0; border-bottom: .2mm solid #ddd; }
  .lv tr { break-inside: avoid; } .lv tr.lv-lang { break-inside: auto; }
  .lv tr.seite-vor { break-before: page; }
  .lv tr.lv-uebertrag td { font-style: italic; color: #333; border-bottom: 0; border-top: .2mm solid #999; }
  .lv tr.lv-uebertrag.oben { break-before: page; } .lv tr.lv-uebertrag.oben td { border-top: 0; border-bottom: .2mm solid #999; }
  .lv .lv-bilder { display: flex; flex-wrap: wrap; gap: 3mm; margin-top: 2mm; } .lv .lv-bilder img { max-width: 80mm; max-height: 60mm; object-fit: contain; } .lv .lv-bilder img.lv-skizze { max-width: 45mm; max-height: 45mm; }
  .lv .oz { width: 1%; white-space: nowrap; }
  .lv .zahl { width: 1%; white-space: nowrap; text-align: right; }
  .lv .betrag { width: 24mm; white-space: nowrap; text-align: right; }
  .lv .leer { color: #555; letter-spacing: .3mm; }
  .lv .lv-titel td { font-weight: 700; padding-top: 2mm; padding-bottom: 2mm; background: #efede8; border-bottom: 0; break-after: avoid; }
  .lv .lv-summe td { font-weight: 600; border-bottom: .3mm solid #111; }
  .lv .kurz { font-weight: 600; }
  .lv .kurz, .lv .lv-titel td, .lv .lv-summe td, .lv .zusammen td { overflow-wrap: anywhere; }   /* lange Wörter brechen um, statt die Spalte zu sprengen (12.12.2026; Titel und Zusammenstellung 28.12.2026) */
  .lv .lang { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: .8mm; }
  .lv .merk { color: #444; font-size: .9em; }
  .lv .lv-bezug { display: inline-block; margin-top: .8mm; padding: .3mm 1.6mm; background: #e9e9e9; color: #444; font-size: .92em; }   /* wie in ORCA: grau hinterlegt am Rand */
  .lv .zusammen { margin-top: 6mm; break-inside: avoid; }
  .lv .zusammen td { border-bottom: .2mm solid #ccc; }
  .lv .zusammen .gesamt td { font-weight: 700; border-bottom: .4mm solid #111; }
  .berechnet h2 { font-size: 1.05em; margin: 0 0 1mm; break-after: avoid; } .berechnet h3 { font-size: 1em; margin: 2mm 0 1mm; break-after: avoid; }
  .berechnet table { width: 100%; border-collapse: collapse; margin-bottom: 4mm; }
  .berechnet th { text-align: left; font-weight: 600; border-bottom: .4mm solid #111; padding: .8mm 1.2mm; }
  .berechnet td { border-bottom: .2mm solid #ccc; padding: .8mm 1.2mm; vertical-align: top; }
  .berechnet .rechts { text-align: right; white-space: nowrap; }
  .berechnet table.fliess td { border: 0; padding: .7mm 0; }
  .berechnet tr.summe td { font-weight: 700; border-bottom: .4mm solid #111; }
  .berechnet tbody.zusammen-bleiben { break-inside: avoid; }
  .berechnet table.eng { table-layout: fixed; font-size: 7.5pt; } .berechnet table.eng th, .berechnet table.eng td { padding: .5mm .8mm; overflow-wrap: anywhere; }
  .berechnet table.eng .rechts { white-space: normal; } .berechnet tr.gruppen th { text-align: center; border-bottom: .2mm solid #999; font-size: .95em; }
  /* mit Gruppen (je Bieter:in EP | GP): Breite nach dem Inhalt – EP und GP eng beieinander, Abstand zwischen den Gruppen; die Tabelle ist nur so breit
     wie ihr Inhalt (höchstens die Seite), freier Platz bleibt am Ende statt zwischen Text und erster Bieter:in (18.12.2026) */
  .berechnet table.mit-gruppen { table-layout: auto; width: auto; max-width: 100%; } .berechnet table.mit-gruppen .in-gruppe { width: 1%; white-space: nowrap; }
  .berechnet table.mit-gruppen .gruppe-anfang { padding-left: 5mm; } .berechnet table.mit-gruppen td.zweizeilig { min-width: 28mm; }
  /* mehr als vier Gruppen (Preisspiegel bis 8 Bieter:innen auf A4 quer): etwas kleiner und enger, damit alles aufs Blatt passt */
  .berechnet table.mit-gruppen.viele { font-size: 6.5pt; } .berechnet table.mit-gruppen.viele .gruppe-anfang { padding-left: 2.5mm; }
  /* mehr als acht (bis 16 Bieter:innen auf A3 quer) */
  .berechnet table.mit-gruppen.sehr-viele { font-size: 5.6pt; } .berechnet table.mit-gruppen.sehr-viele .gruppe-anfang { padding-left: 1.5mm; }
  .berechnet table.mit-gruppen.sehr-viele th, .berechnet table.mit-gruppen.sehr-viele td { padding-left: .5mm; padding-right: .5mm; }
  .berechnet td.zweizeilig > span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .berechnet tr.lang td { white-space: pre-line; font-size: .9em; color: #333; padding-top: 0; }
  .berechnet tr.hinweis td { font-style: italic; color: #444; }
  .berechnet tr.titel td { font-weight: 700; padding-top: 2mm; } .berechnet tr.titel { break-after: avoid; }
`;

/** Der Inhalt der Seite – in der Vorschau genau wie im PDF. marken: Werte aus den Daten anklickbar kennzeichnen (Vorschau). */
export function druckInhalt(a: Ausdruck, m: ObjektModell, d: Druckdaten, e: Einstellungen, marken = false): string {
  // Werte aus den Daten (Vorschau): anklickbar – geändert wird dort, wo sie herkommen
  const ein = (t: string, zeilen = false) => einsetzen(t, m, d, d.werte, marken, zeilen);
  const wertHuelle = (name: string, innen: string, tag = 'span') => (marken ? `<${tag} class="wert" data-wert="${name}">${innen}</${tag}>` : innen);
  // ein leerer Wert lässt sich auch anklicken (wie bisher): der erste Platzhalter aus den Daten im Text
  const leerHuelle = (vorlage: string, leer: string) => { const k = marken ? [...vorlage.matchAll(/\{([a-z0-9_.:|]+)\}/g)].flatMap((x) => x[1]!.split('|')).map((x) => x.split(':')[0]!)
    .find((x) => x !== 'buero' && x !== 'projekt' && x !== 'heute' && !x.startsWith('eigen.') && !(d.extra && x in d.extra)) : undefined; return k ? wertHuelle(k, leer) : leer; };
  const aus = (stelle: string) => e[`${stelle}.aus`] === 'ja';
  const huelle = (stelle: string, klasse: string, innen: string, tag = 'div') =>
    aus(stelle) ? '' : `<${tag} class="${klasse}" data-stelle="${stelle}">${innen}</${tag}>`;
  const feld = (name: string) => m.felder.find((f) => f.name === name)!;
  const vorlage = vorlageVon(a, e, d.layout);
  const teile = vorlage.bloecke.map((b) => {
    if (b.nurMit && !d.kinder(b.nurMit).length) return '';
    if (b.art === 'formularkopf') {
      const rechts = d.logo ? `<img class="logo" src="${sicher(d.logo)}" alt="">` : `<b>${sicher(String(d.buero.name ?? ''))}</b>`;
      return huelle(b.id, 'formkopf', `<span class="formtitel" data-stelle="${b.id}.text">${sicher(ein(e[`${b.id}.text`] || b.text))}</span>${rechts}`);
    }
    if (b.art === 'raster') {
      // Spaltenbreite fest in Prozent der Zeile (Rand und Innenabstand eingerechnet): sonst teilte jede Zeile nur den Platz nach Abzug ihrer
      // eigenen Innenabstände auf – Kopf- und Wertezeile wurden verschieden breit und die senkrechten Linien standen versetzt
      const breite = (c: RasterZelle, z: RasterZeile) => `flex: 0 0 ${(((c.breite ?? 1) / z.zellen.reduce((n, x) => n + (x.breite ?? 1), 0)) * 100).toFixed(4)}%`;
      const zelle = (c: RasterZelle, mitTitel: boolean, z: RasterZeile, klasse = '') => {
        const unter = (c.unter ?? []).map((t) => ein(t)).filter(Boolean).join(' · ');
        return `<div class="zelle${klasse}${c.gross ? ' gross' : ''}${c.grau ? ' grau' : ''}${c.mitte ? ' mitte' : ''}" style="${breite(c, z)}">${mitTitel ? `<small>${sicher(c.titel)}</small>` : ''}<span>${sicher(ein(c.text)) || leerHuelle(c.text, '&nbsp;')}</span>${unter ? `<em>${sicher(unter)}</em>` : ''}</div>`;
      };
      return huelle(b.id, 'raster', b.zeilen.map((z) => z.kopf === 'zeile'
        ? `<div class="rasterzeile kopfzeile">${z.zellen.map((c) => `<div class="zelle" style="${breite(c, z)}">${sicher(c.titel)}</div>`).join('')}</div><div class="rasterzeile">${z.zellen.map((c) => zelle(c, false, z)).join('')}</div>`
        : `<div class="rasterzeile${z.kopf === 'links' ? ' links' : ''}">${z.zellen.map((c) => zelle(c, true, z)).join('')}</div>`).join(''));
    }
    if (b.art === 'haken') {
      if (b.gross) return huelle(b.id, 'haken gross', b.felder.map((n) => `<span><small>${sicher(feld(n).titel)}</small><i class="kaestchen${d.werte[n] ? ' an' : ''}">${d.werte[n] ? '✓' : ''}</i></span>`).join(''));
      return huelle(b.id, 'haken', `${b.titel ? `<b>${sicher(ein(e[`${b.id}.titel`] || b.titel))}</b>` : ''}${b.felder.map((n) => `<span><i class="kaestchen${d.werte[n] ? ' an' : ''}"></i>${sicher(feld(n).titel)}</span>`).join('')}`);
    }
    if (b.art === 'kasten') {
      const k = d.modell(b.objekt), zeilen = d.kinder(b.id);
      if (!zeilen.length && !b.immer && e[`${b.id}.leer`] !== 'ja') return '';
      const eintrag = (z: Werte, id: string) => {
        const q = b.quellen.find((x) => Object.entries(x.wenn).every(([n, w]) => z[n] === w))!;
        const vorne = q.vorne ? einsetzen(q.vorne, k, d, z) : '', text = sicher(einsetzen(q.text, k, d, z));
        const fertig = b.erledigt && z[b.erledigt];
        return `<p data-ziel="${k.name}:${id}">${vorne ? `<b>${sicher(vorne)}</b> ` : ''}${fertig ? `<s>${text}</s> (erledigt)` : text}</p>`;
      };
      return huelle(b.id, 'kasten', `<h2 data-stelle="${b.id}">${sicher(ein(e[`${b.id}.titel`] || b.titel))}</h2><div class="kasteninhalt">${zeilen.map((z) => eintrag(z.werte, z.id)).join('')}<p class="frei">&nbsp;</p></div>`);
    }
    if (b.art === 'briefkopf') {
      const anschrift = anschriftText(d.buero, ' · ');
      const draht = [d.buero.telefon, d.buero.email].filter(Boolean).join(' · ');
      return huelle(b.id, 'briefkopf', `${d.logo ? `<img class="logo" src="${sicher(d.logo)}" alt="">` : ''}<div class="buero"><b>${sicher(String(d.buero.name || 'Büro'))}</b><small>${sicher(anschrift)}${anschrift && draht ? '<br>' : ''}${sicher(draht)}</small></div>${d.projekt ? `<div class="rechts"><small>Projekt</small><b>${sicher(d.projekt)}</b></div>` : ''}`);
    }
    if (b.art === 'titel') {
      const unter = ein(e[`${b.id}.unter`] ?? b.unter ?? '');
      return huelle(b.id, 'titelblock', `<h1 data-stelle="${b.id}.text">${sicher(ein(e[`${b.id}.text`] || b.text))}</h1>${unter ? `<div class="unter" data-stelle="${b.id}.unter">${sicher(unter) || '&nbsp;'}</div>` : ''}`);
    }
    if (b.art === 'felder') {
      // Angaben ohne Wert stehen nicht im Ausdruck (in der Vorschau zum Einstellen bleiben sie sichtbar)
      const linie = (n: string) => !!b.linien?.includes(n);
      const mitWert = (n: string) => linie(n) || feld(n).art === 'ja_nein' || (d.werte[n] !== '' && d.werte[n] != null && feldtext(feld(n), d.werte[n], d.verweis) !== '');
      const kopf = b.titel ? `<h2>${sicher(e[`${b.id}.titel`] || b.titel)}</h2>` : '';
      if (kopf && !b.felder.some(mitWert)) return '';   // Überschrift ohne Angaben darunter steht nicht im Ausdruck
      return huelle(b.id, `felder${b.einspaltig ? ' einspaltig' : ''}`, kopf + b.felder.filter(mitWert).map((n) => huelle(`${b.id}.${n}`, 'zeile', `<dt>${sicher(e[`${b.id}.${n}.titel`] || feld(n).titel)}</dt><dd>${linie(n) ? '<span class="linie"></span>' : wertHuelle(n, sicher(feld(n).art === 'ja_nein' ? (d.werte[n] ? 'Ja' : 'Nein') : feldtext(feld(n), d.werte[n], d.verweis)) || '–')}</dd>`)).join(''), 'dl');
    }
    if (b.art === 'unterschriften') {
      return huelle(b.id, 'unterschriften', b.parteien.map((t) => {
        if (typeof t === 'string') return `<div><span class="linie"></span><small>Ort, Datum · ${sicher(ein(t))}</small></div>`;
        const bild = t.bild ? String(d.werte[t.bild] ?? '') : '', wer = t.name ? String(d.werte[t.name] ?? '') : '';
        const auf = bild ? `<img src="${sicher(d.bild(bild, 'bild'))}" alt="">` : t.fehlt && d.werte[t.fehlt] === true ? '<em>nicht anwesend</em>' : '';
        return `<div><span class="linie">${auf}</span><small>${sicher(t.text)}${wer ? `<br>${sicher(wer)}` : ''}</small></div>`;
      }).join(''));
    }
    if (b.art === 'liste' || b.art === 'verzeichnis') {
      const k = b.art === 'liste' ? d.modell(b.objekt) : m;
      const zeilen = d.kinder(b.id);
      if (!zeilen.length && e[`${b.id}.leer`] !== 'ja' && !(b.art === 'liste' && b.leerzeile)) return '';
      const ab = (f: Feld) => (b.art === 'liste' ? b.spaltenTitel?.[f.name] : undefined) ?? f.titel;
      const spalten = (b.art === 'verzeichnis' ? verzeichnisSpalten(b, k, e, d.modell) : b.spalten).map((n) => spaltenFeld(k, n, d.modell)!).filter((f) => f && (!aus(`${b.id}.${f.name}`)));
      // Wert einer Spalte: eigenes Feld oder Feld des verwiesenen Eintrags
      const wert = (z: Werte, f: Feld): Wert => { const [a, n] = f.name.split('.'); if (n === undefined) return z[f.name] ?? null;
        const v = k.felder.find((x) => x.name === a)!, id = z[a!]; return id ? d.zielwerte?.(v.ziel!, String(id))?.[n] ?? null : null; };
      // schmale Spalten: alles außer langen Texten und Verweisen
      const schmal = (f: Feld) => (f.art === 'langtext' || f.art === 'text' || f.art === 'verweis' ? '' : ' schmal');
      const kopf = spalten.map((f) => `<th class="${aus(`${b.id}.${f.name}`) ? 'aus' : ''}${schmal(f)}" data-stelle="${b.id}.${f.name}">${sicher(e[`${b.id}.${f.name}.titel`] || ab(f))}</th>`).join('');
      const rumpf = zeilen.map(({ id, werte: z }) => `<tr data-ziel="${k.name}:${id}">${spalten.map((f) => `<td class="${aus(`${b.id}.${f.name}`) ? 'aus' : ''}${schmal(f)}">${f.name.includes('.') ? sicher(feldtext(f, wert(z, f), d.verweis)) : sicher(f.art === 'ja_nein' ? (wert(z, f) ? '✓' : '') : feldtext(f, wert(z, f), d.verweis))}</td>`).join('')}</tr>`).join('');
      const frei = b.art === 'liste' && b.leerzeile && !zeilen.length ? `<tr class="frei">${spalten.map(() => '<td>&nbsp;</td>').join('')}</tr>` : '';
      const titel = e[`${b.id}.titel`] || b.titel;
      return huelle(b.id, `liste${zeilen.length ? '' : ' leer'}`, `${titel ? `<h2>${sicher(titel)}</h2>` : ''}<table><thead><tr>${kopf}</tr></thead><tbody>${rumpf || (frei ? '' : `<tr><td colspan="${spalten.length}">–</td></tr>`)}${frei}</tbody></table>`);
    }
    if (b.art === 'lv') return huelle(b.id, 'lv', lvTabelle(b, d.kinder(b.id), e, b.bilder ? bilderJe(d.kinder(`${b.id}.bilder`), b.bilder, d) : undefined));
    if (b.art === 'berechnet') {
      const T = d.berechnet?.(b.id, wahlVon(e, b.id)) ?? [];
      if (!T.length) return '';
      // Gruppen (z. B. je Bieter:in „EP | GP“, Wunsch 10.12.2026): die Spalten einer Gruppe so schmal wie ihr Inhalt und eng beieinander,
      // zwischen den Gruppen mehr Abstand, der Name mittig darüber – die Tabelle so breit wie ihr Inhalt, der Rest bleibt rechts frei
      const gk = new Map<DruckTabelle, string[]>(), mitGruppen = (t: DruckTabelle) => !!t.gruppen?.some((g) => g.titel);
      const gruppenKlasse = (t: DruckTabelle): string[] => { const da = gk.get(t); if (da) return da; const k: string[] = []; let i = 0;
        // Spalten außerhalb der Gruppen (OZ, Menge, EH) ebenso knapp – nur der Text (zweizeilig) nimmt den Rest
        if (mitGruppen(t)) for (const g of t.gruppen!) { for (let j = 0; j < g.spalten; j++) k[i + j] = g.titel ? `in-gruppe${j === 0 ? ' gruppe-anfang' : ''}` : t.spalten[i + j]?.zweizeilig ? '' : 'in-gruppe'; i += g.spalten; }
        gk.set(t, k); return k; };
      return huelle(b.id, `berechnet${T.length ? '' : ' leer'}`, `<h2>${sicher(e[`${b.id}.titel`] || b.titel)}</h2>${T.map((t) => `${t.titel ? `<h3>${sicher(t.titel)}</h3>` : ''}<table class="${[t.fliesstext ? 'fliess' : '', t.eng ? 'eng' : '', mitGruppen(t) ? 'mit-gruppen' : '', (t.gruppen?.filter((g) => g.titel).length ?? 0) > 8 ? 'viele sehr-viele' : (t.gruppen?.filter((g) => g.titel).length ?? 0) > 4 ? 'viele' : ''].filter(Boolean).join(' ')}">${t.spalten.some((x) => x.breite) && !mitGruppen(t) ? `<colgroup>${t.spalten.map((x) => `<col${x.breite ? ` style="width:${x.breite}%"` : ''}>`).join('')}</colgroup>` : ''}${t.spalten.some((x) => x.titel) ? `<thead>${t.gruppen ? `<tr class="gruppen">${t.gruppen.map((g) => `<th colspan="${g.spalten}"${g.titel ? ' class="gruppe-anfang"' : ''}>${sicher(g.titel)}</th>`).join('')}</tr>` : ''}<tr>${t.spalten.map((x, i) => `<th class="${[x.rechts ? 'rechts' : '', gruppenKlasse(t)[i] ?? ''].filter(Boolean).join(' ')}">${sicher(x.titel)}</th>`).join('')}</tr></thead>` : ''}<tbody>${
        teileZusammen(t).map((teil, k) => `${k ? '</tbody><tbody class="zusammen-bleiben">' : ''}${teil.map((z) => `<tr class="${z.art ?? ''}">${zellenVon(z).map((c, i, l) => `<td${spanne(z, i, l)} class="${[t.spalten[i]?.rechts ? 'rechts' : '', t.spalten[i]?.zweizeilig && z.art !== 'titel' ? 'zweizeilig' : '', gruppenKlasse(t)[i] ?? ''].filter(Boolean).join(' ')}">${t.spalten[i]?.zweizeilig && z.art !== 'lang' && z.art !== 'titel' ? `<span>${sicher(c)}</span>` : sicher(c)}${z.abweichung?.[i] != null ? `<br>${abweichungHtml(z.abweichung[i]!)}` : ''}</td>`).join('')}</tr>`).join('')}`).join('')}</tbody></table>`).join('') || '<p>–</p>'}`);
    }
    if (b.art === 'karte') {
      const mm = kartenFlaeche(a, e, d, b.id);
      return huelle(b.id, 'kartenblock', karteHtml(b.id, d.karte?.(b.id, mm), e, mm, (st, kl, innen) => huelle(st, kl, innen)));
    }
    if (b.art === 'anlage') {
      const n = d.anlage?.(b.id);
      if (!n) return '';
      return huelle(b.id, `anlage${n ? '' : ' leer'}`, `<p class="anlage">Anlage: ${sicher(e[`${b.id}.titel`] || b.titel)}${n ? ` – ${sicher(n)}` : ''}</p>`);
    }
    if (b.art === 'bilder') {
      const bilder = d.kinder(b.id);
      if (!bilder.length) return '';
      const spalten = e[`${b.id}.spalten`] || String(b.spalten ?? 2), unter = b.unter ? ein(b.unter) : '';
      return huelle(b.id, `bilder${bilder.length ? '' : ' leer'}${spalten === '1' ? ' eins' : spalten === '3' ? ' drei' : ''}${b.neueSeite ? ' neueseite' : ''}`, `<h2>${sicher(e[`${b.id}.titel`] || b.titel)}</h2>${unter ? `<div class="unter bildunter">${sicher(unter)}</div>` : ''}<div class="bildraster">${
        bilder.map((z, i) => `<figure data-ziel="${b.objekt}:${z.id}"><img src="${sicher(d.bild(z.id))}" alt=""><figcaption>${b.nummern ? `<b>Foto ${i + 1}</b> ` : ''}${sicher(String(z.werte[b.beschriftung] ?? ''))}</figcaption></figure>`).join('') || '–'}</div>`);
    }
    if (b.art === 'absatz') { const t = ein(e[`${b.id}.text`] || b.text, true); return t.trim() ? huelle(b.id, `absatz${b.strich ? ' strich' : ''}${b.kapitel ? ' textblock kapitel' : ''}${b.mitNaechstem ? ' mit-naechstem' : ''}`, b.kapitel ? kapitelHtml(t) : `<p>${sicher(t)}</p>`) : ''; }
    if (b.art === 'kapitel') return huelle(b.id, 'kapitel', `<h2>${sicher(ein(e[`${b.id}.text`] || b.text))}</h2>`);
    if (b.art === 'umbruch') return huelle(b.id, 'umbruch', '');
    if (b.art === 'angaben') {
      const t = (x: string) => ein(x).trim();
      return huelle(b.id, 'angaben', b.zeilen.map((z) => {
        if ('paar' in z) return `<div class="paar">${z.paar.map((p) => `<span><dt>${sicher(p.titel)}</dt><dd>${sicher(t(p.text)) || leerHuelle(p.text, '–')}</dd></span>`).join('')}</div>`;
        const w = t(z.text); return w || z.immer ? `<div><dt>${sicher(z.titel)}</dt><dd>${sicher(w) || leerHuelle(z.text, marken ? '&emsp;&emsp;' : '')}</dd></div>` : '';
      }).join(''));
    }
    if (b.art === 'summenkasten') return huelle(b.id, 'summenkasten', `<h2>${sicher(b.titel)}</h2>${b.zeilen.map((z) => `<div class="${z.fett ? 'fett' : ''}"><span>${sicher(z.text)}</span><span class="punkte">……………………… €</span></div>`).join('')}<div class="unten">${b.unten.map((u) => `<small>${sicher(u)}</small>`).join('')}</div>`);
    if (b.art === 'schreiblinien') return huelle(b.id, 'schreiblinien', `<h2>${sicher(e[`${b.id}.titel`] || b.titel)}</h2>${b.linien.map((l) => `<div><span class="linie"></span><small>${sicher(l)}</small></div>`).join('')}`);
    if (b.linien) return huelle(b.id, 'textblock linien', `<h2>${sicher(e[`${b.id}.titel`] || b.titel || feld(b.feld).titel)}</h2>${'<span class="linie"></span>'.repeat(b.linien)}`);
    const text = String(d.werte[b.feld] ?? '');
    if (!text && e[`${b.id}.leer`] !== 'ja') return '';   // leere Abschnitte fallen weg, wenn nicht anders eingestellt
    // Kapitel aus den Absätzen (wie bisher die Vorbemerkungen): kurze erste Zeile ohne Punkt am Ende wird Überschrift
    const absaetze = () => kapitelHtml(text);
    const ue = e[`${b.id}.titel`] || (b.titel ?? feld(b.feld).titel);   // titel '' am Block: ohne Überschrift (z. B. der Text unter einer Rechnung)
    return huelle(b.id, `textblock${text ? '' : ' leer'}${b.kapitel ? ' kapitel' : ''}`, `${ue ? `<h2>${sicher(ue)}</h2>` : ''}${wertHuelle(b.feld, b.kapitel && text ? absaetze() : `<p>${sicher(text) || '–'}</p>`, 'div')}`);
  });
  const l = vorlage.layout;
  if (!l) return wertMarken(teile.join(''));
  // Übertrag auf Folgeseiten (Stufe B, wie bisher „Inhalt auf Folgeseiten beginnt bei“): der Kopf einer Tabelle wiederholt sich auf
  // jeder Seite – als leerer Streifen bis „folgeOben“ hält er auf den Folgeseiten den Platz der Felder „auf allen Seiten“ frei; die erste
  // Seite bekommt den Rest bis „inhaltOben“ dazu. Die Seite selbst beginnt mit Layout an der Papierkante (vorlageVon).
  const streifen = l.folgeOben, erste = Math.max(0, l.inhaltOben - streifen);
  const fluss = `<table class="folgeseiten"><thead><tr><td><div style="height:${streifen}mm"></div></td></tr></thead><tbody><tr><td>${wertMarken(teile.join(''))}</td></tr></tbody></table>`;
  const html = layoutFelder(l, vorlage.rand, m, d, marken) + (erste ? `<div class="layout-abstand" style="height:${erste}mm"></div>` : '') + fluss;
  return html;
}

/** Die Felder eines Layouts auf der Seite (mm ab dem Papierrand; oben beginnt die Seite mit Layout an der Papierkante).
 *  Felder „auf allen Seiten“ stehen im PDF auf jeder Seite (position: fixed beim Drucken). */
function layoutFelder(l: Layout, r: Rand, m: ObjektModell, d: Druckdaten, marken = false): string {
  const felder = l.felder.map((f) => {
    const stil = `left:${f.x - r.links}mm;top:${f.y - r.oben}mm;width:${f.w}mm;height:${f.h}mm;font-size:${f.groesse ?? 10}pt;${f.fett ? 'font-weight:700;' : ''}${f.ausrichtung && f.ausrichtung !== 'links' ? `text-align:${f.ausrichtung === 'mitte' ? 'center' : 'right'};` : ''}`;
    const innen = f.art === 'logo' ? (d.logo ? `<img src="${sicher(d.logo)}" alt="">` : '')
      : f.art === 'linie' ? '' : (f.inhalt ?? '').split('\n').map((z) => wertMarken(sicher(einsetzen(z, m, d, d.werte, marken)))).filter(Boolean).join('<br>');
    return `<div class="lf lf-${f.art}${f.seiten === 'alle' ? ' alle' : ''}" data-layoutfeld="${sicher(f.id)}" style="${stil}">${innen}</div>`;
  }).join('');
  return `<div class="layoutfelder">${felder}</div>`;
}

/** Wo der Inhalt auf den Folgeseiten beginnt (mm ab oben): wie eingestellt, sonst unter den Feldern „auf allen Seiten“, die über dem
 *  Inhalt der ersten Seite liegen (3 mm Luft) – nie tiefer als auf der ersten Seite und nie über dem Rand. */
export function folgeOben(l: Layout, r: Rand): number {
  const erste = l.inhaltOben ?? r.oben;
  const unter = l.felder.filter((f) => f.seiten === 'alle' && f.y < erste).reduce((n, f) => Math.max(n, f.y + (f.art === 'linie' ? 0 : f.h) + 3), r.oben);
  return Math.min(erste, Math.max(r.oben, l.folgeOben ?? unter));
}

// ------------------------------------------------------------------ Leistungsverzeichnis
const zahlVon = (w: Wert | undefined) => { const n = typeof w === 'number' ? w : Number(String(w ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

/** Die Tabelle des LV: Titel öffnen eine Gruppe (Ebene aus der OZ), nach ihrer letzten Position steht die Titelsumme. */
/** Bilder je Position: Kennung der Position → <img> der Vorschaubilder. */
/** Ansicht aus der Fenster- & Türliste (module/ava/fensterbau.ts) als Bild unter dem Langtext – als img, damit im SVG nichts ausgeführt wird. */
export const skizzeImg = (s: unknown) => (typeof s === 'string' && s.startsWith('<svg') ? `<img class="lv-skizze" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}" alt="Ansicht">` : '');
function bilderJe(eintraege: { id: string; werte: Werte }[], quelle: { objekt: string; bezug: string }, d: Druckdaten): Map<string, string[]> {
  const je = new Map<string, string[]>();
  for (const x of eintraege) { const k = String(x.werte[quelle.bezug] ?? ''), src = d.bild(x.id, quelle.objekt); if (k && src) je.set(k, [...(je.get(k) ?? []), `<img src="${sicher(src)}" alt="">`]); }
  return je;
}

/** k: Modell der Positionen – dann sind Kurz- und Langtext, Menge und Einheit direkt bearbeitbar (Vorschau). */
/** Teil-LV (Entscheidung 14.12.2026): weggelassen ist ein Eintrag „<objekt>:<Kennung>“ der Auswahl – ein Gliederungspunkt mit allem darunter. */
type LvEintrag = { id: string; werte: Werte };
const unter = (oz: string, titel: string) => !!titel && oz.startsWith(`${titel}.`);
export function lvTeil<T extends LvEintrag>(objekt: string, eintraege: T[], ohne: (eintrag: string) => boolean): T[] {
  const weg = eintraege.filter((x) => x.werte.art === 'titel' && ohne(`${objekt}:${x.id}`)).map((x) => String(x.werte.oz ?? ''));
  return eintraege.filter((x) => !ohne(`${objekt}:${x.id}`) && !weg.some((t) => unter(String(x.werte.oz ?? ''), t)));
}
/** Die Auswahl „ohne“ für das im LV Markierte: gedruckt wird das Markierte, alles unter markierten Gliederungspunkten und die Gliederungspunkte
 *  darüber (als Überschrift); weggelassene Gliederungspunkte nehmen ihren Inhalt mit, stehen also allein in der Liste. */
export function lvTeilWahl(objekt: string, eintraege: LvEintrag[], markiert: string[]): string[] {
  const m = new Set(markiert), oz = (x: LvEintrag) => String(x.werte.oz ?? '');
  const mOz = eintraege.filter((x) => m.has(x.id)).map(oz), mTitel = eintraege.filter((x) => m.has(x.id) && x.werte.art === 'titel').map(oz);
  const gedruckt = (x: LvEintrag) => m.has(x.id) || mTitel.some((t) => unter(oz(x), t)) || (x.werte.art === 'titel' && mOz.some((o) => unter(o, oz(x))));
  const wegTitel: string[] = [], ohne: string[] = [];
  for (const x of nachOz(eintraege)) {
    if (gedruckt(x) || wegTitel.some((t) => unter(oz(x), t))) continue;
    if (x.werte.art === 'titel') wegTitel.push(oz(x));
    ohne.push(`${objekt}:${x.id}`);
  }
  return ohne;
}
function lvTabelle(b: { id: string; titel: string; objekt: string }, alleEintraege: LvEintrag[], e: Einstellungen, bilder?: Map<string, string[]>): string {
  const eintraege = lvTeil(b.objekt, alleEintraege, (k) => e[`ohne.${k}`] === 'ja');
  const preise = e[`${b.id}.preise`] === 'ja', nurKurz = e[`${b.id}.kurz`] === 'ja', titelSeite = e[`${b.id}.titelseite`] === 'ja';
  let ersterTitel = true;
  const z = nachOz(eintraege), alle = nachKennung(eintraege), bez = bezuege(z);
  const leer = '<span class="leer">…………</span>';   // wie bisher: Punkte zum Ausfüllen
  // Ansichten der Fenster und Türen: je Gattung alle, keine oder wie an der Position eingestellt (Stellen „<block>.fenster“ / „<block>.tueren“);
  // „<block>.fenster_ohne_mass“ / „.tueren_ohne_mass“ = ja: ohne Maße · „<block>.ohne_fotos“ = ja: ohne Fotos (Wunsch 17.12.2026; ja/nein wie die übrigen Schalter)
  const ansicht = (w: Werte) => { const g = elementGattung(w.quelle), k = g === 'fenster' ? 'fenster' : 'tueren';
    return ansichtImDruck(w, g ? e[`${b.id}.${k}`] : undefined) ? skizzeImg(g && e[`${b.id}.${k}_ohne_mass`] === 'ja' && w.skizze_ohne ? w.skizze_ohne : w.skizze) : ''; };
  const fotos = (id: string) => (e[`${b.id}.ohne_fotos`] === 'ja' ? [] : bilder?.get(id) ?? []);
  const offen: { oz: string; text: string; ebene: number; summe: number }[] = [];
  const oben: { oz: string; text: string; summe: number }[] = [];
  let gesamt = 0;
  const zeilen: string[] = [];
  const schliessen = (bis: number) => {
    while (offen.length && offen[offen.length - 1]!.ebene >= bis) {
      const t = offen.pop()!;
      if (offen.length) offen[offen.length - 1]!.summe += t.summe; else oben.push({ oz: t.oz, text: t.text, summe: t.summe });
      // wie bisher: keine Summenzeile je Gliederungspunkt im LV – die Summen stehen in der Zusammenstellung
    }
  };
  // data-feld: in der Druckvorschau an Ort und Stelle bearbeitbar (Wunsch 21.12.2026) – Kurztext, Langtext, Menge, Einheit
  for (const { id, werte: w } of z) {
    const oz = String(w.oz ?? ''), art = String(w.art ?? 'normal'), ebene = oz.split('.').length;
    const kurz = sicher(String(w.kurztext ?? '')), lang = nurKurz ? '' : zumDrucken(String(w.langtext ?? '').trim());
    if (art === 'titel') { schliessen(ebene); offen.push({ oz, text: String(w.kurztext ?? ''), ebene, summe: 0 }); const neueSeite = ebene === 1 && titelSeite && !ersterTitel; if (ebene === 1) ersterTitel = false;
      zeilen.push(`<tr class="lv-titel${neueSeite ? ' seite-vor' : ''}"${ebene === 1 ? ' data-titel="1"' : ''} data-ziel="${b.objekt}:${id}"><td class="oz">${sicher(oz)}</td><td colspan="5" data-feld="kurztext">${kurz}</td></tr>`); continue; }
    if (istHinweis(art)) { zeilen.push(`<tr data-ziel="${b.objekt}:${id}"><td class="oz"></td><td colspan="5"><div class="kurz" data-feld="kurztext">${kurz}</div>${lang ? `<div class="lang" data-feld="langtext">${sicher(lang)}</div>` : ''}</td></tr>`); continue; }
    // Zuschlagsposition: Satz in % auf die GP ihrer Positionen (kern/lvarten.ts) – als Menge die Summe / 100
    const zu = istZuschlag(art), menge = zu ? mengeVon({ id: '', werte: w }, alle, lvMenge, (y) => zahlVon(y.werte.ep)) : lvMenge({ werte: w });
    const ep = zahlVon(w.ep), gp = rund2(menge * ep), zaehlt = zaehltZurSumme(w), merk = merktext(w);
    if (zaehlt) { if (offen.length) offen[offen.length - 1]!.summe += gp; else gesamt += gp; }
    zeilen.push(`<tr${zaehlt && gp ? ` data-gp="${gp}"` : ''} data-ziel="${b.objekt}:${id}"><td class="oz">${sicher(oz)}</td><td><div class="kurz" data-feld="kurztext">${kurz}${w.schwerpunkt === true ? ' [S]' : ''}</div>${!nurKurz && bez.kennzeichen(id) ? `<div class="lv-bezug">${sicher(bez.kennzeichen(id))}</div>` : ''}${lang ? `<div class="lang" data-feld="langtext">${sicher(lang)}</div>` : ''}${!nurKurz && (fotos(id).length || ansicht(w)) ? `<div class="lv-bilder">${ansicht(w)}${fotos(id).join('')}</div>` : ''}${merk ? `<div class="merk">${merk}</div>` : ''}</td>`
      + `<td class="zahl"${zu ? '' : ' data-feld="menge"'}>${zu ? `auf ${zuschlagAuf(w).length} Pos.` : w.menge != null && w.menge !== '' ? sicher(menge.toLocaleString('de', { maximumFractionDigits: 3 })) : ''}</td><td${zu ? '' : ' data-feld="einheit"'}>${zu ? '%' : sicher(String(w.einheit ?? ''))}</td>`
      + `<td class="betrag">${preise ? (ep ? epText(ep) : '') : leer}</td><td class="betrag">${zaehlt ? (preise ? geld(gp) : leer) : ''}</td></tr>`);
  }
  schliessen(1);
  gesamt += oben.reduce((s2, t) => s2 + t.summe, 0);
  const betrag = (n: number) => (preise ? geld(n) : leer);
  const zus = `<h2 class="zusammen-titel">Zusammenstellung</h2><table class="zusammen"><thead><tr><th>OZ</th><th>Titel</th><th class="betrag">Betrag netto</th></tr></thead><tbody>${oben.map((t) => `<tr><td class="oz">${sicher(t.oz)}</td><td>${sicher(t.text)}</td><td class="betrag">${betrag(t.summe)}</td></tr>`).join('')}`
    + `<tr class="gesamt"><td></td><td>Summe netto</td><td class="betrag">${betrag(gesamt)}</td></tr><tr><td></td><td>zzgl. Umsatzsteuer 19 %</td><td class="betrag">${betrag(rund2(gesamt * 0.19))}</td></tr>`
    + `<tr class="gesamt"><td></td><td>Summe brutto</td><td class="betrag">${betrag(rund2(gesamt * 1.19))}</td></tr></tbody></table>`;
  return `<h2>${sicher(e[`${b.id}.titel`] || b.titel)}</h2><table class="lv-tabelle" data-preise="${preise ? 'ja' : ''}"><thead><tr><th class="oz">OZ</th><th>Leistung</th><th class="zahl">Menge</th><th>Einheit</th><th class="betrag">EP €</th><th class="betrag">GP €</th></tr></thead><tbody>${zeilen.join('') || '<tr><td colspan="6">–</td></tr>'}</tbody></table>${zus}`;
}

export const schriftgroesse = (e: Einstellungen) => (SCHRIFT[e['seite.schrift'] ?? ''] ?? SCHRIFT.normal!).pt;
/** Fußzeile links – legt die Vorlage fest (nicht die Druckvorschau, 27.11.2026); eine Zeile je Zeile der Vorlage (z. B. darunter die Anschrift des Büros). */
export const fusszeile = (a: Ausdruck, m: ObjektModell, d: Druckdaten, e: Einstellungen) =>
  vorlageVon(a, e, d.layout).fuss.split('\n').map((z) => einsetzen(z, m, d)).filter(Boolean).join('\n');
// leere Platzhalter hinterlassen keine doppelten oder Leerzeichen am Ende („… GEPRÜFT .pdf“)
export const dateiname = (a: Ausdruck, m: ObjektModell, d: Druckdaten) => (einsetzen(a.dateiname, m, d).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || a.titel) + '.pdf';

/** Die ganze Seite für das PDF: A4, Ränder, Fußzeile mit Seitenzahl auf jeder Seite. Lädt nichts von außen. */
/** skizze: die Striche, die über diesem Ausdruck liegen (kern/skizze.ts) – nur, wenn sie mitgedruckt werden sollen. */
export function druckSeite(a: Ausdruck, m: ObjektModell, d: Druckdaten, e: Einstellungen, skizze: Angeheftet[] = [], bild?: BildAdresse, skript?: { code: string; hash: string }, briefbogen?: { oben: number; unten: number; alle: boolean }): string { return druckSeiten(a, m, [d], e, [skizze], bild, skript, briefbogen); }

/** Mehrere Einträge in einem PDF (z. B. ausgewählte Tagesberichte): jeder beginnt auf einer neuen Seite und hat seine eigene Fußzeile. */
/** Maße für den Übertrag (kern/uebertrag.ts): nutzbare Seitenhöhe, Satzspiegel, frei oben auf Folgeseiten (Layout). */
/** briefbogen: Ränder des Briefbogens (mm) – auf der ersten bzw. allen Seiten statt der Ränder des Layouts. */
export function uebertragMasse(a: Ausdruck, e: Einstellungen, d?: Druckdaten, briefbogen?: { oben: number; unten: number; alle: boolean }): UebertragMasse {
  const v = vorlageVon(a, e, d?.layout), r = v.rand, p = papier(a, e, d);
  const normal = p.hoehe - r.oben - r.unten, bogen = briefbogen ? p.hoehe - briefbogen.oben - briefbogen.unten : undefined;
  return { hoeheMm: briefbogen?.alle ? bogen! : normal, breiteMm: p.breite - r.links - r.rechts, streifenMm: v.layout?.folgeOben ?? 0, ...(bogen !== undefined && !briefbogen!.alle ? { ersteHoeheMm: bogen } : {}) };
}
/** Das Skript, das im PDF den Übertrag setzt – mit seiner Prüfsumme in die Sicherheitsregel der Seite (der Server rechnet sie aus). */
export const uebertragSkript = (m: UebertragMasse): string => `(${uebertragSetzen.toString()})(document, ${JSON.stringify(m)});`;

/** Ob und wie der Briefbogen unterlegt wird (Einstellung „seite.briefbogen“, sonst ab Werk des Ausdrucks). Leer = wie ab Werk (16.12.2026: leer galt als „ohne“). */
export const briefbogenArt = (a: Ausdruck, e: Einstellungen): 'erste' | 'alle' | undefined => { const v = e['seite.briefbogen'] || a.briefbogen || 'ohne'; return v === 'erste' || v === 'papier_erste' ? 'erste' : v === 'alle' || v === 'papier_alle' ? 'alle' : undefined; };
/** „auf Briefpapier“ (wie bisher): Ränder wie beim Briefbogen, aber nichts unterlegt – gedruckt wird auf das vorgedruckte Papier des Büros. */
export const briefbogenUnterlegt = (a: Ausdruck, e: Einstellungen): boolean => !String(e['seite.briefbogen'] || a.briefbogen || '').startsWith('papier');
/** Wahl „Briefbogen“ an der Seite eines Ausdrucks – dieselbe in der Druckvorschau und im Layout */
export const BRIEFBOGEN_WAHL = [{ wert: 'ohne', titel: 'ohne' }, { wert: 'erste', titel: 'unterlegen – erste Seite' }, { wert: 'alle', titel: 'unterlegen – alle Seiten' },
  { wert: 'papier_erste', titel: 'auf Briefpapier – erste Seite' }, { wert: 'papier_alle', titel: 'auf Briefpapier – alle Seiten' }];
/** briefbogen: Ränder (mm), die Kopf und Fuß des Briefbogens frei lassen – dann ohne eigenen Briefkopf und ohne Fußzeile auf den Seiten mit Briefbogen. */
export function druckSeiten(a: Ausdruck, m: ObjektModell, alle: Druckdaten[], e: Einstellungen, skizzen: Angeheftet[][] = [], bild?: BildAdresse, skript?: { code: string; hash: string }, briefbogen?: { oben: number; unten: number; alle: boolean }): string {
  const schrift = '8pt Arial, "Liberation Sans", Helvetica, sans-serif';
  const v = vorlageVon(a, e, alle[0]?.layout), r = v.rand, um = uebertragMasse(a, e, alle[0]);
  // Text in einer Regel: „<“ verschlüsselt, sonst endete der Stil bei einem „</style>“ in einem Namen
  const css = (t: string) => `"${t.replace(/[\\"]/g, '\\$&').replace(/</g, '\\3c ').replace(/\n/g, '\\A ')}"`;
  const seiten = alle.map((d, i) => `@page s${i} { @bottom-left { content: ${css(fusszeile(a, m, d, e))}; font: ${schrift}; color: #444; white-space: pre-line; } }`).join('\n  ');
  // Kopfzeile ab Seite 2 (wie bisher): auf der ersten Seite jedes Eintrags nicht
  const kopf = v.kopf ? alle.map((d, i) => `@page s${i} { @top-left { content: ${css(einsetzen(v.kopf!.links, m, d))}; font: ${schrift}; color: #444; } @top-right { content: ${css(einsetzen(v.kopf!.rechts, m, d))}; font: ${schrift}; color: #444; } }
  @page s${i}:first { @top-left { content: none; } @top-right { content: none; } }`).join('\n  ') : '';
  const bb = briefbogen ? alle.map((_d, i) => `@page s${i}${briefbogen.alle ? '' : ':first'} { margin-top: ${briefbogen.oben}mm; margin-bottom: ${briefbogen.unten}mm; @bottom-left { content: none; } @bottom-right { vertical-align: top; } }`).join('\n  ') : '';
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${skript ? `; script-src 'sha256-${skript.hash}'` : ''}"><title>${sicher(a.titel)}</title><style>
  @page { size: ${papier(a, e, alle[0]).breite}mm ${papier(a, e, alle[0]).hoehe}mm; margin: ${r.oben}mm ${r.rechts}mm ${r.unten}mm ${r.links}mm;
    @bottom-right { content: "Seite " counter(page) " von " counter(pages); font: ${schrift}; color: #444; white-space: nowrap; } }
  ${seiten}
  ${kopf}
  ${bb}
  html, body { margin: 0; padding: 0; }
  .seite + .seite { break-before: page; }
  @media screen { .seite { width: ${um.breiteMm}mm; } }   /* gemessen wird vor dem Drucken – so breit wie auf dem Papier */
  ${CSS(schriftgroesse(e))}</style></head><body>${alle.map((d, i) => skizzenEinsetzen(`<div class="seite${v.stil ? ` ${v.stil}` : ''}${briefbogen ? ' mit-briefbogen' : ''}" data-ziel="blatt" style="page: s${i}">${druckInhalt(a, m, d, e)}</div>`, skizzen[i] ?? [], bild)).join('')}${skript ? `<script>${skript.code}</script>` : ''}</body></html>`;
}

/** Für welche Kennungen ein Listen- oder Bilder-Block seine Einträge zeigt: das gedruckte Objekt selbst – oder (Bilder mit „aus“) die
 *  Einträge, die in diesem Feld stehen („a,b“). Einmal hier, für Vorschau und Server. */
export function bloeckeUeber(b: Druckblock, objektId: string, werte: Werte): string[] {
  if (b.art === 'bilder' && b.aus) return String(werte[b.aus] ?? '').split(',').filter(Boolean);
  return [objektId];
}
