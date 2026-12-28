// Abnahme vor Ort (Post & Vorgänge, wie im bisherigen Bauportal): Niederschrift zur technischen Abnahme einer Bauleistung –
// Angaben, Mängel mit Fotos, Erklärungen, drei Unterschriften am Gerät, Abschließen. Sobald Auftraggeber:in oder
// Auftragnehmer:in unterschrieben hat, ist der Inhalt fest (Sperre in der Datenbank); Ergänzungen danach als Nachtrag
// (eigene Abnahme mit Bezug). Texte der Erklärungen wörtlich aus der Niederschrift des Büros.
import type { ObjektModell, Werte } from '../../kern/modell';
import type { Ausdruck, Druckquelle } from '../../kern/druck';
import { PROJEKTARBEIT_BUERO } from '../../kern/rechte';
import { datumText as de } from '../../kern/datum';

const rechte = PROJEKTARBEIT_BUERO;

/** Die drei, die unterschreiben – Reihenfolge wie in der Niederschrift. */
export const PARTEIEN: { k: 'ag' | 'an' | 'arch'; titel: string; fuer: string }[] = [
  { k: 'ag', titel: 'Auftraggeber:in', fuer: 'für die Auftraggeber:in' },
  { k: 'an', titel: 'Auftragnehmer:in', fuer: 'für die Auftragnehmer:in' },
  { k: 'arch', titel: 'Architekt:in/Ingenieur:in', fuer: 'für die Architekt:in' },
];
/** Erklärungen „für den Architekten/Ingenieur“ – wie bisher; „Mängelliste“ ergibt sich aus den eingetragenen Mängeln. */
export const ERKLAERUNGEN: { feld: string; text: string }[] = [
  { feld: 'keine_maengel', text: 'Nach Besichtigung wurden keine Mängel festgestellt.' },
  { feld: 'mit_liste', text: 'Die festgestellten Mängel sind in der anliegenden Mängelliste enthalten.' },
  { feld: 'abgenommen', text: 'Die Leistungen werden abgenommen.' },
  { feld: 'verweigert', text: 'Die Abnahme wird wegen wesentlicher Mängel verweigert.' },
  { feld: 'vorbehalt', text: 'Die Auftraggeber:in behält sich seine Rechte wegen der festgestellten Mängel vor.' },
];
export const FRIST_SATZ = 'Die Auftraggeber:in verlangt die Beseitigung der festgestellten Mängel laut Mängelliste bis zum {frist}. Falls die aufgeführten Mängel nicht bis zum angegebenen Termin beseitigt sein werden, wird die Auftraggeber:in die Mängelbeseitigung auf Kosten der Auftragnehmer:in durch einen Dritten veranlassen.';

const unterschrift = (k: string, titel: string) => [
  { name: `unterschrift_${k}`, titel: `Unterschrift ${titel}`, art: 'text' as const, verborgen: true },   // Bild (server/bild.ts)
  { name: `name_${k}`, titel: `Name ${titel}`, art: 'text' as const, verborgen: true },
  { name: `fehlt_${k}`, titel: `${titel} nicht anwesend`, art: 'ja_nein' as const, verborgen: true },
  { name: `zeit_${k}`, titel: `Unterschrieben (${titel})`, art: 'text' as const, verborgen: true },
];
const UNTERSCHRIFTFELDER = PARTEIEN.flatMap((x) => unterschrift(x.k, x.titel).map((f) => f.name));

