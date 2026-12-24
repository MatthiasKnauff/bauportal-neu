// Modul Gebäudemodell: Gebäude, Geschosse, Räume, Aufbauten mit Schichten und Bauteile (mit Kostengruppe nach DIN 276)
// in Versionen – gespeist aus IFC, von Hand und aus dem Gebäudewissen.
import { ZWECKE } from '../gebaeudewissen/fragen';
import type { Beipackzettel } from '../../kern/modul';
import type { Feld, ObjektModell } from '../../kern/modell';
import { PROJEKTARBEIT } from '../../kern/rechte';
import { GEHOERT_ZU, GRENZT_AN, WISSEN_OBJEKTE } from './wissenmodell';

// Das Gebäudemodell: Gebäude → Geschosse → Räume und Bauteile.
// Es darf ungenau beginnen oder leer bleiben. Jeder Wert trägt seine Herkunft (von Hand, aus IFC, geschätzt …) –
// das führt der Kern für alle Objekte, hier wird es zuerst gebraucht.
// Quellen (IFC, 2D-Pläne, Listen) und Abnehmer (Termine, Kosten, AVA) hängen sich später an diese Objekte.
const rechte = PROJEKTARBEIT;
const zusammenhang: Feld[] = [
  { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
  { name: 'version', titel: 'Version', art: 'verweis', ziel: 'version', pflicht: true },
];
const basis = { projektFeld: 'projekt', jeProjekt: true, versionsBereich: 'gebaeudemodell', rechte };

const wahl = (...paare: [string, string][]) => [{ wert: '', titel: 'noch offen' }, ...paare.map(([wert, titel]) => ({ wert, titel }))];
// Hierarchie der Fragen (Wunsch 20.12.2026): Was frühere Antworten ausschließen, erscheint gar nicht – Stellschraube „wenn“ am Feld
// (die Frage fällt weg) und an der Option (nur diese Antwort fällt weg). Die Hausregeln rechnen für weggefallene Fragen mit ihrer Vorgabe.
const nur = (o: { wert: string; titel: string }[], wenn: Record<string, string[]>, ...werte: string[]) => o.map((x) => (werte.includes(x.wert) ? { ...x, wenn } : x));
const GENEIGT = ['', 'sattel', 'walm', 'pult'], MIT_DACH = ['', 'ausgebaut', 'kalt'], FLACH = ['', 'nichts', 'staffel'];
// Maßnahmen, bei denen ein Bestand da ist – nur dann gelten die Fragen der Gruppe „Bestand“
const NEU = ['', 'neubau', 'anbau', 'aufstockung'];
const IM_BESTAND = ['anbau', 'aufstockung', 'umbau', 'wohnungssanierung', 'kernsanierung', 'energetisch', 'instandsetzung', 'innenausbau', 'abbruch', 'dachausbau'];
/** Gebäudearten mit mehreren Geschossen und Treppenhaus – dort kann ein Aufzug nötig sein (Frage, keine Vorgabe: Entscheidung 21.12.2026) */
const MIT_AUFZUG = ['mfh', 'wohn_geschaeft', 'buero', 'bildung', 'gesundheit', 'handel', 'sonder'];


/** Gebäudearten – wie bisher als Kacheln (grafische Gebäudeauswahl): Zeichen, Name und wofür sie steht */
const NUTZUNGEN = [
  { wert: '', titel: 'noch offen' },
  { wert: 'efh', titel: 'Ein-/Zweifamilienhaus', zeichen: '🏠', beschreibung: 'auch Doppel-, Reihenhaus' },
  { wert: 'mfh', titel: 'Mehrfamilienhaus', zeichen: '🏢', beschreibung: 'Wohnungen, Wohnanlage' },
  { wert: 'wohnung', titel: 'Wohnung', zeichen: '🚪', beschreibung: 'einzelne Wohnung, Etage im Mehrfamilienhaus' },
  { wert: 'wohn_geschaeft', titel: 'Wohn- und Geschäftshaus', zeichen: '🏬', beschreibung: 'Laden/Praxis unten, Wohnen oben' },
  { wert: 'buero', titel: 'Büro / Verwaltung', zeichen: '🏛️', beschreibung: 'Büro, Rathaus, Praxis' },
  { wert: 'bildung', titel: 'Schule / Kita', zeichen: '🏫', beschreibung: 'Bildung, Betreuung' },
  { wert: 'gesundheit', titel: 'Pflege / Gesundheit', zeichen: '🏥', beschreibung: 'Heim, Klinik, betreutes Wohnen' },
  { wert: 'gewerbe', titel: 'Halle / Gewerbe', zeichen: '🏭', beschreibung: 'Werkstatt, Lager, Produktion' },
  { wert: 'handel', titel: 'Handel / Gastro / Hotel', zeichen: '🛒', beschreibung: 'Markt, Restaurant, Beherbergung' },
  { wert: 'tier', titel: 'Tierheim / Tierhaltung', zeichen: '🐾', beschreibung: 'Tierheim, Hundepension, Tierarztpraxis' },
  { wert: 'sonder', titel: 'Sonderbau / Sonstiges', zeichen: '🏟️', beschreibung: 'Feuerwehr, Sport, Kirche' },
  { wert: 'garage', titel: 'Garage / Tiefgarage', zeichen: '🚗', beschreibung: 'auch Carport, Parkhaus' },
  { wert: 'landwirtschaft', titel: 'Landwirtschaft', zeichen: '🌾', beschreibung: 'Stall, Scheune, Maschinenhalle' }];
/** Bauteilgruppen: was im Bestand erneuert, neu gebaut oder zurückgebaut wird (Entscheidung 21.12.2026); „haustechnik“ nur noch für alte Antworten */
export const BEREICHE = [
  { wert: 'rohbau', titel: 'Tragwerk, Wände, Decken (Rohbau)' }, { wert: 'dach', titel: 'Dach' }, { wert: 'fassade', titel: 'Fassade, Dämmung' },
  { wert: 'fenster', titel: 'Fenster, Außentüren' }, { wert: 'tueren', titel: 'Innentüren' }, { wert: 'boeden', titel: 'Böden (Estrich, Belag)' },
  { wert: 'waende', titel: 'Oberflächen Wände, Decken' }, { wert: 'baeder', titel: 'Bäder, Sanitär' }, { wert: 'kuechen', titel: 'Küchen' },
  { wert: 'heizung', titel: 'Heizung' }, { wert: 'elektro', titel: 'Elektro, Daten, Rauchmelder' }, { wert: 'lueftung', titel: 'Lüftung' },
  { wert: 'keller', titel: 'Keller' }, { wert: 'barrierefrei', titel: 'Treppenhaus, Aufzug' }, { wert: 'brandschutz', titel: 'Brandschutz' },
  { wert: 'schadstoffe', titel: 'Schadstoffe' }, { wert: 'aussenanlagen', titel: 'Außenanlagen' }, { wert: 'tiefgarage', titel: 'Tiefgarage' },
  { wert: 'haustechnik', titel: 'Haustechnik (alt)' },
];

// Das Gebäude trägt auch Angaben zu Größe, Bauweise, Technik und Bestand (früher Antworten des Assistenten, der am 24.12.2026 weggefallen ist).
// „Wissen“ rechnet aus Größe, Dach und Keller die Hülle (schaetzung.ts), der Planungsassistent des Bauzeitenplans liest die Maßnahme.
export const gebaeude: ObjektModell = {
  ...basis, name: 'gebaeude', titel: 'Gebäude', titelMehrzahl: 'Gebäude', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Gebäude' },
    { name: 'nutzung', titel: 'Gebäudeart', art: 'auswahl', kacheln: true, inListe: true, breite: 190, gruppe: 'Gebäude', optionen: NUTZUNGEN },
    // Neubau: das Flächenprogramm des Assistenten (JSON: Nutzung, Zimmer, Anzahl, m² je Einheit) – daraus folgen Größe und Mengen des Hauses
    { name: 'programm', titel: 'Flächenprogramm', art: 'text', grenze: 4000, verborgen: true },
    { name: 'massnahme', titel: 'Maßnahme (mehrere möglich)', art: 'mehrfach', inListe: true, breite: 190, gruppe: 'Gebäude', optionen: [
      { wert: 'neubau', titel: 'Neubau' }, { wert: 'anbau', titel: 'Anbau' }, { wert: 'aufstockung', titel: 'Aufstockung' }, { wert: 'umbau', titel: 'Umbau / Umnutzung' },
      { wert: 'wohnungssanierung', titel: 'Wohnungssanierung' }, { wert: 'kernsanierung', titel: 'Kernsanierung' }, { wert: 'energetisch', titel: 'Energetische Sanierung' },
      { wert: 'instandsetzung', titel: 'Instandsetzung' }, { wert: 'innenausbau', titel: 'Innenausbau' }, { wert: 'abbruch', titel: 'Abbruch / Rückbau' },
      { wert: 'dachausbau', titel: 'Dachgeschossausbau' }, { wert: 'aussenanlagen', titel: 'Außenanlagen' },
    ] },
    // Was im Bestand erneuert wird (21.12.2026, vorher „Betroffene Bereiche“): leer bei Kern-/Wohnungssanierung = Bäder, Elektro, Böden, Wände/Decken
    // Bauteiltabelle (Entscheidung 21.12.2026): je Bauteilgruppe bleibt · erneuern · neu · Rückbau – „erneuern“ (mit Rückbau des Alten) steht hier,
    // „neu“ (ohne Rückbau, kommt dazu) und „Rückbau“ (fällt ersatzlos weg) in den beiden Feldern danach; was in keinem steht, bleibt
    { name: 'bereiche', titel: 'Was wird im Bestand erneuert?', art: 'mehrfach', gruppe: 'Gebäude', wenn: { massnahme: IM_BESTAND }, optionen: BEREICHE },
    { name: 'bereiche_neu', titel: 'Was kommt im Bestand neu dazu?', art: 'mehrfach', gruppe: 'Gebäude', wenn: { massnahme: IM_BESTAND }, optionen: BEREICHE },
    { name: 'bereiche_rueckbau', titel: 'Was fällt ersatzlos weg (Rückbau)?', art: 'mehrfach', gruppe: 'Gebäude', wenn: { massnahme: IM_BESTAND }, optionen: BEREICHE },
    { name: 'nutzung_vorher', titel: 'Gebäudeart bisher (Nutzungsänderung)', art: 'auswahl', gruppe: 'Gebäude', wenn: { massnahme: ['umbau'] }, optionen: NUTZUNGEN },
    { name: 'aufzug', titel: 'Aufzug', art: 'ja_nein', gruppe: 'Technik und Ausbau', wenn: { nutzung: MIT_AUFZUG } },
    // sanierte Wohnungen (21.12.2026): Fläche je Wohnung, Kosten wahlweise je Wohnung getrennt
    { name: 'saniert_flaechen', titel: 'Flächen der sanierten Wohnungen bzw. des Ausbaus in m² (je Wohnung, mit Komma – leer: das ganze Gebäude)', art: 'text', gruppe: 'Bestand', wenn: { massnahme: ['wohnungssanierung', 'kernsanierung', 'innenausbau', 'instandsetzung', 'umbau', 'dachausbau'] } },
    { name: 'je_wohnung', titel: 'Kosten je Wohnung getrennt ausweisen', art: 'ja_nein', gruppe: 'Bestand', wenn: { massnahme: ['wohnungssanierung', 'kernsanierung', 'innenausbau', 'instandsetzung', 'umbau'] } },
    // der Anbau als eigener kleiner Neubau (21.12.2026): eigene Fläche, Geschosse, Keller, Dach – Bauweise wie das Gebäude
    { name: 'anbau_flaeche', titel: 'Anbau: Wohn-/Nutzfläche in m²', art: 'zahl', gruppe: 'Anbau', wenn: { massnahme: ['anbau'] } },
    { name: 'anbau_geschosse', titel: 'Anbau: Geschosse', art: 'zahl', gruppe: 'Anbau', wenn: { massnahme: ['anbau'] } },
    { name: 'anbau_keller', titel: 'Anbau: Keller / Gründung', art: 'auswahl', gruppe: 'Anbau', wenn: { massnahme: ['anbau'] }, optionen: wahl(['ohne', 'kein Keller – Bodenplatte'], ['wu', 'Keller aus WU-Beton'], ['gemauert', 'Keller gemauert']) },
    { name: 'anbau_dachform', titel: 'Anbau: Dach', art: 'auswahl', gruppe: 'Anbau', wenn: { massnahme: ['anbau'] }, optionen: wahl(['flach', 'Flachdach'], ['pult', 'Pultdach'], ['sattel', 'Satteldach']) },
    // die Aufstockung wie der Anbau als eigener Teil (Entscheidung 21.12.2026), Holz- oder Massivbau – das alte Dach wird abgebrochen
    { name: 'aufstockung_flaeche', titel: 'Aufstockung: Wohn-/Nutzfläche in m²', art: 'zahl', gruppe: 'Aufstockung', wenn: { massnahme: ['aufstockung'] } },
    { name: 'aufstockung_geschosse', titel: 'Aufstockung: Geschosse', art: 'zahl', gruppe: 'Aufstockung', wenn: { massnahme: ['aufstockung'] } },
    { name: 'aufstockung_bauweise', titel: 'Aufstockung: Bauweise', art: 'auswahl', gruppe: 'Aufstockung', wenn: { massnahme: ['aufstockung'] }, optionen: wahl(['holzrahmen', 'Holzrahmenbau'], ['brettsperrholz', 'Brettsperrholz'], ['massiv', 'Massivbau']) },
    { name: 'aufstockung_dachform', titel: 'Aufstockung: Dach', art: 'auswahl', gruppe: 'Aufstockung', wenn: { massnahme: ['aufstockung'] }, optionen: wahl(['flach', 'Flachdach'], ['pult', 'Pultdach'], ['sattel', 'Satteldach']) },
    { name: 'denkmal', titel: 'Denkmal', art: 'ja_nein', gruppe: 'Gebäude' },
    { name: 'wohnflaeche', titel: 'Wohn-/Nutzfläche in m²', art: 'zahl', gruppe: 'Größe' },
    { name: 'einheiten', titel: 'Einheiten (Wohnungen, Mieteinheiten)', art: 'zahl', gruppe: 'Größe' },
    { name: 'zwecke', titel: 'Wofür gebraucht', art: 'mehrfach', optionen: ZWECKE.map(({ wert, titel }) => ({ wert, titel })), verborgen: true },   // gewählt im Assistenten: Danach richtet sich, was er fragt
    { name: 'geschosszahl', titel: 'Geschosse (ohne Keller und Dach)', art: 'zahl', gruppe: 'Größe' },
    // danach richtet sich, wie viel Außenwand ein Wohngebäude hat (module/gebaeudewissen/flaechen.ts)
    { name: 'nachbarn', titel: 'Nachbarhäuser direkt angebaut', art: 'auswahl', gruppe: 'Größe', wenn: { nutzung: ['efh', 'mfh'] }, optionen: wahl(['frei', 'keins – freistehend'], ['eins', 'eins (Doppelhaus, Reihenende)'], ['zwei', 'zwei (Reihenmitte, Baulücke)']) },
    { name: 'bgf', titel: 'Brutto-Grundfläche in m²', art: 'zahl', inListe: true, breite: 150, gruppe: 'Größe' },
    { name: 'bri', titel: 'Brutto-Rauminhalt in m³', art: 'zahl', inListe: true, breite: 150, gruppe: 'Größe' },
    { name: 'raumhoehe', titel: 'Raumhöhe in m', art: 'zahl', gruppe: 'Größe' },
    { name: 'dach_oben', titel: 'Über dem obersten Geschoss', art: 'auswahl', gruppe: 'Größe', optionen: wahl(['ausgebaut', 'ausgebautes Dach'], ['kalt', 'kaltes Dach'], ['nichts', 'nichts (Flachdach)'], ['staffel', 'Staffelgeschoss (zurückgesetzt, eigenes Flachdach)']) },
    { name: 'keller', titel: 'Keller / Gründung', art: 'auswahl', gruppe: 'Bauweise', optionen: wahl(['ohne', 'kein Keller – Bodenplatte'], ['wu', 'Keller aus WU-Beton'], ['gemauert', 'Keller gemauert mit Abdichtung'], ['fertig', 'Fertigkeller']) },
    { name: 'kellernutzung', titel: 'Kellernutzung', art: 'auswahl', gruppe: 'Bauweise', wenn: { keller: ['wu', 'gemauert', 'fertig'] }, optionen: wahl(['nutz', 'Nutzkeller (ungedämmt, Kellerfenster)'], ['wohn', 'Wohnkeller (gedämmt, Lichtschächte)']) },
    { name: 'tragwerk', titel: 'Tragwerk', art: 'auswahl', gruppe: 'Bauweise', optionen: wahl(['massiv', 'Massivbau (Mauerwerk)'], ['stahlbeton', 'Stahlbeton'], ['holzrahmen', 'Holzrahmenbau'], ['brettsperrholz', 'Brettsperrholz'], ['gemischt', 'gemischt']) },
    { name: 'dachform', titel: 'Dachform', art: 'auswahl', gruppe: 'Bauweise', optionen: nur(nur(wahl(['sattel', 'Satteldach'], ['walm', 'Walmdach'], ['pult', 'Pultdach'], ['flach', 'Flachdach']), { dach_oben: MIT_DACH }, 'sattel', 'walm', 'pult'), { dach_oben: FLACH }, 'flach') },
    { name: 'dachdeckung', titel: 'Dachdeckung', art: 'auswahl', gruppe: 'Bauweise', optionen: nur(nur(wahl(['ziegel', 'Dachziegel / Betondachstein'], ['schiefer', 'Schiefer'], ['bitumen', 'Bitumenbahnen'], ['kunststoff', 'Kunststoffbahnen'], ['gruen', 'Gründach'], ['metall', 'Metall (Stehfalz)']), { dachform: GENEIGT }, 'ziegel', 'schiefer', 'metall'), { dachform: ['', 'flach'] }, 'bitumen', 'kunststoff', 'gruen') },
    { name: 'fassade', titel: 'Fassade', art: 'auswahl', gruppe: 'Bauweise', optionen: nur(wahl(['putz', 'Putzfassade'], ['wdvs', 'WDVS mit Putz'], ['klinker', 'Klinker'], ['vhf', 'vorgehängt hinterlüftet'], ['holz', 'Holzfassade'], ['keine', 'keine Arbeiten']), { tragwerk: ['', 'massiv', 'stahlbeton', 'gemischt'] }, 'putz') },
    { name: 'fenster', titel: 'Fenster', art: 'auswahl', gruppe: 'Bauweise', optionen: wahl(['kunststoff', 'Kunststoff'], ['holz', 'Holz'], ['holzalu', 'Holz-Alu'], ['alu', 'Aluminium']) },
    { name: 'fensteranteil', titel: 'Fensterflächen', art: 'auswahl', gruppe: 'Bauweise', optionen: wahl(['normal', 'üblich'], ['gross', 'groß, bodentiefe Fenster']) },
    { name: 'dachfenster', titel: 'Dachflächenfenster (Anzahl)', art: 'zahl', gruppe: 'Bauweise', wenn: { dach_oben: ['ausgebaut'] } },
    { name: 'balkon', titel: 'Balkon / Terrasse', art: 'auswahl', gruppe: 'Bauweise', optionen: wahl(['keine', 'keine'], ['terrasse', 'Terrasse am Haus'], ['balkon', 'Balkon je Wohnung'], ['beides', 'Terrasse und Balkone']) },
    { name: 'garage', titel: 'Garage / Carport', art: 'auswahl', gruppe: 'Bauweise', wenn: { massnahme: ['neubau', 'anbau'] }, optionen: wahl(['keine', 'keine'], ['carport', 'Carport'], ['garage', 'Fertiggarage'], ['doppel', 'Doppelgarage']) },
    { name: 'heizung', titel: 'Wärmeerzeuger', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: nur(wahl(['bleibt', 'unverändert'], ['wp_luft', 'Luft-Wasser-Wärmepumpe'], ['wp_sole', 'Sole-Wärmepumpe mit Erdsonden'], ['gas', 'Gas-Brennwert'], ['fernwaerme', 'Fernwärme'], ['pellet', 'Pelletkessel']), { massnahme: IM_BESTAND }, 'bleibt') },
    { name: 'kamin', titel: 'Kaminofen mit Schornstein', art: 'auswahl', gruppe: 'Technik und Ausbau', wenn: { heizung: ['', 'wp_luft', 'wp_sole', 'fernwaerme', 'bleibt'] }, optionen: wahl(['nein', 'nein'], ['ja', 'ja']) },
    { name: 'lueftung', titel: 'Lüftung', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: wahl(['fenster', 'Fensterlüftung'], ['dezentral', 'dezentrale Geräte'], ['zentral', 'zentral mit Wärmerückgewinnung']) },
    { name: 'waermeverteilung', titel: 'Wärmeverteilung', art: 'auswahl', gruppe: 'Technik und Ausbau', wenn: { heizung: ['', 'wp_luft', 'wp_sole', 'gas', 'fernwaerme', 'pellet'] }, optionen: wahl(['fbh', 'Fußbodenheizung'], ['heizkoerper', 'Heizkörper']) },
    { name: 'pv', titel: 'Photovoltaik', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: wahl(['keine', 'keine'], ['pv', 'PV-Anlage'], ['pv_speicher', 'PV mit Speicher']) },
    { name: 'estrich', titel: 'Estrich', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: wahl(['zement', 'Zementestrich'], ['calciumsulfat', 'Calciumsulfat-Fließestrich'], ['trocken', 'Trockenestrich']) },
    { name: 'innenausbau', titel: 'Wände und Decken innen', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: wahl(['putz', 'Innenputz'], ['trockenbau', 'Trockenbau'], ['beides', 'Putz und Trockenbau']) },
    { name: 'bodenbelag', titel: 'Bodenbelag', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: wahl(['parkett', 'Parkett'], ['massivparkett', 'Massivparkett'], ['vinyl', 'Vinyl / Designbelag'], ['teppich', 'Teppich'], ['fliesen', 'Fliesen']) },
    // Neu 20.12.2026 (Konzept Kostenberechnung): was die Hausregeln für das ganze Haus brauchen – jede Frage hat eine Vorgabe
    { name: 'baeder', titel: 'Bäder', art: 'zahl', gruppe: 'Technik und Ausbau' },
    { name: 'badausstattung', titel: 'Ausstattung der Bäder', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: wahl(['standard', 'Standard'], ['barrierefrei', 'barrierefrei / gehoben']) },
    { name: 'wc', titel: 'Gäste-WC', art: 'zahl', gruppe: 'Technik und Ausbau' },
    { name: 'treppe', titel: 'Treppen', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: wahl(['beton', 'Stahlbeton mit Belag'], ['holz', 'Holz'], ['stahl', 'Stahl']) },
    { name: 'sonnenschutz', titel: 'Sonnenschutz', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: wahl(['keiner', 'keiner'], ['rollladen', 'Rollläden'], ['raffstore', 'Raffstores']) },
    { name: 'elektro', titel: 'Elektro-Ausstattung', art: 'auswahl', gruppe: 'Technik und Ausbau', optionen: wahl(['einfach', 'einfach'], ['mittel', 'mittel'], ['gehoben', 'gehoben'], ['smarthome', 'Smart Home']) },
    { name: 'bodenklasse', wenn: { massnahme: NEU }, titel: 'Baugrund', art: 'auswahl', gruppe: 'Baustelle', optionen: wahl(['leicht', 'leicht lösbar'], ['mittel', 'mittelschwer lösbar'], ['schwer', 'schwer lösbar / Fels']) },
    { name: 'grundwasser', titel: 'Grundwasser im Bereich des Kellers', art: 'auswahl', gruppe: 'Baustelle', wenn: { keller: ['', 'wu', 'gemauert', 'fertig'] }, optionen: wahl(['nein', 'nein'], ['ja', 'ja']) },
    { name: 'entsorgung', wenn: { massnahme: NEU }, titel: 'Boden entsorgen als', art: 'auswahl', gruppe: 'Baustelle', optionen: wahl(['z0', 'Z0'], ['z11', 'Z1.1'], ['z12', 'Z1.2'], ['z2', 'Z2']) },
    { name: 'baustelle', wenn: { massnahme: NEU }, titel: 'Lage der Baustelle', art: 'auswahl', gruppe: 'Baustelle', optionen: wahl(['frei', 'frei'], ['luecke', 'Baulücke'], ['hang', 'Hang']) },
    { name: 'aussenanlagen', titel: 'Außenanlagen mitrechnen (KG 500)', art: 'auswahl', gruppe: 'Baustelle', optionen: wahl(['nein', 'nein'], ['ja', 'ja']) },
    { name: 'erschliessung', titel: 'Öffentliche Erschließung mitrechnen (KG 220)', art: 'auswahl', gruppe: 'Baustelle', optionen: wahl(['nein', 'nein'], ['ja', 'ja']) },
    // nur wenn im Bestand der Keller erneuert wird (Wunsch 21.12.2026: sonst stört die Frage) – steht im Schritt „Dach und Keller“
    { name: 'tg_stellplaetze', titel: 'Tiefgarage: Stellplätze', art: 'zahl', gruppe: 'Bestand', wenn: { massnahme: IM_BESTAND, bereiche: ['tiefgarage'] } },
    { name: 'bestandskeller', titel: 'Was passiert mit dem Keller?', art: 'auswahl', gruppe: 'Bestand', wenn: { massnahme: IM_BESTAND, bereiche: ['keller'] }, optionen: wahl(['bleibt', 'keiner / unverändert'], ['aussen', 'von außen abdichten'], ['innen', 'von innen abdichten'], ['beides', 'außen und innen'], ['ausbau', 'abdichten und ausbauen']) },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung im Plan (IFC)', art: 'text', gruppe: 'Aus dem Plan' },
  ],
};

