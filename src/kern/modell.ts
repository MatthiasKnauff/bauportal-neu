// Datenmodell: Jedes Objekt wird hier EINMAL beschrieben.
// Daraus entstehen die Tabelle in der Datenbank, die Prüfung der Eingaben,
// die Befehle und die Masken und Tabellen der Oberfläche.

// zeitpunkt: ISO mit Uhrzeit (z. B. Eingang einer Mail), gesetzt vom Programm
// baustein (23.12.2026): Kennung eines Eintrags, dessen Objekt nicht feststeht – ein Nachbarfeld (artFeld) sagt, was es ist. Für Aussagen und
// Beziehungen des Gebäudemodells, die an Gebäude, Geschoss, Raum, Bauteil, Aufbau oder Schicht hängen können. Wie ein Verweis wandert die
// Kennung in die Kopie einer Version mit (sie zeigt dort auf die Kopie) und zählt mit „eltern“ für die Löschkette.
export type FeldArt = 'text' | 'langtext' | 'auswahl' | 'email' | 'telefon' | 'zahl' | 'ja_nein' | 'verweis' | 'baustein' | 'datum' | 'zeitpunkt' | 'mehrfach' | 'schlagworte';
export type Wert = string | number | boolean | null;
export type Werte = Record<string, Wert>;
/** Vorschlag zum Antippen im Kalender eines Datumsfelds (kern/datum.ts). */
export interface DatumVorschlag { titel: string; tage?: number; wochen?: number; monate?: number; ab?: string /* Feld mit dem Ausgangsdatum (sonst heute) */ }

