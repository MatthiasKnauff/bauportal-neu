// Modul Wärmeschutz (wie bisher die App Wärmeschutz, Bauteilnachweis): je Nachweis Grundlagen (Vorhaben, Innentemperatur, Antragsdatum →
// welche Fassung gilt, Anforderung fürs Gebäude) und die Bauteile der Hülle. Ein Bauteil zeigt auf einen Aufbau des Gebäudemodells
// (entschieden am 03.12.2026: „Auf den Aufbauten des Modells“) – die Schichten stehen dort, mit Baustoff aus dem Katalog. Hier nur,
// was den Nachweis betrifft: Art, Maßnahme nach Anlage 7, Fläche, U-Wert von Fenstern und Türen. Mehrere Nachweise eines Projekts sind
// Versionen (einer gilt). Gerechnet wird in physik.ts, geprüft in regeln.ts.
import { epText } from '../../kern/werttext';
import type { Beipackzettel } from '../../kern/modul';
import { naechsterName, type ObjektModell } from '../../kern/modell';
import { OHNE_GAST, PROJEKTARBEIT_BUERO } from '../../kern/rechte';
import { ANLAGE7, SOLL, TYPEN, massnahmen } from './regeln';

const zahl = (v: number) => epText(v);

const rechte = PROJEKTARBEIT_BUERO;
const basis = [
  { name: 'projekt', titel: 'Projekt', art: 'verweis' as const, ziel: 'projekt', pflicht: true },
  { name: 'version', titel: 'Nachweis', art: 'verweis' as const, ziel: 'version', pflicht: true },
];
export const VORHABEN = [{ wert: 'aenderung', titel: 'Änderung bestehender Gebäude (§ 36 GModG)' }, { wert: 'erweiterung', titel: 'Erweiterung / Ausbau' }, { wert: 'neubau', titel: 'Neubau' }];
/** Für welchen Zustand des Gebäudemodells der Nachweis rechnet (Plan-Dokument, Punkt 5). Leer: geplant. */
export const WS_ZUSTAND = [{ wert: 'ziel', titel: 'Geplant' }, { wert: 'bestand', titel: 'Bestand heute' }];
export const ZONEN = [{ wert: '19', titel: '≥ 19 °C (Wohnen, Büro)' }, { wert: '12', titel: '12 bis < 19 °C' }];