// Gebäudeteile (Bestand und Anbau, Aufstockung …): Das Gebäude ist der erste Teil. Ein weiterer Teil nennt nur, was bei
// ihm anders ist – leer heißt „wie das Hauptgebäude“ (Entscheidung 25.11.2026: eigene Einträge, erben vom ersten Teil).
const JE_TEIL = ['programm', 'geschosszahl', 'wohnflaeche', 'dach_oben', 'keller', 'tragwerk', 'dachform', 'dachdeckung', 'fassade', 'fenster', 'lueftung', 'waermeverteilung', 'estrich', 'innenausbau', 'bodenbelag'];
/** Temperaturzonen eines Raums. Die Schlüssel „19“ und „12“ sind die der Innentemperatur im Wärmeschutz-Nachweis (GEG: ≥ 19 °C, 12 bis < 19 °C). */
export const TEMPERATURZONEN = [{ wert: '', titel: 'noch offen' }, { wert: '19', titel: 'beheizt, ≥ 19 °C' }, { wert: '12', titel: 'niedrig beheizt, 12 bis < 19 °C' }, { wert: 'unbeheizt', titel: 'unbeheizt' }];

export const gebaeudeteil: ObjektModell = {
  ...basis, name: 'gebaeudeteil', titel: 'Gebäudeteil', titelMehrzahl: 'Gebäudeteile', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', pflicht: true, verborgen: true, errechnet: GEHOERT_ZU },
    { name: 'name', titel: 'Bezeichnung, z. B. Anbau', art: 'text', pflicht: true, gruppe: 'Gebäudeteil' },
    { name: 'lage', titel: 'Art', art: 'auswahl', gruppe: 'Gebäudeteil', optionen: wahl(['anbau', 'Anbau (neu)'], ['aufstockung', 'Aufstockung (neu, auf dem Bestand)'], ['neu', 'eigenes neues Gebäude'], ['bestand', 'Bestand']) },
    ...gebaeude.felder.filter((f) => JE_TEIL.includes(f.name)).map((f): Feld => ({ ...f, inListe: false, wenn: undefined,
      titel: f.art === 'zahl' ? `${f.titel} (leer: wie das Hauptgebäude)` : f.titel,
      ...(f.optionen ? { optionen: f.optionen.map((o) => (o.wert === '' ? { wert: '', titel: 'wie das Hauptgebäude' } : o)) } : {}) })),
    { name: 'reihe', titel: 'Reihenfolge', art: 'zahl', verborgen: true },
  ],
};