export interface Feld {
  name: string;            // technischer Name, zugleich Spaltenname
  titel: string;           // Beschriftung in der Oberfläche
  art: FeldArt;
  pflicht?: boolean;
  optionen?: { wert: string; titel: string; zeichen?: string; beschreibung?: string; wenn?: Record<string, string[]> }[];   // bei art = auswahl (eine) und mehrfach (mehrere, gespeichert als „a,b“ in der Reihenfolge der Optionen); zeichen/beschreibung für „kacheln“;
  // wenn: Option steht nur zur Wahl, wenn ein anderes Feld einen dieser Werte hat (z. B. Maßnahmen je Bauteilart)
  /** Datum, das der Server beim Anhaken dieses Hakens setzt und beim Wegnehmen leert (server/erinnerung.ts) – Rückgängig bringt das frühere zurück. */
  stempelVon?: string;
  kacheln?: boolean;       // bei art = auswahl: als Kacheln mit Zeichen und Beschreibung wählen (wie bisher die Gebäudeart im Assistenten)
  wenn?: Record<string, string[]>;   // Feld gilt nur, wenn ein anderes Feld (auswahl, mehrfach) einen dieser Werte hat – „eigen“ steht für eigene Werte (s. eigeneWerte)
  /** In der Karte nur, wenn ein anderes Feld einen dieser Werte hat (leere Liste: nie) – als Spalte der Tabelle bleibt das Feld immer.
   *  Für Angaben, die in der Karte ein eigener Baustein führt (z. B. der Türbauer: Zarge, Türblatt, Beschlag …). */
  karteWenn?: Record<string, string[]>;
  /** In der Karte und im Fenster „anlegen“ vor den übrigen Feldern (z. B. „Art“ der Adressen ganz oben, wie bisher) – Tabellen und Listen behalten die Reihenfolge der Felder. */
  kartenZuerst?: boolean;
  eigeneWerte?: boolean;   // bei art = auswahl: außer den Optionen auch eigene Werte (z. B. eigene Kontaktarten) – sie erscheinen danach in der Auswahl
  /** Stellschraube (17.12.2026): weitere Optionen aus einem Textfeld eines einzelnen Eintrags, je Zeile eine – z. B. die eigenen Tätigkeiten
   *  unter Einstellungen Zeiten. Wer sie ändern darf, entscheiden die Rechte an diesem Eintrag; alle anderen wählen nur aus. */
  optionenAus?: { objekt: string; feld: string };
  /** bei eigeneWerte: wie der Punkt für einen eigenen Wert heißt und was im Eingabefeld als Beispiel steht (ab Werk „eigene <Titel> …“) */
  eigenerWert?: { titel: string; beispiel: string };
  textvorlage?: boolean;   // bei auswahl + eigeneWerte: die Optionen sind ganze Texte – Karten mit „Standard“, Vorlagen und „Eigener Text“ statt Liste
  uebliche?: string[];     // bei Text mit „vorschlagen“: übliche Angaben, die das Feld von Anfang an zur Wahl stellt (z. B. „kein Skonto“) – tippen bleibt frei
  vorschlagen?: boolean;   // bei Text: beim Tippen schlägt das Feld vor, was an anderen Einträgen schon steht (bei Listen „a, b“ je Teil)
  gruppe?: string;         // Abschnitt in der Detailkarte
  inListe?: boolean;       // Spalte in der Tabelle (ab Werk gezeigt)
  spalte?: boolean;        // als Spalte wählbar, ab Werk aus (nur was als Spalte Sinn ergibt – nicht jedes Feld der Karte)
  breite?: number;         // Spaltenbreite in px
  zeilen?: number;         // bei langtext: so viele Zeilen hoch (ab Werk 5) – z. B. Anschriften 3
  kartenBreite?: number;   // Breite in der Karte in Sechsteln (ab Werk 3 = halbe Breite; 6 = ganze), z. B. Anrede 1, Name 3
  ziel?: string;           // bei art = verweis: Name des Objekts, auf das verwiesen wird; bei art = mehrfach: mehrere Verweise darauf („a,b“)
  /** bei art = baustein: Name des Auswahlfelds daneben, das sagt, was für ein Objekt gemeint ist (seine Werte sind Objektnamen). */
  artFeld?: string;
  /** Gebäudemodell (23.12.2026, „Aussagen sind die Quelle“): Der Wert dieses Felds wird aus den Aussagen zum Baustein errechnet (Eigenschaft =
   *  Feldname) – bei einem Verweis aus den Beziehungen dieser Art (rolle: z. B. Boden, Wand, Decke am Raum). Nur das Programm schreibt ihn.
   *  'gibt_es' (Entscheidung 7 vom 23.12.2026): das Feld „Zustand“ eines Bauteils – errechnet aus den Aussagen „gibt es“ je Zustand. */
  errechnet?: true | 'gibt_es' | { beziehung: string; rolle?: string };
  /** bei art = mehrfach, ziel = benutzer: auch Teams wählbar („t:<Team>“, wer später dazukommt, ist dabei) und Ausnahmen („-<Person>“) – gelesen über kern/personen.ts */
  teams?: boolean;
  /** bei art = mehrfach auf Benutzer (To-dos, 18.12.2026): Knöpfe „sieht es“ und – noch ein Klick – rot „zuständig“; gespeichert „s:<Person>“ bzw. die Person.
   *  Mit Projekt sehen es alle Mitglieder (stehen als Knöpfe da, lassen sich nicht abwählen) – gelesen über kern/personen.ts */
  zustaendig?: boolean;
  /** Beschriftung je Wert eines anderen Felds (18.12.2026: „EP geschätzt in €“, bei Zuschlagspositionen „Zuschlag: Satz in %“ – ein Titel für beides war zu lang) */
  titelJe?: { feld: string; titel: Record<string, string> };
  /** Schreibweisen gleichsetzen: Tabelle klein geschrieben → eine Schreibweise (z. B. Mengeneinheiten Stk → St, kern/einheiten.ts, 18.12.2026); Unbekanntes bleibt */
  gleichsetzen?: Record<string, string>;
  zuerst?: { feld: string; ziel: string };   // bei Verweis: oben die Ziele, deren Feld „ziel“ den Wert des eigenen Felds „feld“ enthält (z. B. Firmen des Gewerks)
  /** bei Verweis: oben die Ziele, die im Projekt schon vorkommen – in diesem Feld früherer Einträge und in den genannten Objekten (z. B. Beteiligte) */
  imProjekt?: { objekt: string; feld: string }[];
  /** bei Verweis: Getipptes, das es noch nicht gibt, als neues Ziel anlegen (Anzeigefeld = der Text, dazu diese Werte) – wie bisher „＋ als neuen Kontakt anlegen“ */
  neuAnlegen?: Werte;
  /** bei Verweis: nur Ziele, die in diesen Feldern denselben Wert haben wie der Eintrag (ab Werk schon: Projekt und Version) – z. B. Positionen desselben LV */
  gleich?: string[];
  /** bei Verweis: dieses Feld des Ziels steht in der Auswahl vor dem Namen und sortiert sie (z. B. die OZ vor dem Kurztext der Position – so findet die Suche sie) */
  zeigeDavor?: string;
  /** bei Verweis: nur Ziele mit diesen festen Werten (z. B. im Raumbuch nur Aufbauten der Art Bodenbelag) */
  nurWo?: Werte;
  /** bei langem Text: eigene KI-Aufgaben (server/ki.ts) und Felder, die als Grundlage mitgehen – z. B. der Langtext aus Kurztext und Einheit */
  ki?: { aufgaben: string[]; aus: string[] };
  /** Wert darf nur einmal vorkommen (true: überhaupt). Mit je: nur unter Einträgen mit denselben Werten in diesen Feldern (z. B. LV-Nr. je Projekt);
   *  dabei gelten führende Nullen nicht („1“ = „01“). fortlaufend: leer angelegt bekommt der Eintrag die nächste freie Nummer (höchste + 1, so viele Stellen).
   *  auchGeloeschte: Nummern im Papierkorb zählen dabei mit – kommt ein Eintrag zurück, steht er wieder an seiner Stelle. */
  eindeutig?: true | { je: string[]; fortlaufend?: number; auchGeloeschte?: boolean };
  klein?: boolean;         // Text wird in Kleinbuchstaben gespeichert (z. B. Anmeldename)
  nichtKopieren?: boolean; // beim Duplizieren nicht mitgenommen – es gilt die Vorgabe für Neues (z. B. Datum, Erledigt, das abgelegte PDF)
  /** bei PLZ: [Straße, Ort] – ist die PLZ leer und ergibt sich aus beiden eindeutig (OpenStreetMap), wird sie ergänzt (Wunsch 07.12.2026) */
  plzAus?: [string, string];
  umkreis?: string;        // bei Ort: das Feld mit der PLZ – dann lässt sich „im Umkreis von 30 km um die Baustelle“ filtern
  grenze?: number;         // höchstens so viele Zeichen (ab Werk Text 300, langer Text 20000) – mehr nur für Daten, die das Programm selbst führt (z. B. Formularfelder eines Vordrucks)
  nurLesen?: boolean;      // steht in der Karte, lässt sich aber nicht ändern (z. B. „Angelegt von“ – wer es angelegt hat, 05.12.2026)
  /** Fest, solange ein anderes Feld so beginnt (z. B. die Menge einer LV-Position aus dem Gebäudemodell) – nur für die Eingabe; das Programm schreibt es weiter */
  festWenn?: { feld: string; beginnt: string | string[]; /** die Karte sagt oben einmal, woher die Werte kommen – am Feld steht es nicht noch einmal */ karteSagt?: boolean };
  imFilter?: boolean;      // steht links als Filter und bei „Sortieren nach“, auch wenn die Spalte ab Werk ausgeblendet ist
  /** Steht nicht in der Karte, solange ein anderes Feld so beginnt (z. B. die Kennung einer Zeile, die das Programm führt) */
  ohneWenn?: { feld: string; beginnt: string | string[] };
  verborgen?: boolean;     // führt das Programm selbst (z. B. die Reihenfolge) – steht in keiner Karte
  nurMit?: string;         // Feld gilt nur, wenn es das im Büro gibt (Merkmal, z. B. „ki_extern“: eine externe KI ist eingerichtet) – sonst steht es nirgends
  minute?: boolean;        // bei art = text: vom Programm gesetzte Minute in Ortszeit („JJJJ-MM-TT HH:MM“, minuteBerlin) – gezeigt und gedruckt als „28.12.2026 · 19:12“
  geld?: boolean;          // bei art = zahl: außerhalb der Eingabe und im Ausdruck mit Tausenderpunkten und zwei Nachkommastellen (z. B. anrechenbare Kosten 850.000,00)
  regler?: { min: number; max: number; schritt?: number; links?: string; rechts?: string; einheit?: string };   // bei art = zahl: als Schieber (z. B. Honorarsatz Basis … oben)
  einheit?: string;        // bei art = zahl: Feld mit der Einheit dieser Menge – die Tabelle zeigt dann unten die Summe der gezeigten Zeilen
  kurz?: string;           // kurzer Titel für den Spaltenkopf (z. B. „Anz.“ statt „Anzahl“); der volle Titel steht als Hinweis daran
  alsListe?: boolean;      // bei art = auswahl: immer als Pulldown (Auswahlliste), auch bei wenigen Werten
  alsFarben?: boolean;    // bei art = auswahl als Knopfreihe: die Werte sind Farben (#rrggbb) – runde Farbfelder, der Titel als Hinweis (z. B. Farben beim Skizzieren)
  alsKnoepfe?: boolean;    // bei art = auswahl: immer als Knopfreihe, auch bei vielen Werten (z. B. die Werkzeuge beim Skizzieren – schnell umschalten)
  datumVorschlaege?: DatumVorschlag[];   // bei art = datum: drei Vorschläge zum Antippen im Kalender (ab Werk +1 Woche · +2 Wochen · +1 Monat ab heute)
  erbt?: boolean;          // leer gilt der Wert der Ebene darüber (Modell „erben“, z. B. LV ← Projekt ← Büro) – kern/erben.ts
  /** Stellschraube zu erbt (17.12.2026): so heißt das Feld auf den Ebenen, wenn es dort anders heißt (z. B. die Auftraggeber:in eines
   *  Honorarauftrags ← die Bauherr:in des Projekts); ohne: praefix + Name. Solche Felder sind keine Vorgabefelder der Ebene, sie gibt es dort schon. */
  erbtVon?: string;
  /** bei art = verweis (17.12.2026, Löschassistent): der Eintrag gehört zum verwiesenen – wird der gelöscht, geht dieser mit (z. B. Position → LV,
   *  Rechnungszeile → Rechnung). Andere Verweise (Bieter:in → Kontakt, Bezugsposition) sind nur Bezüge. */
  eltern?: boolean;
}

