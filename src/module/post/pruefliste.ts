// Prüfliste je Leistungsphase und Projektabschluss (08.12.2026 – neu): „Was muss vorliegen?“ je Projekt zum Abhaken.
// Ab Werk die Grundleistungen der Objektplanung Gebäude, kurz gefasst nach HOAI Anlage 10 (Wortlaut dort – die Liste ist eine
// Arbeitshilfe, kein Vertragstext); das Büro streicht, was es nicht braucht, und ergänzt eigene Punkte (Verwaltung → Prüfliste
// Leistungsphasen). Am Ende der Projektabschluss. Je Projekt hält ein Haken fest, was erledigt ist – mit Tag und Person.
import type { ObjektModell, Werte } from '../../kern/modell';
import { OHNE_GAST, PROJEKTARBEIT_BUERO } from '../../kern/rechte';

export const ABSCHLUSS = 'abschluss';
/** Die Abschnitte der Liste: Leistungsphasen 1–9 und der Projektabschluss. */
export const LPH_ABSCHNITTE: { k: string; titel: string }[] = [
  { k: '1', titel: 'LPh 1 · Grundlagenermittlung' }, { k: '2', titel: 'LPh 2 · Vorplanung' }, { k: '3', titel: 'LPh 3 · Entwurfsplanung' }, { k: '4', titel: 'LPh 4 · Genehmigungsplanung' },
  { k: '5', titel: 'LPh 5 · Ausführungsplanung' }, { k: '6', titel: 'LPh 6 · Vorbereitung der Vergabe' }, { k: '7', titel: 'LPh 7 · Mitwirkung bei der Vergabe' }, { k: '8', titel: 'LPh 8 · Objektüberwachung' },
  { k: '9', titel: 'LPh 9 · Objektbetreuung' }, { k: ABSCHLUSS, titel: 'Projektabschluss' }];

