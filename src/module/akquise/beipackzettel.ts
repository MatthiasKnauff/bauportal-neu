// Akquise (wie bisher): Anfragen ohne Projekt – Bauherr:in, Stand, Wiedervorlage, Notizen und die Honorar-Überschläge dazu.
// Eine Akquise ist kein Projekt (sie steht nicht in der Projektwahl); „In ein Projekt umwandeln“ legt das Projekt an, die Überschläge
// werden seine Honoraraufträge. Sehen und bearbeiten: ab Werk die Büroleitung.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { NUR_BUEROLEITUNG } from '../../kern/rechte';
import { ordnerName } from '../../kern/ablageordner';

export const AKQUISE_STAENDE: [string, string][] = [['anfrage', 'Anfrage'], ['angebot', 'Angebot abgegeben'], ['zusage', 'Zusage'], ['absage', 'Absage']];

/** Einstellungen der App (wie bisher Verwaltung → Einstellungen → Akquise): in welchem Ordner der Ablage die Akquisen liegen und wie ihr
 *  Archiv darin heißt – leer: „Akquise“ und „_Archiv“. Schon angelegte Ordner bleiben, wo sie sind. */
export const AKQUISE_EINSTELLUNG_ID = '00000000-0000-4000-8000-0000000a7015';
export const AKQUISE_AB_WERK = { ordner: 'Akquise', archiv: '_Archiv' };
export const akquiseEinstellung: ObjektModell = {
  name: 'akquise_einstellung', titel: 'Einstellungen Akquise', titelMehrzahl: 'Einstellungen Akquise', anzeigeFeld: 'ordner', einzeln: AKQUISE_EINSTELLUNG_ID, rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'ordner', titel: 'Ordner der Akquisen in der Ablage (leer: Akquise)', art: 'text', gruppe: 'Ordner' },
    { name: 'archiv', titel: 'Ordner des Archivs darin (leer: _Archiv)', art: 'text', gruppe: 'Ordner' },
    { name: 'ue_sammel', titel: 'Honorar-Überschläge zuordnen: ein Sammel-Eintrag in „Alles offen“ statt einer je Überschlag', art: 'ja_nein', gruppe: 'Alles offen' },
  ],
};
/** Ordner aus den Einstellungen – leere gelten wie ab Werk */
export const akquiseOrdnerNamen = (w: Record<string, unknown> | undefined) => ({
  ordner: ordnerName(String(w?.ordner ?? '')) || AKQUISE_AB_WERK.ordner, archiv: ordnerName(String(w?.archiv ?? '')) || AKQUISE_AB_WERK.archiv });