/** Ebenen, von denen Felder mit „erbt“ ihren Wert nehmen, solange sie leer sind – in dieser Reihenfolge (z. B. erst Projekt, dann Büro).
 *  Die Ebene hält den Wert unter praefix + Feldname (z. B. „lv_vergabeart“ am Projekt). */
export interface Erben {
  praefix: string;
  ebenen: { objekt: string; ueber?: string; titel: string }[];   // ueber: Verweisfeld zur Ebene (ohne: das Objekt gibt es einmal, „einzeln“)
}

/** „keine Kontakte“, „keine eigenen Positionen“ – ein Eigenschaftswort am Anfang der Mehrzahl wird mitgebeugt. */
export const keineVon = (m: { titelMehrzahl: string }): string =>
  `keine ${m.titelMehrzahl.replace(/^(Eigene|Eingelesene|Freie|Gemeinsame|Gemerkte|Laufende|Zusätzliche)(?= )/, (w) => `${w.toLowerCase()}n`)}`;

export type Rechtart = 'lesen' | 'schreiben' | 'loeschen';

export interface ObjektModell {
  name: string;            // technischer Name, z. B. "kontakt"
  titel: string;
  titelMehrzahl: string;
  anzeigeFeld: string;     // Feld, mit dem ein Objekt benannt wird
  /** Benennt das Objekt, solange das Anzeigefeld leer ist (z. B. Nr. und Datum beim Tagesbericht ohne Kurzbeschreibung). */
  ersatzName?: string[];
  /** Spalte, nach der Listen ab Werk sortiert sind (sonst das Anzeigefeld), z. B. die Ordnungszahl der Positionen. */
  sortierFeld?: string;
  /** Gehört jeder Eintrag einem Benutzer (z. B. Favoriten)? Dann: Name des Verweisfelds auf den Benutzer – nur er sieht und ändert seine Einträge. */
  eigenFeld?: string;
  /** Abschnitte der Karte, die zunächst zugeklappt sind (z. B. „Firma / Rechnung“ bei Adressen). */
  eingeklappt?: string[];
  /** Abschnitte, die beim Anlegen nicht im Fenster stehen – sie kommen erst später dran (z. B. die Stufen eines Honorarauftrags). */
  neuOhne?: string[];
  /** Aus jedem Verweisfeld auf dieses Objekt „＋ … anlegen“ (mit Prüfung auf Vorhandenes) – vorbelegt mit diesen Werten; ein Feld kann mit
   *  eigenem neuAnlegen anders vorbelegen (15.12.2026: Kontakt – Firma, Bauherr:in, Adresse überall hinzufügbar). */
  ausVerweisAnlegen?: Werte;
  /** Abschnitte mit eigenem Fenster (z. B. die Ausschreibungsdaten am Projekt): Sie stehen nur dort (Karte mit nurGruppen), nicht noch
   *  einmal in der allgemeinen Karte des Objekts – keine Doppelungen. */
  eigeneFenster?: string[];
  /** Name der Art eines Eintrags nach einem seiner Felder (z. B. Positionen mit art = titel heißen „Gliederungspunkt“) – in der Karte
   *  (Abschnitt, der wie das Objekt heißt, und Löschen). Ohne Treffer gilt „titel“. */
  artTitel?: { feld: string; titel: Record<string, string> };
  felder: Feld[];
  /** Wer darf was – Vorgabe ab Werk. Das Büro kann sie in der Verwaltung ändern. Administrator:innen dürfen immer alles. */
  rechte: Record<Rechtart, string[]>;
  /** Personalsachen und Arbeitszeiten (29.12.2026): Was in den Einträgen steht, liest im KI-Gespräch nur die KI im Büro, nie eine außerhalb. */
  kiNurBuero?: boolean;
  /** Gehört das Objekt zu einem Projekt? Dann: Name des Feldes mit dem Projekt ("id" beim Projekt selbst). Sichtbar nur für Projektmitglieder. */
  projektFeld?: string;
  /** Die Einträge kommen erst aufs Gerät, wenn ihr Projekt dort geöffnet wird (das Gebäudemodell: Bausteine, Aussagen, Beziehungen, Belege –
   *  Entscheidung 41 vom 23.12.2026) – nicht mit dem Bestand für alle Projekte. Braucht „projektFeld“. */
  jeProjekt?: boolean;
  /** Gehört das Objekt zu einer Version (z. B. Vorgänge eines Bauzeitenplans)? Dann: Name des Versionsbereichs. Das Objekt braucht ein Feld „version“. */
  versionsBereich?: string;
  /** Einträge wandern nicht mit in die Kopie einer Version – sie gehören zum Verlauf der alten (z. B. die Einreichungen eines Bauantrags) */
  nichtInKopie?: boolean;
  /** Feste Kennung, wenn es das Objekt genau einmal gibt (z. B. die Bürodaten). */
  einzeln?: string;
  /** Felder mit „erbt“ nehmen leer den Wert dieser Ebenen (z. B. Ausschreibungsdaten: LV ← Projekt ← Büro). */
  erben?: Erben;
  /** Sperre (z. B. unterschriebene Abnahme), entschieden in der Datenbank: Ist das Feld wahr, ändert sich am Eintrag nichts mehr
   *  außer den freien Feldern, gelöscht wird er nicht. ueber: Einträge, die an einem gesperrten hängen (Verweisfeld → Objekt mit Sperre),
   *  sind ebenso fest. einmal: Gruppen von Feldern, die fest sind, sobald das erste Feld der Gruppe gesetzt ist – auch wenn sie frei
   *  sind (z. B. eine Unterschrift mit Name und Zeit). */
  /** feld: ist es an, ist alles gesperrt außer frei · einmal: Gruppen, die fest sind, sobald ihr erstes Feld einen Wert hat (z. B. eine eingegangene
   *  Mail: Betreff, Absender, Text, 15.12.2026) – auch ohne feld · ueber/ziel: gesperrt, wenn der Eintrag, an dem er hängt, gesperrt ist */
  sperre?: { feld?: string; frei?: string[]; einmal?: string[][] } | { ueber: string; ziel: string };
}

