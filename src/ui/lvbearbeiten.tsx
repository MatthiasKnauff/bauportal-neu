// Baustein „LV-Baum“ (wie im bisherigen Bauportal, dort viermal getrennt gebaut – hier einmal): Projekt → LVs als Ordner → Gliederung →
// Positionen. Das gewählte LV ist offen, die anderen stehen zugeklappt darüber und darunter (Klick öffnet). Die erste Spalte
// „Bezeichnung“ (OZ und Kurztext) gehört dem Baustein; die übrigen Spalten bringt jede Ansicht mit (LV: Menge, EH, Art, KG, EP, GP –
// Preisspiegel: Preise je Bieter:in – Aufträge: Auftrag, Prognose, abgerechnet). Summen je Titel, LV und Projekt rechnet der Baustein
// aus der Summe der Spalte. Bearbeiten in der Zelle (Enter eine Zeile tiefer, Tab zur nächsten Spalte), Auswahl wie in Windows,
// Spalten wählen/ordnen/passend machen. Mit „struktur“ (LV bearbeiten) dazu: neue Zeilen, Gliederung, Nummerieren, Ziehen an der OZ,
// Kopieren/Einfügen, Langtext, Löschen. Nach der Vergabe ist das LV gesperrt – 🔒 schaltet es bis zum Neuladen frei.
import { vergabeAufheben } from './vergabeaufheben';
import { abweichungHtml } from '../kern/abweichung';
import { imPapierkorbAbgelegt } from '../kern/ablageordner';
import { tasteAusFenster } from './baukasten/tasten';
import { dateiFrage, dateienAn, imVerzeichnisLoeschen } from './dateifrage';
import { ausschreibungsdatenOeffnen } from './avakopf';
import { Spaltenfeld } from './baukasten/spaltenfeld';
import { FeldEingabe } from './baukasten/feld';
import { zeilenZiehen } from './baukasten/zeilenzug';
import { passt, suchworte } from '../module/ava/suche';
import { avaSuchtext } from './avasuche';
import { rechenweg } from '../kern/rechenweg';
import { For, Show, createEffect, createMemo, createRoot, createSignal, onCleanup, onMount, untrack, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Wert, Werte } from '../kern/modell';
import { ebeneAendern, elternTitel, ozSchluessel, gaebPruefung, gliederungEinfuegen, lvZeilen, mitUnterzeilen, maskeBeispiel, maskeLesen, maskePruefen, maskeSchreiben, positionEinfuegen, positionsOzAendern, ozZerlegen, hinweisEinfuegen, hinweiseUmstellen, einfuegeStelle, nummerieren, verschieben, type LvZeile, type OzMaske } from '../module/ava/lvbaum';
import { Auswahlliste } from './baukasten/auswahlliste';
import { ablageAus, herkunftLesen, positionAusText, zeileAusLink, type Ablage } from '../module/ava/kopierquelle';
import { ablageAusOrdner, ausschreibenAdresse, ausschreibenKennung, knotenSuchen, positionenUnter } from '../module/ava/ausschreiben';
import { adeBaum, adeKataloge, adePosition, adePositionen } from './ausschreiben';
import { lvAblage, setLvAblage, setLvZielfeld } from './kopierquelle';
import { dateienVomRechner } from './baukasten/dateienziehen';
import { istZuschlag, summeGeschaetzt, zaehlt, zahl } from '../module/ava/rechnung';
import { Dialog } from './baukasten/dialog';
import { langtextMenue, ErgaenzungFenster } from './textergaenzung';
import { elementArt, elementOeffnen, elementeVon } from './lvelement';
import { lvOffen, modellQuelle, quellenMeldungen } from './lvquelle';
import { Meldesymbol, type Meldung } from './baukasten/meldesymbol';
import { lvWiederherstellen } from './lvloeschen';
import { MODELL } from '../module/ava/modellplan';
import { imLvGeaendert, standVon, type LvZeilePlan } from '../module/ava/lvplan';
import { rueckgabe, type Rueckgabe } from '../module/ava/rueckfuehrung';
import { NeuesLv } from './neueslv';
import { projektId } from './projekt';
import { AusBaukosten } from './baukosten';
import { sprung } from './sprung';
import { lvFolge, lvReiter, lvVon, lvWaehlen, setLvBefehle, setLvReiter } from './avakopf';
import { lvTeilWahl } from '../kern/druck';
import { druckOeffnen } from './druck';
import { positionZeigen, setZuZeigen, zuZeigen } from './lvzeigen';
import { allePositionenVon, epVon, gaebAusgeben, gaebPlanungAusgeben, gaebX86Ausgeben, gpMit, nachtragAnlegen, nachtragNeu } from './avadaten';
import { LvExcelFenster, lvExcelAusgeben } from './lvexcel';
import { LvAusDateiFenster } from './lvausdatei';
import { lvImport, lvImportDatei } from './lvimport';
import type { Mitte } from './baukasten/anpassung';
import { Ebenen, astKlappen, darunter, Klappe, Ordner } from './baukasten/baum';
import { zeigeMenue, type Menuepunkt } from './baukasten/kontextmenue';
import type { Knopf } from './baukasten/menueleiste';
import { spaltenwahl, zusatzMessen, type Spaltenart } from './baukasten/spalten';
import { Zeichen } from './baukasten/zeichen';
import { zeilenwahl } from './baukasten/zeilenwahl';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, nachEigenemSchritt, rueckgaengig, sicht, verweisname } from './unterbau/abgleich';
import { eigenesLoeschen } from './baukasten/detailkarte';
import { ablageZiel, dokumenteAblegen, setAblageZiel } from './dokumentablage';
import { LvArchiv, LvMarkiertLeiste, lvMarkierung } from './lvliste';
import { darf, modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { SchaetzpreisFenster, schaetzpreiseSuchen, type Gesetzt, type Offen, ohnePreis } from './schaetzpreis';
import { schaetzHerkunft, schaetzText } from '../module/kataloge/schaetzpreis';
import { bezugMoeglich, istHinweis, istText } from '../kern/lvarten';
import { lvVergleich } from '../kern/oz';
import { spalteFilterPasst } from '../kern/filterbedingung';
import { geld, nummerUndName, projektTitel } from '../kern/werttext';
import { merken, holen } from './unterbau/speicher';
import { positionsfenster } from './unterbau/kartendialog';
import { LeereSeite } from './baukasten/leereseite';
import { fokus } from './baukasten/fokus';

/** Eine Spalte des LV-Baums (die erste, „Bezeichnung“, bringt der Baustein selbst mit). */
export interface BaumSpalte {
  id: string; titel: string; breite: number; rechts?: boolean; hilfe?: string;
  /** Anzeige in der Zeile einer Position (Titel: die Summe, wenn es eine gibt) */
  wert: (pos: Zeile) => string;
  /** Summe über Positionen – für Titel, LV, Projekt und den Fuß. Ohne: die Zelle bleibt dort leer. */
  summe?: (positionen: Zeile[]) => number | null;
  /** Bearbeiten in der Zelle: Text im Feld (ohne: wie angezeigt) und Übernehmen – Fehlertext zurück, wenn es nicht geht */
  setzen?: (pos: Zeile, text: string) => string | void;
  roh?: (pos: Zeile) => string;
  /** Tab springt über diese Spalte (selten gebraucht, z. B. Bezug) – Klick, F2 und Tippen in der Zelle gehen weiter */
  ohneTab?: boolean;
  /** Stellschraube auswahl (Wunsch 21.12.2026): Feld der Position mit Auswahl (Art, Einheit) – F2, Enter oder ▾ in der Zelle öffnen eine kleine
   *  Liste (Baustein FeldEingabe mit gleichAuf); Tippen schreibt wie bisher (Art: N, E, A …; Einheit frei) */
  auswahl?: string;
  /** das Feld nimmt angetippte Zahlen auf (Baustein Zahl aufnehmen, z. B. aus der Rechnung im Dokument) */
  rechenweg?: boolean;
  klasse?: (pos: Zeile) => string | undefined;
  /** Hinweis zur Zelle (Tooltip, kleine Marke in der Ecke), z. B. die Bieterangaben zu einem Preis */
  hinweis?: (pos: Zeile) => string | undefined;
  /** frei: nicht in der Spaltenwahl, immer hinten (z. B. je Bieter:in eine Spalte) */
  frei?: boolean;
  /** ab Werk ausgeblendet (in der Spaltenwahl einschaltbar) – damit die Standardbreite ohne waagerechtes Rollen auskommt */
  aus?: boolean;
  kopf?: () => JSX.Element;
  /** kleiner Knopf vor dem Wert einer Position (z. B. → Menge der Firma übernehmen) – ohne: keiner */
  knopf?: (pos: Zeile) => { text: string; titel: string; tun: () => void } | undefined;
  /** Abweichung in % unter dem Wert (Baustein kern/abweichung.ts) – für eine Position mit [sie], für einen Titel mit seinen Positionen; null: keine */
  abweichung?: (positionen: Zeile[]) => number | null;
}
/** Eine Zeile unter der Tabelle: links der Titel, je Spalte ein Wert (aus den Positionen des LV). */
export interface FussZeile { titel: string; wert: (s: BaumSpalte, positionen: Zeile[]) => JSX.Element | string; klasse?: string }

/** Kurzzeichen der Art wie im bisherigen Bauportal: N Normal · E Bedarf · A Wahl · P Pauschal · S Stundenlohn · H Hinweistext. */
export const ART_KURZ: Record<string, string> = { normal: 'N', bedarf: 'E', alternativ: 'A', pauschal: 'P', stundenlohn: 'S', hinweis: 'H', vorbemerkung: 'V', zuschlag: 'Z', titel: '' };
const ARTEN_MENUE: [string, string][] = [['normal', 'Normal'], ['bedarf', 'Bedarf'], ['alternativ', 'Wahl'], ['pauschal', 'Pauschal'], ['stundenlohn', 'Stundenlohn'], ['hinweis', 'Hinweistext'], ['vorbemerkung', 'Vorbemerkung'], ['zuschlag', 'Zuschlag']];
const ART_AUS = Object.fromEntries(Object.entries(ART_KURZ).filter(([, k]) => k).map(([w, k]) => [k, w]));
export const zahlText = (w: unknown) => (w === null || w === undefined || w === '' ? '' : zahl(w).toLocaleString('de-DE', { maximumFractionDigits: 3 }));
/** Zahl aus einer Eingabe – null bei leer, Fehlertext, wenn es keine Zahl ist. */
export const zahlAus = (t: string): number | null | string => (!t.trim() ? null : /^-?[\d.\s]*,?\d*$/.test(t.trim()) ? zahl(t.replace(/\s/g, '')) : 'Bitte eine Zahl eintragen, z. B. 12,5');
/** LV, auf das gerade Zeilen gezogen werden – im Baum hervorgehoben. */
const [lvZiel, setLvZiel] = createSignal<string | null>(null);
const FREI = new Set<string>();   // freigeschaltete vergebene LVs – bis zum Neuladen
/** Die markierte Zeile – rechts steht dann ihre Karte (Eigenschaften der Position, wie im bisherigen Bauportal). */
export const [lvZeiger, setLvZeiger] = createSignal<string | null>(null);
/** Die Projektzeile im LV ist gewählt – rechts steht dann der Überblick des Projekts (wie bisher „Details“ am Projekt). */
export const [projektKarte, setProjektKarte] = createSignal(false);
createRoot(() => createEffect(() => { if (lvZeiger()) setProjektKarte(false); }));
// ein Sprung zu einem LV (Kostenkontrolle, Suche, Türliste …) zeigt das LV selbst – nicht die Position, die zuletzt markiert war
createRoot(() => createEffect(() => { if (sprung()?.objekt === 'lv') setLvZeiger(null); }));
// Blättern in der Karte (wie bisher „3 von 35“): durch die Positionen in der Reihenfolge, die der Baum gerade zeigt
const [lvReihe, setLvReihe] = createSignal<string[]>([]);
// im LV Markiertes (für „LV drucken …“: nur das Markierte, 14.12.2026)
const [lvMarkiert, setLvMarkiert] = createSignal<{ lv: string; ids: string[] }>({ lv: '', ids: [] });

export const lvBlaettern = () => {
  const ids = lvReihe(), i = ids.indexOf(lvZeiger() ?? '');
  return i < 0 ? undefined : { nr: i + 1, anzahl: ids.length, onSchritt: (s: -1 | 1) => { const n = ids[i + s]; if (n) setLvZeiger(n); } };
};
const aendern = (id: string, werte: Record<string, Wert>, titel: string) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: id, werte }, titel);
const positionenDes = (lv: string, mitNachtraegen: boolean) => lebendeMit('lv_position', 'lv', lv).filter((x) => mitNachtraegen || !x.werte.nachtrag);
/** Teil-LV: mehrere markierte Zeilen oder ein markierter Gliederungspunkt – sonst das ganze LV (eine angeklickte Position ist nur der Zeiger) */
const teilWahl = (l: Zeile): string[] | undefined => {
  const { lv, ids } = lvMarkiert(), q = ids.length === 1 ? sicht.lv_position?.[ids[0]!] : undefined;
  return lv === l.id && (ids.length > 1 || q?.werte.art === 'titel') ? lvTeilWahl('lv_position', positionenDes(l.id, false), ids) : undefined;
};
/** Export und Drucken eines LV (wie bisher in jeder Ansicht gleich): X83, Excel, nach der Vergabe X86; LV, Preisspiegel, Massenermittlung. */
export function lvDateiKnoepfe(l: Zeile): Knopf[] {
  const pos = allePositionenVon(l.id), vergeben = l.werte.status === 'vergeben' || l.werte.status === 'abgerechnet';
  const angebote = lebende('angebot').some((a) => a.werte.lv === l.id), aufmass = lebende('aufmass').some((a) => a.werte.lv === l.id);
  return [
    { titel: 'Export', zeichen: 'export', gruppe: 'Datei', rechts: true, gesperrt: !pos.length, tun: (e: MouseEvent) => zeigeMenue(e, [
      { titel: 'GAEB X83 – an die Bieter:innen', hinweis: 'ohne Preise', tun: () => gaebAusgeben(l) }, { titel: 'Excel zum Ausfüllen', tun: () => lvExcelAusgeben(l) },
      { titel: 'GAEB X86 – Auftrags-LV', hinweis: vergeben ? 'mit Auftragspreisen und Nachträgen' : 'erst nach der Vergabe', gesperrt: !vergeben, tun: () => gaebX86Ausgeben(l) },
      { titel: 'GAEB X81 – Leistungsbeschreibung', hinweis: 'für Planer:innen, ohne Preise', tun: () => gaebPlanungAusgeben(l, '81') },
      { titel: 'GAEB X82 – Kostenansatz', hinweis: 'mit den geschätzten EP', tun: () => gaebPlanungAusgeben(l, '82') }]) },
    { titel: 'Drucken', zeichen: 'drucken', gruppe: 'Datei', rechts: true, tun: (e: MouseEvent) => zeigeMenue(e, [
      { titel: 'LV drucken …', tun: () => druckOeffnen('ava.lv', l.id, undefined, undefined, undefined, teilWahl(l)) },
      { titel: 'Preisspiegel …', hinweis: angebote ? undefined : 'erst mit Angeboten', gesperrt: !angebote, tun: () => druckOeffnen('ava.preisspiegel', l.id) },
      { titel: 'Vergabevorschlag …', hinweis: angebote ? undefined : 'erst mit Angeboten', gesperrt: !angebote, tun: () => druckOeffnen('ava.vergabevorschlag', l.id) },
      { titel: 'Massenermittlung …', hinweis: aufmass ? undefined : 'erst mit Aufmaß', gesperrt: !aufmass, tun: () => druckOeffnen('ava.massenermittlung', l.id) }]) },
  ];
}
// Ändern eines versandten, noch nicht vergebenen LV (Wunsch 10.12.2026): ein kurzer Hinweis, dass die Bieter:innen davon nur über eine
// Nachfrage erfahren – mit „Heute nicht mehr zeigen“ (bis Tagesende, je Gerät)
const HEUTE_STILL = 'lv.versandt.hinweis';
nachEigenemSchritt.add(({ wieder }) => {
  const heute = new Date().toLocaleDateString('sv');
  try { if (localStorage.getItem(HEUTE_STILL) === heute) return; } catch { /* ohne Speicher: Hinweis jedes Mal */ }
  const lvIds = new Set(wieder.filter((v) => v.objekt === 'lv_position').map((v) => String(v.werte?.lv ?? sicht.lv_position?.[v.objektId]?.werte.lv ?? '')));
  const lv = [...lvIds].map((id) => sicht.lv?.[id]).find((l) => l && ['versendet', 'angebote'].includes(String(l.werte.status)));
  if (!lv) return;
  hinweis(`LV ${[lv.werte.nummer, lv.werte.name].filter(Boolean).join(' · ')} ist schon versandt – die Bieter:innen erfahren die Änderung nur über eine Nachfrage.`,
    { aktion: { titel: 'Heute nicht mehr zeigen', tun: () => { try { localStorage.setItem(HEUTE_STILL, heute); } catch { /* ohne Speicher */ } } } });
});
const lvGesperrt = (l: Zeile | undefined) => !!l && (l.werte.status === 'vergeben' || l.werte.status === 'abgerechnet') && !FREI.has(l.id);
/** Zeilen eines LV löschen – im Baum wie in der Karte: ein Gliederungspunkt nimmt alles darunter mit; beauftragte LVs erst nach „Freischalten“.
 *  Hängen Fotos oder Dokumente aus dem Projektordner daran, fragt das Bauportal vorher, ob sie auch im Verzeichnis gelöscht werden (08.12.2026).
 *  danach: läuft, sobald gelöscht ist (auch erst nach der Rückfrage). */
