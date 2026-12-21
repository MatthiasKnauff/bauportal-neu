// Bauantrag – reine Rechnung (wie im bisherigen Bauportal, bpcore/bauantrag.py): welche Angaben je Schritt, wo jede steht (Ziel),
// was die Quellen vorschlagen (Gebäudemodell, Projektdaten, Büro, Konto), welche Bauvorlagen dazugehören, woran ihre Dateien erkannt
// werden, bis wann Nachgereichtes kommen muss und was vor dem Einreichen noch fehlt. Im Browser und in den Tests gleich.
import type { Wert, Werte } from '../../kern/modell';
import { nurZeichen } from '../../kern/werttext';

export type SchrittId = 'verfahren' | 'beteiligte' | 'grundstueck' | 'vorhaben' | 'berechnungen' | 'vordrucke' | 'statistik' | 'bauvorlagen' | 'pruefen';
export const SCHRITTE: { id: SchrittId; titel: string }[] = [
  { id: 'verfahren', titel: 'Verfahren & Formulare' }, { id: 'beteiligte', titel: 'Beteiligte' }, { id: 'grundstueck', titel: 'Grundstück' },
  { id: 'vorhaben', titel: 'Vorhaben & Kenndaten' }, { id: 'berechnungen', titel: 'Berechnungen' }, { id: 'vordrucke', titel: 'Angaben der Vordrucke' }, { id: 'statistik', titel: 'Statistikbogen' }, { id: 'bauvorlagen', titel: 'Bauvorlagen & Dokumente' }, { id: 'pruefen', titel: 'Prüfen & Ausdruck' }];
/** Der Ablauf in vier Schritten (Wunsch 04.12.2026): Formulare wählen → ausfüllen → Dokumente dazu → Ausdruck mit Ausfertigungen und Anschreiben.
 *  Ausfüllen fasst die Angaben zusammen (Beteiligte, Grundstück, Vorhaben, Vordrucke). */
export const HAUPTSCHRITTE: { id: string; titel: string; schritte: SchrittId[] }[] = [
  { id: 'formulare', titel: 'Formulare wählen', schritte: ['verfahren'] }, { id: 'ausfuellen', titel: 'Ausfüllen', schritte: ['beteiligte', 'grundstueck', 'vorhaben', 'berechnungen', 'vordrucke', 'statistik'] },
  { id: 'dokumente', titel: 'Dokumente', schritte: ['bauvorlagen'] }, { id: 'ausdruck', titel: 'Ausdruck', schritte: ['pruefen'] }];
export const hauptschrittVon = (s: string) => HAUPTSCHRITTE.find((h) => h.schritte.includes(s as SchrittId));

/** Wo eine Angabe steht: am Antrag, am Projekt, an der Bauherrschaft (Adressen), an der Person der Entwurfsverfasser:in, am Büro. */
export type Ziel = 'antrag' | 'projekt' | 'bauherr' | 'entwurf' | 'buero';
export const ZIEL_OBJEKT: Record<Ziel, string> = { antrag: 'bauantrag', projekt: 'projekt', bauherr: 'kontakt', entwurf: 'benutzer', buero: 'buero' };
export interface AntragFeld { schritt: SchrittId; ziel: Ziel; feld: string; titel?: string; pflicht?: boolean; nurBuero?: boolean; abschnitt?: string }

const f = (schritt: SchrittId, abschnitt: string, ziel: Ziel, feld: string, pflicht = false, titel?: string, nurBuero?: boolean): AntragFeld =>
  ({ schritt, abschnitt, ziel, feld, pflicht, ...(titel ? { titel } : {}), ...(nurBuero ? { nurBuero } : {}) });