/** Ist der Eintrag (oder der, an dem er hängt) gesperrt? Für die Oberfläche – die Datenbank entscheidet dasselbe. feld: dieses Feld
 *  bleibt trotzdem änderbar (frei). zeile: Werte eines Eintrags, ziel: Werte holen (Verweis). */
export function gesperrt(m: ObjektModell, w: Werte | undefined, holen: (objekt: string, id: string) => { m: ObjektModell; w: Werte } | undefined, feld?: string): boolean {
  const f = feld ? m.felder.find((x) => x.name === feld)?.festWenn : undefined; if (f && [f.beginnt].flat().some((x) => String(w?.[f.feld] ?? '').startsWith(x))) return true;
  const s = m.sperre; if (!s || !w) return false;
  if (!('ueber' in s)) {
    if (feld && s.einmal?.some((g) => g.includes(feld) && w[g[0]!] != null && w[g[0]!] !== '')) return true;
    return !!s.feld && w[s.feld] === true && !(feld && s.frei?.includes(feld));
  }
  const o = w[s.ueber] ? holen(s.ziel, String(w[s.ueber])) : undefined;
  return !!o && gesperrt(o.m, o.w, holen);
}

/** Name der Art eines Eintrags (Stellschraube „artTitel“), sonst der Titel des Objekts. */
export const artTitelVon = (m: ObjektModell, w: Werte): string => (m.artTitel && m.artTitel.titel[String(w[m.artTitel.feld] ?? '')]) || m.titel;