function zeilenLoeschen(ids: string[], danach?: () => void): void {
  const lvId = String(sicht.lv_position?.[ids[0] ?? '']?.werte.lv ?? ''), l = sicht.lv?.[lvId];
  if (!l || !ids.length || !darf('lv_position', 'loeschen')) return;
  if (lvGesperrt(l)) { hinweis('Beauftragt – die Positionen sind Vertragsinhalt. Zum Löschen erst im LV das Bearbeiten freischalten.'); return; }
  const alle = new Set(ids);
  for (const z of lvZeilen(positionenDes(lvId, true))) if (z.eltern && alle.has(z.eltern)) alle.add(z.id);
  const dateien = dateienAn(alle), was = alle.size === 1 ? 'Zeile' : `${alle.size} Zeilen`;
  /** behalten: die Dateien bleiben im Projektordner, nur nicht mehr an der (gelöschten) Position */
  const los = (behalten: boolean) => {
    // der Gliederungspunkt eines Nachtrags nimmt den Nachtrag mit (Fehler 11.12.2026: der Nachtrag blieb ohne Zeile zurück – unsichtbar,
    // nicht zu löschen, und „Vergabe aufheben“ scheiterte an ihm)
    const nachtraege = [...new Set([...alle].map((id) => sicht.lv_position?.[id]).filter((q) => q?.werte.art === 'titel' && q.werte.nachtrag).map((q) => String(q!.werte.nachtrag)))].filter((n) => sicht.nachtrag?.[n] && !sicht.nachtrag[n]!.geloescht);
    ausfuehrenMehrere([...[...alle].map((id) => ({ objekt: 'lv_position', art: 'loeschen' as const, objektId: id })), ...nachtraege.map((id) => ({ objekt: 'nachtrag', art: 'loeschen' as const, objektId: id })),
      ...(behalten ? dateien.map((d) => ({ objekt: 'dokument', art: 'aendern' as const, objektId: d.id, werte: { bezug: null, bezug_objekt: null } })) : [])], `${was} löschen`);
    if (!behalten) imVerzeichnisLoeschen(dateien);
    hinweis(`${was} gelöscht.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
    danach?.();
  };
  if (!dateien.length) { los(true); return; }
  dateiFrage({ titel: `${was} löschen`, behaltenTitel: 'Dateien behalten', behalten: () => los(true), auch: () => los(false),
    text: `${dateien.length === 1 ? `An der Position hängt „${String(dateien[0]!.werte.name ?? 'eine Datei')}“ aus dem Projektordner. Soll die Datei` : `An ${alle.size === 1 ? 'der Position' : 'den Zeilen'} hängen ${dateien.length} Dateien aus dem Projektordner. Sollen sie`} auch dort gelöscht werden? ${dateien.length === 1 ? 'Sie kommt' : 'Sie kommen'} in den Papierkorb des Projektordners und ${dateien.length === 1 ? 'lässt' : 'lassen'} sich zurückholen.` });
}
eigenesLoeschen.lv_position = (z) => zeilenLoeschen([z.id], () => { if (lvZeiger() === z.id) setLvZeiger(null); });

// ---------- die Spalten des LV (LV bearbeiten) ----------
const kgNummer = (id: unknown) => String(sicht.kostengruppe?.[String(id ?? '')]?.werte.nummer ?? '');
export const LV_SPALTEN: BaumSpalte[] = [
  // Bezugsposition (GAEB: Wiederholungsbeschreibung) – gleich nach der Bezeichnung, schmal: nur die OZ zu sehen; breiter gezogen steht der Kurztext dahinter. Eintippen: die OZ der Bezugsposition
  { id: 'bezug', titel: 'Bezug', breite: 62, ohneTab: true, hilfe: 'Bezugsposition: „Wiederholungsbeschreibung zu …“ – die OZ eintippen, leer nimmt den Bezug weg', wert: (q) => { const z = sicht.lv_position?.[String(q.werte.bezug ?? '')]; return z && !z.geloescht ? `${String(z.werte.oz ?? '')} ${String(z.werte.kurztext ?? '')}`.trim() : ''; },
    roh: (q) => String(sicht.lv_position?.[String(q.werte.bezug ?? '')]?.werte.oz ?? ''),
    setzen: (q, t) => {
      if (!t.trim()) { aendern(q.id, { bezug: null }, 'Bezug auf Position'); return; }
      const ziel = lebende('lv_position').find((x) => x.werte.lv === q.werte.lv && String(x.werte.oz ?? '') === t.trim());
      if (!ziel) return `Die Position ${t.trim()} gibt es in diesem LV nicht.`;
      if (!bezugMoeglich(q.werte, ziel, (z) => lvVergleich(z, q) < 0)) return 'Als Bezug geht nur eine vollständig beschriebene Position davor mit derselben Einheit.';
      aendern(q.id, { bezug: ziel.id }, 'Bezug auf Position');
    } },
  { id: 'menge', titel: 'Menge', breite: 70, rechts: true, wert: (q) => zahlText(q.werte.menge),
    // Rechenweg direkt in der Zelle (16.12.2026, wie im Aufmaß): „4,5*5 + 2*16,25“ wird Rechenweg der Position, die Menge sein Ergebnis;
    // eine Zahl ist die Menge (ein alter Rechenweg passt dann nicht mehr und geht weg)
    roh: (q) => String(q.werte.mengen_rechenweg ?? '').trim() || zahlText(q.werte.menge),
    setzen: (q, t) => { const n = zahlAus(t);
      if (typeof n !== 'string') { aendern(q.id, { menge: n, ...(q.werte.mengen_rechenweg ? { mengen_rechenweg: null } : {}) }, 'Menge'); return; }
      const r = rechenweg(t); if (r.summe == null) return 'Bitte eine Zahl oder einen Rechenweg eintragen, z. B. 12,5 oder 4,5*5 + 2*16,25';
      aendern(q.id, { menge: Math.round(r.summe * 1000) / 1000, mengen_rechenweg: t.trim() }, 'Menge aus Rechenweg'); } },
  { id: 'einheit', titel: 'EH', breite: 46, auswahl: 'einheit', wert: (q) => (istZuschlag(q.werte.art) ? '%' : String(q.werte.einheit ?? '')), setzen: (q, t) => aendern(q.id, { einheit: t }, 'Einheit') },
  { id: 'art', titel: 'Art', breite: 38, auswahl: 'art', hilfe: 'N Normal · E Bedarf · A Wahl · P Pauschal · S Stundenlohn · H Hinweistext', wert: (q) => ART_KURZ[String(q.werte.art ?? 'normal')] ?? '',
    setzen: (q, t) => { const w = ART_AUS[t.toUpperCase()]; if (!w) return 'Art: N Normal · E Bedarf · A Wahl · P Pauschal · S Stundenlohn · H Hinweistext'; aendern(q.id, { art: w }, 'Art'); } },
  { id: 'kg', titel: 'KG', breite: 48, hilfe: 'Kostengruppe nach DIN 276 – leer: wie das LV', wert: (q) => kgNummer(q.werte.kostengruppe) || kgNummer(sicht.lv?.[String(q.werte.lv)]?.werte.kostengruppe),
    klasse: (q) => (q.werte.kostengruppe ? undefined : 'geerbt'), roh: (q) => kgNummer(q.werte.kostengruppe),
    setzen: (q, t) => {
      if (!t) { aendern(q.id, { kostengruppe: null }, 'Kostengruppe'); return; }
      const kg = lebende('kostengruppe').find((k) => String(k.werte.nummer) === t);
      if (!kg) return `Kostengruppe ${t} gibt es nicht (DIN 276, z. B. 330).`;
      aendern(q.id, { kostengruppe: kg.id }, 'Kostengruppe');
    } },
  { id: 'ep', titel: 'EP (Schätzung)', breite: 110, rechts: true, wert: (q) => (q.werte.ep === null || q.werte.ep === undefined || q.werte.ep === '' ? '' : `${geld(zahl(q.werte.ep))}${istZuschlag(q.werte.art) ? ' %' : ''}`), roh: (q) => zahlText(q.werte.ep),
    hinweis: (q) => ((h) => (h ? schaetzText(h) : undefined))(schaetzHerkunft(q.werte)),   // Schätzpreis aus den Baudaten (18.12.2026): unsicher, mit Herkunft
    setzen: (q, t) => { const n = zahlAus(t); if (typeof n === 'string') return n; aendern(q.id, { ep: n }, 'Einheitspreis'); } },
  { id: 'gp', titel: 'GP', breite: 108, rechts: true, wert: (q) => (zaehlt(q) ? (q.werte.ep === null || q.werte.ep === undefined || q.werte.ep === '' ? '' : geld(gpMit(q))) : istHinweis(q.werte.art) ? '' : q.werte.entfaellt === true ? 'entfällt' : 'ohne GP'),
    summe: summeGeschaetzt },
];


/** Eine Spalte des LV zum Ansehen in anderen Ansichten (Preisspiegel, Aufträge, Aufmaß) – aus: ab Werk ausgeblendet, in der Spaltenwahl einschaltbar. */
export const lvSpalteLesen = (id: string, aus = false): BaumSpalte => ({ ...LV_SPALTEN.find((x) => x.id === id)!, setzen: undefined, aus });

export interface LvBaumProps {
  m: Mitte; spalten: () => BaumSpalte[]; speicher: string;
  struktur?: boolean;                 // LV bearbeiten: neue Zeilen, Gliederung, Ziehen, Kopieren, Langtext, Löschen
  mitNachtraegen?: boolean;           // Nachtragspositionen an ihrer Stelle zeigen (Aufträge, Aufmaß)
  knoepfe?: () => Knopf[];            // weitere Knöpfe der Ansicht
  menue?: (pos: Zeile) => Menuepunkt[];   // weitere Punkte im Kontextmenü (vorne)
  titelMenue?: (titel: Zeile) => Menuepunkt[];   // dasselbe an einem Gliederungspunkt (z. B. ein Nachtrag in den Aufträgen: Stand, Positionen dazu, löschen)
  fuss?: FussZeile[];                 // Zeilen unter der Tabelle (Summen, Nachlass, Wertung …)
  ohneHinweise?: boolean;             // Hinweistexte nicht zeigen (Preisspiegel)
  nur?: () => ((pos: Zeile) => boolean) | null;   // nur diese Positionen zeigen (mit ihren Gliederungspunkten), z. B. „nur mit Aufmaß in dieser Rechnung“
  bezeichnung?: { darf: (pos: Zeile) => boolean; setzen: (pos: Zeile, text: string) => void };   // Bezeichnung ohne „struktur“ ändern (z. B. Nachtrag in den Aufträgen)
  oben?: (lv: Zeile) => JSX.Element;  // über der Tabelle (z. B. Hinweise)
  ansicht?: 'lv' | 'aufmass';         // welche Ansicht das ist – „… zeigen“ aus dem Kontextmenü markiert die Position nur hier
  doppelklick?: (pos: Zeile) => void; // Doppelklick auf eine Position (wie bisher: ohne Angabe Eigenschaften, im Aufmaß „erfassen“); Gliederungspunkte öffnen immer ihre Eigenschaften
}

/** LV bearbeiten: der LV-Baum mit den Spalten des LV und allem zum Gliedern. */
const SUMME: FussZeile = { titel: 'Summe netto (ohne Bedarfs-/Wahlpositionen)', wert: (s, pos) => { const n = s.summe?.(pos); return n === null || n === undefined ? '' : geld(n); } };
// Nachträge stehen wie bisher an ihrer Stelle im LV (orange, NT) – Preisspiegel und X83 lassen sie weg
export const LvBearbeiten = (m: Mitte) => <LvBaum m={m} spalten={() => LV_SPALTEN} speicher="bp_spalten_lv2" ansicht="lv" struktur mitNachtraegen fuss={[SUMME]} />;

export function LvBaum(p: LvBaumProps): JSX.Element {
  // Nachtragspositionen eines ruhenden Auftrags (Vergabe aufgehoben, lv.auftrag_ruht) stehen nicht in der Ausschreibung (LV bearbeiten)
  const mitNt = (l: Zeile) => !!p.mitNachtraegen && !(p.struktur && l.werte.auftrag_ruht);
  // in der Ausschreibung (struktur) gibt es ein gelöschtes LV (lv_weg) nicht mehr – dann das erste, das noch dort steht
  const lv = () => { const l = lvVon(p.m); return p.struktur && l?.werte.lv_weg ? lebende('lv').filter((x) => x.werte.projekt === projektId() && !x.werte.lv_weg && !x.werte.archiviert).sort(lvFolge)[0] : l; };
  // Positionen mit Fotos, Dokumenten oder einer Ansicht (Wunsch 07.12.2026): ein kleines Zeichen im Baum
  const mitAnhang = createMemo(() => new Set(lebende('dokument').filter((d) => !imPapierkorbAbgelegt(d.werte)).map((d) => String(d.werte.bezug ?? '')).filter(Boolean)));
  // Höhe der Summen unter der Tabelle (Trenner, Wunsch 07.12.2026): nach oben ziehen macht sie höher, nach unten kleiner – null: so hoch wie nötig
  const positionen = createMemo(() => {
    if (!lv()) return [];
    const alle = positionenDes(lv()!.id, mitNt(lv()!)).filter((x) => !p.ohneHinweise || !istHinweis(x.werte.art)), nur = p.nur?.();
    if (!nur) return alle;
    const P = new Set(alle.filter((q) => q.werte.art !== 'titel' && nur(q))), oz = [...P].map((q) => String(q.werte.oz ?? ''));
    return alle.filter((q) => (q.werte.art === 'titel' ? oz.some((o) => o.startsWith(`${String(q.werte.oz ?? '')}.`)) : P.has(q)));
  });
  const zeilen = createMemo(() => lvZeilen(positionen()));
  createEffect(() => setLvReihe(zeilen().filter((z) => !z.titel).map((z) => z.id)));
  const nachZeile = createMemo(() => new Map(zeilen().map((z) => [z.id, z])));   // Zeilen über ihre Kennung – die Darstellung hängt an der Kennung, nicht am Objekt (sonst ginge ein offenes Feld bei jedem Abgleich verloren)
  const nachId = (id: string) => sicht.lv_position?.[id];
  /** Was eine neue Zeile von ihrem Gliederungspunkt übernimmt (17.12.2026): eine Ergänzung nach dem Versand oder ein Nachtrag gilt für
   *  alles darunter – auch für Zeilen, die später hineinkommen (vorher waren sie normale Positionen mitten in der Ergänzung). */
  const vomTitel = (Z: LvZeile[], oz: string): Record<string, unknown> => {
    const t = elternTitel(Z, oz), w = t ? nachId(t.id)?.werte : undefined;
    return { ...(w?.ergaenzung ? { ergaenzung: true } : {}), ...(w?.nachtrag ? { nachtrag: w.nachtrag } : {}) };
  };
  // GAEB-Prüfhinweis (wie bisher in der Leiste): gleiche Tiefe der Positionen, höchstens 4 Ebenen, keine übersprungene Ebene
  // geprüft wird, was als GAEB hinausgeht: das LV ohne Nachträge (X83)
  const gaeb = createMemo(() => gaebPruefung(lvZeilen(positionen().filter((q) => !q.werte.nachtrag)), (id) => istHinweis(nachId(id)?.werte.art)));
  // Meldungen zum LV (GAEB-Prüfung, Quellen nicht auf dem Stand): als Symbol im Tabellenkopf, der Text klappt beim Darüberfahren aus
  const meldungen = createMemo((): Meldung[] => [...(gaeb().length ? [{ titel: 'GAEB-Prüfung', text: gaeb() }] : []), ...(lv() ? quellenMeldungen(lv()!) : [])]);
  const [zu, setZu] = createSignal<Set<string>>(new Set());
  const [lvZu, setLvZu] = createSignal(false);
  const [lang, setLang] = createSignal<Set<string>>(new Set());
  // Suche im LV (wie bisher die Volltextsuche): OZ, Kurz- und Langtext; Treffer mit ihren Titeln, der Rest ist ausgeblendet
  const suche = avaSuchtext;   // die Suche der Ausschreibung links oben (avasuche.tsx) blendet im LV aus, was nicht passt
  // Spaltenfilter (Wunsch 09.12.2026, wie im Katalogbaum): je Spalte ein Feld unter dem Kopf – Text: alle Wörter enthalten; Zahl: „< 100“, „> 5“, „= 3“.
  // Gefiltert werden Positionen; ihre Titel bleiben als Weg dorthin stehen.
  const [spFilter, setSpFilter] = createSignal<Record<string, string>>({});
  const spFilterAn = () => Object.entries(spFilter()).filter(([, t]) => t.trim());
  let spaltePasstZeile: (z: LvZeile, f: [string, string][]) => boolean = () => true;   // unten gesetzt, wenn die Spalten stehen
  const treffer = createMemo((): Set<string> | null => {
    const w = suchworte(suche()), f = spFilterAn(); if (!w.length && !f.length) return null;
    const eltern = new Map(zeilen().map((z) => [z.id, z.eltern])), drin = new Set<string>();
    for (const z of zeilen()) {
      if (w.length && !passt({ ...nachId(z.id)?.werte, oz: z.oz }, w)) continue;
      if (f.length && (z.titel || !spaltePasstZeile(z, f))) continue;
      for (let id: string | null | undefined = z.id; id; id = eltern.get(id)) drin.add(id);
    }
    return drin;
  });
  const sichtbar = createMemo(() => { if (lvZu()) return []; const t = treffer(); const aus: LvZeile[] = [], weg = new Set<string>(); for (const z of zeilen()) { if (t) { if (t.has(z.id)) aus.push(z); continue; } if (z.eltern && (weg.has(z.eltern) || zu().has(z.eltern))) { weg.add(z.id); continue; } aus.push(z); } return aus; });
  const [frei, setFrei] = createSignal(0);
  const maske = () => maskeLesen(lv()?.werte.oz_maske);
  const vergeben = () => lv()?.werte.status === 'vergeben' || lv()?.werte.status === 'abgerechnet';
  // vor dem Versand weder Ergänzung noch Nachtrag, nach dem Versand Ergänzung, nach der Vergabe Nachtrag (Entscheidung 14.12.2026)
  const versandt = () => lv()?.werte.status === 'versendet' || lv()?.werte.status === 'angebote';
  const gesperrt = () => { frei(); return lvGesperrt(lv()); };
  const schreiben = () => darf('lv_position', 'schreiben') && !gesperrt();
  // Hinweistexte ohne Nummer (16.12.2026, „Automatisch umstellen“): ältere LVs, die noch nicht versandt sind, bekommen beim Öffnen einmal
  // die Schlüssel der Zeile davor – ein Schritt, rückgängig zu machen. Versandte LVs bleiben, wie sie bei den Bieter:innen sind.
  const umgestellt = new Set<string>();
  createEffect(() => {
    const l = lv(); if (!l || umgestellt.has(l.id) || !schreiben() || versandt()) return;
    umgestellt.add(l.id);
    const m = untrack(() => hinweiseUmstellen(zeilen().filter((z) => !nachId(z.id)?.werte.nachtrag)));
    if (!m.size) return;
    ausfuehrenMehrere([...m].map(([k, v]) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: k, werte: { oz: v } })), 'Hinweistexte ohne Nummer');
    hinweis(`${m.size === 1 ? 'Ein Hinweistext hat' : `${m.size} Hinweistexte haben`} jetzt keine eigene Nummer mehr – die Positionen zählen ohne sie.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  });
  const wahl = zeilenwahl({ reihe: () => zeilen().map((z) => z.id), sichtbar: () => sichtbar().map((z) => z.id), onZeiger: (id) => { setLvZeiger(id); if (id && !p.m.gewaehlt() && lv()) p.m.onWahl(lv()!.id); } });
  createEffect(() => setLvMarkiert({ lv: lv()?.id ?? '', ids: wahl.gewaehlt() }));
  onCleanup(() => setLvMarkiert({ lv: '', ids: [] }));
  // Blättern in der Karte rechts („vorige/nächste“) setzt den Zeiger von außen – die Markierung im Baum geht mit und bleibt im Bild
  createEffect(() => {
    const id = lvZeiger(); if (!id || id === untrack(wahl.markiert) || !untrack(zeilen).some((z) => z.id === id)) return;
    wahl.setMarkiert(id);
    queueMicrotask(() => flaeche.querySelector(`.lvt-zeile[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' }));
  });
  // Weitertippen mit Enter (Wunsch 09.12.2026, z. B. Preise im Preisspiegel): erreicht die Zeile die drittletzte sichtbare, rollt das LV mit –
  // unter ihr bleiben immer zwei Zeilen zu sehen (über der Summenzeile)
  const mitrollen = (id: string) => queueMicrotask(() => {
    const r = flaeche.querySelector<HTMLElement>(`.lvt-zeile[data-id="${id}"]`); if (!r) return;
    let s = r.parentElement;
    while (s && !(s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
    if (!s) return;
    const z = r.getBoundingClientRect(), fuss = flaeche.querySelector('.lvt-fuss')?.getBoundingClientRect().top ?? Infinity;
    const zuweit = z.bottom + 2 * z.height - Math.min(s.getBoundingClientRect().bottom, fuss);
    if (zuweit > 0) s.scrollTop += zuweit;
  });
  // „Im Leistungsverzeichnis / in der Aufmaßprüfung zeigen“ (Kontextmenü): das LV der Position wählen, die Zeile markieren und zeigen
  createEffect(() => {
    const z = zuZeigen(); if (!z || z.ansicht !== p.ansicht) return;
    const id = z.id, q = sicht.lv_position?.[id]; if (!q) return;
    if (lv()?.id !== q.werte.lv) { p.m.onWahl(String(q.werte.lv)); return; }
    setZuZeigen(null); setLvZu(false);
    const oben = new Set(zeilen().filter((t) => t.titel && String(q.werte.oz ?? '').startsWith(`${t.oz}.`)).map((t) => t.id));
    if ([...zu()].some((x) => oben.has(x))) setZu(new Set([...zu()].filter((x) => !oben.has(x))));
    wahl.setMarkiert(id);
    queueMicrotask(() => flaeche.querySelector(`.lvt-zeile[data-id="${id}"]`)?.scrollIntoView({ block: 'center' }));
  });
  // erste Spalte „Bezeichnung“ gehört dem Baustein; die übrigen bringt die Ansicht mit
  const BEZ: BaumSpalte = { id: 'kurztext', titel: 'Bezeichnung', breite: 380, wert: (q) => String(q.werte.kurztext ?? '') };
  const alleSpalten = () => [BEZ, ...p.spalten()];
  const spw = spaltenwahl(p.speicher, alleSpalten().filter((x) => !x.frei).map((x) => ({ ...x, name: x.id, inListe: !x.aus, fest: x.id === 'kurztext' })));
  // freie Spalten (z. B. je Bieter:in) bleiben hinten, lassen sich untereinander aber genauso ziehen – Reihenfolge je LV gemerkt
  const freie = () => p.spalten().filter((x) => x.frei);
  const freiIds = createMemo(() => freie().map((x) => x.id).join('|'));
  const spwFrei = createMemo(() => { const ids = freiIds().split('|').filter(Boolean), key = `${p.speicher}:frei:${lv()?.id ?? ''}`; return untrack(() => spaltenwahl(key, ids.map((name): Spaltenart => ({ name, titel: name, inListe: true })))); });
  // „Bezeichnung“ füllt den Platz, den die übrigen Spalten lassen – kein waagerechtes Rollen in der Standardbreite
  const [spaltenFeld, setSpaltenFeld] = createSignal<{ x: number; y: number } | null>(null);   // Spaltenwahl am Kopf (Rechtsklick), wie in jeder Tabelle
  const [platz, setPlatz] = createSignal(0);
  // rechte Spalte mit den Knöpfen je Zeile (NT · ⇤ · ⇥ · Löschen): eigene Breite, an der Linie ziehbar wie jede Spalte
  const spwAkt = spaltenwahl(`${p.speicher}:aktionen`, [{ name: 'aktionen', titel: 'Aktionen', breite: 136, inListe: true, fest: true }]);
  const aktBreite = () => spwAkt.breite(spwAkt.alle()[0]!);
  const spalten = () => {
    const l = [...spw.sichtbare().map((x) => ({ ...alleSpalten().find((s) => s.id === x.id)!, breite: spw.breite(x) })), ...spwFrei().sichtbare().map((x) => freie().find((s) => s.id === x.name)).filter((s): s is BaumSpalte => !!s).map((s) => ({ ...s, breite: spwFrei().breite({ name: s.id, titel: s.titel, inListe: true, breite: s.breite }) }))];
    const rest = l.reduce((n, s) => n + (s.id === 'kurztext' ? 0 : s.breite), 0) + (p.struktur ? aktBreite() : 0);
    // wie in der Tabelle: voreingestellt füllt die Bezeichnung den Platz; hat man Breiten gezogen, gelten sie genau wie in Excel – keine Spalte daneben gibt nach
    return platz() && !spw.eigeneBreiten() ? l.map((s) => (s.id === 'kurztext' ? { ...s, breite: Math.max(220, platz() - rest) } : s)) : l;
  };
  const spalteVon = (id: string) => alleSpalten().find((s) => s.id === id);
  // Summen: Positionen unter einem Titel, eines LV, des ganzen Projekts
  const unterTitel = (t: LvZeile) => zeilen().filter((z) => !z.titel && z.oz.startsWith(`${t.oz}.`)).map((z) => nachId(z.id)!).filter(Boolean);
  const summeText = (s: BaumSpalte, pos: Zeile[]) => { const n = s.summe?.(pos); return n === null || n === undefined ? '' : geld(n); };
  const abweichungVon = (z: LvZeile, s: BaumSpalte) => { if (!s.abweichung) return null; const q = nachId(z.id); if (!q) return null;
    const x = s.abweichung(z.titel ? unterTitel(z) : [q]); return x == null ? null : <span class="lvt-abweichung" innerHTML={abweichungHtml(x)} />; };   // in derselben Zeile vor dem Wert (die Zeilen sind einzeilig)
  const wert = (z: LvZeile, s: BaumSpalte): string => { const q = nachId(z.id); if (!q) return ''; return z.titel ? (s.id === 'kurztext' ? s.wert(q) : summeText(s, unterTitel(z))) : s.wert(q); };
  spaltePasstZeile = (z, f) => f.every(([id, t]) => { const s = spalteVon(id); return !s || spalteFilterPasst(id === 'kurztext' ? `${z.oz} ${wert(z, s)} ${String(nachId(z.id)?.werte.langtext ?? '')}` : wert(z, s), t); });
  // die LVs des Projekts (das gewählte offen, die anderen als Ordner), das Archiv nur, wenn es gewählt ist
  // ein gelöschtes LV, dessen Kette bleibt (lv_weg), steht nicht mehr in der Ausschreibung (LV bearbeiten) – in den übrigen Ansichten mit „LV gelöscht“
  // p.m.alle(): die LVs dieser Ansicht – mit ihrer Stellschraube „nur“ (z. B. keine Sammel-LVs der Rechnungen ohne Auftrag unter Leistungsverzeichnis, 15.12.2026)
  const lvs = createMemo(() => p.m.alle().filter((l) => l.werte.projekt === projektId() && (!l.werte.archiviert || l.id === lv()?.id) && !(p.struktur && l.werte.lv_weg)).sort(lvFolge));
  const vorher = () => lvs().slice(0, Math.max(0, lvs().findIndex((l) => l.id === lv()?.id)));
  const nachher = () => lvs().slice(lvs().findIndex((l) => l.id === lv()?.id) + 1);
  const projekt = () => sicht.projekt?.[projektId() ?? ''];
  // das LV gilt als gewählt (wie bisher): rechts steht seine Karte, solange keine Zeile markiert ist
  createEffect(() => { const l = lv(); if (l && p.m.gewaehlt() !== l.id && p.m.alle().some((x) => x.id === l.id)) p.m.onWahl(l.id); });
  // ---------- Zellen bearbeiten ----------
  type Ed = { id: string; spalte: string; text: string; alles?: boolean; liste?: boolean };   // alles: Text markiert (neue Zeile – Tippen ersetzt den Vorschlag) · liste: die kleine Auswahl (Spalte mit „auswahl“)
  const [edit, setEdit] = createSignal<Ed | null>(null);
  const [spalte, setSpalte] = createSignal('kurztext');
  const bearbeitbar = (z: LvZeile, s: string) => (s === 'oz' ? !!p.struktur && !z.text : s === 'kurztext' ? !!p.struktur || (!!nachId(z.id) && !!p.bezeichnung?.darf(nachId(z.id)!)) : !z.titel && !!spalteVon(s)?.setzen);
  const uebernehmen = (): boolean => {
    const e = edit(); if (!e) return true;
    const q = nachId(e.id), z = nachZeile().get(e.id), t = e.text.trim();
    if (!q || !z) { setEdit(null); return true; }
    if (e.spalte === 'oz') {
      if (t === z.oz) { setEdit(null); return true; }
      if (!t) { hinweis('Die OZ darf nicht leer sein.', { art: 'fehler' }); return false; }
      // Positionen: dieselbe Prüfung wie in der Detailkarte (Gliederung gibt es, Stellen, Indexstelle, nicht vergeben – 16.12.2026)
      if (!z.titel) {
        const r = positionsOzAendern(zeilen(), e.id, ozZerlegen(t, maske()), maske());
        if (r.fehler !== undefined) { hinweis(r.fehler, { art: 'fehler' }); return false; }
        const a = r.aenderungen;
        if (a.size) ausfuehrenMehrere([...a].map(([id, oz]) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: id, werte: { oz } })), 'OZ');
        setEdit(null); return true;
      }
      const schon = zeilen().find((x) => x.id !== e.id && x.oz && ozSchluessel(x.oz) === ozSchluessel(t));
      if (schon) { hinweis(`Die OZ ${t} gibt es schon (${schon.titel ? 'Gliederung' : 'Position'} ${schon.oz}).`, { art: 'fehler' }); return false; }
      aendern(e.id, { oz: t }, 'OZ');
    } else if (e.spalte === 'kurztext') {
      if (t !== String(q.werte.kurztext ?? '')) { if (p.struktur || !p.bezeichnung) aendern(e.id, { kurztext: t }, 'Kurztext'); else p.bezeichnung.setzen(q, t); }
    } else {
      const s = spalteVon(e.spalte)!;
      if (t !== (s.roh ?? s.wert)(q).trim()) { const f = s.setzen!(q, t); if (f) { hinweis(f, { art: 'fehler' }); return false; } }
    }
    setEdit(null); return true;
  };
  const bearbeiten = (id: string, s: string, text?: string, alles = false) => {
    const z = nachZeile().get(id), q = nachId(id); if (!z || !q || !bearbeitbar(z, s) || (p.struktur ? !schreiben() : false)) return;
    const sp = spalteVon(s);
    setSpalte(s); wahl.setMarkiert(id); setEdit({ id, spalte: s, text: text ?? (s === 'oz' ? z.oz : sp ? (sp.roh ?? sp.wert)(q) : ''), alles, liste: !!sp?.auswahl && text === undefined });
  };
  // ---------- neue Zeilen, Gliederung, löschen, nummerieren (nur LV bearbeiten) ----------
  // die Gliederungsebene, in der zuletzt gearbeitet wurde: Titel der zuletzt markierten Zeile (bzw. der Titel selbst)
  const [letzteEbene, setLetzteEbene] = createSignal<string | null>(null);
  createEffect(() => { const id = wahl.markiert(); const z = id ? nachZeile().get(id) : undefined; if (z) setLetzteEbene(z.titel ? z.id : z.eltern); });
  /** Wohin ohne Markierung: hinter die letzte Zeile der Ebene, in der zuletzt gearbeitet wurde (sonst ans Ende des LV). */
  const endeDerEbene = (): string | null => {
    const Z = zeilen(), e = letzteEbene() ? nachZeile().get(letzteEbene()!) : undefined;
    return (e ? [...Z].reverse().find((z) => z.id === e.id || z.oz.startsWith(`${e.oz}.`))?.id : undefined) ?? Z[Z.length - 1]?.id ?? null;
  };
  // Zeilen aus der Kopierquelle: unter die markierte Zeile, sonst ans Ende der Ebene
  createEffect(() => { const a = lvAblage(); if (!a || !p.struktur) return; untrack(() => { setLvAblage(null); einfuegenAblage(a, wahl.markiert() ?? endeDerEbene()); }); });
  // Dateien ins LV ziehen = Import (02.12.2026): GAEB, Excel/CSV, PDF, Scan, Foto, Word – nach der Endung wie „Import …“
  if (p.struktur) {
    const vorher = untrack(ablageZiel);
    // Bilder auf einer Position (Wunsch 18.12.2026): an die Position (wie im Fenster „Eigenschaften“, Fotos & Dokumente), nicht als Import
    const bildAufPosition = (f: File[], wo: Element | null) => {
      const id = wo?.closest<HTMLElement>('.lvt-zeile[data-id]')?.dataset.id, q = id ? sicht.lv_position?.[id] : undefined;
      const bilder = f.filter((d) => /\.(png|jpe?g|gif|webp|heic|heif|bmp|tiff?)$/i.test(d.name));
      if (!q || q.werte.art === 'titel' || !bilder.length) return f;
      const t = `Position ${String(q.werte.oz ?? '')} ${String(q.werte.kurztext ?? '')}`.trim();
      dokumenteAblegen(bilder, { zu: { objekt: 'lv_position', id: q.id, titel: t, art: 'lvbild' }, direkt: true });
      return f.filter((d) => !bilder.includes(d));
    };
    createEffect(() => { const l = lv(); setAblageZiel(l && !gesperrt() && darf('lv_position', 'schreiben') ? { titel: `Import ins LV ${nummerUndName(l.werte)} · GAEB, Excel, PDF, Scan, Foto oder Word – ein Bild auf einer Position kommt an die Position`,
      dateien: (f, wo) => { for (const d of bildAufPosition(f, wo)) void lvImportDatei(l, d); } } : vorher); });
    onCleanup(() => setAblageZiel(vorher));
  }
  /** Neue Zeile (wie bisher) direkt unter der markierten; ohne Markierung am Ende der Gliederungsebene, in der zuletzt gearbeitet wurde
   *  (sonst am Ende des LV). Ist zwischen den Nachbarn keine OZ frei, rücken die Positionen danach auf – ein Schritt zum Rückgängigmachen. */
  const neu = (titel: boolean, art = 'normal', inZeile = true): string | undefined => {   // inZeile: gleich in der Zeile den Kurztext tippen (nicht aus dem Eigenschaften-Fenster); gibt die neue Kennung zurück
    if (!schreiben() || !lv()) return undefined;
    const Z = zeilen(), id = neueKennung(), markiert = wahl.markiert();
    const ebene = letzteEbene() && Z.some((z) => z.id === letzteEbene()) ? letzteEbene() : [...Z].reverse().find((z) => z.titel)?.id ?? null;
    const oz = titel ? einfuegeStelle(Z, markiert ?? Z[Z.length - 1]?.id ?? null, true, maske(), id)
      : istHinweis(art) ? hinweisEinfuegen(Z, markiert ? { nach: markiert } : { amEnde: ebene }, id)
      : positionEinfuegen(Z, markiert ? { nach: markiert } : { amEnde: ebene }, maske(), id);
    ausfuehrenMehrere([
      { objekt: 'lv_position', art: 'anlegen', objektId: id, werte: { ...vomTitel(Z, oz.get(id)!), projekt: lv()!.werte.projekt ?? null, lv: lv()!.id, oz: oz.get(id)!, art: titel ? 'titel' : art, kurztext: titel ? 'Neuer Gliederungspunkt' : istHinweis(art) ? 'Neuer Hinweistext' : 'Neue Position', menge: null, einheit: titel || istHinweis(art) ? '' : 'Stk', ep: null } },
      ...[...oz].filter(([k]) => k !== id).map(([k, v]) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: k, werte: { oz: v } }))], titel ? 'Gliederungspunkt einfügen' : istHinweis(art) ? 'Hinweistext einfügen' : 'Position einfügen');
    setLvZu(false); wahl.setMarkiert(id); if (inZeile) queueMicrotask(() => bearbeiten(id, 'kurztext', undefined, true));
    return id;
  };
  /** Neuer Gliederungspunkt eine Ebene unter der markierten Zeile – gewählte Positionen kommen hinein (wie bisher). */
  const gliederung = () => {
    if (!schreiben() || !lv()) return;
    const id = neueKennung(), r = gliederungEinfuegen(zeilen(), id, wahl.markiert(), wahl.gewaehlt(), maske().titel.length);
    if (typeof r === 'string') { hinweis(r, { art: 'fehler' }); return; }
    const oz = nummerieren(r, maske()), mit = r.filter((z) => z.eltern === id).length;
    ausfuehrenMehrere([{ objekt: 'lv_position', art: 'anlegen', objektId: id, werte: { ...vomTitel(zeilen(), oz.get(id) ?? ''), projekt: lv()!.werte.projekt ?? null, lv: lv()!.id, oz: oz.get(id) ?? '', art: 'titel', kurztext: 'Neuer Gliederungspunkt' } },
      ...[...oz].filter(([k]) => k !== id).map(([k, v]) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: k, werte: { oz: v } }))], mit ? `Gliederungspunkt mit ${mit} ${mit === 1 ? 'Position' : 'Positionen'}` : 'Gliederungspunkt einfügen');
    if (mit) hinweis(`${mit === 1 ? 'Die Position steht' : `Die ${mit} Positionen stehen`} jetzt unter ${oz.get(id)} – rückgängig mit Strg+Z.`);
    setLvZu(false); wahl.setMarkiert(id); queueMicrotask(() => bearbeiten(id, 'kurztext', undefined, true));
  };
  const loeschen = () => { if (p.struktur) zeilenLoeschen(wahl.gewaehlt(), () => wahl.setMarkiert(null)); };
  const [numFenster, setNumFenster] = createSignal(false);
  const [ausBaukosten, setAusBaukosten] = createSignal(false);
  const neuNummerieren = (m: OzMaske) => {
    const n = nummerieren(zeilen(), m), alt = String(lv()?.werte.oz_maske ?? ''), neuM = maskeSchreiben(m);
    if (!n.size && alt === neuM) { hinweis('Die Ordnungszahlen stimmen schon.'); return; }
    ausfuehrenMehrere([...(alt !== neuM ? [{ objekt: 'lv', art: 'aendern' as const, objektId: lv()!.id, werte: { oz_maske: neuM } }] : []),
      ...[...n].map(([id, oz]) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: id, werte: { oz } }))], 'Nummerieren');
    hinweis(n.size ? `${n.size} Ordnungszahl${n.size === 1 ? '' : 'en'} neu vergeben.` : 'OZ-Maske gemerkt – die Ordnungszahlen passen schon.');
  };
  const [vorbem, setVorbem] = createSignal(false);
  // Vorbemerkung aus den Katalogen (wie bisher): Titel und Text ans Ende, dann ans Projekt anpassen (Angaben in [eckigen Klammern])
  let vbWahl: HTMLSpanElement | undefined;
  const vorbemerkungAnhaengen = (id: string) => {
    const v = sicht.vorbemerkung?.[id], l = lv(); if (!v || !l) return;
    const alt = String(l.werte.vorbemerkungen ?? '').trim();
    ausfuehren({ objekt: 'lv', art: 'aendern', objektId: l.id, werte: { vorbemerkungen: `${alt ? `${alt}\n\n` : ''}${String(v.werte.titel ?? '')}\n\n${String(v.werte.text ?? '').trim()}` } }, 'Vorbemerkung einfügen');
    hinweis(`„${String(v.werte.titel ?? '')}“ eingefügt – bitte ans Projekt anpassen (Angaben in [eckigen Klammern]).`);
  };
  // ---------- Zeilen ziehen (an der OZ greifen) und Zwischenablage (Strg+C/X/V) ----------
  const ozSetzen = (neu: Map<string, string>, titel: string) => { if (neu.size) ausfuehrenMehrere([...neu].map(([id, oz]) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: id, werte: { oz } })), titel); };
  // Ziehen (Baustein Zeilen ziehen): die ganze Zeile ist der Griff, mehrere gewählte wandern zusammen, Strg kopiert,
  // über einem zugeklappten Gliederungspunkt kurz stillhalten klappt ihn auf
  const [zug, setZug] = createSignal<{ ids: string[]; nach: string | null; y: number; h?: number; kopie?: boolean } | null>(null);
  const zeileUnter = (ev: PointerEvent) => (document.elementFromPoint(ev.clientX, ev.clientY) as Element | null)?.closest<HTMLElement>('.lvt-zeile[data-id]') ?? null;
  /** Einfügelinie unter der Maus: hinter welcher Zeile, und wo die Linie steht – auch für Zeilen aus der Kopierquelle. */
  /** aufOrdner (Wunsch 11.12.2026): Positionen auf einen Gliederungspunkt gezogen landen an dessen Anfang – der ganze Gliederungspunkt ist
   *  dann das Ziel (Rahmen statt Linie, h = seine Höhe), auch zugeklappt. */
  const zielUnter = (ev: PointerEvent, aufOrdner = false): { nach: string | null; y: number; h?: number } | null => {
    const r = zeileUnter(ev); if (!r || !flaeche.contains(r)) return null;
    const b = r.getBoundingClientRect(), unten = ev.clientY > b.top + b.height / 2, l = sichtbar(), i = l.findIndex((z) => z.id === r.dataset.id);
    if (aufOrdner && l[i]?.titel) return { nach: r.dataset.id!, y: b.top - flaeche.getBoundingClientRect().top + flaeche.scrollTop, h: b.height };
    return { nach: unten ? r.dataset.id! : l[i - 1]?.id ?? null, y: (unten ? b.bottom : b.top) - flaeche.getBoundingClientRect().top + flaeche.scrollTop };
  };
  if (p.struktur) {
    setLvZielfeld({ ziel: zielUnter, zug: (z) => setZug(z ? { ids: [], ...z } : null), ablegen: (a, nach) => einfuegenAblage(a, nach), rollen: () => flaeche });
    onCleanup(() => setLvZielfeld(null));
  }
  const zugStart = (e: PointerEvent, id: string) => {
    if (e.button !== 0 || !p.struktur || !schreiben() || edit() || (e.target as Element).closest('input, textarea, button, .klappe')) return;
    // auch auf ein anderes LV links in der Liste (wie bisher): dort ans Ende – verschoben, mit Strg kopiert; aus einem beauftragten LV nur kopiert
    const anderesLv = (ev: PointerEvent) => { const b = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-lv]'); return b && b.dataset.lv !== lv()?.id ? b.dataset.lv! : null; };
    zeilenZiehen<{ nach: string | null; y: number; h?: number; lv?: string }>({
      start: e, rollen: flaeche,
      ids: () => { if (!wahl.istGewaehlt(id)) wahl.setMarkiert(id); return wahl.gewaehlt(); },
      ziel: (ev) => { const l = anderesLv(ev); return l ? { nach: null, y: 0, lv: l } : zielUnter(ev, wahl.gewaehlt().every((x) => !nachZeile().get(x)?.titel)); },
      onZug: (z) => { setLvZiel(z?.ziel.lv ?? null); setZug(z && !z.ziel.lv ? { ids: z.ids, ...z.ziel, kopie: z.kopie } : null); },
      zu: (ev) => { const r = zeileUnter(ev); return r && zu().has(r.dataset.id!) ? r.dataset.id! : null; },
      aufklappen: (x) => umschalten(x),
      onAblegen: (z) => {
        if (z.ziel.lv) { inAnderesLv(z.ids, z.ziel.lv, z.kopie); return; }
        if (z.kopie) { einfuegenAblage(ablageVon(z.ids), z.ziel.nach); return; }
        const neu = verschieben(zeilen(), z.ids, z.ziel.nach, maske());
        if (!neu.size) { hinweis('Dorthin geht es nicht – ein Titel lässt sich nicht in sich selbst ziehen.', { art: 'fehler' }); return; }
        ozSetzen(neu, z.ids.length === 1 ? 'Zeile verschieben' : `${z.ids.length} Zeilen verschieben`);
      },
    });
  };
  /** Gezogene Zeilen in ein anderes LV ans Ende – ein Schritt (ein Rückgängig): dort anlegen und, wenn verschoben, hier löschen. */
  const inAnderesLv = (ids: string[], zielId: string, kopie: boolean) => {
    const ziel = sicht.lv?.[zielId], name = nummerUndName(ziel?.werte);
    if (!ziel) return;
    if (lvGesperrt(ziel)) { hinweis(`${name} ist beauftragt – dort kommt Neues als Nachtrag dazu.`, { art: 'fehler' }); return; }
    const nurKopie = kopie || gesperrt(), a = ablageVon(ids);
    const befehle = ablageNach(a, ziel, null, true);
    if (!nurKopie) { const alle = new Set(ids); for (const z of zeilen()) if (z.eltern && alle.has(z.eltern)) alle.add(z.id); befehle.push(...[...alle].map((x) => ({ objekt: 'lv_position', art: 'loeschen' as const, objektId: x }))); }
    ausfuehrenMehrere(befehle, `${a.length === 1 ? 'Zeile' : `${a.length} Zeilen`} ${nurKopie ? 'kopiert' : 'verschoben'} nach ${name}`);
    hinweis(`${a.length === 1 ? 'Zeile' : `${a.length} Zeilen`} ${nurKopie ? 'kopiert' : 'verschoben'} nach ${name}${!kopie && gesperrt() ? ' (aus einem beauftragten LV nur kopiert)' : ''}.`);
  };
  /** Die Zeilen (mit allem unter ihren Titeln) als Ablage – zum Kopieren über die Zwischenablage oder beim Ziehen mit Strg. */
  const ablageVon = (gewaehlt: string[]): Ablage => ablageAus(zeilen(), (id) => nachId(id)?.werte, gewaehlt);
  const kopieren = (weg = false) => {
    if (!wahl.gewaehlt().length) return;
    const a = ablageVon(wahl.gewaehlt());
    merken('bp.lv.ablage', a);
    if (weg) loeschen(); else hinweis(`${a.length === 1 ? 'Zeile' : `${a.length} Zeilen`} kopiert – Strg+V fügt sie unter der markierten ein.`);
  };
  const einfuegen = () => { einfuegenAblage(holen<Ablage>('bp.lv.ablage', []), wahl.markiert()); };
  /** Ablage hinter „nach“ einfügen (Strg+V unter der markierten Zeile, Ziehen mit Strg an die Stelle der Einfügelinie). */
  /** Befehle, mit denen eine Ablage in einem LV hinter „nach“ steht (am Ende: nach = null und ende) – mit den aufgerückten Zeilen. */
  const ablageNach = (a: Ablage, ziel: Zeile, nach: string | null, ende = false): Vorlage[] & { ids?: string[] } => {
    const vorhanden = ziel.id === lv()?.id ? zeilen() : lvZeilen(positionenDes(ziel.id, true)), m = maskeLesen(ziel.werte.oz_maske);
    // vorläufige OZ „~k…“ (Gliederung bleibt), dann wie beim Ziehen hinter die Zeile (am Ende: hinter die letzte der obersten Ebene)
    const wurzeln = a.filter((x) => !a.some((t) => t.titel && t !== x && x.oz.startsWith(`${t.oz}.`)));
    const neueIds = a.map(() => neueKennung()), vorl = a.map((x) => { const w = wurzeln.findIndex((r) => r === x || x.oz.startsWith(`${r.oz}.`)); return `~${w}${x.oz.slice(wurzeln[w]!.oz.length)}`; });
    const tmp = lvZeilen([...vorhanden.map((z) => ({ id: z.id, werte: { oz: z.oz, art: z.titel ? 'titel' : 'normal' } })), ...a.map((x, i) => ({ id: neueIds[i]!, werte: { oz: vorl[i]!, art: x.titel ? 'titel' : 'normal' } }))]);
    const anker = ende ? [...vorhanden].reverse().find((z) => !z.eltern)?.id ?? null : nach;
    const oz = verschieben(tmp, wurzeln.map((r) => neueIds[a.indexOf(r)]!), anker, m);
    const b: Vorlage[] & { ids?: string[] } = [...a.map((x, i) => ({ objekt: 'lv_position', art: 'anlegen' as const, objektId: neueIds[i]!, werte: { ...x.werte, ...vomTitel(vorhanden, oz.get(neueIds[i]!) ?? ''), projekt: ziel.werte.projekt ?? null, lv: ziel.id, oz: oz.get(neueIds[i]!) ?? vorl[i]! } })),
      // aufgerückte Zeilen (kein Platz an der Stelle) im selben Schritt
      ...[...oz].filter(([k]) => !neueIds.includes(k)).map(([k, v]) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: k, werte: { oz: v } }))];
    b.ids = neueIds;
    return b;
  };
  const einfuegenAblage = (a: Ablage, nach: string | null): string[] => {
    if (!a.length || !p.struktur || !schreiben() || !lv()) return [];
    const b = ablageNach(a, lv()!, nach);
    ausfuehrenMehrere(b, a.length === 1 ? 'Zeile einfügen' : `${a.length} Zeilen einfügen`);
    wahl.mehrere(b.ids!);
    // aus dem Netz (z. B. ausschreiben.de) und ohne Preis: Schätzpreis aus den Baudaten (Entscheidung 18.12.2026)
    const netz = b.ids!.filter((_, i) => !a[i]!.titel && herkunftLesen(a[i]!.werte.herkunft)?.art === 'netz' && (a[i]!.werte.ep == null || a[i]!.werte.ep === ''));
    if (netz.length) void schaetzenFuer(netz);
    return b.ids!;
  };
  // Schätzpreise aus den Baudaten (Entscheidung 18.12.2026): gezogene Positionen gleich beim Einfügen, sonst „Schätzpreise“ im Menü
  const [schaetzOffen, setSchaetzOffen] = createSignal<Offen[] | null>(null);
  const schaetzSetzen = (l: Gesetzt) => ausfuehrenMehrere(l.map((x) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: x.id, werte: x.werte })), l.length === 1 ? 'Schätzpreis aus den Baudaten' : `${l.length} Schätzpreise aus den Baudaten`);
  /** Schätzpreise für diese Positionen: ab 60 % gleich gesetzt, die übrigen zur Wahl */
  const schaetzenFuer = async (ids: string[]) => {
    const pos = ids.map((id) => nachId(id)).filter((q): q is Zeile => !!q);
    const r = await schaetzpreiseSuchen(pos).catch(() => ({ gesetzt: [], offen: [] }) as Awaited<ReturnType<typeof schaetzpreiseSuchen>>);
    if (r.gesetzt.length) { schaetzSetzen(r.gesetzt);
      hinweis(r.gesetzt.length === 1 ? `Schätzpreis ${geld(Number(r.gesetzt[0]!.werte.ep))} € aus den Baudaten – die Marke am EP sagt, woher.` : `${r.gesetzt.length} Schätzpreise aus den Baudaten – die Marke am EP sagt, woher.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); }
    if (r.offen.length) setSchaetzOffen(r.offen);
  };
  const gezogenEinfuegen = (werte: Werte, nach: string | null, text: string) => {
    const ids = einfuegenAblage([{ titel: false, oz: '', werte }], nach);
    hinweis(`${text}.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
    if (herkunftLesen(werte.herkunft)?.art !== 'netz') void schaetzenFuer(ids);   // markierter Text: ohne Herkunft, auch er bekommt einen Schätzpreis
  };
  const schaetzpreise = async () => {
    const ohne = zeilen().filter((z) => !z.titel).map((z) => nachId(z.id)).filter((q): q is Zeile => !!q && ohnePreis(q));
    if (!ohne.length) { hinweis('Alle Positionen dieses LV haben schon einen Preis.'); return; }
    const r = await schaetzpreiseSuchen(ohne);
    if (r.gesetzt.length) schaetzSetzen(r.gesetzt);
    hinweis(`${r.gesetzt.length} von ${ohne.length} Positionen ohne Preis haben einen Schätzpreis aus den Baudaten${r.offen.length ? ` – für ${r.offen.length} bitte wählen` : ''}${ohne.length - r.gesetzt.length - r.offen.length ? `, für ${ohne.length - r.gesetzt.length - r.offen.length} gibt es nichts Ähnliches` : ''}.`);
    if (r.offen.length) setSchaetzOffen(r.offen);
  };
  /** Ein Ordner von ausschreiben.de mit allem darunter: Baum des Katalogs, Texte der Positionen (höchstens 100), als eine Ablage eingefügt. */
  const ordnerVonAusschreiben = async (o: { katalog: string; guid: string }, nach: string | null) => {
    const [baum, kataloge] = await Promise.all([adeBaum(o.katalog), adeKataloge()]);
    const k = knotenSuchen(baum, o.guid);
    if (!k) throw new Error('den Ordner gibt es im Katalog nicht');
    const texte = await adePositionen(positionenUnter(k));
    const a = ablageAusOrdner(k, o.katalog, kataloge.find((x) => x.key === o.katalog)?.titel ?? o.katalog, texte), n = a.filter((x) => !x.titel).length;
    einfuegenAblage(a, nach);
    hinweis(`Ordner „${k.titel.slice(0, 50)}“ mit ${n} ${n === 1 ? 'Position' : 'Positionen'} von ausschreiben.de übernommen.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  // Text aus einer Internetseite (z. B. ausschreiben.de) per Drag & Drop ins LV (Wunsch 18.12.2026): eine neue Position hinter der Zeile, auf die
  // losgelassen wird – erste Zeile Kurztext, der Rest Langtext (module/ava/kopierquelle). Dateien gehen weiter an den Import (ablageZiel).
  const mitText = (e: DragEvent) => !!e.dataTransfer && e.dataTransfer.types.includes('text/plain') && !dateienVomRechner(e.dataTransfer);
  const textUeber = (e: DragEvent) => { if (!mitText(e) || !p.struktur || !schreiben() || gesperrt()) return; e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; };
  const textFallen = (e: DragEvent) => {
    if (!mitText(e) || !p.struktur || !schreiben() || gesperrt()) return;
    e.preventDefault();
    const dt = e.dataTransfer!, auf = (e.target as Element | null)?.closest<HTMLElement>('.lvt-zeile[data-id]')?.dataset.id ?? null, nach = auf ?? wahl.markiert() ?? endeDerEbene();
    // ein Eintrag aus einem Katalogbaum (Link mit Titel, z. B. ausschreiben.de): Titel und Link – Ordner werden Gliederungspunkte
    const url = dt.getData('text/uri-list').split(/\r?\n/).find((z) => z && !z.startsWith('#')) ?? '';
    const a = url ? new DOMParser().parseFromString(dt.getData('text/html'), 'text/html').querySelector('a') : null;
    const ziel = a?.getAttribute('href') || url;
    const z = a ? zeileAusLink(a.textContent ?? '', ziel, [...a.querySelectorAll('img')].some((i) => /folder/i.test(i.getAttribute('src') ?? ''))) : null;
    if (z) {
      const k = z.titel ? null : ausschreibenKennung(ziel);
      const anlegen = (werte: typeof z.werte, text: string) => { einfuegenAblage([{ titel: z.titel, oz: '', werte }], nach); hinweis(text, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
      const name = `„${String(z.werte.kurztext).slice(0, 50)}“`;
      // ein Ordner von ausschreiben.de (Wunsch 18.12.2026): mit allem darunter – Unterordner als Gliederungspunkte, die Positionen mit Text
      const ordner = z.titel ? ausschreibenAdresse(ziel) : null;
      if (ordner) { void ordnerVonAusschreiben(ordner, nach).catch((f: unknown) => anlegen(z.werte, `Gliederungspunkt ${name} angelegt – den Inhalt konnte das Bauportal nicht holen (${f instanceof Error ? f.message : 'Fehler'}).`)); return; }
      if (z.titel) { anlegen(z.werte, `Gliederungspunkt ${name} angelegt.`); return; }
      if (!k) { anlegen(z.werte, `Position ${name} angelegt – den Langtext gibt die Seite beim Ziehen nicht mit: dort den Text markieren und ziehen, oder über „Quelle ↗“ öffnen.`); return; }
      // ausschreiben.de: Kurztext, Langtext und Einheit holt der Browser (Entscheidung 18.12.2026)
      void adePosition(k).then(
        (t) => gezogenEinfuegen({ ...z.werte, kurztext: t.kurztext || String(z.werte.kurztext), langtext: t.langtext, einheit: t.einheit },
          nach, `Position „${(t.kurztext || String(z.werte.kurztext)).slice(0, 50)}“ von ausschreiben.de übernommen`),
        (f: unknown) => anlegen(z.werte, `Position ${name} angelegt – den Text konnte das Bauportal nicht holen (${f instanceof Error ? f.message : 'Fehler'}): auf der Seite den Text markieren und ziehen.`));
      return;
    }
    const text = dt.getData('text/plain');
    if (url && text.trim() === url.trim()) { hinweis('Gezogen wurde nur ein Link ohne Text – auf der Seite den Text der Position markieren und ziehen.', { art: 'fehler' }); return; }
    const w = positionAusText(text);
    if (!w) return;
    gezogenEinfuegen(w, nach, `Position „${String(w.kurztext).slice(0, 50)}“ aus dem gezogenen Text angelegt – Menge noch eintragen`);
  };
  const [neuFenster, setNeuFenster] = createSignal(false);
  p.m.setNeu(() => setNeuFenster(true));   // „LV“ unter Neu: Womit anfangen? (statt der leeren Karte)
  if (p.struktur) {
    setLvBefehle({ neuesLv: () => setNeuFenster(true), gesperrt: () => !schreiben(), eigenschaften: (id) => eigenschaften(id),
      sperre: () => (vergeben() ? (gesperrt() ? 'gesperrt' : 'frei') : null), freischalten: () => freischalten(),
      positionHier: (titel) => { wahl.setMarkiert(titel); neu(false); }, umbenennen: (id) => { wahl.setMarkiert(id); bearbeiten(id, 'kurztext', undefined, true); } });
    onCleanup(() => setLvBefehle(null));
  }
  const freischalten = () => { const id = lv()?.id; if (!id) return; if (FREI.has(id)) FREI.delete(id); else FREI.add(id); setFrei(frei() + 1); };
  // Menüleiste wie bisher (ava-kern.js bereichBefehle, Entscheidung 01.12.2026 „genau wie im alten Portal“): Neu · Bearbeiten · Ansicht · Datei · LV.
  // Art, Zeilen löschen, Aus dem Gebäudemodell stehen im Kontextmenü, Archivieren in der Karte des LV.
  createEffect(() => p.m.setKnoepfe([
    ...(p.struktur && darf('lv_position', 'schreiben') && lv() ? [{ titel: 'Gliederung', zeichen: 'gruppe_neu', gruppe: 'Neu', gesperrt: gesperrt(), tun: gliederung },
      { titel: 'Position', zeichen: 'neu', gruppe: 'Neu', gesperrt: gesperrt(), tun: () => neu(false) },
      { titel: 'Nummerieren', zeichen: 'liste', gruppe: 'Bearbeiten', gesperrt: gesperrt() || !zeilen().length, tun: () => setNumFenster(true) }] : []),
    ...(p.struktur && lv() ? [{ titel: 'Kataloge', zeichen: 'kopieren', gruppe: 'Bearbeiten', an: lvReiter() === 'Kataloge', tun: () => setLvReiter(lvReiter() === 'Kataloge' ? null : 'Kataloge') },
      // wie bisher: Bauteile mit Mengen und Schätzpreisen aus einer Kostenermittlung (App Baukosten)
      { titel: 'Aus Baukosten', zeichen: 'kosten', gruppe: 'Bearbeiten', gesperrt: gesperrt(), tun: () => setAusBaukosten(true) },
      { titel: 'Schätzpreise', zeichen: 'kosten', gruppe: 'Bearbeiten', gesperrt: gesperrt() || !darf('lv_position', 'schreiben'), tun: () => void schaetzpreise() }] : []),
    ...(p.knoepfe?.() ?? []),
    ...(lv() ? [{ titel: 'Langtexte', zeichen: 'notiz', gruppe: 'Ansicht', an: lang().size > 0, tun: () => setLang(lang().size ? new Set<string>() : new Set(zeilen().filter((z) => !z.titel).map((z) => z.id))) }] : []),
    // Vorbemerkungen bleiben in der Leiste: hier werden sie auch angelegt (mit Auswahl aus den Katalogen) – im alten Portal kamen sie als Katalogzeilen
    ...(p.struktur && lv() ? [{ titel: 'Vorbemerkungen', zeichen: 'bericht', gruppe: 'Ansicht', an: vorbem(), tun: () => setVorbem(!vorbem()) }] : []),
    ...(p.struktur && lv() ? [
      ...(darf('lv_position', 'schreiben') ? [{ titel: 'Import', zeichen: 'import', gruppe: 'Datei', rechts: true, tun: () => lvImport(lv()!) }] : []),
      ...lvDateiKnoepfe(lv()!)] : []),
    // vergeben: derselbe Knopf wie unter Aufträge, Besprechung & Vergabe und Preisspiegel (Wunsch 12.12.2026 statt „Gesperrt“) – Freischalten bleibt am Schloss im Baum
    ...(p.struktur && vergeben() && darf('lv', 'schreiben') ? [{ titel: 'Vergabe aufheben', zeichen: 'zurueck', gruppe: 'Vertrag', tun: () => vergabeAufheben(lv()!) }] : []),
    // LV löschen nur noch über „Löschen …“ (Löschassistent mit der Kette, Wunsch 17.12.2026)
  ]));
  // ---------- Tastatur ----------
  let flaeche!: HTMLDivElement;
  onMount(() => { const r = new ResizeObserver(() => setPlatz(flaeche.clientWidth - 30)); r.observe(flaeche); onCleanup(() => r.disconnect()); });
  const bearbeitbareSpalten = (z: LvZeile) => spalten().map((x) => x.id).filter((x) => bearbeitbar(z, x));
  const taste = (e: KeyboardEvent) => {
    if (edit()) return;
    if (lvMarkierung.taste(e, lvs().map((x) => x.id))) return;   // mehrere LVs markiert: Entf löscht sie, Esc hebt auf
    // Tasten aus Fenstern und Textfeldern, die im LV stehen (Bietertextergänzung, Nummerieren, Vorbemerkungen …), gehören dem Feld –
    // sonst löscht „Entf“ dort die markierte Zeile des LV (08.12.2026)
    if (tasteAusFenster(e) || (e.target as HTMLElement).closest('textarea, input:not([type="checkbox"]), [contenteditable="true"]')) return;
    const l = sichtbar(), i = l.findIndex((z) => z.id === wahl.markiert()), m = l[i];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = l[Math.max(0, Math.min(l.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) { if (e.shiftKey) wahl.erweitern(n.id); else wahl.setMarkiert(n.id); } return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); wahl.alle(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); einfuegen(); return; }
    if (e.key === 'Escape') { wahl.setMarkiert(m?.id ?? null); return; }
    if (!m) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && p.struktur) { e.preventDefault(); kopieren(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && p.struktur && schreiben()) { e.preventDefault(); kopieren(true); return; }
    if (e.key === 'Delete') { e.preventDefault(); loeschen(); return; }
    if (e.key === 'Insert' && p.struktur) { e.preventDefault(); neu(e.altKey); return; }
    if (e.key === 'ArrowLeft' && m.titel && !zu().has(m.id)) { setZu(new Set([...zu(), m.id])); return; }
    if (e.key === 'ArrowRight' && m.titel && zu().has(m.id)) { const n = new Set(zu()); n.delete(m.id); setZu(n); return; }
    if (e.key === '*' && m.titel) { setZu(new Set([...zu()].filter((x) => x !== m.id && !darunter(klappknoten(), m.id).includes(x)))); return; }   // wie im Explorer: ganzer Ast auf
    const sp = bearbeitbar(m, spalte()) ? spalte() : bearbeitbareSpalten(m)[0];
    if (!sp) return;
    if (e.key === 'F2' || e.key === 'Enter') { e.preventDefault(); bearbeiten(m.id, sp); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); bearbeiten(m.id, sp, e.key); }
  };
  const editTaste = (e: KeyboardEvent, z: LvZeile) => {
    e.stopPropagation();   // sonst bearbeitet die Fläche dieselbe Taste gleich noch einmal (Enter öffnet das nächste Feld)
    if (e.key === 'Escape') { e.preventDefault(); setEdit(null); flaeche.focus(); return; }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault(); const s = edit()!.spalte; if (!uebernehmen()) return;
      if (e.key === 'Enter') {   // wie Excel: dieselbe Spalte eine Zeile tiefer (in der Ansicht mit Preisen gleich weitertippen)
        const l = sichtbar(), n = l.slice(l.findIndex((x) => x.id === z.id) + 1).find((x) => bearbeitbar(x, s));
        if (n) { wahl.setMarkiert(n.id); mitrollen(n.id); if (!p.struktur) queueMicrotask(() => bearbeiten(n.id, s)); }
        flaeche.focus(); return;
      }
      const sp = bearbeitbareSpalten(z).filter((x) => x === s || !spalteVon(x)?.ohneTab), k = sp[(sp.indexOf(s) + (e.shiftKey ? -1 : 1) + sp.length) % sp.length];
      if (k) bearbeiten(z.id, k);
    }
  };
  // Art für alle markierten Positionen auf einmal (wie bisher „Als Normal / Bedarf / Wahl …“) – Titel bleiben Titel
  const artZeilen = () => wahl.gewaehlt().map((id) => nachId(id)).filter((q): q is Zeile => !!q && q.werte.art !== 'titel');
  const artSetzen = (art: string, titel: string) => {
    const Z = artZeilen().filter((q) => q.werte.art !== art); if (!Z.length) return;
    ausfuehrenMehrere(Z.map((q) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: q.id, werte: { art } })), `${Z.length === 1 ? 'Position' : `${Z.length} Positionen`} als ${titel}`);
  };
  // Kontextmenü wie bisher (ava-kontext.js) – je Menü höchstens 9 Punkte, Neu und Art als Untermenü (▸)
  // Eigenschaften (wie bisher): eigenes Fenster über dem LV – ‹ › blättert durch die Positionen, „Neu“ legt darunter eine an; rechts steht dieselbe Karte
  const zeigen = (id: string) => { wahl.setMarkiert(id); setLvZeiger(id); };
  const eigenschaften = (id: string) => {
    zeigen(id);
    positionsfenster(id, { reihe: lvReihe, onEintrag: zeigen,
      neu: schreiben() && p.struktur ? (nach) => { wahl.setMarkiert(nach); return neu(false, 'normal', false); } : undefined });
  };
  // Doppelklick wie bisher (ava-bearbeiten.js, ava-auftraege.js): Position → Eigenschaften (bzw. die Stellschraube), Gliederungspunkt → seine Eigenschaften.
  // Ein Feld ändern: Zelle anklicken und tippen, F2 oder Enter.
  const zeileDoppelt = (e: MouseEvent, id: string) => {
    if (edit() || (e.target as Element).closest('input, textarea, button, .klappe')) return;
    const z = nachZeile().get(id), q = nachId(id); if (!z || !q) return;
    window.getSelection()?.removeAllRanges();
    if (!z.titel && p.doppelklick) { zeigen(id); p.doppelklick(q); } else eigenschaften(id);
  };
  const langtexteDarin = (id: string, auf: boolean) => { const ids = mitUnterzeilen(zeilen(), id).filter((x) => !x.titel).map((x) => x.id); const n = new Set(lang()); for (const x of ids) if (auf) n.add(x); else n.delete(x); setLang(n); };
  const nachtragAus = (q: Zeile) => {
    const ep = epVon(lv()!.id)(q), oz = String(q.werte.oz ?? ''), k = String(q.werte.kurztext ?? '');
    const n = nachtragAnlegen(lv()!, `Nachtrag zu ${oz} ${k}`.trim(), [{ kurztext: `wie Pos. ${oz}, jedoch …`, langtext: q.werte.langtext ?? '', einheit: q.werte.einheit ?? '', menge: null, ep, bezug: q.id }]);
    hinweis(`Nachtrag ${n.nr} aus Position ${oz} angelegt (EP des Auftrags übernommen) – Bezeichnung und Menge in der Zeile eintragen, Stand in der Karte.`);
    if (n.position) { zeigen(n.position); p.m.onOeffnen(); }   // rechts in der Karte, ohne Fenster: man tippt gleich in der Zeile weiter
  };
  const menue = (e: MouseEvent, z: LvZeile) => {
    e.preventDefault(); if (!wahl.istGewaehlt(z.id)) wahl.setMarkiert(z.id);
    const q = nachId(z.id), mehrere = wahl.gewaehlt().length > 1, bau = !!p.struktur && schreiben();   // vergeben und nicht freigeschaltet: nichts an der Gliederung
    const neuUnter = (darin: boolean): Menuepunkt => ({ titel: darin ? 'Neu darin' : 'Neu darunter', unter: [
      { titel: 'Position', kuerzel: darin ? undefined : 'Einfg', tun: () => neu(false) }, { titel: 'Hinweistext', tun: () => neu(false, 'hinweis') }, { titel: 'Gliederungspunkt', kuerzel: darin ? undefined : 'Alt+Einfg', tun: () => (darin ? gliederung() : neu(true)) }] });
    const artUnter: Menuepunkt = { titel: 'Art', gesperrt: !artZeilen().length, unter: ARTEN_MENUE.map(([w, t]) => ({ titel: `${t} (${ART_KURZ[w]})`, an: !mehrere && q?.werte.art === w, tun: () => artSetzen(w, t) })) };
    const ablage: Menuepunkt[] = p.struktur ? [{ titel: z.titel && !mehrere ? 'Kopieren (mit Inhalt)' : 'Kopieren', kuerzel: 'Strg+C', tun: () => kopieren() },
      ...(bau ? [{ titel: z.titel && !mehrere ? 'Ausschneiden (mit Inhalt)' : 'Ausschneiden', kuerzel: 'Strg+X', tun: () => kopieren(true) }, { titel: 'Einfügen darunter', kuerzel: 'Strg+V', tun: einfuegen }] : [])] : [];
    const weg: Menuepunkt[] = bau && darf('lv_position', 'loeschen') ? [{ titel: mehrere ? `${wahl.gewaehlt().length} Zeilen löschen` : z.titel ? 'Gliederungspunkt mit Inhalt löschen' : istHinweis(q?.werte.art) ? 'Hinweistext löschen' : 'Position löschen', kuerzel: 'Entf', gefahr: true, tun: loeschen }] : [];
    const zeigen: Menuepunkt[] = !p.struktur && q && !z.titel ? [{ titel: 'Im Leistungsverzeichnis zeigen', tun: () => positionZeigen(q.id, 'lv') }] : [];
    const auftrag: Menuepunkt[] = vergeben() && q && !z.titel && !istHinweis(q.werte.art) ? [{ titel: 'Auftrag', unter: [
      ...(!q.werte.nachtrag && darf('nachtrag', 'schreiben') ? [{ titel: 'Nachtrag aus dieser Position', tun: () => nachtragAus(q) }] : []),
      { titel: 'In der Aufmaßprüfung zeigen', tun: () => positionZeigen(q.id, 'aufmass') }] }] : [];
    zeigeMenue(e, mehrere ? [...ablage, ...(bau ? [artUnter] : []), ...weg]
      : z.titel ? [
        ...(q && p.titelMenue ? p.titelMenue(q) : []),
        { titel: 'Eigenschaften …', tun: () => eigenschaften(z.id) },
        ...(bau ? [{ titel: 'Umbenennen', kuerzel: 'F2', tun: () => bearbeiten(z.id, 'kurztext', undefined, true) }, neuUnter(true)] : []),
        ...ablage,
        { titel: 'Langtexte darin zeigen', tun: () => langtexteDarin(z.id, true) },
        ...(bau && lvOffen(lv()!) ? [{ titel: 'Aus dem Gebäudemodell …', tun: () => setLvReiter('Bauteile') }] : []),
        { titel: zu().has(z.id) ? 'Aufklappen' : 'Zuklappen', tun: () => umschalten(z.id) },
        ...weg]
      : [
        ...(q && p.menue ? p.menue(q) : []),
        { titel: 'Eigenschaften …', tun: () => eigenschaften(z.id) },
        ...zeigen,
        ...(bau ? [neuUnter(false)] : []),
        ...ablage,
        ...(bau && !istHinweis(q?.werte.art) ? [artUnter] : []),
        ...(bau && q && !mehrere && (modell('lv_position').felder.find((f) => f.name === 'bezug')?.wenn?.art ?? []).includes(String(q.werte.art ?? 'normal')) ? [{ titel: 'Bezug auf …', tun: () => setBezugVon(q.id) }] : []),
        { titel: lang().has(z.id) ? 'Langtext zuklappen' : 'Langtext zeigen', tun: () => umschaltenLang(z.id) },
        ...auftrag,
        ...weg]);
  };
  // „Bezug auf …“ (Wunsch 16.12.2026): im Kontextmenü wählen, dann die Position anklicken, auf die sich diese bezieht – Esc bricht ab;
  // geprüft wie beim Eintippen in der Spalte „Bezug“ (eine vollständig beschriebene Position davor mit derselben Einheit)
  const [bezugVon, setBezugVon] = createSignal<string | null>(null);
  createEffect(() => { if (!bezugVon()) return;   // solange gewählt wird, bricht Esc ab – wo auch immer der Fokus steht
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setBezugVon(null); } };
    window.addEventListener('keydown', esc, true); onCleanup(() => window.removeEventListener('keydown', esc, true)); });
  const bezugNehmen = (zielId: string) => {
    const von = bezugVon(); setBezugVon(null);
    const q = von ? nachId(von) : undefined, ziel = nachId(zielId); if (!q || !ziel || ziel.id === q.id) return;
    const f = spalteVon('bezug')!.setzen!(q, String(ziel.werte.oz ?? ''));
    if (f) hinweis(f, { art: 'fehler' }); else hinweis(`Bezug: ${String(q.werte.oz ?? '')} bezieht sich auf ${String(ziel.werte.oz ?? '')}.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  const titelIds = createMemo(() => zeilen().filter((z) => z.titel).map((z) => z.id));
  // Gliederungspunkte mit ihrer Ebene (1 = oberste) – für „1 2 3 Alle“, Alt-Klick und „*“ (ganzer Ast)
  const klappknoten = createMemo(() => zeilen().filter((z) => z.titel).map((z) => ({ id: z.id, ebene: z.ebene + 1 })));
  const umschalten = (id: string, ganz = false) => setZu(astKlappen(zu(), klappknoten(), id, ganz));
  // wie bisher: ist genau ein Langtext offen – der der gewählten Zeile –, wandert er mit der Auswahl
  let vorige: string | null = null;
  createEffect(() => {
    const jetzt = lvZeiger(), offen = untrack(lang);
    if (jetzt && vorige && jetzt !== vorige && offen.size === 1 && offen.has(vorige) && !zeilen().find((z) => z.id === jetzt)?.titel) setLang(new Set([jetzt]));
    vorige = jetzt;
  });
  const umschaltenLang = (id: string) => { const n = new Set(lang()); if (n.has(id)) n.delete(id); else n.add(id); setLang(n); };
  // vor dem ersten Ziehen: die Breiten, wie sie zu sehen sind (Bezeichnung gestreckt), festhalten – nichts springt
  const festhalten = () => { if (!spw.eigeneBreiten()) spw.setzeBreiten(Object.fromEntries(spalten().filter((s) => !s.frei).map((s) => [s.id, s.breite]))); };
  const spaltenPassend = () => {
    const sp = spalten(), zellen: Parameters<typeof zusatzMessen>[0] = [], sb = sichtbar(), zelle = flaeche.querySelector('.lvt-zeile .lvt-zelle') ?? flaeche;
    flaeche.querySelectorAll('.lvt-zeilen .lvt-zeile[data-id]').forEach((r, k) => r.querySelectorAll(':scope > .lvt-zelle').forEach((el, i) => { const s = sp[i], z = sb[k]; if (s && z) zellen.push({ spalte: s.id, el, text: wert(z, s) }); }));
    const zusatz = zusatzMessen(zellen, getComputedStyle(zelle).font), kopf = `600 13px ${getComputedStyle(flaeche).fontFamily}`;
    spw.allePassend((n) => zeilen().map((z) => wert(z, spalteVon(n)!)), getComputedStyle(zelle).font, kopf, zusatz);
    spwFrei().allePassend((n) => zeilen().map((z) => wert(z, spalteVon(n)!)), getComputedStyle(zelle).font, kopf, zusatz);   // auch je Bieter:in
  };
  // ---------- Zeilen über dem LV-Inhalt: Projekt und LVs ----------
  const lvTitel = (l: Zeile) => nummerUndName(l.werte);
  // Stand und Firma als zwei farbige Ovale (Wunsch 09.12.2026), davor das Gewerk, dahinter „im Archiv“
  const LV_STAND: Record<string, [string, string]> = { bearbeitung: ['Entwurf', 'entwurf'], versendet: ['versandt', 'versandt'], vergeben: ['vergeben', 'vergeben'], abgerechnet: ['abgerechnet', 'abgerechnet'], aufgehoben: ['aufgehoben', 'aufgehoben'] };
  const lvHinweis = (l: Zeile): JSX.Element => {
    const auftrag = lebende('angebot').find((a) => a.werte.lv === l.id && a.werte.beauftragt === true);
    const st = LV_STAND[String(l.werte.status ?? 'bearbeitung')], firma = auftrag ? sicht.kontakt?.[String(auftrag.werte.bieter ?? '')]?.werte.name : undefined;
    const gewerk = sicht.gewerk?.[String(l.werte.gewerk ?? '')]?.werte.name;
    return <>{l.werte.lv_weg ? <button type="button" class="pille lvt-weg" title={`LV gelöscht am ${String(l.werte.lv_weg)} – Angebote, Auftrag und Rechnungen sind geblieben. Klick: LV wiederherstellen`} onClick={(e) => { e.stopPropagation(); lvWiederherstellen(l.id); }}>LV gelöscht ↩</button> : null}{gewerk ? <span class="lvt-gewerk">{String(gewerk)}</span> : null}{st ? <span class={`pille lvt-stand ${st[1]}`}>{st[0]}</span> : null}
      {firma ? <span class="pille lvt-firma">{String(firma)}</span> : null}{l.werte.archiviert ? <span class="lvt-gewerk">im Archiv</span> : null}</>;
  };
  const OrdnerZeile = (z: { ebene: number; offen: boolean; text: JSX.Element; summe: (s: BaumSpalte) => string; klick: (e: MouseEvent) => void; klasse: string; dbl?: () => void; lv?: string; markiert?: string }) => (
    <div class={`lvt-zeile ${z.klasse}`} classList={{ ziel: !!z.lv && lvZiel() === z.lv, markiert: !!z.markiert && lvMarkierung.mehrere(lvs().map((x) => x.id)).includes(z.markiert) }} data-lv={z.lv} role="row" onClick={z.klick} onDblClick={z.dbl}>
      <For each={spalten()}>{(s) => (
        <div class="lvt-zelle" classList={{ rechts: !!s.rechts }} style={{ width: `${s.breite}px` }}>
          <Show when={s.id === 'kurztext'} fallback={z.summe(s)}>
            <span class="lvt-baum" style={{ 'padding-left': `calc(${z.ebene * 16} * var(--px))` }}><Klappe zu={!z.offen} onKlick={() => z.klick(new MouseEvent('click'))} /><Ordner offen={z.offen} />{z.text}</span>
          </Show>
        </div>)}</For>
      <Show when={p.struktur}><div class="lvt-zelle lvt-aktionen" style={{ width: `${aktBreite()}px` }} /></Show>
    </div>
  );
  // ein anderes LV anklicken: rechts sein Überblick – auch wenn vorher die Projektzeile gewählt war (Fehler 07.12.2026)
  const LvOrdner = (l: Zeile) => (
    <OrdnerZeile ebene={1} offen={false} klasse="lvt-lv" lv={l.id} markiert={l.id} klick={(e) => { if (lvMarkierung.klick(e, l.id, lvs().map((x) => x.id), lv()?.id)) return; wahl.setMarkiert(null); setLvZeiger(null); setProjektKarte(false); lvWaehlen(p.m, l.id); setLvZu(false); }}
      text={<><b>{lvTitel(l)}</b><span class="lvt-still">{lvHinweis(l)}</span></>} summe={(s) => summeText(s, positionenDes(l.id, mitNt(l)))} />
  );
  // ---------- Rechte Spalte (wie bisher): Gliederungspunkt NT · ⇤ · ⇥ · Löschen; Position Eigenschaften · ¶ · Löschen ----------
  const ebene = (id: string, r: -1 | 1) => {
    const neu = ebeneAendern(zeilen(), id, r); if (!neu || gesperrt()) return;
    const n = nummerieren(neu, maske());
    ausfuehrenMehrere([...n].map(([x, oz]) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: x, werte: { oz } })), r < 0 ? 'Eine Ebene höher' : 'Eine Ebene tiefer');
  };
  /** NT: der Gliederungspunkt wird ein Nachtrag – er und alles darunter gehören dazu; noch einmal: wieder normale Positionen. */
  const nachtragTitel = (z: LvZeile) => {
    const q = nachId(z.id); if (!q || !lv()) return;
    const ids = mitUnterzeilen(zeilen(), z.id).map((x) => x.id), alt = q.werte.nachtrag ? String(q.werte.nachtrag) : null;
    if (alt) {
      const bleibt = lebende('lv_position').some((x) => x.werte.nachtrag === alt && !ids.includes(x.id));
      ausfuehrenMehrere([...ids.map((x) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: x, werte: { nachtrag: null } })),
        ...(bleibt ? [] : [{ objekt: 'nachtrag', art: 'loeschen' as const, objektId: alt }])], 'Nachtrag aufheben');
      return;
    }
    const { id, nr, befehl } = nachtragNeu(lv()!, String(q.werte.kurztext ?? ''));
    ausfuehrenMehrere([befehl,
      ...ids.map((x) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: x, werte: { nachtrag: id } }))], `Nachtrag ${nr}`);
  };
  /** Erg.: der Gliederungspunkt und alles darunter sind eine Ergänzung nach dem Versand; noch einmal: wieder normale Positionen. */
  const ergaenzungTitel = (z: LvZeile) => {
    const an = !nachId(z.id)?.werte.ergaenzung;
    ausfuehrenMehrere(mitUnterzeilen(zeilen(), z.id).map((x) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: x.id, werte: { ergaenzung: an } })), an ? 'Ergänzung nach dem Versand' : 'Ergänzung aufheben');
  };
  // ↩ ins Gebäudemodell (Wunsch 05.12.2026): je Zeile aus dem Modell, was im LV geändert ist und zurück kann
  const modellPlan = createMemo((): Map<string, LvZeilePlan> => {
    const l = lv();
    if (!l || !positionen().some((x) => String(x.werte.quelle ?? '').startsWith(`${MODELL}|`))) return new Map();
    return new Map(modellQuelle(String(l.werte.projekt)).plan(l).map((z) => [z.schluessel, z]));
  });
  const zurueck = (id: string): Rueckgabe | null => {
    const q = nachId(id), z = q && modellPlan().get(String(q.werte.quelle ?? ''));
    return q && z ? rueckgabe(q, z.herkunft, imLvGeaendert(q, z), sicht.bauteil ?? {}, sicht.aufbau ?? {}, lebende('aufbau_schicht')) : null;
  };
  const insModell = (id: string, r: Rueckgabe) => {
    const q = nachId(id)!;
    ausfuehrenMehrere([...r.befehle, { objekt: 'lv_position', art: 'aendern', objektId: id, werte: { quelle_stand: standVon(q.werte) } }], 'Ins Gebäudemodell zurück');
    hinweis(`Ins Gebäudemodell übernommen: ${r.was}.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  /** Eingabe einer Zelle (F2, Enter, Tippen, neue Zeile) – in der Kurztext-Spalte an der Stelle von OZ bzw. Text, eingerückt wie die Zeile.
   *  Nur die Kennung: die Zeile erst beim Tastendruck lesen – sonst baut jede Änderung an der Zeile (z. B. Nummerieren) das Feld neu und es verliert den Fokus. */
  const eingabeFeld = (titel: string, id: string, rechenweg?: boolean) => <input class="lvt-edit" value={edit()!.text} aria-label={titel} data-rechenweg={rechenweg ? '' : undefined} ref={(el) => fokus(el, () => { if (edit()?.alles) el.select(); else el.setSelectionRange(el.value.length, el.value.length); })}
    onInput={(e) => setEdit({ ...edit()!, text: e.currentTarget.value })} onKeyDown={(e) => { const z = nachZeile().get(id); if (z) editTaste(e, z); }} onBlur={() => { const e = edit(); if (e && e.id === id) uebernehmen(); }} />;
  const Aktionen = (z: LvZeile) => {
    const q = () => nachId(z.id), darfS = () => schreiben(), darfL = () => schreiben() && darf('lv_position', 'loeschen');
    const weg = () => { wahl.setMarkiert(z.id); loeschen(); };
    // Gliederungspunkte wie Positionen (14.12.2026): ✎ Eigenschaften vorn, Löschen hinten – dazwischen Nachtrag und Ebene
    return z.titel ? <>
      <button type="button" class="lvt-akt" title="Eigenschaften … (Fenster mit allen Angaben, ‹ › blättert)" aria-label="Eigenschaften" onClick={() => eigenschaften(z.id)}><Zeichen name="bearbeiten" groesse={13} /></button>
      <Show when={darfS() && darf('nachtrag', 'schreiben') && (vergeben() || !!q()?.werte.nachtrag)}><button type="button" class="lvt-akt nt" classList={{ an: !!q()?.werte.nachtrag }} title={q()?.werte.nachtrag ? 'Nachtrag aufheben – die Positionen darunter werden wieder normale Positionen' : 'Diesen Gliederungspunkt als Nachtrag kennzeichnen – alle Positionen darunter gehören dann zum Nachtrag'} onClick={() => nachtragTitel(z)}>NT</button></Show>
      <Show when={darfS() && versandt() && !q()?.werte.nachtrag}><button type="button" class="lvt-akt nt" classList={{ an: !!q()?.werte.ergaenzung }} title={q()?.werte.ergaenzung ? 'Ergänzung aufheben – die Positionen darunter werden wieder normale Positionen' : 'Diesen Gliederungspunkt als Ergänzung nach dem Versand kennzeichnen – alle Positionen darunter gehören dazu'} onClick={() => ergaenzungTitel(z)}>Erg.</button></Show>
      <Show when={darfS()}><button type="button" class="lvt-akt" title="eine Ebene höher (mit seinen Untertiteln)" disabled={!ebeneAendern(zeilen(), z.id, -1)} onClick={() => ebene(z.id, -1)}>⇤</button>
        <button type="button" class="lvt-akt" title="zum Untertitel machen – eine Ebene tiefer (GAEB: höchstens 4 Ebenen)" disabled={!ebeneAendern(zeilen(), z.id, 1)} onClick={() => ebene(z.id, 1)}>⇥</button></Show>
      <Show when={darfL()}><button type="button" class="lvt-akt" title="Gliederungspunkt mit Inhalt löschen" aria-label="Gliederungspunkt löschen" onClick={weg}><Zeichen name="loeschen" groesse={13} /></button></Show>
    </> : <>
      <button type="button" class="lvt-akt" title="Eigenschaften … (Fenster mit allen Angaben, ‹ › blättert)" aria-label="Eigenschaften" onClick={() => eigenschaften(z.id)}><Zeichen name="bearbeiten" groesse={13} /></button>
      <button type="button" class="lvt-akt" classList={{ an: lang().has(z.id) || !!q()?.werte.langtext }} title="Langtext" onClick={() => umschaltenLang(z.id)}>¶</button>
      <Show when={darfL()}><button type="button" class="lvt-akt" title="Position löschen" aria-label="Position löschen" onClick={weg}><Zeichen name="loeschen" groesse={13} /></button></Show>
      <Show when={darfS() && darf('aufbau', 'schreiben') && zurueck(z.id)}>{(r) => <button type="button" class="lvt-akt" title={`Im LV geändert – ins Gebäudemodell zurückgeben: ${r().was}`} aria-label="Ins Gebäudemodell zurück" onClick={() => insModell(z.id, r())}>↩</button>}</Show>
    </>;
  };
  const Art = (q: Zeile | undefined) => { const k = ART_KURZ[String(q?.werte.art ?? 'normal')] ?? 'N'; return <i class={`lvt-art a-${k}`} classList={{ nt: !!q?.werte.nachtrag || !!q?.werte.ergaenzung }} aria-hidden="true">{k === 'N' || k === 'H' ? '' : k}</i>; };
  return (
    <div class="lvt" ref={flaeche} tabIndex={0} onKeyDown={taste} role="treegrid" aria-label="Leistungsverzeichnis" onDragOver={textUeber} onDrop={textFallen}>
      <Show when={p.struktur}><LvExcelFenster /><LvAusDateiFenster /></Show>
      <Show when={ausBaukosten() && lv()}><AusBaukosten lv={lv()!} onZu={() => setAusBaukosten(false)} /></Show>
      <Show when={p.struktur && neuFenster() && projektId()}><NeuesLv projekt={projektId()!} onZu={() => setNeuFenster(false)} onFertig={(id, weg) => { lvWaehlen(p.m, id); setLvZu(false); if (weg === 'modell') setLvReiter('Bauteile'); }} /></Show>
      <Show when={lv()} fallback={<LvFehlt struktur={p.struktur} anlegen={() => setNeuFenster(true)} />}>
        <Show when={p.struktur && vorbem()}>
          <div class="lvt-vorbem"><div class="reihe"><label for="lvt-vorbem">Vorbemerkungen</label>
            <Show when={darf('lv', 'schreiben') && !gesperrt() && lebende('vorbemerkung').length}>
              <span ref={vbWahl} class="lvt-vbwahl"><Auswahlliste titel="Vorbemerkung aus den Katalogen" platzhalter="+ aus den Katalogen einfügen …" wert={null}
                optionen={[...lebende('vorbemerkung')].sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0)).map((v) => ({ wert: v.id, titel: [v.werte.nummer, v.werte.titel].filter(Boolean).join(' ') }))}
                onWert={(id) => vorbemerkungAnhaengen(id)} /></span></Show></div>
            <textarea id="lvt-vorbem" rows={6} value={String(lv()!.werte.vorbemerkungen ?? '')} readOnly={!darf('lv', 'schreiben') || gesperrt()} placeholder="Vorbemerkungen zum LV – gelten für alle Positionen (Baustelle, Ausführung, Abrechnung …)"
              onContextMenu={(e) => { if (darf('lv', 'schreiben') && !gesperrt() && vbWahl) zeigeMenue(e, [{ titel: 'Vorbemerkung aus den Katalogen …', tun: () => vbWahl!.querySelector('button')?.click() }]); }}
              onChange={(e) => ausfuehren({ objekt: 'lv', art: 'aendern', objektId: lv()!.id, werte: { vorbemerkungen: e.currentTarget.value } }, 'Vorbemerkungen')} /></div>
        </Show>
        <Show when={bezugVon()}><p class="lvt-bezugwahl" role="status">Position anklicken, auf die sich {String(nachId(bezugVon()!)?.werte.oz ?? '')} bezieht · <button type="button" class="knopf klein" onClick={() => setBezugVon(null)}>Abbrechen (Esc)</button></p></Show>
        <Show when={treffer()}><p class="still-text klein-text lvt-treffer">{[...treffer()!].filter((id) => !zeilen().find((z) => z.id === id)?.titel).length} Treffer{suche().trim() ? ` für „${suche().trim()}“` : ''}{spFilterAn().length ? ' mit Spaltenfilter' : ''} in diesem LV
          <Show when={spFilterAn().length}> <button type="button" class="knopf klein still" onClick={() => setSpFilter({})}>Filter aufheben</button></Show></p></Show>
        {p.oben?.(lv()!)}
        <Show when={numFenster()}><NummerierenFenster maske={maske()} beispiel={zeilen()} onZu={() => setNumFenster(false)} onFertig={(m) => { setNumFenster(false); neuNummerieren(m); }} /></Show>
        <Show when={p.struktur}><ErgaenzungFenster /></Show>
        <Show when={schaetzOffen()}>{(o) => <SchaetzpreisFenster offen={o()} setzen={schaetzSetzen} onZu={() => setSchaetzOffen(null)} />}</Show>
        <Show when={spaltenFeld()}>{(o) => <Spaltenfeld spalten={spw} ort={o()} onZu={() => setSpaltenFeld(null)} />}</Show>
        <div class="lvt-tabelle">
          <div class="lvt-zeile lvt-kopf" role="row" title="Rechtsklick: Spalten wählen und ordnen" onContextMenu={(e) => { e.preventDefault(); setSpaltenFeld({ x: e.clientX, y: e.clientY }); }}>
            <For each={spalten()}>{(s) =>  <div class="lvt-zelle" classList={{ rechts: !!s.rechts }} style={{ width: `${s.breite}px` }} role="columnheader" title={s.hilfe} {...(s.frei ? spwFrei().ziehbar(s.id) : spw.ziehbar(s.id))}>{s.kopf ? s.kopf() : s.titel}<Show when={s.id === 'kurztext' && p.struktur}><Meldesymbol meldungen={meldungen()} name="Meldungen zum LV" /></Show><Show when={s.id === 'kurztext' && titelIds().length}><Ebenen knoten={klappknoten()} zu={zu()} onZu={setZu} was="Gliederungspunkte" /></Show>
              <i class="griff" {...(s.frei ? spwFrei() : spw).griff(s.id, { vorher: festhalten, passend: spaltenPassend })} /></div>}</For>
            <Show when={p.struktur}><div class="lvt-zelle lvt-aktionen" role="columnheader" aria-label="Aktionen" style={{ width: `${aktBreite()}px` }}><i class="griff" {...spwAkt.griff('aktionen', { passend: () => spwAkt.setzeBreite('aktionen', 136, true) })} /></div></Show>
          </div>
          <div class="lvt-zeile lvt-filterzeile" role="row" aria-label="Spaltenfilter">
            <For each={spalten()}>{(s) => <div class="lvt-zelle" style={{ width: `${s.breite}px` }}><input class="kb-filter" type="search" placeholder={s.rechts ? '< 100' : 'filtern'} aria-label={`${s.titel || 'Bezeichnung'} filtern`}
              title={s.rechts ? 'Zahlen vergleichen: < 100, > 5, = 3' : 'alle Wörter müssen vorkommen'} value={spFilter()[s.id] ?? ''} onInput={(e) => setSpFilter({ ...spFilter(), [s.id]: e.currentTarget.value })} onKeyDown={(e) => e.stopPropagation()} /></div>}</For>
            <Show when={p.struktur}><div class="lvt-zelle lvt-aktionen" style={{ width: `${aktBreite()}px` }} /></Show>
          </div>
          <div class="lvt-zeilen">
            <Show when={zug()}>{(g) => <div class="lvt-ziel" classList={{ ordner: g().h != null, kopie: !!g().kopie }} data-kopie={g().kopie ? '+ Kopie' : undefined} style={{ top: `${g().y - 1}px`, ...(g().h != null ? { height: `${g().h}px` } : {}) }} />}</Show>
            <OrdnerZeile ebene={0} offen klasse={`lvt-projekt${projektKarte() && p.struktur ? ' gewaehlt' : ''}`} klick={() => { if (!p.struktur) return; wahl.setMarkiert(null); setLvZeiger(null); setProjektKarte(true); p.m.onOeffnen(); }} text={<><b>{projektTitel(projekt()?.werte)}</b><span class="lvt-zahl">{lvs().length}</span></>}
              summe={(s) => summeText(s, lvs().flatMap((l) => positionenDes(l.id, mitNt(l))))} />
            <For each={vorher()}>{LvOrdner}</For>
            <OrdnerZeile ebene={1} offen={!lvZu()} klasse="lvt-lv offen" markiert={lv()!.id} dbl={() => ausschreibungsdatenOeffnen({ projekt: String(lv()!.werte.projekt), lv: lv()! })} klick={(e) => { if (lvMarkierung.klick(e, lv()!.id, lvs().map((x) => x.id), lv()?.id)) return; if (projektKarte()) { setProjektKarte(false); p.m.onWahl(lv()!.id); } else if (lvZeiger() || wahl.markiert()) { wahl.setMarkiert(null); setLvZeiger(null); p.m.onWahl(lv()!.id); } else setLvZu(!lvZu()); }}
              text={<><b>{lvTitel(lv()!)}</b><span class="lvt-still">{lvHinweis(lv()!)}</span>
                <Show when={p.struktur && vergeben()}><button type="button" class="lvt-sperre" onClick={(e) => { e.stopPropagation(); freischalten(); }} title={gesperrt() ? 'Beauftragt – Positionen sind Vertragsinhalt. Klick schaltet das Bearbeiten frei.' : 'Bearbeiten freigeschaltet – Klick sperrt wieder'}>{gesperrt() ? '🔒' : '🔓'}</button></Show></>}
              summe={(s) => summeText(s, positionen())} />
            <For each={sichtbar().map((x) => x.id)} fallback={<Show when={!lvZu()}><p class="still-text lvt-leer">Noch keine Positionen. Mit „Gliederung“ und „Position“ oben anfangen, aus dem Gebäudemodell übernehmen oder eine GAEB-Datei einlesen.</p></Show>}>{(id) => { const z = () => nachZeile().get(id)!; return (<>
              <div class="lvt-zeile" data-id={id} role="row" aria-level={z().ebene + 3} aria-selected={wahl.istGewaehlt(z().id)} classList={{ titel: z().titel, gewaehlt: wahl.istGewaehlt(z().id) || wahl.markiert() === z().id, 'lvt-hinweis': istHinweis(nachId(z().id)?.werte.art), 'lvt-nt': !!nachId(z().id)?.werte.nachtrag, 'lvt-entfaellt': nachId(z().id)?.werte.entfaellt === true }}
                onClick={(e) => { if (bezugVon()) { if (!z().titel && !z().text) bezugNehmen(z().id); return; } if (!edit()) wahl.klick(e, z().id); }} onDblClick={(e) => zeileDoppelt(e, id)} onContextMenu={(e) => menue(e, z())} onPointerDown={(e) => zugStart(e, id)}>
                <For each={spalten()}>{(s) => (
                   <div class={`lvt-zelle ${(!z().titel && nachId(id) && s.klasse?.(nachId(id)!)) || ''}`} role="gridcell" data-spalte={s.id} title={(!z().titel && nachId(id) && s.hinweis?.(nachId(id)!)) || undefined} classList={{ rechts: !!s.rechts, zeiger: wahl.markiert() === z().id && spalte() === s.id, ed: bearbeitbar(z(), s.id), 'mit-hinweis': !z().titel && !!nachId(id) && !!s.hinweis?.(nachId(id)!) }} style={{ width: `${s.breite}px` }}
                    onClick={() => setSpalte(s.id)}>
                    <Show when={edit()?.id === z().id && edit()?.spalte === s.id && s.id !== 'kurztext'} fallback={
                      s.id === 'kurztext' ? <span class="lvt-baum" style={{ 'padding-left': `calc(${(z().ebene + 2) * 16} * var(--px))` }}>
                        <Show when={z().titel} fallback={<button type="button" class="lvt-lang-knopf" classList={{ an: lang().has(z().id) || !!nachId(z().id)?.werte.langtext }} title="Langtext" onClick={(e) => { e.stopPropagation(); umschaltenLang(z().id); }}>¶</button>}>
                          <Klappe zu={zu().has(z().id)} onKlick={(e) => umschalten(z().id, e.altKey)} /></Show>
                        <Show when={z().titel} fallback={Art(nachId(id))}><Zeichen name="gliederung" groesse={14} /></Show>
                        {/* OZ und Text werden an ihrer Stelle eingetippt – eingerückt wie die Zeile (14.12.2026: das Feld stand ganz links) */}
                        <Show when={edit()?.id === z().id && edit()?.spalte === 'oz'} fallback={<span class="lvt-oz" title={p.struktur ? 'Zum Verschieben die Zeile greifen und ziehen (Strg: kopieren)' : undefined}>{z().text ? '' : z().oz}</span>}>{eingabeFeld('OZ', id)}</Show>
                        <Show when={edit()?.id === z().id && edit()?.spalte === 'kurztext'} fallback={<span class="lvt-text">{wert(z(), s)}</span>}>{eingabeFeld(s.titel, id)}</Show><Show when={!z().titel && (mitAnhang().has(id) || !!nachId(id)?.werte.skizze)}><span class="lvt-anhang" title="Fotos oder Dokumente an dieser Position"><Zeichen name="foto" groesse={17} /></span></Show><Show when={!z().titel && !istText(nachId(id)?.werte.art) && elementArt(nachId(id))}>{(g) => <button type="button" class="lvt-marke element" aria-label={g() === 'fenster' ? 'Fenster bearbeiten' : 'Tür bearbeiten'} title={g() === 'fenster' ? 'Fenster aus der Fensterliste – Klick öffnet es im Fensterbau' : 'Tür aus der Türliste – Klick öffnet sie im Türbauer'}
                          onClick={(e) => { e.stopPropagation(); const x = elementeVon(nachId(id)!); if (x?.ids.length) elementOeffnen(x.ids[0]!, x.g, x.ids); else hinweis('Das Element steht nicht mehr in der Liste.'); }} onDblClick={(e) => e.stopPropagation()}>{g() === 'fenster' ? 'F' : 'T'}</button>}</Show><Show when={!z().titel && nachId(id)?.werte.schwerpunkt === true}><span class="lvt-marke" title="Schwerpunktposition">S</span></Show></span> : <>{(() => { const q = !z().titel ? nachId(id) : undefined, k = q && s.knopf?.(q); return k ? <button type="button" class="lvt-zellknopf" title={k.titel} aria-label={k.titel}
                        onClick={(e) => { e.stopPropagation(); k.tun(); }} onDblClick={(e) => e.stopPropagation()}>{k.text}</button> : null; })()}{abweichungVon(z(), s)}{wert(z(), s)}<Show when={s.auswahl && wahl.markiert() === z().id && spalte() === s.id && bearbeitbar(z(), s.id) && (!p.struktur || schreiben())}>
                        <button type="button" class="zelle-wahl" aria-label={`${s.titel} wählen`} title={`${s.titel} wählen (auch F2 oder Enter)`} onClick={(e) => { e.stopPropagation(); bearbeiten(id, s.id); }} onDblClick={(e) => e.stopPropagation()}>▾</button></Show></>}>
                      <Show when={edit()?.liste && s.auswahl} fallback={eingabeFeld(s.titel, id, s.rechenweg)}>{(feld) => { const f = modell('lv_position').felder.find((x) => x.name === feld())!; return (
                        <FeldEingabe feld={f} wert={nachId(id)?.werte[f.name] ?? null} ohneBeschriftung objekt="lv_position" zusammenhang={nachId(id)?.werte} gleichAuf={() => { setEdit(null); flaeche.focus(); }}
                          onWert={(w) => { aendern(id, { [f.name]: w }, f.titel); setEdit(null); }} />); }}</Show>
                    </Show>
                  </div>)}</For>
                <Show when={p.struktur}><div class="lvt-zelle lvt-aktionen" role="gridcell" style={{ width: `${aktBreite()}px` }} onClick={(e) => e.stopPropagation()}>{Aktionen(z())}</div></Show>
              </div>
              <Show when={!z().titel && lang().has(z().id)}>
                <div class="lvt-lang" style={{ 'padding-left': `calc(${(z().ebene + 2) * 16 + 40} * var(--px))` }}>
                  <textarea rows={5} value={String(nachId(z().id)?.werte.langtext ?? '')} readOnly={!p.struktur || !schreiben()} placeholder="Langtext – Leistungsbeschreibung, Material, Fabrikat, Ausführung, Abrechnung"
                    aria-label={`Langtext ${z().oz}`} onChange={(e) => aendern(z().id, { langtext: e.currentTarget.value }, 'Langtext')}
                    onContextMenu={(e) => { if (p.struktur && schreiben()) langtextMenue(e, e.currentTarget, (t) => aendern(z().id, { langtext: t }, 'Bietertextergänzung')); }} />
                </div>
              </Show>
            </>); }}</For>
            <For each={nachher()}>{LvOrdner}</For>
            <LvMarkiertLeiste ids={lvs().map((x) => x.id)} />
            <LvArchiv m={p.m} ausser={lv()?.id} />
          </div>
          <Show when={p.fuss?.length}><div class="lvt-fuss">
            {/* fest unter der Liste, immer ganz sichtbar – ohne eigenes Scrollen und ohne Trenner (Entscheidung 11.12.2026: es scrollt nur die Liste) */}
            <div class="lvt-fuss-zeilen">
            <For each={p.fuss ?? []}>{(f) => {
              // die Beschriftung reicht über die Spalten bis zur ersten mit einem Wert (18.12.2026: in der ersten Spalte allein brach sie um)
              const werte = createMemo(() => spalten().map((s, i) => (i === 0 ? '' : f.wert(s, positionen()))));
              const bis = createMemo(() => { const w = werte(), j = w.findIndex((x, i) => i > 0 && x !== '' && x !== null && x !== undefined); return j < 0 ? 1 : j; });
              return <div class={`lvt-zeile ${f.klasse ?? ''}`} role="row">
                <div class="lvt-zelle" classList={{ rechts: true }} style={{ width: `${spalten().slice(0, bis()).reduce((n, s) => n + s.breite, 0)}px` }} data-spalte={spalten()[0]?.id}>{f.titel}</div>
                <For each={spalten().slice(bis())}>{(s, i) => <div class="lvt-zelle" classList={{ rechts: true }} style={{ width: `${s.breite}px` }} data-spalte={s.id}>{werte()[i() + bis()]}</div>}</For>
                <Show when={p.struktur}><div class="lvt-zelle lvt-aktionen" style={{ width: `${aktBreite()}px` }} /></Show>
              </div>;
            }}</For>
          </div></div></Show>
        </div>
      </Show>
    </div>
  );
}