export const abnahme: ObjektModell = {
  name: 'abnahme', titel: 'Abnahme', titelMehrzahl: 'Abnahmen', anzeigeFeld: 'arbeiten', ersatzName: ['firma', 'abnahme_am'], sortierFeld: 'abnahme_am',
  projektFeld: 'projekt', rechte,
  // fest, sobald Auftraggeber:in oder Auftragnehmer:in unterschrieben hat – dann gehen nur noch die übrigen Unterschriften und das Abschließen
  // eine gesetzte Unterschrift bleibt, wie sie ist (mit Name und Zeit) – Änderungen nur als Nachtrag
  sperre: { feld: 'inhalt_fest', frei: [...UNTERSCHRIFTFELDER, 'abgeschlossen', 'pruefsumme', 'pdf'], einmal: PARTEIEN.map((x) => [`unterschrift_${x.k}`, `name_${x.k}`, `zeit_${x.k}`, `fehlt_${x.k}`]) },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'firma', titel: 'Auftragnehmer:in (Firma)', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 220, gruppe: 'Angaben' },
    { name: 'lv', titel: 'Auftrag aus der Ausschreibung', art: 'verweis', ziel: 'lv', spalte: true, breite: 200, gruppe: 'Angaben' },
    { name: 'arbeiten', titel: 'Arbeiten', art: 'text', inListe: true, breite: 220, kartenBreite: 4, gruppe: 'Angaben' },
    { name: 'auftrag_vom', titel: 'Auftrag vom', art: 'datum', kartenBreite: 2, gruppe: 'Angaben' },
    { name: 'abnahme_am', titel: 'Abnahme am', art: 'datum', inListe: true, breite: 110, kartenBreite: 3, gruppe: 'Angaben' },
    { name: 'ort', titel: 'Ort (z. B. Baustelle, 1. OG)', art: 'text', kartenBreite: 3, gruppe: 'Angaben' },
    { name: 'teilnehmer_ag', titel: 'für die Auftraggeber:in', art: 'text', gruppe: 'Teilnehmer:in' },
    { name: 'teilnehmer_arch', titel: 'für die Architekt:in', art: 'text', gruppe: 'Teilnehmer:in' },
    { name: 'teilnehmer_an', titel: 'für die Auftragnehmer:in', art: 'text', gruppe: 'Teilnehmer:in' },
    { name: 'keine_maengel', titel: ERKLAERUNGEN[0]!.text, art: 'ja_nein', gruppe: 'Erklärung' },
    { name: 'abgenommen', titel: ERKLAERUNGEN[2]!.text, art: 'ja_nein', gruppe: 'Erklärung' },
    { name: 'verweigert', titel: ERKLAERUNGEN[3]!.text, art: 'ja_nein', gruppe: 'Erklärung' },
    { name: 'vorbehalt', titel: ERKLAERUNGEN[4]!.text, art: 'ja_nein', gruppe: 'Erklärung' },
    { name: 'frist', titel: 'Mängel beseitigen bis', art: 'datum', spalte: true, breite: 110, kartenBreite: 3, gruppe: 'Erklärung',
      datumVorschlaege: [{ titel: '1 Woche', wochen: 1 }, { titel: '2 Wochen', wochen: 2 }, { titel: '3 Wochen', wochen: 3 }] },
    { name: 'gw_jahre', titel: 'Gewährleistung', art: 'auswahl', kartenBreite: 3, gruppe: 'Erklärung',
      optionen: [{ wert: '4', titel: '4 Jahre (VOB/B)' }, { wert: '5', titel: '5 Jahre (BGB)' }, { wert: '2', titel: '2 Jahre' }, { wert: '0', titel: 'keine' }] },
    { name: 'an_erklaerung', titel: 'Erklärungen der Auftragnehmer:in zur Nachbesserung', art: 'langtext', gruppe: 'Erklärung' },
    ...PARTEIEN.flatMap((x) => unterschrift(x.k, x.titel)),
    { name: 'inhalt_fest', titel: 'Inhalt fest (unterschrieben)', art: 'ja_nein', verborgen: true },
    { name: 'abgeschlossen', titel: 'Abgeschlossen am', art: 'text', spalte: true, breite: 140, gruppe: 'Stand' },
    { name: 'pruefsumme', titel: 'Prüfsumme', art: 'text', verborgen: true },
    { name: 'pdf', titel: 'Als PDF', art: 'text', spalte: true, breite: 200, gruppe: 'Stand' },
    { name: 'nachtrag_zu', titel: 'Nachtrag zur Abnahme', art: 'verweis', ziel: 'abnahme', spalte: true, breite: 200, gruppe: 'Stand' },
  ],
};

export const abnahme_mangel: ObjektModell = {
  name: 'abnahme_mangel', titel: 'Mangel', titelMehrzahl: 'Mängel der Abnahme', anzeigeFeld: 'text', sortierFeld: 'reihe',
  projektFeld: 'projekt', rechte,
  sperre: { ueber: 'abnahme', ziel: 'abnahme' },   // hängt an einer festen Abnahme: ebenso fest
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'abnahme', titel: 'Abnahme', art: 'verweis', ziel: 'abnahme', pflicht: true },
    { name: 'text', titel: 'Mangel – Art und Ort', art: 'langtext', inListe: true, breite: 360, gruppe: 'Mangel' },
    { name: 'reihe', titel: 'Nr.', art: 'zahl', inListe: true, breite: 50, verborgen: true },
    { name: 'eintrag', titel: 'Aus dem Bautagebuch', art: 'text', verborgen: true },   // Kennung des übernommenen Mangels
  ],
};

/** Gewährleistung: Beginn am Tag nach der Abnahme, Ende nach den Jahren (wie in der Niederschrift: 13.07.2026 → 14.07.2026 bis 13.07.2030). */
export function gewaehrleistung(w: Werte): { beginn: string; ende: string } | null {
  const a = String(w.abnahme_am ?? ''), j = Number(w.gw_jahre ?? 4);
  if (!/^\d{4}-\d{2}-\d{2}/.test(a) || w.abgenommen !== true || !j) return null;
  const d = new Date(`${a.slice(0, 10)}T12:00:00Z`), b = new Date(d), e = new Date(d);
  b.setUTCDate(b.getUTCDate() + 1); e.setUTCFullYear(e.getUTCFullYear() + j);
  if (e.getUTCDate() !== d.getUTCDate()) e.setUTCDate(0);   // 29. Februar → 28.
  return { beginn: b.toISOString().slice(0, 10), ende: e.toISOString().slice(0, 10) };
}