export class Eingabefehler extends Error {
  constructor(public felder: Record<string, string>, text?: string) {
    super(text ?? Object.values(felder)[0] ?? 'Eingabe ungültig');
  }
}

const NAME = /^[a-z][a-z0-9_]{0,40}$/;
export const KENNUNG = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ist das eine Kennung (UUID)? – vor jeder Abfrage mit einer Kennung von außen. */
export const istKennung = (x: unknown): x is string => typeof x === 'string' && KENNUNG.test(x);

/** Prüft die Modellbeschreibung selbst – läuft beim Start und in den Tests. */
export function pruefeModell(m: ObjektModell): void {
  if (!NAME.test(m.name)) throw new Error(`Modellname ungültig: ${m.name}`);
  const gesehen = new Set<string>();
  for (const f of m.felder) {
    if (!NAME.test(f.name) || f.name === 'id' || f.name === 'geloescht') throw new Error(`Feldname ungültig: ${m.name}.${f.name}`);
    if (gesehen.has(f.name)) throw new Error(`Feld doppelt: ${m.name}.${f.name}`);
    gesehen.add(f.name);
    if ((f.art === 'auswahl' || (f.art === 'mehrfach' && !f.ziel)) && !f.optionen?.length) throw new Error(`Auswahl ohne Optionen: ${m.name}.${f.name}`);
    if (f.art === 'verweis' && !f.ziel) throw new Error(`Verweis ohne Ziel: ${m.name}.${f.name}`);
    if (f.art === 'baustein' && m.felder.find((x) => x.name === f.artFeld)?.art !== 'auswahl') throw new Error(`Baustein ohne Feld für seine Art: ${m.name}.${f.name}`);
  }
  for (const f of m.felder) for (const k of [...(f.gleich ?? []), ...(f.ki?.aus ?? [])]) if (!gesehen.has(k)) throw new Error(`Feld fehlt: ${m.name}.${f.name} → ${k}`);
  for (const f of m.felder) for (const k of Object.keys(f.wenn ?? {})) if (!gesehen.has(k)) throw new Error(`Bedingung auf unbekanntes Feld: ${m.name}.${f.name} → ${k}`);
  if (m.artTitel && !gesehen.has(m.artTitel.feld)) throw new Error(`Feld der Art fehlt: ${m.name}.${m.artTitel.feld}`);
  for (const k of m.ersatzName ?? []) if (!gesehen.has(k)) throw new Error(`Ersatzname auf unbekanntes Feld: ${m.name}.${k}`);
  if (m.eigenFeld && m.felder.find((f) => f.name === m.eigenFeld)?.ziel !== 'benutzer') throw new Error(`Eigenfeld muss auf Benutzer verweisen: ${m.name}.${m.eigenFeld}`);
  if (!gesehen.has(m.anzeigeFeld)) throw new Error(`Anzeigefeld fehlt: ${m.name}.${m.anzeigeFeld}`);
  if (m.versionsBereich && !gesehen.has('version')) throw new Error(`Versioniertes Objekt ohne Feld „version“: ${m.name}`);
  if (m.projektFeld && m.projektFeld !== 'id' && !gesehen.has(m.projektFeld)) throw new Error(`Projektfeld fehlt: ${m.name}.${m.projektFeld}`);
}