/** Das Feld „Zustand“ (neu · Bestand · Abbruch) an Geschoss, Raum, Aufbau und Bauteil – errechnet aus den Aussagen „gibt es“ je Zustand
 *  (Entscheidungen von Matthias, 23.12.2026: Entscheidung 7 und „wie beim Bauteil“). Ohne Aussage zählt ein Baustein als neu. */
const zustandFeld = (gruppe: string): Feld => ({ name: 'zustand', errechnet: 'gibt_es', titel: 'Zustand', art: 'auswahl', inListe: true, breite: 90, gruppe,
  optionen: [{ wert: '', titel: 'neu' }, { wert: 'bestand', titel: 'Bestand' }, { wert: 'abbruch', titel: 'Abbruch' }] });

export const geschoss: ObjektModell = {
  ...basis, name: 'geschoss', titel: 'Geschoss', titelMehrzahl: 'Geschosse', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', pflicht: true, inListe: true, breite: 200, gruppe: 'Geschoss', errechnet: GEHOERT_ZU },
    { name: 'name', titel: 'Bezeichnung, z. B. EG', art: 'text', pflicht: true, inListe: true, breite: 180, gruppe: 'Geschoss' },
    { name: 'ebene', errechnet: true, titel: 'Ebene (0 = Erdgeschoss, -1 = Keller)', art: 'zahl', inListe: true, breite: 90, gruppe: 'Geschoss' },
    { name: 'hoehe', errechnet: true, titel: 'Geschosshöhe in m', art: 'zahl', inListe: true, breite: 130, gruppe: 'Geschoss' },
    { name: 'flaeche', errechnet: true, titel: 'Brutto-Grundfläche in m²', art: 'zahl', inListe: true, breite: 150, gruppe: 'Geschoss' },
    zustandFeld('Geschoss'),
    // Umriss (Grundfläche in Metern, als WKT) und Höhenlage, soweit bekannt (22.12.2026) – aus Geodaten, Plan oder Aufmaß
    { name: 'umriss', errechnet: true, titel: 'Umriss (Grundfläche in Metern)', art: 'langtext', gruppe: 'Lage', zeilen: 2 },
    { name: 'unten', errechnet: true, titel: 'Unterkante in m', art: 'zahl', gruppe: 'Lage', spalte: true, breite: 110 },
    { name: 'oben', errechnet: true, titel: 'Oberkante in m', art: 'zahl', gruppe: 'Lage', spalte: true, breite: 110 },
    { name: 'kennung', titel: 'Kennung im Plan (IFC)', art: 'text', gruppe: 'Aus dem Plan' },
    // Flächen zwischen den Wänden, die kein Raum sind (im Grundriss Entf: „Kein Raum“ oder „Schacht“) – bleiben auch beim nächsten Einlesen
    // weg. JSON: [{ k: Kennung der Fläche, p: [x, y] in m, art: 'kein' | 'schacht' }]
    { name: 'ohne_raum', titel: 'Flächen ohne Raum (Grundriss)', art: 'text', verborgen: true },
  ],
};