/** Ab Werk: je Abschnitt die Punkte (Schlüssel bleibt, auch wenn sich der Text ändert). */
export const AB_WERK: Record<string, [string, string][]> = {
  '1': [['a', 'Aufgabenstellung geklärt (Vorgaben, Bedarfsplanung der Auftraggeber:in)'], ['b', 'Ortsbesichtigung'], ['c', 'Beratung zum Leistungs- und Untersuchungsbedarf'],
    ['d', 'Entscheidungshilfen zur Auswahl der anderen fachlich Beteiligten'], ['e', 'Ergebnisse zusammengefasst, erläutert und dokumentiert']],
  '2': [['a', 'Grundlagen analysiert, Leistungen mit den fachlich Beteiligten abgestimmt'], ['b', 'Zielvorstellungen abgestimmt, auf Zielkonflikte hingewiesen'], ['c', 'Vorplanung mit Varianten, Zeichnungen im passenden Maßstab'],
    ['d', 'Wesentliche Zusammenhänge, Vorgaben und Bedingungen geklärt und erläutert'], ['e', 'Arbeitsergebnisse bereitgestellt, Leistungen der Beteiligten koordiniert und integriert'],
    ['f', 'Vorverhandlungen über die Genehmigungsfähigkeit'], ['g', 'Kostenschätzung nach DIN 276, Vergleich mit den finanziellen Rahmenbedingungen'], ['h', 'Terminplan mit den wesentlichen Vorgängen'],
    ['i', 'Ergebnisse zusammengefasst, erläutert und dokumentiert']],
  '3': [['a', 'Entwurfsplanung, Zeichnungen (in der Regel 1:100)'], ['b', 'Arbeitsergebnisse bereitgestellt, Leistungen der Beteiligten koordiniert und integriert'], ['c', 'Objektbeschreibung'],
    ['d', 'Verhandlungen über die Genehmigungsfähigkeit'], ['e', 'Kostenberechnung nach DIN 276, Vergleich mit der Kostenschätzung'], ['f', 'Terminplan fortgeschrieben'],
    ['g', 'Ergebnisse zusammengefasst, erläutert und dokumentiert']],
  '4': [['a', 'Vorlagen und Nachweise für die Genehmigung erarbeitet und zusammengestellt (mit Anträgen auf Ausnahmen und Befreiungen)'], ['b', 'Vorlagen eingereicht'],
    ['c', 'Planungsunterlagen, Beschreibungen und Berechnungen ergänzt und angepasst']],
  '5': [['a', 'Ausführungsplanung mit allen nötigen Einzelangaben'], ['b', 'Ausführungs-, Detail- und Konstruktionszeichnungen (1:50 bis 1:1)'],
    ['c', 'Arbeitsergebnisse bereitgestellt, Leistungen der Beteiligten koordiniert und integriert'], ['d', 'Terminplan fortgeschrieben'], ['e', 'Ausführungsplanung während der Ausführung fortgeschrieben'],
    ['f', 'Montagepläne der Firmen auf Übereinstimmung mit der Ausführungsplanung geprüft']],
  '6': [['a', 'Vergabeterminplan'], ['b', 'Leistungsbeschreibungen mit Leistungsverzeichnissen, Mengen ermittelt'], ['c', 'Schnittstellen zu den Leistungsbeschreibungen der Fachplaner:innen abgestimmt'],
    ['d', 'Kosten aus bepreisten Leistungsverzeichnissen ermittelt'], ['e', 'Kostenkontrolle: bepreiste LVs mit der Kostenberechnung verglichen'], ['f', 'Vergabeunterlagen zusammengestellt']],
  '7': [['a', 'Vergaben der Fachplaner:innen koordiniert'], ['b', 'Angebote eingeholt'], ['c', 'Angebote geprüft und gewertet, Preisspiegel'], ['d', 'Bietergespräche geführt'],
    ['e', 'Vergabevorschläge erstellt, Vergabeverfahren dokumentiert'], ['f', 'Vertragsunterlagen zusammengestellt'], ['g', 'Ausschreibungsergebnisse mit den bepreisten LVs oder der Kostenberechnung verglichen'],
    ['h', 'Bei der Auftragserteilung mitgewirkt']],
  '8': [['a', 'Ausführung überwacht (Genehmigung, Verträge, Ausführungsunterlagen, Regeln der Technik)'], ['b', 'Tragwerke mit geringen Anforderungen auf Übereinstimmung mit dem Standsicherheitsnachweis überwacht'],
    ['c', 'An der Objektüberwachung fachlich Beteiligte koordiniert'], ['d', 'Terminplan (Balkendiagramm) aufgestellt, fortgeschrieben, überwacht'], ['e', 'Bauablauf dokumentiert (Bautagebuch)'],
    ['f', 'Gemeinsames Aufmaß mit den Firmen'], ['g', 'Rechnungen einschließlich der Aufmaße geprüft'], ['h', 'Rechnungsprüfungen mit den Auftragssummen und Nachträgen verglichen'],
    ['i', 'Kostenkontrolle: Abrechnung gegen die Vertragspreise'], ['j', 'Kostenfeststellung nach DIN 276'], ['k', 'Abnahmen organisiert, Mängel festgestellt, Abnahmeempfehlung gegeben'],
    ['l', 'Öffentlich-rechtliche Abnahmen beantragt, daran teilgenommen'], ['m', 'Dokumentation, Zeichnungen und Berechnungen systematisch zusammengestellt'], ['n', 'Objekt übergeben'],
    ['o', 'Verjährungsfristen für Mängelansprüche aufgelistet'], ['p', 'Beseitigung der bei der Abnahme festgestellten Mängel überwacht']],
  '9': [['a', 'Mängel innerhalb der Verjährungsfristen fachlich bewertet (längstens fünf Jahre seit Abnahme), mit Begehungen'], ['b', 'Objektbegehung zur Mängelfeststellung vor Ablauf der Verjährungsfristen'],
    ['c', 'Bei der Freigabe von Sicherheitsleistungen mitgewirkt']],
  // Projektabschluss (Auswahl von Matthias, 08.12.2026)
  [ABSCHLUSS]: [['unterlagen', 'Unterlagen an die Bauherr:in übergeben (Dokumentation, Pläne, Nachweise, Anleitungen)'], ['schlussrechnungen', 'Schlussrechnungen aller Firmen geprüft, Honorar-Schlussrechnung gestellt'],
    ['gewaehrleistung', 'Liste der Gewährleistungsfristen an die Bauherr:in gegeben']],
};