export const akquise: ObjektModell = {
  name: 'akquise', titel: 'Akquise', titelMehrzahl: 'Akquisen', anzeigeFeld: 'name', sortierFeld: 'wiedervorlage', rechte: NUR_BUEROLEITUNG,
  felder: [
    { name: 'name', titel: 'Akquise', art: 'text', pflicht: true, inListe: true, breite: 260, kartenBreite: 6 },
    { name: 'stand', titel: 'Stand', art: 'auswahl', inListe: true, breite: 150, optionen: AKQUISE_STAENDE.map(([wert, titel]) => ({ wert, titel })) },
    { name: 'wiedervorlage', titel: 'Wiedervorlage', art: 'datum', inListe: true, breite: 110 },
    { name: 'kontakt', titel: 'Bauherr:in (Adressen)', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 200, gruppe: 'Bauherr:in',
      neuAnlegen: { art: 'person' } },
    { name: 'bauherr', titel: 'Bauherr:in (ohne Kontakt)', art: 'text', gruppe: 'Bauherr:in' },
    { name: 'ansprech', titel: 'Ansprechpartner:in', art: 'text', gruppe: 'Bauherr:in' },
    { name: 'telefon', titel: 'Telefon', art: 'telefon', gruppe: 'Bauherr:in' },
    { name: 'email', titel: 'E-Mail', art: 'email', gruppe: 'Bauherr:in' },
    { name: 'adresse', titel: 'Baustelle (Straße, PLZ Ort)', art: 'text', inListe: true, breite: 220, gruppe: 'Vorhaben' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Vorhaben' },
    // führt „Archivieren“ in der Karte (verschiebt den Ordner mit, wie bisher)
    { name: 'archiviert', titel: 'Archiviert', art: 'ja_nein', inListe: true, breite: 90, verborgen: true },
    { name: 'projekt', titel: 'Umgewandelt in', art: 'verweis', ziel: 'projekt', inListe: true, breite: 200 },
    // Ordner auf dem Dateiserver (wie bisher „Akquise/<Ordner>“) – beim ersten Öffnen der Dateien aus dem Namen festgelegt, danach fest
    { name: 'ordner', titel: 'Ordner auf dem Dateiserver', art: 'text', verborgen: true },
  ],
};

/** Projektnummer wie im Büro: Buchstaben und Ziffern vorn (A562, A450.23). */
export const NUMMER = /^([A-Za-z]{1,3})(\d{2,5})(?=[\s.,_-]|$)/;
/** Die nächste freie Projektnummer (wie bisher): der Buchstabe mit der höchsten Nummer, eins weiter, gleich viele Stellen. */
export function naechsteNummer(nummern: string[]): string {
  const best = new Map<string, [number, number]>();
  for (const n of nummern) { const m = NUMMER.exec((n ?? '').trim()); if (!m) continue; const k = m[1]!.toUpperCase(), z = Number(m[2]), alt = best.get(k);
    if (!alt || z > alt[0]) best.set(k, [z, m[2]!.length]); }
  if (!best.size) return '';
  const [k, [z, breite]] = [...best].sort((a, b) => b[1][0] - a[1][0])[0]!;
  return `${k}${String(z + 1).padStart(breite, '0')}`;
}
/** „Musterweg 1, 45127 Essen“ → Straße, PLZ, Ort (wie bisher beim Umwandeln). */
export function adresseTeilen(a: string): { strasse: string; plz: string; ort: string } {
  const i = a.lastIndexOf(','), strasse = i >= 0 ? a.slice(0, i).trim() : '', rest = (i >= 0 ? a.slice(i + 1) : a).trim();
  const m = /^(\d{5})\s+(.*)$/.exec(rest);
  return { strasse, plz: m ? m[1]! : '', ort: m ? m[2]!.trim() : rest };
}

export const akquiseModul: Beipackzettel = {
  id: 'akquise',
  zeichen: 'telefon',
  farbe: '#b45309',
  name: 'Akquise',
  version: '0.1.0',
  beschreibung: 'Anfragen ohne Projekt – Bauherr:in, Stand, Wiedervorlage, Honorar-Überschläge; „In ein Projekt umwandeln“ legt das Projekt an.',
  braucht: ['projekte', 'adressen', 'honorar'],
  handy: 'lesen',   // wie bisher (Handyansicht je App, 22.11.2026): am Handy nur ansehen
  objekte: [akquise, akquiseEinstellung],
  ansichten: [
    { id: 'akquisen', titel: 'Akquisen', abschnitt: 'Akquise', zeichen: 'telefon', objekt: 'akquise', filter: { archiviert: false },
      hilfe: 'Anfragen ohne Projekt: Bauherr:in (aus den Adressen oder nur als Text), Stand (Anfrage, Angebot abgegeben, Zusage, Absage), Wiedervorlage und Notizen. Eine fällige Wiedervorlage steht in „Alles offen“.\n\nHonorar-Überschläge („Honorar überschlagen“ in der App Honorar) lassen sich an eine Akquise hängen. „In ein Projekt umwandeln …“ legt das Projekt mit der nächsten freien Nummer an; die Überschläge werden seine Honoraraufträge (Stand Angebot).' },
    { id: 'archiv', titel: 'Archiv', abschnitt: 'Akquise', zeichen: 'archiv', objekt: 'akquise', filter: { archiviert: true },
      hilfe: 'Archivierte Akquisen – z. B. nach einer Absage. Haken „Archiviert“ heraus holt sie zurück.' },
    // Dateien der Akquise (wie bisher): auf dem Dateiserver unter „Akquise/<Ordner>“ – geöffnet aus der Karte
    { id: 'dateien', titel: 'Dateien der Akquise', abschnitt: 'Akquise', zeichen: 'dateien', imMenue: false,
      hilfe: 'Die Dateien der Akquise auf dem Dateiserver (Akquise/Name) – Dokumente hineinziehen legt sie im links gewählten Ordner ab; ansehen, kopieren, verschieben (auch in ein Projekt), Papierkorb wie in „Alle Dateien“.' },
  ],
};