export const raum: ObjektModell = {
  ...basis, name: 'raum', titel: 'Raum', titelMehrzahl: 'Räume', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'geschoss', titel: 'Geschoss', art: 'verweis', ziel: 'geschoss', pflicht: true, inListe: true, breite: 150, gruppe: 'Raum', errechnet: GEHOERT_ZU },
    { name: 'nummer', titel: 'Raumnummer', art: 'text', inListe: true, breite: 110, gruppe: 'Raum' },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 220, gruppe: 'Raum' },
    { name: 'nutzung', errechnet: true, titel: 'Nutzung', art: 'text', inListe: true, breite: 160, gruppe: 'Raum' },
    zustandFeld('Raum'),
    // die Wohnung oder Nutzungseinheit, zu der der Raum gehört (22.12.2026, wie IFC: eine Zone fasst Räume zusammen, ohne neue Ebene der Hierarchie)
    { name: 'zone', errechnet: { beziehung: 'gehoert_zu' }, titel: 'Wohnung / Nutzungseinheit', art: 'verweis', ziel: 'zone', gruppe: 'Raum', spalte: true, breite: 190 },
    { name: 'flaeche', errechnet: true, titel: 'Fläche in m²', art: 'zahl', inListe: true, breite: 110, gruppe: 'Maße' },
    { name: 'hoehe', errechnet: true, titel: 'Lichte Höhe in m', art: 'zahl', inListe: true, breite: 120, gruppe: 'Maße' },
    { name: 'umfang', errechnet: true, titel: 'Umfang in m', art: 'zahl', breite: 100, gruppe: 'Maße', spalte: true },
    // Konzept: „Ein Raum besitzt Raumeigenschaften wie Nutzung, Fläche, Volumen und Temperaturzone“ – daran hängt, was zur thermischen Hülle gehört
    { name: 'volumen', errechnet: true, titel: 'Volumen in m³', art: 'zahl', breite: 110, gruppe: 'Maße', spalte: true },
    { name: 'temperaturzone', errechnet: true, titel: 'Temperaturzone', art: 'auswahl', breite: 150, gruppe: 'Raum', spalte: true, optionen: TEMPERATURZONEN },
    // Raumbuch (wie bisher): Boden, Wand und Decke je Raum – gleiche Aufbauten werden je eine Zeile der Bauteile (module/gebaeudemodell/raumbuch.ts)
    { name: 'boden', errechnet: { beziehung: 'hat_aufbau', rolle: 'boden' }, titel: 'Boden', art: 'verweis', ziel: 'aufbau', nurWo: { art: 'bodenbelag' }, neuAnlegen: { art: 'bodenbelag', einheit: 'm2' }, gruppe: 'Raumbuch', breite: 200, spalte: true },
    { name: 'wand', errechnet: { beziehung: 'hat_aufbau', rolle: 'wand' }, titel: 'Wand', art: 'verweis', ziel: 'aufbau', nurWo: { art: 'wandbekleidung' }, neuAnlegen: { art: 'wandbekleidung', einheit: 'm2' }, gruppe: 'Raumbuch', breite: 200, spalte: true },
    { name: 'fliesen', errechnet: true, titel: 'Wand: Fliesen', art: 'auswahl', gruppe: 'Raumbuch', breite: 130, spalte: true,
      optionen: [{ wert: '', titel: 'ganze Wand' }, { wert: 'raumhoch', titel: 'raumhoch' }, { wert: '120', titel: 'bis 1,20 m' }, { wert: 'spritz', titel: 'Spritzbereich (4 m²)' }] },
    // die übrige Wand über den Fliesen (Entscheidung 23.12.2026: zwei Flächen am Raum) – nur, wenn die Wand nicht ganz gefliest ist
    { name: 'wand_rest', errechnet: { beziehung: 'hat_aufbau', rolle: 'wand_rest' }, titel: 'Wand, übrige (über den Fliesen)', art: 'verweis', ziel: 'aufbau', nurWo: { art: 'wandbekleidung' }, neuAnlegen: { art: 'wandbekleidung', einheit: 'm2' }, gruppe: 'Raumbuch', breite: 200, spalte: true, wenn: { fliesen: ['120', 'spritz'] } },
    { name: 'decke', errechnet: { beziehung: 'hat_aufbau', rolle: 'decke' }, titel: 'Decke', art: 'verweis', ziel: 'aufbau', nurWo: { art: 'deckenbekleidung' }, neuAnlegen: { art: 'deckenbekleidung', einheit: 'm2' }, gruppe: 'Raumbuch', breite: 200, spalte: true },
    { name: 'kennung', titel: 'Kennung im Plan (IFC)', art: 'text', gruppe: 'Aus dem Plan' },
    // Raum aus einer Fläche zwischen den Wänden (aus den Wänden ermittelt oder im Grundriss mit „＋ Raum“ angenommen): ein Punkt darin, „x,y“ in m
    { name: 'punkt', titel: 'Lage im Grundriss', art: 'text', verborgen: true },
  ],
};