/** Gilt das Feld bei diesen Werten? (Bedingung „wenn“ – z. B. Fragen, die nur beim Bauen im Bestand Sinn haben) */
/** Gilt das Feld bei diesen Werten? Ein eigener Wert (Feld mit eigeneWerte, Wert nicht unter den Optionen) zählt als „eigen“. */
/** Merkmale des Büros (z. B. „ki_extern“) – setzt die Oberfläche; ohne Eintrag gilt ein Merkmal als vorhanden (Server, Tests). */
const merkmale = new Map<string, () => boolean>();
export const merkmalSetzen = (name: string, da: () => boolean) => { merkmale.set(name, da); };
export const merkmal = (name: string) => merkmale.get(name)?.() ?? true;

export function gilt(f: Feld, werte: Werte, m?: ObjektModell): boolean {
  if (f.nurMit && !merkmal(f.nurMit)) return false;
  return Object.entries(f.wenn ?? {}).every(([k, erlaubt]) => {
    const bezug = m?.felder.find((x) => x.name === k);
    return String(werte[k] ?? '').split(',').some((w) => erlaubt.includes(w) || (erlaubt.includes('eigen') && !!w && !!bezug?.eigeneWerte && !bezug.optionen!.some((o) => o.wert === w)));
  });
}

export function leerwert(f: Feld): Wert {
  if (f.erbt) return null;   // leer = geerbt (kern/erben.ts)
  if (f.art === 'zahl' || f.art === 'verweis' || f.art === 'baustein') return null;
  if (f.art === 'ja_nein') return false;
  if (f.art === 'auswahl') return f.optionen![0]!.wert;
  return '';
}

/** Die eine Schreibweise aus einer Gleichsetz-Tabelle (Groß/klein und ein Punkt am Ende zählen nicht) – sonst der Text selbst. */
export const gleichgesetzt = (t: string, tabelle: Record<string, string>) => tabelle[t.toLowerCase().replace(/\.$/, '').trim()] ?? t;

// Zahlen, wie man sie hier schreibt: Komma als Dezimalzeichen, Punkte als Tausender („850.000,00“, „850.000“); ohne Komma bleibt ein einzelner
// Punkt Dezimalpunkt („3.5“, „52.50“). Der eine Leser für alle Eingabefelder – Oberfläche, Fachmodule und Server.
/** Zahl aus einer Eingabe – null, wenn nichts dasteht, NaN, wenn es keine Zahl ist. */
export function zahlLesen(roh: unknown): number | null {
  if (typeof roh === 'number') return roh;
  const t = String(roh ?? '').replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'));
  // eine Tausendergruppe beginnt nie mit 0: „0.125“ ist ein Achtel
  return /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '')) : Number(t);
}
/** Zahl größer als 0 aus einer Eingabe – sonst null (Flächen, Anzahlen, Löhne). */
export const positiveZahl = (roh: unknown): number | null => { const n = zahlLesen(roh); return n != null && Number.isFinite(n) && n > 0 ? n : null; };