/** Die Angaben in der Reihenfolge der Schritte (wie bisher; Pflicht = zählt bei „fehlt“). */
export const ANTRAG_FELDER: AntragFeld[] = [
  f('verfahren', 'Verfahren', 'antrag', 'verfahren', true), f('verfahren', 'Verfahren', 'antrag', 'verfahrensart'), f('verfahren', 'Verfahren', 'antrag', 'bundesland', true, 'Bundesland'),
  f('verfahren', 'Verfahren', 'projekt', 'behoerde', true),
  // wie bisher: der Stand steht im letzten Schritt „Prüfen & Ausdruck“
  f('pruefen', 'Stand', 'antrag', 'stand'), f('pruefen', 'Stand', 'antrag', 'bezug'), f('pruefen', 'Stand', 'antrag', 'ursprung'), f('pruefen', 'Stand', 'antrag', 'aenderung'),
  f('pruefen', 'Stand', 'antrag', 'aktenzeichen'), f('pruefen', 'Stand', 'antrag', 'eingereicht_am'),
  f('beteiligte', 'Bauherrschaft', 'projekt', 'bauherrschaft', true, 'Bauherrschaft (aus den Adressen)'), f('beteiligte', 'Bauherrschaft', 'projekt', 'bh_vertreter'),
  f('beteiligte', 'Bauherrschaft', 'bauherr', 'strasse', true, 'Straße, Nr. der Bauherrschaft'), f('beteiligte', 'Bauherrschaft', 'bauherr', 'plz', true), f('beteiligte', 'Bauherrschaft', 'bauherr', 'ort', true),
  f('beteiligte', 'Bauherrschaft', 'bauherr', 'telefon'), f('beteiligte', 'Bauherrschaft', 'bauherr', 'email'),
  f('beteiligte', 'Entwurfsverfasser:in', 'antrag', 'ev_wahl', true), f('beteiligte', 'Entwurfsverfasser:in', 'antrag', 'entwurf', true),
  f('beteiligte', 'Entwurfsverfasser:in', 'entwurf', 'beruf', true), f('beteiligte', 'Entwurfsverfasser:in', 'entwurf', 'kammer'), f('beteiligte', 'Entwurfsverfasser:in', 'entwurf', 'kammernr', true),
  f('beteiligte', 'Entwurfsverfasser:in', 'buero', 'name', true, 'Büro', true), f('beteiligte', 'Entwurfsverfasser:in', 'buero', 'strasse', true, 'Straße, Nr. des Büros'),
  f('beteiligte', 'Entwurfsverfasser:in', 'buero', 'plz', true, 'PLZ des Büros'), f('beteiligte', 'Entwurfsverfasser:in', 'buero', 'ort', true, 'Ort des Büros'),
  f('beteiligte', 'Entwurfsverfasser:in', 'buero', 'telefon'), f('beteiligte', 'Entwurfsverfasser:in', 'buero', 'email'),
  ...['tragwerk', 'bauleitung', 'nw_waerme', 'nw_schall', 'nw_brand'].map((n) => f('beteiligte', 'Fachplanung und Nachweise', 'projekt', n)),
  f('grundstueck', 'Lage', 'projekt', 'strasse', true), f('grundstueck', 'Lage', 'projekt', 'plz', true), f('grundstueck', 'Lage', 'projekt', 'ort', true),
  f('grundstueck', 'Lage', 'projekt', 'gemarkung', true), f('grundstueck', 'Lage', 'projekt', 'flur', true), f('grundstueck', 'Lage', 'projekt', 'flurstueck', true), f('grundstueck', 'Lage', 'projekt', 'flaeche'),
  ...['bplan', 'gebiet', 'baulasten', 'denkmal'].map((n) => f('grundstueck', 'Planungsrecht', 'projekt', n)),
  f('vorhaben', 'Vorhaben', 'antrag', 'bezeichnung', true), f('vorhaben', 'Vorhaben', 'antrag', 'art', true), f('vorhaben', 'Vorhaben', 'projekt', 'nutzung'),
  f('vorhaben', 'Vorhaben', 'projekt', 'gebaeudeklasse', true), f('vorhaben', 'Vorhaben', 'projekt', 'sonderbau', true),
  ...['grf', 'bgf', 'bri', 'nrf', 'grz', 'gfz', 'geschosse', 'hoehe', 'we', 'st_notw', 'st_nachg'].map((n) => f('vorhaben', 'Kenndaten', 'projekt', n)),
  f('vorhaben', 'Kosten', 'antrag', 'rohbau', true), f('vorhaben', 'Kosten', 'antrag', 'herstellung', true),
];