export const BAUTEILARTEN = [
  { wert: 'aussenwand', titel: 'Außenwand' }, { wert: 'innenwand', titel: 'Innenwand' }, { wert: 'decke', titel: 'Decke' }, { wert: 'dach', titel: 'Dach' },
  { wert: 'bodenplatte', titel: 'Bodenplatte' }, { wert: 'fundament', titel: 'Fundament' }, { wert: 'fenster', titel: 'Fenster' }, { wert: 'tuer', titel: 'Tür, Tor' }, { wert: 'stuetze', titel: 'Stütze, Träger' },
  { wert: 'treppe', titel: 'Treppe' },
  // aus dem Raumbuch (je Raum Boden, Wand, Decke)
  { wert: 'bodenbelag', titel: 'Bodenbelag' }, { wert: 'wandbekleidung', titel: 'Wandbekleidung' }, { wert: 'deckenbekleidung', titel: 'Deckenbekleidung' },
  // Technik (Entscheidung von Matthias, 23.12.2026; Konzept, technischer Generator: „Heizung, Lüftung, Warmwasser, Elektro, Sanitär“) – Stückteile,
  // die zu einem Raum gehören (Steckdose, Waschtisch, Heizkörper, Lüfter)
  { wert: 'elektro', titel: 'Elektro' }, { wert: 'sanitaer', titel: 'Sanitär' }, { wert: 'heizung', titel: 'Heizung' }, { wert: 'lueftung', titel: 'Lüftung' },
  { wert: 'sonstiges', titel: 'Sonstiges' },
];
export const TECHNIK_ARTEN = ['elektro', 'sanitaer', 'heizung', 'lueftung'];
/** Die Bauteilart der Technik, die zu einer Kostengruppe nach DIN 276 gehört (410 Abwasser, Wasser, Gas · 420 Wärme · 430 Raumluft · 440 Strom ·
 *  450 Kommunikation) – null für alles andere. */