/** Nummerieren wie bisher (OZ-Maske nach GAEB), kompakt: Titelstufen, Stellen je Titel, Stellen der Position, Schrittweite in einer
 *  Reihe (eigene Auswahl, keine Systemlisten), darunter das Beispiel; passt das Schema nicht zum LV, steht der Grund rot da. */
function NummerierenFenster(p: { maske: OzMaske; beispiel: LvZeile[]; onZu: () => void; onFertig: (m: OzMaske) => void }) {
  const tiefe = Math.max(1, ...p.beispiel.filter((z) => z.titel).map((z) => z.ebene + 1));
  const [stufen, setStufen] = createSignal(String(Math.max(tiefe, Math.min(4, p.maske.titel.length)))), [jeTitel, setJeTitel] = createSignal(String(p.maske.titel[0] ?? 2));
  const [pos, setPos] = createSignal(String(p.maske.position)), [schritt, setSchritt] = createSignal(String(p.maske.schritt));
  const m = (): OzMaske => ({ titel: Array(Number(stufen())).fill(Number(jeTitel())), position: Number(pos()), schritt: Number(schritt()) });
  const warnung = () => maskePruefen(p.beispiel, m());
  const wahl = (titel: string, werte: number[], w: () => string, setzen: (x: string) => void) =>
    <label class="nummerieren-feld"><span>{titel}</span><Auswahlliste titel={titel} optionen={werte.map((x) => ({ wert: String(x), titel: String(x) }))} wert={w()} onWert={setzen} /></label>;
  const bsp = () => maskeBeispiel(m());
  return (
    <Dialog titel="Nummerieren" onAbbrechen={p.onZu} knoepfe={<><button class="knopf" onClick={p.onZu}>Abbrechen</button><button class="knopf haupt" disabled={warnung().length > 0} onClick={() => p.onFertig(m())}>Nummerieren</button></>}>
      <div class="nummerieren">
        <p class="still-text">Ordnungszahlen nach einem Schema wie in GAEB (OZ-Maske). Das Schema wird beim LV gemerkt.</p>
        <div class="nummerieren-wahl">
          <fieldset><legend>Titel</legend>{wahl('Stufen', [1, 2, 3, 4], stufen, setStufen)}{wahl('Stellen', [1, 2, 3], jeTitel, setJeTitel)}</fieldset>
          <fieldset><legend>Positionen</legend>{wahl('Stellen', [3, 4, 5], pos, setPos)}{wahl('Schrittweite', [1, 5, 10], schritt, setSchritt)}</fieldset>
        </div>
        <div class="nummerieren-beispiel">
          <span class="still-text">Beispiel</span>
          <div class="oz"><For each={bsp().titel}>{(t) => <><span class="oz-titel">{t}</span>.</>}</For><span class="oz-pos">{bsp().positionen[0]}</span></div>
          <span class="still-text">Positionen {bsp().positionen.join(', ')} …{tiefe > 1 ? ` · im LV gibt es ${tiefe} Titelstufen` : ''}</span>
        </div>
        <Show when={warnung().length}><p class="fehler-text">⚠ {warnung().join(' ')}</p></Show>
      </div>
    </Dialog>
  );
}

/** Noch kein LV im Projekt (Baustein „Leere Seite“): im LV selbst mit „Leistungsverzeichnis anlegen …“, in Versand, Angeboten, Aufmaß …
 *  der Hinweis, wo es entsteht. */
export function LvFehlt(p: { struktur?: boolean; anlegen?: () => void }): JSX.Element {
  return (
    <LeereSeite mitte titel={`Ein Leistungsverzeichnis gibt es für ${verweisname('projekt', projektId() ?? '') || 'dieses Projekt'} noch nicht`}>
      <p class="still-text">{p.struktur ? 'Neu anlegen – leer, aus dem Gebäudemodell, aus der Kostenermittlung, aus einer Datei oder als Kopie eines anderen LV.' : 'Zuerst unter „Leistungsverzeichnis“ ein LV anlegen – danach geht es hier weiter.'}</p>
      <Show when={p.struktur && p.anlegen && projektId() && darf('lv', 'schreiben')}><div><button type="button" class="knopf haupt" onClick={() => p.anlegen!()}>Leistungsverzeichnis anlegen …</button></div></Show>
    </LeereSeite>
  );
}