const NUR_LEITUNG = { lesen: OHNE_GAST, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] };
/** Anpassung des Büros: ein eigener Punkt (ohne Schlüssel) oder ein gestrichener Punkt ab Werk (Schlüssel, „gestrichen“). */
export const lphPunkt: ObjektModell = {
  name: 'lph_punkt', titel: 'Punkt der Prüfliste', titelMehrzahl: 'Prüfliste Leistungsphasen', anzeigeFeld: 'text', sortierFeld: 'reihe', rechte: NUR_LEITUNG,
  felder: [
    { name: 'lph', titel: 'Abschnitt', art: 'auswahl', optionen: LPH_ABSCHNITTE.map((a) => ({ wert: a.k, titel: a.titel })), pflicht: true },
    { name: 'schluessel', titel: 'Punkt ab Werk', art: 'text', verborgen: true },
    { name: 'text', titel: 'Punkt', art: 'text' },
    { name: 'gestrichen', titel: 'Bei uns nicht', art: 'ja_nein' },
    { name: 'reihe', titel: 'Reihe', art: 'zahl' },
  ],
};
/** Haken je Projekt: Punkt (Abschnitt:Schlüssel ab Werk oder die Kennung des eigenen Punkts), erledigt am, durch. */
export const lphHaken: ObjektModell = {
  name: 'lph_haken', titel: 'Haken der Prüfliste', titelMehrzahl: 'Prüfliste & Abschluss', anzeigeFeld: 'punkt', projektFeld: 'projekt', rechte: PROJEKTARBEIT_BUERO,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'punkt', titel: 'Punkt', art: 'text', pflicht: true },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein' },
    { name: 'am', titel: 'am', art: 'datum' },
    { name: 'von', titel: 'durch', art: 'verweis', ziel: 'benutzer' },
    { name: 'notiz', titel: 'Notiz', art: 'text' },
  ],
};

export interface Listenpunkt { punkt: string; text: string; eigen: boolean; gestrichen: boolean; anpassung?: string }
/** Die Punkte eines Abschnitts: ab Werk (mit „gestrichen“ des Büros), danach die eigenen. alle: auch die gestrichenen (zum Anpassen). */
export function punkteVon(abschnitt: string, anpassungen: { id: string; werte: Werte }[], alle = false): Listenpunkt[] {
  const a = anpassungen.filter((x) => x.werte.lph === abschnitt);
  const werk = (AB_WERK[abschnitt] ?? []).map(([k, text]) => { const x = a.find((y) => y.werte.schluessel === k);
    return { punkt: `${abschnitt}:${k}`, text, eigen: false, gestrichen: x?.werte.gestrichen === true, anpassung: x?.id }; });
  const eigene = a.filter((x) => !x.werte.schluessel && String(x.werte.text ?? '').trim()).sort((x, y) => Number(x.werte.reihe) - Number(y.werte.reihe))
    .map((x) => ({ punkt: x.id, text: String(x.werte.text), eigen: true, gestrichen: false, anpassung: x.id }));
  return [...werk, ...eigene].filter((p) => alle || !p.gestrichen);
}
/** Stand eines Abschnitts im Projekt: wie viele seiner Punkte abgehakt sind. */
export function standVon(punkte: Listenpunkt[], haken: { werte: Werte }[]): { erledigt: number; von: number } {
  const da = new Set(haken.filter((h) => h.werte.erledigt === true).map((h) => String(h.werte.punkt)));
  return { erledigt: punkte.filter((p) => da.has(p.punkt)).length, von: punkte.length };
}