export const technikArt = (kg: unknown): string | null => ({ 41: 'sanitaer', 42: 'heizung', 43: 'lueftung', 44: 'elektro', 45: 'elektro' } as Record<string, string>)[String(kg ?? '').slice(0, 2)] ?? null;
const WAENDE = ['aussenwand', 'innenwand'];

/**
 * Kostengruppe nach DIN 276, die zu Art, Lage und Tragfähigkeit eines Bauteils gehört. Wo die Angaben nicht reichen
 * (z. B. Wand, tragend oder nicht?), die Gruppe darüber – das ist ehrlich und lässt sich von Hand verfeinern.
 */
export function kostengruppeNummer(art: unknown, lage: unknown, tragend: unknown): string | null {
  const aussen = lage === 'aussen';
  switch (art) {
    case 'aussenwand': return tragend === 'ja' ? '331' : tragend === 'nein' ? '332' : '330';
    case 'innenwand': return tragend === 'ja' ? '341' : tragend === 'nein' ? '342' : '340';
    case 'stuetze': return aussen ? '333' : lage === 'innen' ? '343' : null;
    case 'fenster': case 'tuer': return aussen ? '334' : lage === 'innen' ? '344' : null;
    case 'decke': case 'treppe': return '351';
    case 'dach': return '361';
    case 'bodenplatte': case 'fundament': return '322';
    case 'bodenbelag': return '353';
    case 'wandbekleidung': return '345';
    case 'deckenbekleidung': return '354';
    case 'sanitaer': return '410';
    case 'heizung': return '420';
    case 'lueftung': return '430';
    case 'elektro': return '440';
    default: return null;
  }
}

// „errechnet“ an einem Feld (23.12.2026): Sein Wert kommt aus den Aussagen und Beziehungen, die am Baustein hängen (module/gebaeudewissen/
// darstellung.ts) – der Baustein selbst ist nur der Gegenstand der Aussagen: dass es ihn gibt, mit Bezeichnung und Kennung.
// Ein Aufbau: Schichten von außen nach innen (bei Decken und Dächern von oben nach unten). Viele Bauteile teilen
// sich einen Aufbau – daraus werden U-Wert, Kosten und Ausschreibung gerechnet. Gehört wie die Bauteile zur Version.
export const aufbau: ObjektModell = {
  ...basis, name: 'aufbau', titel: 'Aufbau', titelMehrzahl: 'Aufbauten', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 320, gruppe: 'Aufbau' },
    { name: 'art', errechnet: true, titel: 'für Bauteilart', art: 'auswahl', inListe: true, breite: 150, gruppe: 'Aufbau', optionen: [{ wert: '', titel: 'offen' }, ...BAUTEILARTEN] },
    zustandFeld('Aufbau'),
    // Fenster und Türen haben keine Schichten, aus denen er sich rechnet; bei Kellerdecke und Boden kennt man sie im Bestand oft nicht: der U-Wert, wie ihn Plan,
    // Datenblatt oder der amtliche Pauschalwert nennt – der Wärmeschutz liest ihn hier, er geht der Rechnung aus den Schichten vor
    { name: 'u_wert', errechnet: true, titel: 'U-Wert in W/(m²K)', art: 'zahl', spalte: true, breite: 110, gruppe: 'Aufbau', wenn: { art: ['fenster', 'tuer', 'decke', 'bodenplatte'] } },
    { name: 'vorlage', titel: 'aus dem Baukasten (Nr. der Vorlage)', art: 'text', verborgen: true },
    { name: 'einheit', titel: 'Einheit der Vorlage', art: 'text', verborgen: true },   // Schlüssel wie beim Bauteil (m2, m, stk) – nicht gleichsetzen
    { name: 'teile', titel: 'immer enthaltene Positionen', art: 'text', verborgen: true, grenze: 4000 },   // vom Programm geführt (JSON aus dem Baukasten) – Vorlagen wie „Bad komplett“ brauchen bis ~500 Zeichen
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'moeglich', titel: 'Möglichkeiten', art: 'text', verborgen: true, grenze: 4000 },   // vom Generator geführt: was der Aufbau noch sein kann (JSON, generator.ts)
    { name: 'folgt', titel: 'Folgt aus', art: 'text', verborgen: true, grenze: 4000 },   // … und aus welchen Aussagen er folgt, mit ihrem Beleg
    { name: 'kennung', titel: 'Kennung (Plan oder Schätzung)', art: 'text', verborgen: true },
    { name: 'ursprung', titel: 'Arbeitsstand im Wärmeschutz von', art: 'verweis', ziel: 'aufbau', verborgen: true },   // Kopie im Wärmeschutz (Version des Nachweises) – ↩ gibt sie ins Gebäudemodell zurück
    // aus den Angaben zum Gebäude geführte Aufbauten (22.12.2026): das Gebäude, zu dem der Aufbau gehört – daran und an der Kennung findet das Programm ihn wieder
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', verborgen: true },
  ],
};

export const aufbauSchicht: ObjektModell = {
  ...basis, name: 'aufbau_schicht', titel: 'Schicht', titelMehrzahl: 'Schichten', anzeigeFeld: 'material',
  felder: [
    ...zusammenhang,
    { name: 'aufbau', titel: 'Aufbau', art: 'verweis', ziel: 'aufbau', pflicht: true, inListe: true, breite: 260, gruppe: 'Schicht', errechnet: GEHOERT_ZU },
    { name: 'material', errechnet: true, titel: 'Material', art: 'text', inListe: true, breite: 260, gruppe: 'Schicht' },
    { name: 'dicke', errechnet: true, titel: 'Dicke in cm', art: 'zahl', inListe: true, breite: 110, gruppe: 'Schicht' },
    { name: 'lambda', errechnet: true, titel: 'λ in W/(m·K)', art: 'zahl', inListe: true, breite: 110, gruppe: 'Schicht' },
    // Wärmeschutz (03.12.2026, wie bisher im Bauteilnachweis): Baustoff aus dem Katalog (λ, ρ, μ, c) – λ oben und μ/sd von Hand gehen vor;
    // Gefach (Sparren, Ständer, Balken): zweiter Baustoff mit Breite und Abstand, „in Flucht“ = Holz über Holz mit dem Gefach davor
    { name: 'baustoff', errechnet: { beziehung: 'besteht_aus' }, titel: 'Baustoff (Wärmeschutz)', art: 'verweis', ziel: 'baustoff', spalte: true, breite: 220, gruppe: 'Bauphysik' },
    { name: 'mu', errechnet: true, titel: 'μ von Hand', art: 'zahl', spalte: true, breite: 80, kartenBreite: 2, gruppe: 'Bauphysik' },
    { name: 'sd', errechnet: true, titel: 'sd-Wert von Hand in m', art: 'zahl', kartenBreite: 2, gruppe: 'Bauphysik' },
    { name: 'gefach_baustoff', errechnet: { beziehung: 'besteht_aus', rolle: 'gefach' }, titel: 'Gefach: Baustoff (z. B. Sparren)', art: 'verweis', ziel: 'baustoff', gruppe: 'Gefach' },
    { name: 'gefach_breite', errechnet: true, titel: 'Gefach: Breite in cm', art: 'zahl', kartenBreite: 2, gruppe: 'Gefach' },
    { name: 'gefach_abstand', errechnet: true, titel: 'Gefach: Abstand (Achsmaß) in cm', art: 'zahl', kartenBreite: 2, gruppe: 'Gefach' },
    { name: 'gefach_flucht', errechnet: true, titel: 'in Flucht mit dem Gefach davor (Holz über Holz)', art: 'ja_nein', gruppe: 'Gefach' },
    { name: 'teile', titel: 'Positionen (Code und Faktor)', art: 'text', verborgen: true, grenze: 4000 },   // vom Programm geführt (JSON aus dem Baukasten)
    { name: 'reihe', titel: 'Reihenfolge', art: 'zahl', verborgen: true },
    { name: 'kennung', titel: 'Kennung (Plan oder Schätzung)', art: 'text', verborgen: true },
  ],
};