/** Was vor dem Unterschreiben noch fehlt (leer = bereit) – wie bisher. */
export function fehltNoch(w: Werte, maengel: number): string[] {
  const f: string[] = [];
  if (!w.firma) f.push('Auftragnehmer:in (Firma)');
  if (!w.abnahme_am) f.push('Datum der Abnahme');
  if (w.abgenommen !== true && w.verweigert !== true) f.push('Erklärung: abgenommen oder verweigert');
  if (maengel && w.keine_maengel === true) f.push('„keine Mängel“ passt nicht zu den eingetragenen Mängeln');
  return f;
}

/** Alle drei unterschrieben oder „nicht anwesend“ – und mindestens eine Unterschrift. */
export const alleDa = (w: Werte): boolean => PARTEIEN.every((x) => !!w[`unterschrift_${x.k}`] || w[`fehlt_${x.k}`] === true) && PARTEIEN.some((x) => !!w[`unterschrift_${x.k}`]);

/** Die Sätze der Erklärung für die Niederschrift: nur das Zutreffende, mit Frist. */
export function erklaerungsText(w: Werte, maengel: number, datum: (iso: string) => string): string {
  const s = ERKLAERUNGEN.filter((e) => (e.feld === 'mit_liste' ? maengel > 0 : w[e.feld] === true)).map((e) => e.text);
  if (w.frist && maengel && w.keine_maengel !== true) s.push(FRIST_SATZ.replace('{frist}', datum(String(w.frist))));
  return s.join('\n');
}

const UNTERSCHRIFTEN = PARTEIEN.map((x) => ({ text: x.titel, bild: `unterschrift_${x.k}`, name: `name_${x.k}`, fehlt: `fehlt_${x.k}` }));

export const abnahmeAusdruck: Ausdruck = {
  id: 'post.abnahme', skizzieren: true, titel: 'Abnahmeniederschrift', objekt: 'abnahme', dateiname: 'Abnahme {firma} {abnahme_am}', rolle: 'protokolle', vermerk: 'pdf',
  fuss: '{buero} · {projekt} · Abnahme {firma}[ vom {abnahme_am}]',
  bloecke: [
    { id: 'kopf', art: 'briefkopf' },
    { id: 'titel', art: 'titel', text: 'Abnahmeniederschrift zur technischen Abnahme einer Bauleistung', unter: '{projekt}' },
    { id: 'angaben', art: 'felder', felder: ['firma', 'arbeiten', 'auftrag_vom', 'abnahme_am', 'ort'] },
    { id: 'teilnehmer', art: 'felder', titel: 'Teilnehmer:in', felder: ['teilnehmer_ag', 'teilnehmer_arch', 'teilnehmer_an'] },
    { id: 'erklaerung', art: 'berechnet', quelle: 'abnahme.erklaerung', titel: 'für die Architekt:in/Ingenieur:in' },
    { id: 'an_erklaerung', art: 'text', feld: 'an_erklaerung' },
    { id: 'unterschriften', art: 'unterschriften', parteien: UNTERSCHRIFTEN },
    // die Mängelliste als eigenes Blatt wie in der Vorlage des Büros (Wunsch 15.12.2026): nur mit Mängeln, mit Angaben und eigenen Unterschriften
    { id: 'm_umbruch', art: 'umbruch', nurMit: 'maengel' },
    { id: 'm_titel', art: 'titel', text: 'Mängelliste zur Abnahmeniederschrift', unter: '{projekt}', nurMit: 'maengel' },
    { id: 'm_angaben', art: 'felder', felder: ['firma', 'arbeiten', 'auftrag_vom', 'abnahme_am', 'ort'], nurMit: 'maengel' },
    { id: 'maengel', art: 'liste', objekt: 'abnahme_mangel', ueber: 'abnahme', titel: 'Mängel, Art und Ortsbezeichnung', spalten: ['reihe', 'text'] },
    { id: 'm_unterschriften', art: 'unterschriften', parteien: UNTERSCHRIFTEN, nurMit: 'maengel' },
    { id: 'fotos', art: 'bilder', objekt: 'foto', ueber: 'bezug', titel: 'Fotos', beschriftung: 'beschriftung', neueSeite: true, nummern: true },
  ],
};

/** Erklärung in der Niederschrift: die zutreffenden Sätze, Mängel laut Mängelblatt, Gewährleistungsfrist – Browser und Server gleich. */
export const DRUCKQUELLEN: Record<string, Druckquelle> = {
  'abnahme.erklaerung': {
    braucht: [{ objekt: 'abnahme_mangel', feld: 'abnahme', wert: 'id' }],
    tabellen: (hole, a) => {
      const n = hole('abnahme_mangel', 'abnahme', a.id).length, g = gewaehrleistung(a.werte);
      const zeilen = [...erklaerungsText(a.werte, n, de).split('\n').filter(Boolean).map((t) => ({ zellen: [t] })),
        ...(n ? [{ zellen: [`Mängel, Art und Ortsbezeichnung: siehe Mängelliste (${n} ${n === 1 ? 'Mangel' : 'Mängel'}).`] }] : []),
        ...(g ? [{ zellen: [`Gewährleistungsfrist – Beginn: ${de(g.beginn)}, Ende: ${de(g.ende)}`] }] : [])];
      return zeilen.length ? [{ spalten: [{ titel: '' }], zeilen }] : [];
    },
  },
};