export function pruefeFeld(f: Feld, roh: unknown): Wert {
  if (f.erbt && (roh === null || roh === undefined || roh === '')) return null;   // zurück auf den geerbten Wert
  switch (f.art) {
    case 'zahl': {
      if (roh === null || roh === '' || roh === undefined) return null;
      const z = zahlLesen(roh) ?? NaN;
      if (!Number.isFinite(z)) throw new Error('Bitte eine Zahl eintragen');
      return z;
    }
    case 'ja_nein':
      return roh === true || roh === 'true';
    case 'datum': {
      if (roh === null || roh === '' || roh === undefined) return '';
      const t = String(roh);   // gespeichert wird JJJJ-MM-TT; Eingaben wie „27.11.26“ wandelt das Eingabefeld (kern/datum.ts)
      const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
      if (!d || new Date(`${t}T00:00:00Z`).toISOString().slice(0, 10) !== t) throw new Error('Bitte ein Datum eintragen (TT.MM.JJJJ)');
      return t;
    }
    case 'zeitpunkt': {
      if (roh === null || roh === '' || roh === undefined) return '';
      const t = String(roh);
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t) || Number.isNaN(Date.parse(t))) throw new Error('Zeitpunkt erwartet (JJJJ-MM-TTThh:mm)');
      return t;
    }
    case 'verweis': case 'baustein': {
      if (roh === null || roh === '' || roh === undefined) return null;
      if (typeof roh !== 'string' || !KENNUNG.test(roh)) throw new Error('Ungültiger Verweis');
      return roh.toLowerCase();
    }
    case 'mehrfach': {
      if (roh !== null && roh !== undefined && typeof roh !== 'string') throw new Error('Auswahl erwartet');
      const teile = (roh ?? '').split(',').filter(Boolean);
      // mehrere Verweise (Feld mit „ziel“, z. B. Bauleitung vor Ort): Kennungen, jede einmal
      if (f.ziel) { const k = (w: string) => (f.zustaendig && w.startsWith('s:') ? w.slice(2) : f.teams ? w.replace(/^-?(t:)?/, '') : w);   // s: „sieht es“ (To-dos)
        if (teile.some((w) => !KENNUNG.test(k(w)))) throw new Error('Ungültiger Verweis');
        // zuständig ist immer genau eine Person (Entscheidung 18.12.2026) – mehr als eine gibt es nicht
        if (f.zustaendig && teile.filter((w) => !w.startsWith('s:') && !/^-?t:|^-/.test(w)).length > 1) throw new Error('Zuständig ist immer genau eine Person');
        return [...new Set(teile.map((w) => w.toLowerCase()))].join(','); }
      if (teile.some((w) => !f.optionen!.some((o) => o.wert === w))) throw new Error('Bitte Einträge aus der Liste wählen');
      return f.optionen!.filter((o) => teile.includes(o.wert)).map((o) => o.wert).join(',');
    }
    case 'schlagworte': {   // freie Stichwörter, gespeichert als „a, b“ – ohne Doppelte (Groß/klein gleich)
      if (roh !== null && roh !== undefined && typeof roh !== 'string') throw new Error('Text erwartet');
      const aus: string[] = [];
      for (const x of (roh ?? '').replace(/;/g, ',').split(',')) { const t = x.replace(/\s+/g, ' ').trim(); if (t && !aus.some((y) => y.toLowerCase() === t.toLowerCase())) aus.push(t); }
      const s = aus.join(', '); if (s.length > 2000) throw new Error('Höchstens 2000 Zeichen'); return s;
    }
    case 'auswahl': {
      const w0 = String(roh ?? '').replace(/\s+/g, ' ').trim(), w = f.gleichsetzen ? gleichgesetzt(w0, f.gleichsetzen) : w0;
      if (f.optionen!.some((o) => o.wert === w)) return w;
      if ((f.eigeneWerte || f.optionenAus) && w && w.length <= 60) return w;
      throw new Error('Bitte einen Eintrag aus der Liste wählen');
    }
    default: {
      if (roh !== null && roh !== undefined && typeof roh !== 'string' && typeof roh !== 'number') throw new Error('Text erwartet');
      const grenze = f.grenze ?? (f.art === 'langtext' ? 20000 : 300);
      let t = String(roh ?? '');
      t = f.art === 'langtext' ? t.replace(/\r\n/g, '\n').trimEnd() : t.replace(/\s+/g, ' ').trim();
      if (t.length > grenze) throw new Error(`Höchstens ${grenze} Zeichen`);
      if (f.klein) t = t.toLowerCase();
      if (f.gleichsetzen) t = gleichgesetzt(t, f.gleichsetzen);
      if (f.art === 'email' && t && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) throw new Error('Das ist keine gültige E-Mail-Adresse');
      return t;
    }
  }
}