export const bauteil: ObjektModell = {
  ...basis, name: 'bauteil', titel: 'Bauteil', titelMehrzahl: 'Bauteile', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Bauteil' },
    { name: 'art', errechnet: true, titel: 'Bauteilart', art: 'auswahl', inListe: true, breite: 150, gruppe: 'Bauteil', optionen: BAUTEILARTEN },
    { name: 'geschoss', errechnet: { beziehung: 'gehoert_zu' }, titel: 'Geschoss', art: 'verweis', ziel: 'geschoss', inListe: true, breite: 130, gruppe: 'Bauteil' },
    { name: 'lage', errechnet: true, titel: 'Lage', art: 'auswahl', inListe: true, breite: 100, gruppe: 'Bauteil', optionen: [{ wert: '', titel: 'offen' }, { wert: 'aussen', titel: 'außen' }, { wert: 'innen', titel: 'innen' }] },
    GRENZT_AN,   // was auf der anderen Seite liegt (Beziehung „grenzt an“, 24.12.2026) – danach rechnet der Wärmeschutz; „Lage“ ordnet nach DIN 276
    // Zustand (21.12.2026, wie IFC „Status“ und die Planungsprogramme): Bestand steht im Modell (Flächen, Wärmeschutz), kostet aber nichts und kommt nicht ins LV
    zustandFeld('Bauteil'),
    { name: 'tragend', errechnet: true, titel: 'Tragend', art: 'auswahl', gruppe: 'Bauteil', wenn: { art: WAENDE }, optionen: [{ wert: '', titel: 'offen' }, { wert: 'ja', titel: 'tragend' }, { wert: 'nein', titel: 'nicht tragend' }] },
    { name: 'wand', errechnet: { beziehung: 'sitzt_in' }, titel: 'sitzt in Wand', art: 'verweis', ziel: 'bauteil', gruppe: 'Bauteil', wenn: { art: ['fenster', 'tuer'] } },
    { name: 'kostengruppe', titel: 'Kostengruppe (DIN 276)', art: 'verweis', ziel: 'kostengruppe', inListe: true, breite: 230, gruppe: 'Bauteil' },
    { name: 'gewerk', errechnet: true, spalte: true, titel: 'Gewerk', art: 'text', gruppe: 'Bauteil' },
    { name: 'menge', errechnet: true, titel: 'Menge', art: 'zahl', inListe: true, breite: 100, gruppe: 'Menge', einheit: 'einheit' },
    { name: 'einheit', errechnet: true, titel: 'Einheit', art: 'auswahl', inListe: true, breite: 90, gruppe: 'Menge', optionen: [{ wert: 'm2', titel: 'm²' }, { wert: 'm', titel: 'm' }, { wert: 'stk', titel: 'Stück' }, { wert: 'm3', titel: 'm³' }, { wert: 'psch', titel: 'psch' }] },
    { name: 'abmessung', errechnet: true, titel: 'Abmessung', art: 'text', inListe: true, breite: 140, gruppe: 'Menge' },
    // Maße einzeln (Plan, Zielbild; BBSR 2023: Mengen je Leistung brauchen die Maße des Bauteils, nicht nur eine Menge): Länge (bei Fenstern und
    // Türen die Breite), Höhe, Dicke, Fläche mit und ohne Öffnungen, Volumen – jedes aus seiner Aussage
    { name: 'laenge', errechnet: true, titel: 'Länge / Breite in m', art: 'zahl', gruppe: 'Maße', spalte: true, breite: 110 },
    { name: 'hoehe', errechnet: true, titel: 'Höhe in m', art: 'zahl', gruppe: 'Maße', spalte: true, breite: 100 },
    { name: 'dicke', errechnet: true, titel: 'Dicke in cm', art: 'zahl', gruppe: 'Maße', spalte: true, breite: 100 },
    { name: 'flaeche_brutto', errechnet: true, titel: 'Fläche brutto in m² (mit Öffnungen)', art: 'zahl', gruppe: 'Maße', spalte: true, breite: 120 },
    { name: 'flaeche', errechnet: true, titel: 'Fläche netto in m²', art: 'zahl', gruppe: 'Maße', spalte: true, breite: 120 },   // Wand: ohne Öffnungen; Dach: ohne Überstand (so viel ist zu dämmen – gedeckt wird die Menge)
    { name: 'volumen', errechnet: true, titel: 'Volumen in m³', art: 'zahl', gruppe: 'Maße', spalte: true, breite: 110 },
    // Fenster und Türen (wie bisher in der Fenster- & Türliste): Brüstung und der Raum davor bzw. dahinter – aus dem Plan
    { name: 'bruestung', errechnet: true, titel: 'Brüstung in m', art: 'zahl', breite: 100, gruppe: 'Menge', spalte: true, wenn: { art: ['fenster'] } },
    // Entscheidung von Matthias zum Entwurf „Bad“, 23.12.2026 (C): Was im Raum steht oder hängt (Tür, Sanitärgegenstand, Steckdose, Heizkörper),
    // gehört zu seinem Raum – als Beziehung mit Beleg. Wände, Decken und Dach gehören zu keinem einzelnen Raum.
    { name: 'raum', errechnet: { beziehung: 'gehoert_zu' }, titel: 'Raum', art: 'verweis', ziel: 'raum', breite: 160, gruppe: 'Bauteil', spalte: true, wenn: { art: ['fenster', 'tuer', 'treppe', 'stuetze', ...TECHNIK_ARTEN, 'sonstiges'] } },
    { name: 'aufbau', errechnet: { beziehung: 'hat_aufbau' }, titel: 'Aufbau', art: 'verweis', ziel: 'aufbau', nurWo: { ursprung: null }, inListe: true, breite: 240, gruppe: 'Aufbau' },
    // Preiszuschlag (21.12.2026, z. B. Denkmal +20 % auf Hülle und Fenster): die Kostenberechnung rechnet den Preis des Aufbaus × (1 + Zuschlag)
    { name: 'zuschlag', errechnet: true, titel: 'Preiszuschlag in %', art: 'zahl', breite: 90, gruppe: 'Aufbau' },
    { name: 'material', errechnet: true, spalte: true, titel: 'Material laut Plan', art: 'text', gruppe: 'Aufbau' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Aufbau' },
    { name: 'kennung', titel: 'Kennung im Plan (IFC)', art: 'text', gruppe: 'Aus dem Plan' },
    // zu welchem Gebäude das Bauteil gehört, wenn kein Geschoss es sagt (22.12.2026): An Gebäude und Kennung findet das Programm die Zeilen wieder, die
    // es aus den Angaben zum Gebäude führt (auch in der Kopie einer Version: der Verweis zeigt dort auf die Kopie)
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', verborgen: true },
  ],
};