/** Bauvorlagen (wie bisher, in der Reihenfolge der Anlagen): Stichwörter im Dateinamen erkennen sie im Projektordner. */
export const BAUVORLAGEN: { schluessel: string; titel: string; worte: string[]; pflicht: boolean }[] = [
  { schluessel: 'antrag', titel: 'Antragsformular', worte: [], pflicht: true },
  { schluessel: 'statistik', titel: 'Statistischer Erhebungsbogen', worte: ['statistik', 'erhebungsbogen'], pflicht: true },
  { schluessel: 'liegenschaft', titel: 'Auszug aus der Liegenschaftskarte', worte: ['liegenschaft', 'flurkarte', 'katasterkarte'], pflicht: true },
  { schluessel: 'lageplan', titel: 'Amtlicher Lageplan', worte: ['lageplan'], pflicht: true },
  { schluessel: 'grundrisse', titel: 'Bauzeichnungen – Grundrisse 1:100', worte: ['grundriss'], pflicht: true },
  { schluessel: 'schnitte', titel: 'Bauzeichnungen – Schnitte', worte: ['schnitt'], pflicht: true },
  { schluessel: 'ansichten', titel: 'Bauzeichnungen – Ansichten', worte: ['ansicht'], pflicht: true },
  { schluessel: 'baubeschreibung', titel: 'Baubeschreibung', worte: ['baubeschreibung'], pflicht: true },
  { schluessel: 'berechnungen', titel: 'Berechnungen BRI, BGF, GRZ/GFZ', worte: ['berechnung', 'flaechenberechnung', 'bri', 'bgf', 'wohnflaeche'], pflicht: true },
  { schluessel: 'statik', titel: 'Standsicherheitsnachweis', worte: ['statik', 'standsicherheit', 'tragwerk', 'positionsplan'], pflicht: true },
  { schluessel: 'waerme', titel: 'Wärmeschutznachweis (GModG)', worte: ['gmodg', 'geg', 'waermeschutz', 'energiebedarf', 'enev'], pflicht: true },
  { schluessel: 'brandschutz', titel: 'Brandschutzkonzept / -nachweis', worte: ['brandschutz'], pflicht: false },
  { schluessel: 'stellplatz', titel: 'Stellplatznachweis', worte: ['stellplatz'], pflicht: false },
  { schluessel: 'entwaesserung', titel: 'Entwässerungsantrag', worte: ['entwaesserung', 'kanal'], pflicht: false },
];

/** Klein, ohne Umlaute und Trennzeichen – „Flächen-Berechnung.pdf“ ↔ „flaechenberechnung“. */
/** Wörter wie „bri“ nur als ganzes Wort (sonst träfe „Fabrik“) – kurze Stichwörter (≤ 3) brauchen Grenzen im Dateinamen. */
const passt = (name: string, wort: string) => (wort.length <= 3 ? new RegExp(`(^|[^a-z])${wort}([^a-z]|$)`).test(name.toLowerCase()) : nurZeichen(name).includes(wort));

export interface Datei { pfad: string; name?: string; dok?: string }   // dok: Dokument, das von Hand dazugehört (Vom Rechner, aus dem Projektordner)
const dateiname = (d: Datei) => d.name ?? d.pfad.split('/').pop() ?? d.pfad;
/** Dateien im Projektordner, die zu einer Bauvorlage passen (höchstens fünf, PDFs zuerst). */
export function erkennen(schluessel: string, dateien: Datei[]): Datei[] {
  const b = BAUVORLAGEN.find((x) => x.schluessel === schluessel);
  if (!b?.worte.length) return [];
  return dateien.filter((d) => b.worte.some((w) => passt(dateiname(d), w)))
    .sort((x, y) => Number(!/\.pdf$/i.test(x.pfad)) - Number(!/\.pdf$/i.test(y.pfad)) || dateiname(x).localeCompare(dateiname(y), 'de')).slice(0, 5);
}