/**
 * Prüft und bereinigt Eingaben anhand des Modells.
 * vollstaendig = true: alle Felder werden gesetzt (Anlegen), sonst nur die übergebenen (Ändern).
 */
export function pruefeWerte(m: ObjektModell, roh: Record<string, unknown> | undefined, vollstaendig: boolean): Werte {
  const aus: Werte = {};
  const fehler: Record<string, string> = {};
  const ein = roh ?? {};
  for (const k of Object.keys(ein)) {
    if (!m.felder.some((f) => f.name === k)) fehler[k] = `Unbekanntes Feld „${k}“`;
  }
  for (const f of m.felder) {
    const da = Object.prototype.hasOwnProperty.call(ein, f.name);
    if (!da && !vollstaendig) continue;
    try {
      const w = da ? pruefeFeld(f, ein[f.name]) : leerwert(f);
      // ein errechnetes Pflichtfeld (Gebäudemodell: „Raum gehört zum Geschoss“ steht als Beziehung mit Beleg) darf leer ankommen – sein Wert
      // folgt am Ende des Vorgangs aus der Beziehung; dass er dann da ist, prüft die Regel, die ihn errechnet
      if (f.pflicht && !f.errechnet && (w === '' || w === null)) throw new Error(`„${f.titel}“ darf nicht leer sein`);
      aus[f.name] = w;
    } catch (e) {
      fehler[f.name] = (e as Error).message;
    }
  }
  if (Object.keys(fehler).length) throw new Eingabefehler(fehler);
  return aus;
}

/** Summe einer Menge über die gezeigten Einträge, je Einheit (leere Mengen zählen nicht). Nur wenn es eine Einheit ist,
 *  ist die Summe sinnvoll – die Tabelle zeigt sie dann; bei mehreren nennt sie „Einheiten gemischt“. */
export function mengenSumme(werte: Werte[], f: Feld): { einheit: string; summe: number; anzahl: number }[] {
  const je = new Map<string, { summe: number; anzahl: number }>();
  for (const w of werte) {
    const x = w[f.name];
    if (typeof x !== 'number' || !Number.isFinite(x)) continue;
    const e = String(w[f.einheit ?? ''] ?? '');
    const s = je.get(e) ?? je.set(e, { summe: 0, anzahl: 0 }).get(e)!;
    s.summe += x; s.anzahl++;
  }
  return [...je].map(([einheit, s]) => ({ einheit, summe: Math.round(s.summe * 1000) / 1000, anzahl: s.anzahl }));
}

/** Nummer ohne führende Nullen und in Großbuchstaben – so vergleicht „eindeutig je …“ (z. B. „1“ = „01“). */
export const ohneNullen = (n: unknown): string => { const t = String(n ?? '').trim().toUpperCase(); return t.replace(/^0+(?=.)/, ''); };

/** Die nächste freie Nummer: höchste Zahl am Anfang + 1, mit so vielen Stellen (wie bisher, nicht „Anzahl + 1“ – das ergab doppelte). */
export const naechsteLaufnummer = (nummern: unknown[], stellen = 2): string =>
  String(Math.max(0, ...nummern.map((n) => Number(/^\s*(\d+)/.exec(String(n ?? ''))?.[1] ?? 0))) + 1).padStart(stellen, '0');

/** Der nächste Name einer Reihe: „Anbau 3“, „AW 2“ (ohne Wort: nur die Zahl) – Anzahl + 1, aber nie ein Name, den es schon gibt: Ist der erste
 *  gelöscht oder storniert, geht es nach der höchsten Zahl weiter (29.12.2026). */
export function naechsterName(wort: string, namen: unknown[]): string {
  const vorn = wort ? `${wort} ` : '', zahlen = namen.map((n) => String(n ?? '').trim()).filter((n) => n.startsWith(vorn)).map((n) => n.slice(vorn.length)).filter((n) => /^\d+$/.test(n)).map(Number);
  return `${vorn}${Math.max(namen.length, ...zahlen) + 1}`;
}

/** Werte für eine Kopie (Duplizieren, „Erneut bearbeiten“): ohne eindeutige Felder und ohne die, die nicht mitkopiert werden –
 *  für sie gilt dann die Vorgabe für Neues bzw. die nächste freie Nummer. */
export function kopieWerte(m: ObjektModell, werte: Werte): Werte {
  const w = { ...werte };
  for (const f of m.felder) if (f.eindeutig || f.nichtKopieren) delete w[f.name];
  return w;
}

/** Reihenfolge der Felder in Karte und Fenster „anlegen“: die mit kartenZuerst vorn, sonst wie im Modell. */
export const kartenFolge = <F extends { kartenZuerst?: boolean }>(l: F[]): F[] => [...l.filter((f) => f.kartenZuerst), ...l.filter((f) => !f.kartenZuerst)];