export const gebaeudemodell: Beipackzettel = {
  id: 'gebaeudemodell',
  handy: 'lesen',
  zeichen: 'gebaeude',
  farbe: '#0b7285',
  name: 'Gebäudemodell',
  kurzname: 'Modell',
  version: '0.1.0',
  beschreibung: 'Der Kern: Gebäude, Geschosse, Räume und Bauteile eines Projekts – mit Herkunft je Wert, in Versionen.',
  braucht: ['projekte', 'kataloge'],
  objekte: [gebaeude, gebaeudeteil, geschoss, raum, aufbau, aufbauSchicht, bauteil, ...WISSEN_OBJEKTE],
  ansichten: [
    // der Assistent steht vorn (Entscheidung 22.12.2026): Aus vier Angaben entsteht das Haus, gefragt wird nur, was zählt
    { id: 'wissen', titel: 'Assistent', abschnitt: 'Gebäude', zeichen: 'assistent', objekt: 'gebaeude', ohneEintraege: true, brauchtProjekt: true,
      hilfe: 'Vier Angaben genügen: Gebäudeart, Baujahr, Geschosse und Grundfläche. Daraus steht das Haus im Gebäudemodell – mit Bauteilen, wie sie damals üblich waren, jede Annahme mit Quelle und Trefferchance.\n\nDann sagst du, wofür du es brauchst (Kosten, Wärmeschutz, Ausschreibung, Termine) und was am Ende anders sein soll. Gefragt wird danach nur, was an diesem Ergebnis viel ändert – die wichtigste Frage zuerst; „weiß ich nicht“ ist immer eine Antwort. Klärt keine Frage mehr als 5 % der Unsicherheit, ist Schluss.\n\nAm Ende stehen U-Werte, Kosten und Dauer als Spanne, was sich an jedem Bauteil ändert, mögliche Schadstoffe und ein LV-Entwurf. Jede Antwort ist eine Aussage mit Beleg; die Bauteile führt das Bauportal selbst nach.' },
    { id: 'gebaeude', titel: 'Gebäude', abschnitt: 'Gebäude', zeichen: 'gebaeude', objekt: 'gebaeude', brauchtProjekt: true },
    { id: 'geschosse', titel: 'Geschosse', abschnitt: 'Gebäude', zeichen: 'liste', objekt: 'geschoss', baum: ['gebaeude'], brauchtProjekt: true },
    { id: 'raeume', titel: 'Räume', abschnitt: 'Gebäude', zeichen: 'kacheln', objekt: 'raum', baum: ['geschoss'], brauchtProjekt: true },
    { id: 'modell3d', titel: '3D', abschnitt: 'Modell', zeichen: 'modell3d', objekt: 'bauteil', brauchtProjekt: true,
      hilfe: 'Das Gebäude aus dem eingelesenen Plan (IFC) in 3D.\n\nZiehen dreht, das Mausrad zoomt, mit der rechten Taste (oder Umschalt) verschieben. Ein Klick auf ein Bauteil zeigt rechts seine Karte, Strg + Klick wählt dazu. Oben Geschosse und Dach ein- und ausblenden und die Geschosse auseinanderziehen; unten färben nach Bauteilart, Lage oder Aufbau.\n\nLinks filtern (z. B. Fenster ODER Türen, NICHT Innenwände): das Modell zeigt nur, was der Filter durchlässt. „Gemeinsam bearbeiten“ ändert alle gefilterten Bauteile in einer Maske.' },
    { id: 'grundriss', titel: 'Grundriss', abschnitt: 'Modell', zeichen: 'grundriss', objekt: 'raum', brauchtProjekt: true,
      hilfe: 'Je Geschoss die Wände, Fenster und Türen aus dem eingelesenen Plan (IFC) von oben, Norden oben, dazu die Räume: blau, wenn der Raum im Raumbuch steht – ein Klick zeigt rechts seine Karte; grau, wenn nicht. Oben das Geschoss wählen.\n\nBringt der Plan keine Räume mit, werden sie beim Einlesen aus den Wänden ermittelt (EG.01, EG.02 …). Eine Fläche zwischen den Wänden ohne Raum steht gelb gestrichelt da: Klick auf „＋ Raum“ nimmt sie als Raum an. Entf an einem ermittelten Raum: „Kein Raum“ oder „Schacht“ – die Fläche bleibt dann auch beim nächsten Einlesen weg; „Doch ein Raum“ im Kontextmenü holt sie zurück.' },
    { id: 'bauteile', titel: 'Bauteile', abschnitt: 'Modell', zeichen: 'bausteine', objekt: 'bauteil', baum: ['art', 'geschoss'], brauchtProjekt: true },
    { id: 'vergleich', titel: 'Vergleich', abschnitt: 'Modell', zeichen: 'liste_aufgaben', objekt: 'bauteil', baum: ['geschoss'], brauchtProjekt: true,
      hilfe: 'Was sich zwischen zwei Zuständen des Gebäudes ändert: was entfällt und was neu ist – Bauteile und je Raum Boden, Wand und Decke.\n\nÜber der Liste den Zustand wählen; verglichen wird mit dem Zustand davor (Geplant mit Bestand heute). Nichts hiervon wird eingegeben – es folgt aus dem Gebäudemodell.' },
    { id: 'massnahmen', titel: 'Maßnahmen', abschnitt: 'Modell', zeichen: 'liste_aufgaben', objekt: 'massnahme', brauchtProjekt: true,
      hilfe: 'Eine Maßnahme ist der Unterschied zweier Zustände für einen Bereich des Gebäudes – zum Beispiel „Badsanierung Wohnung 3“.\n\nMaßnahme anlegen, rechts in der Karte den Bereich wählen (Räume, Wohnungen, Geschosse): Was sich dort zwischen „Bestand heute“ und „Geplant“ ändert, gehört von selbst dazu. Über „Leistung“ kommt Arbeit ohne Bauteil dazu – Schlitze stemmen, Stundenlohn, Schutzmaßnahmen.' },
    { id: 'nachraum', titel: 'Nach Raum', abschnitt: 'Modell', zeichen: 'kacheln', objekt: 'raum', baum: ['geschoss', 'zone'], brauchtProjekt: true,
      hilfe: 'Ein Raum mit allem, was zu ihm gehört: Boden, Wand und Decke mit ihrem Aufbau (raumseitige Schichten), dazu, was im Raum steht oder hängt – Türen, Fenster, Sanitärgegenstände, Steckdosen, Heizkörper.\n\nÜber der Liste den Zustand wählen; „Im Zustand“ sagt, was bleibt, neu ist oder entfällt. Der Buchstabe A–D neben einem Wert ist seine Belegstufe – ein Klick zeigt rechts, was dazu gesagt ist.' },
    { id: 'fenster', titel: 'Fensterliste', abschnitt: 'Listen', zeichen: 'fensterliste', objekt: 'bauteil', filter: { art: 'fenster' }, baum: ['geschoss'], brauchtProjekt: true,
      hilfe: 'Alle Fenster des Modells nach Geschoss (wie die Fenster- & Türliste im bisherigen Bauportal) – mit Abmessung, Lage und Wand. Spalten über „Spalten“ wählen; „Excel“ gibt die Liste aus.' },
    { id: 'tueren', titel: 'Türliste', abschnitt: 'Listen', zeichen: 'tuer', objekt: 'bauteil', filter: { art: 'tuer' }, baum: ['geschoss'], brauchtProjekt: true,
      hilfe: 'Alle Türen und Tore des Modells nach Geschoss – mit Abmessung, Lage und Wand. Spalten über „Spalten“ wählen; „Excel“ gibt die Liste aus.' },
    { id: 'kosten', titel: 'nach Kostengruppen', abschnitt: 'Modell', zeichen: 'liste_aufgaben', objekt: 'bauteil', baum: ['kostengruppe'], brauchtProjekt: true },
    { id: 'aufbauten', titel: 'Aufbauten', abschnitt: 'Modell', zeichen: 'baum', objekt: 'aufbau', baum: ['art'], brauchtProjekt: true, filter: { ursprung: null } },   // ohne die Arbeitsstände im Wärmeschutz
  ],
  versionen: [{ bereich: 'gebaeudemodell', titel: 'Gebäudemodell', wege: ['kopie', 'leer', 'projekt'] }],
};