/** Frist zum Nachreichen: festes Datum oder Beginn der Leistung im Bauzeitenplan minus Vorlauf in Tagen (wandert mit dem Plan). */
export function nachFrist(w: Werte, beginn: (vorgang: string) => string | undefined): string {
  const b = w.vorgang ? beginn(String(w.vorgang)) : undefined;
  if (b) { const d = new Date(`${b}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - Math.max(0, Number(w.vorlauf ?? 0) || 0)); return d.toISOString().slice(0, 10); }
  return String(w.bis ?? '');
}

/** Stand einer Bauvorlage: von Hand gesetzt, sonst „liegt vor“, wenn eine Datei passt (oder von Hand zugeordnet ist), sonst „fehlt“.
 *  Das Antragsformular kommt aus dem Bauportal selbst (Stufe 2) – es zählt nie als fehlend. */
/** Bauvorlagen, die das Bauportal selbst erzeugt (21.12.2026): die Berechnungen aus Gebäudemodell und Projektdaten – als Ausdruck ins Paket. */
export const AUSDRUCK_VORLAGEN: Record<string, { ausdruck: string; titel: string }> = { berechnungen: { ausdruck: 'bauantrag.berechnungen', titel: 'Berechnungen (aus dem Bauportal)' } };
export function bvStand(schluessel: string, eintrag: Werte | undefined, dateien: number, ausBauportal = false): string {
  if (eintrag?.stand) return String(eintrag.stand);
  if (schluessel === 'antrag') return 'da';
  return dateien > 0 || ausBauportal ? 'da' : 'offen';
}

// ---------- Vorschläge: was gilt, solange ein Feld leer ist (Herkunft wie bisher je Wert) ----------
export interface Quellen {
  projekt: Werte; antrag: Werte; buero: Werte; ich: { id: string; werte: Werte };
  gebaeude: Werte[];          // Gebäude der gültigen Version des Gebäudemodells
  kosten?: { name: string; kg300: number; kg400: number };   // gültige Kostenermittlung (App Baukosten), netto
  /** aus den Berechnungen zum Antrag (21.12.2026): BRI aus den Geschossen, Wohnfläche aus den Räumen, Zahl der Vollgeschosse – gilt, wenn am Gebäude nichts steht */
  berechnet?: { bri: number | null; wohnflaeche: number | null; bgf: number | null; vollgeschosse: number | null };
}
const MASSNAHME_ART: Record<string, string> = { Neubau: 'Errichtung', Umbau: 'Änderung', Erweiterung: 'Erweiterung', 'Sanierung / Modernisierung': 'Änderung', Instandsetzung: 'Änderung', Abbruch: 'Abbruch' };
const summe = (g: Werte[], n: string): number | null => { const z = g.map((x) => Number(x[n])).filter((x) => Number.isFinite(x) && x > 0); return z.length ? Math.round(z.reduce((a, b) => a + b, 0) * 10) / 10 : null; };

/** Vorschläge je „ziel.feld“: Wert und woher – gilt, bis jemand selbst etwas einträgt (wie das Erben). */
export function vorschlaege(q: Quellen): Record<string, { wert: Wert; von: string }> {
  const aus: Record<string, { wert: Wert; von: string }> = {};
  const setze = (k: string, wert: Wert | undefined, von: string) => { if (wert !== undefined && wert !== null && wert !== '' && !aus[k]) aus[k] = { wert, von }; };
  setze('antrag.verfahren', 'baugenehmigung', 'ab Werk');
  setze('antrag.stand', 'entwurf', 'ab Werk');
  setze('antrag.bezug', 'neu', 'ab Werk');
  setze('antrag.bundesland', q.buero.bundesland, 'vom Büro');
  const ichDarf = q.ich.werte.bauvorlage === true;
  setze('antrag.ev_wahl', ichDarf ? 'persoenlich' : 'buero', ichDarf ? 'du bist bauvorlageberechtigt' : 'vom Büro');
  setze('antrag.entwurf', ichDarf ? q.ich.id : q.buero.bauvorlage_von, ichDarf ? 'du' : 'vom Büro');
  setze('antrag.bezeichnung', q.projekt.beschreibung || q.projekt.name, 'aus den Projektdaten');
  setze('antrag.art', MASSNAHME_ART[String(q.projekt.massnahme ?? '')], 'aus der Maßnahme');
  setze('projekt.sonderbau', 'nein', 'ab Werk');
  // Kosten wie bisher aus der Kostenermittlung: Rohbau näherungsweise KG 300, Herstellung KG 300 + 400 – sonst der Kostenrahmen
  if (q.kosten?.kg300) setze('antrag.rohbau', Math.round(q.kosten.kg300), `Kostenermittlung „${q.kosten.name}“`);
  if (q.kosten && q.kosten.kg300 + q.kosten.kg400 > 0) setze('antrag.herstellung', Math.round(q.kosten.kg300 + q.kosten.kg400), `Kostenermittlung „${q.kosten.name}“`);
  setze('antrag.herstellung', q.projekt.kostenrahmen, 'Kostenrahmen der Projektdaten');
  // Gebäudemodell (gültige Version): Summen über die Gebäude
  setze('projekt.bgf', summe(q.gebaeude, 'bgf'), 'Gebäudemodell');
  setze('projekt.bgf', q.berechnet?.bgf, 'Berechnungen (Geschosse)');
  setze('projekt.bri', summe(q.gebaeude, 'bri'), 'Gebäudemodell');
  setze('projekt.bri', q.berechnet?.bri, 'Berechnungen (Geschosse)');
  setze('projekt.we', summe(q.gebaeude, 'einheiten'), 'Gebäudemodell');
  setze('projekt.nrf', summe(q.gebaeude, 'wohnflaeche'), 'Gebäudemodell');
  setze('projekt.nrf', q.berechnet?.wohnflaeche, 'Berechnungen (Räume)');
  const gz = q.gebaeude.map((g) => Number(g.geschosszahl)).filter((x) => x > 0);
  setze('projekt.geschosse', gz.length ? Math.max(...gz) : null, 'Gebäudemodell');
  setze('projekt.geschosse', q.berechnet?.vollgeschosse, 'Berechnungen (Vollgeschosse)');
  return aus;
}

/** Gilt eine Angabe in diesem Antrag? (Büro-Name nur, wenn das Büro Entwurfsverfasser:in ist; Ursprung/Änderung nur bei Änderung …) */
export function giltFeld(a: AntragFeld, wahl: string): boolean {
  return !(a.nurBuero && wahl !== 'buero');
}

/** Was fehlt: Pflichtangaben ohne Wert (je Schritt) und Pflicht-Bauvorlagen, die fehlen („wird nachgereicht“ fehlt nicht). */
export function fehlt(werte: (a: AntragFeld) => Wert | undefined, gilt: (a: AntragFeld) => boolean, bv: { schluessel: string; stand: string }[]): { feld: AntragFeld[]; bauvorlagen: string[] } {
  const leer = (w: Wert | undefined) => w === null || w === undefined || w === '';
  return {
    feld: ANTRAG_FELDER.filter((a) => a.pflicht && gilt(a) && leer(werte(a))),
    bauvorlagen: BAUVORLAGEN.filter((b) => b.pflicht && bv.find((x) => x.schluessel === b.schluessel)?.stand === 'offen').map((b) => b.schluessel),
  };
}