/** Was nur diesen Nachweis betrifft – je Version ein Eintrag (angelegt beim ersten Eintragen; bis dahin gelten die Vorgaben). */
export const wsNachweis: ObjektModell = {
  name: 'ws_nachweis', titel: 'Wärmeschutznachweis', titelMehrzahl: 'Wärmeschutznachweise', anzeigeFeld: 'vorhaben', projektFeld: 'projekt', versionsBereich: 'waermeschutz', rechte,
  felder: [
    ...basis,
    { name: 'vorhaben', titel: 'Vorhaben', art: 'auswahl', alsListe: true, optionen: VORHABEN, gruppe: 'Grundlagen' },
    { name: 'nutzung', titel: 'Nutzung', art: 'text', kartenBreite: 3, gruppe: 'Grundlagen' },
    { name: 'gebaeudeklasse', titel: 'Gebäudeklasse', art: 'auswahl', kartenBreite: 2, gruppe: 'Grundlagen',
      optionen: [{ wert: '', titel: '–' }, ...['1', '2', '3', '4', '5'].map((w) => ({ wert: w, titel: w }))] },
    { name: 'baujahr', titel: 'Baujahr', art: 'zahl', kartenBreite: 2, gruppe: 'Grundlagen' },
    { name: 'zone', titel: 'Innentemperatur', art: 'auswahl', optionen: ZONEN, gruppe: 'Grundlagen' },
    { name: 'zustand', titel: 'Zustand des Gebäudes', art: 'auswahl', alsListe: true, optionen: WS_ZUSTAND, gruppe: 'Grundlagen' },
    { name: 'antrag_datum', titel: 'Antragsdatum (leer: Einreichung des Bauantrags)', art: 'datum', kartenBreite: 3, gruppe: 'Grundlagen' },
    { name: 'flaeche_aw', titel: 'Außenwand gesamt in m² (10-%-Regel)', art: 'zahl', kartenBreite: 3, gruppe: 'Grundlagen' },
    { name: 'soll', titel: 'Anforderung', art: 'auswahl', alsListe: true, gruppe: 'Anforderung', optionen: SOLL.map((s) => ({ wert: s.wert, titel: s.titel })) },
    { name: 'eingereicht', titel: 'eingereicht am', art: 'datum', kartenBreite: 3, gruppe: 'Eingereicht' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Neues Bauteil (wie bisher): Kürzel nach der Art fortlaufend (AW 1, AW 2 …), Maßnahme die erste der Art – beim Neubau keine. */
export function neuesBauteil(vorhandene: { werte: Record<string, unknown> }[], typ = 'wand', neubau = false): Record<string, string> {
  const k = TYPEN.find((t) => t.wert === typ)?.kurz ?? 'B';
  return { typ, kurz: naechsterName(k, vorhandene.map((b) => String(b.werte.kurz ?? '')).filter((x) => x.startsWith(`${k} `))), massnahme: neubau ? '' : massnahmen(typ)[0]?.nr ?? '' };
}

/** Ein Bauteil der Hülle im Nachweis. Schichten: am Aufbau (Gebäudemodell); Fenster und Türen: U aus dem Datenblatt. */
export const wsBauteil: ObjektModell = {
  name: 'ws_bauteil', titel: 'Bauteil im Nachweis', titelMehrzahl: 'Bauteile im Nachweis', anzeigeFeld: 'name', sortierFeld: 'kurz', projektFeld: 'projekt', versionsBereich: 'waermeschutz', rechte,
  felder: [
    ...basis,
    { name: 'kurz', titel: 'Kürzel', art: 'text', inListe: true, breite: 70, kartenBreite: 2, gruppe: 'Bauteil' },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Bauteil' },
    { name: 'typ', titel: 'Art', art: 'auswahl', alsListe: true, inListe: true, breite: 190, gruppe: 'Bauteil', optionen: TYPEN.map((t) => ({ wert: t.wert, titel: t.titel })) },
    // Maßnahme nach Anlage 7 – zur Wahl stehen die der Art (Stellschraube „wenn“ an der Option); Höchstwert bei ≥ 19 °C / 12 bis < 19 °C
    { name: 'massnahme', titel: 'Maßnahme (Anlage 7)', art: 'auswahl', alsListe: true, inListe: true, breite: 220, gruppe: 'Bauteil', optionen: [{ wert: '', titel: 'keine Anforderung / Neubau' },
      ...Object.entries(ANLAGE7).flatMap(([g, l]) => l.map((m) => ({ wert: m.nr, titel: `${m.nr} ${m.text} – U ≤ ${zahl(m.u19)}${m.u12 == null ? '' : ` / ${zahl(m.u12)}`}`,
        wenn: { typ: TYPEN.filter((t) => massnahmen(t.wert) === ANLAGE7[g]).map((t) => t.wert) } })))] },
    { name: 'zone', titel: 'Innentemperatur (leer: wie der Nachweis)', art: 'auswahl', alsListe: true, gruppe: 'Bauteil', optionen: [{ wert: '', titel: 'wie der Nachweis' }, ...ZONEN] },
    { name: 'flaeche', titel: 'Fläche in m² (leer: aus dem Gebäudemodell)', art: 'zahl', inListe: true, breite: 100, kartenBreite: 3, gruppe: 'Bauteil' },
    { name: 'aufbau', titel: 'Aufbau (Gebäudemodell)', art: 'verweis', ziel: 'aufbau', inListe: true, breite: 240, gruppe: 'Aufbau', wenn: { typ: TYPEN.filter((t) => t.wert !== 'fenster' && t.wert !== 'tuer').map((t) => t.wert) } },
    // seit 26.12.2026 steht er am Gebäudemodell (Karte des Bauteils) – hier nur noch an Bauteilen, die dort keinen Aufbau haben
    { name: 'uw', titel: 'U-Wert laut Datenblatt in W/(m²K)', art: 'zahl', verborgen: true },
    { name: 'einordnung', titel: 'Einordnung (z. B. Lage, Geschoss)', art: 'text', spalte: true, breite: 160, gruppe: 'Bauteil' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Bauteilkatalog des Büros (wie bisher): eigene Aufbauten zum Wiederverwenden – aus dem Aufbau eines Bauteils übernommen, an einem
 *  anderen Bauteil (auch in einem anderen Projekt) wieder als Aufbau im Gebäudemodell angelegt. Die Schichten stehen als Liste darin. */
export const wsKatalog: ObjektModell = {
  name: 'ws_katalog', titel: 'Aufbau im Bauteilkatalog', titelMehrzahl: 'Aufbauten im Bauteilkatalog', anzeigeFeld: 'name', sortierFeld: 'name',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung', 'mitarbeiter'] },
  felder: [
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 360, gruppe: 'Aufbau' },
    { name: 'typ', titel: 'Art', art: 'auswahl', inListe: true, breite: 190, gruppe: 'Aufbau', optionen: TYPEN.filter((t) => t.wert !== 'fenster' && t.wert !== 'tuer').map((t) => ({ wert: t.wert, titel: t.titel })) },
    { name: 'herkunft', titel: 'übernommen aus', art: 'text', inListe: true, breite: 240, gruppe: 'Aufbau' },
    { name: 'schichten', titel: 'Schichten', art: 'text', verborgen: true, grenze: 20000 },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

export const waermeschutz: Beipackzettel = {
  id: 'waermeschutz',
  zeichen: 'waermeschutz',
  farbe: '#c2410c',
  name: 'Wärmeschutz',
  kurzname: 'Wärme',
  version: '0.1.0',
  beschreibung: 'Bauteilnachweis: U-Wert mit Gefachen, Tauwasser (Glaser), Mindestwärmeschutz, sommerlicher Wärmeschutz und Nachweis nach GModG Anlage 7 – auf den Aufbauten des Gebäudemodells.',
  braucht: ['projekte', 'gebaeudemodell', 'kataloge'],
  handy: 'lesen',
  objekte: [wsNachweis, wsBauteil, wsKatalog],
  versionen: [{ bereich: 'waermeschutz', titel: 'Wärmeschutznachweis', wege: ['kopie', 'leer', 'projekt'] }],
  // Nachweis als PDF wie bisher: Deckblatt, Übersicht, je Bauteil Schichten mit λ, R, U gegen die Anforderung, auf Wunsch Temperatur und Glaser
  ausdrucke: [{
    id: 'waermeschutz.nachweis', skizzieren: true, titel: 'Wärmeschutznachweis', objekt: 'ws_nachweis', rolle: 'waermeschutz',
    dateiname: 'Wärmeschutznachweis {projekt} {heute}', fuss: '{buero} · {projekt}', kopf: { links: 'Wärmeschutznachweis', rechts: '{projekt.nummer} {projekt.name}' },
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Wärmeschutznachweis – Bauteilnachweis', unter: '{projekt} · Stand {heute}' },
      { id: 'deckblatt', art: 'berechnet', quelle: 'waermeschutz.deckblatt', titel: 'Bauvorhaben und Ergebnis' },
      { id: 'uebersicht', art: 'berechnet', quelle: 'waermeschutz.uebersicht', titel: 'Übersicht der Bauteile' },
      { id: 'bauteile', art: 'berechnet', quelle: 'waermeschutz.bauteile', titel: 'Bauteile: Schichten, λ, R, U' },
      { id: 'glaser', art: 'berechnet', quelle: 'waermeschutz.glaser', titel: 'Temperaturverlauf und Tauwasser (Glaser)' },
      { id: 'notiz', art: 'text', feld: 'notiz', titel: 'Erläuterungen' },
    ],
    // wie bisher beim Drucken an- und abwählbar
    teile: [{ titel: 'Übersicht der Bauteile', bloecke: ['uebersicht'] }, { titel: 'Je Bauteil Schichten, λ, R, U', bloecke: ['bauteile'] },
      { titel: 'Temperaturverlauf und Tauwasser (Glaser)', bloecke: ['glaser'] }],
  }],
  // Ablauf wie bisher (Abfolge oben): Grundlagen → Bauteile → Prüfung → Nachweis (Drucken, Eingereicht)
  ansichten: [
    { id: 'grundlagen', titel: 'Grundlagen', abschnitt: 'Nachweis', zeichen: 'waermeschutz', objekt: 'ws_nachweis', brauchtProjekt: true,
      hilfe: 'Vorhaben, Nutzung, Innentemperatur und die Anforderung. Mehrere Nachweise eines Projekts sind Versionen (links oben); oben führt die Abfolge durch Grundlagen → Bauteile → Prüfung → Nachweis.\n\nWelche Fassung gilt, richtet sich nach dem Antragsdatum (§ 111 Abs. 2 GModG): ab dem 29.07.2026 das GModG, davor das GEG 2024 – die Höchstwerte der Anlage 7 sind gleich. Ohne Antragsdatum gilt die erste Einreichung des Bauantrags im Projekt, sonst heute.\n\nAnforderung: Höchstwert je Maßnahme nach Anlage 7 (Änderung im Bestand), Referenzgebäude (Neubau, nur Angabe), BEG-Fördergrenze, Effizienzhaus, Passivhaus oder Nachbarländer – je mit Quelle und Stand.' },
    { id: 'bauteile', titel: 'Bauteile', abschnitt: 'Nachweis', zeichen: 'bausteine', objekt: 'ws_bauteil', baum: ['typ'], brauchtProjekt: true,
      hilfe: 'Die Bauteile der Hülle. Jedes zeigt auf einen Aufbau des Gebäudemodells; die Schichten stehen dort (Reihenfolge wie im Plan: außen → innen, Decken oben → unten) – mit Baustoff aus dem Katalog (λ, ρ, μ, c); λ oder μ von Hand gehen vor. Gefache (Sparren, Ständer) als zweiter Baustoff mit Breite und Abstand („Gefach …“ an der Schicht).\n\nGerechnet wird sofort: U-Wert nach DIN EN ISO 6946 (mit Gefachen obere und untere Grenze), Temperaturverlauf, Tauwasser nach Glaser (DIN 4108-3, −5/20 °C), Mindestwärmeschutz fRsi ≥ 0,70 (DIN 4108-2) und sommerlicher Wärmeschutz (Phasenverschiebung, DIN EN ISO 13786).\n\n„Aus dem Gebäudemodell“ legt für jeden Aufbau der Hüllbauteile ein Bauteil an; die Fläche kommt aus dem Modell, solange keine eigene eingetragen ist.' },
    { id: 'pruefung', titel: 'Prüfung', abschnitt: 'Nachweis', zeichen: 'pruefung', objekt: 'ws_nachweis', brauchtProjekt: true,
      hilfe: 'Je Bauteil U-Wert gegen den Höchstwert, Bewertung in fünf Stufen (deutlich besser ≤ 80 % · erfüllt · knapp drüber bis +10 % · nicht erfüllt bis +50 % · weit drüber), Tauwasser und fRsi. Dazu die 10-%-Regel (§ 36 Satz 2): ändert sich höchstens 10 % der Außenwand, gelten die Anforderungen der Anlage 7 nicht.' },
    { id: 'nachweis', titel: 'Nachweis', abschnitt: 'Nachweis', zeichen: 'drucken', objekt: 'ws_nachweis', brauchtProjekt: true,
      hilfe: 'Der Nachweis als PDF: Bauvorhaben und Ergebnis, Übersicht, je Bauteil die Schichten mit λ, R und U gegen die Anforderung – auf Wunsch Temperaturverlauf und Tauwasser. Drucken, Senden und Ablegen im Projektordner (Wärmeschutznachweise) wie bei jedem Ausdruck. Darunter, wann der Nachweis eingereicht wurde.' },
    { id: 'katalog', titel: 'Bauteilkatalog', abschnitt: 'Büro', zeichen: 'kataloge', objekt: 'ws_katalog', baum: ['typ'],
      hilfe: 'Aufbauten des Büros zum Wiederverwenden (wie bisher): an einem Bauteil mit „In den Bauteilkatalog …“ übernommen, an einem anderen Bauteil – auch in einem anderen Projekt – über „Musteraufbau oder Katalog …“ wieder als Aufbau im Gebäudemodell angelegt.' },
  ],
};
