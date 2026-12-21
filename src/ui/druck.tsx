// Druckwerk in der Oberfläche: die Vorschau ist die Seite selbst (kern/druck.ts – dieselben Bausteine macht der
// Server zum PDF). Wer die Druckeinstellungen des Büros ändern darf, klickt in der Vorschau an, was er ändern will.
// Die Vorschau entsteht auf dem Gerät aus den Daten, die schon da sind – sofort und auch ohne Netz.
import { imPapierkorbAbgelegt } from '../kern/ablageordner';
import { vomServer } from './unterbau/vomserver';
import { ablegenFragen } from './ablagefrage';
import { skizzeEinladen } from './skizzeeinladen';
import { uebertragSetzen } from '../kern/uebertrag';
import { seitenSetzen } from './seiten';
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount, type JSX } from 'solid-js';
import { ANLAGEN, DRUCKQUELLEN } from '../module/druckquellen';
import { ANLAGEN_HOECHSTENS, layoutFuer, LV_WAHL, teileVon, alsAnlage, anlageBezug, BRIEFBOGEN_WAHL, CSS, bloeckeUeber, FORMATE, briefbogenArt, briefbogenUnterlegt, LAYOUT, SCHRIFT, layoutAus, papier, uebertragMasse, papierNachInhalt, alleBloecke, dateiname, druckInhalt, ohneTeile, passt, vorlageVon, fusszeile, listenfolge, platzhalter, schriftgroesse, spaltenFeld, verweisSpalten, verzeichnisSpalten, type Ausdruck, type Druckdaten, type Einstellungen } from '../kern/druck';
import { gilt, type Feld, type ObjektModell, type Wert } from '../kern/modell';
import type { Zeile } from '../kern/befehl';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { bueroDateiAdresse } from './buerodatei';
import { Auswahlliste } from './baukasten/auswahlliste';
import { ausfuehren, lebende, lebendeMit, objektname, sicht, verweisname } from './unterbau/abgleich';
import { telefon } from './unterbau/geraet';
import { darf, druckeBlob, holeDatei, ladeDatei, modell, neueKennung, ruf, zustand } from './unterbau/api';
import { DruckNachFormat, formateVon } from './druckformat';
import { teilPdf } from '../kern/papierformat';
import type { Formatgruppe } from '../kern/papierformat';
import { Dialog } from './baukasten/dialog';
import { Unterschreiben, alsAnfrage, type Signatur } from './baukasten/signieren';
import { karteOeffnen, positionsfenster } from './unterbau/kartendialog';
import { Detailkarte } from './baukasten/detailkarte';
import { FeldEingabe } from './baukasten/feld';
import { SpaltenListe } from './baukasten/spaltenfeld';
import type { Spaltenwahl } from './baukasten/spalten';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { mailSchreiben } from './versand';
import { angeheftet, druckZiel } from '../kern/skizze';
import { LAYOUT_CSS, Layouteditor, layoutWahl } from './layouteditor';
import { Zeichen } from './baukasten/zeichen';
import { zahlAus } from '../module/ava/lvlesen';
import { Portal } from 'solid-js/web';
import { portalZiel } from './unterbau/ausserhalb';
import { fokus } from './baukasten/fokus';
import { kartenBedienung, kartenImBrowser, kartenQuellen, massstabSchritt } from './kartendruck';
import type { KartenAuftrag } from '../kern/kartendruck';
import { Skizzenwerkzeug, WERKZEUG_AB_WERK, auswahl, gemeinsam, nachStrich, Skizzenebene, strichSpeichern, stricheAendern, striche, zeigerAlsStriche, type Dabei, type Zeiger } from './baukasten/skizze';
import { Knopfreihe } from './baukasten/knopfreihe';

/** Was ein Verzeichnis drucken kann: z. B. die Auswahl, die gefilterte Liste, alle – je mit Einträgen in ihrer Reihenfolge. */
/** Das Büro-Logo in der Vorschau – die Adresse ändert sich mit seinem Stand (dann lädt der Browser es neu). */
export const logoAdresse = (): string => bueroDateiAdresse('logo');
export interface Umfang { titel: string; ids: string[]; filter: string }
type Druckauftrag = { ausdruck: string; objekt: string; umfaenge?: Umfang[]; mehrere?: string[]; unterschreiben?: string[]; layout?: string; modus?: 'ansehen' | 'skizzieren' | 'layout'; karte?: KartenAuftrag;
  /** von Anfang an weggelassen (z. B. „angebot:<Kennung>“: vor dem Druck abgewählte Bieter:innen im Preisspiegel) */ ohne?: string[];
  /** was für „Nur Auswahl drucken“ wegfällt (Teil-LV: alles außer dem im Baum Markierten) – ab Werk wird alles gedruckt (17.12.2026) */ auswahl?: string[] };
const [offen, setOffen] = createSignal<Druckauftrag | null>(null);
/** Einen Eintrag drucken – oder mehrere (mehrere: alle Kennungen) nacheinander in einem PDF; die Vorschau zeigt den ersten. */
export const druckOeffnen = (ausdruck: string, objekt: string, mehrere?: string[], modus?: Druckauftrag['modus'], ohne?: string[], auswahl?: string[]) =>
  setOffen({ ausdruck, objekt, mehrere: mehrere && mehrere.length > 1 ? mehrere : undefined, modus, ...(ohne?.length ? { ohne } : {}), ...(auswahl?.length ? { auswahl } : {}) });
/** Digital unterschreiben (wie bisher): die Vorschau öffnet im Skizzieren und fragt der Reihe nach die Unterschriften ab – '' heißt ich,
 *  sonst der Name einer anderen Person am Gerät (z. B. die Bieter:in). */
export const unterschreibenOeffnen = (ausdruck: string, objekt: string, reihe: string[]) => setOffen({ ausdruck, objekt, unterschreiben: reihe });
/** Drucken mit der Möglichkeit zu unterschreiben (ein Knopf statt „PDF“ und „Digital“, 12.12.2026): öffnet zum Ansehen, im Skizzieren steht die Reihe bereit. */
export const druckenMitUnterschrift = (ausdruck: string, objekt: string, reihe: string[]) => setOffen({ ausdruck, objekt, unterschreiben: reihe, modus: 'ansehen' });
/** Andere Fassung desselben Eintrags (z. B. blanko statt ausgefüllt): dieselbe Vorschau mit dem anderen Ausdruck. */
const fassungWechseln = (ausdruck: string) => setOffen((o) => (o ? { ...o, ausdruck, ohne: undefined } : o));
/** Layout bearbeiten (aus Verwaltung → Vorlagen): die Druckvorschau eines Eintrags mit diesem Layout, gleich in der Art „Layout“. */
export const layoutOeffnen = (ausdruck: string, objekt: string, layout: string) => setOffen({ ausdruck, objekt, layout });
/** Neues Layout zu einem Ausdruck (aus Verwaltung → Vorlagen): die Vorschau eines Eintrags in der Art „Layout“, dort „Neu“. */
export const layoutNeuOeffnen = (ausdruck: string, objekt: string) => setOffen({ ausdruck, objekt, modus: 'layout' });
/** Grundstückskarte drucken (Wunsch 04.12.2026): die gewohnte Druckseite mit dem Ausschnitt von jetzt – mit Projekt oder frei (App „Karte“) */
export const karteDrucken = (karte: KartenAuftrag, projekt?: string) => setOffen({ ausdruck: 'karte.grundstueck', objekt: projekt ?? '', karte });
/** Verzeichnis drucken: gewählt ist der erste Umfang; im Fenster lässt sich ein anderer wählen. filter steht im Ausdruck. */
export const verzeichnisDrucken = (ausdruck: string, umfaenge: Umfang[]) => setOffen({ ausdruck, objekt: '', umfaenge });

/** Die Einträge „druckeinstellung“ eines Ausdrucks, je Stelle einer (bei doppelten gilt überall die kleinste Kennung). */
function eintraege(ausdruck: string) {
  const je: Record<string, { id: string; wert: string }> = {};
  for (const z of Object.values(sicht.druckeinstellung ?? {}).filter((x) => !x.geloescht && x.werte.ausdruck === ausdruck).sort((a, b) => b.id.localeCompare(a.id))) {
    je[String(z.werte.stelle)] = { id: z.id, wert: String(z.werte.wert ?? '') };
  }
  return je;
}

/** Was sich an einer angeklickten Stelle einstellen lässt – beschrieben als Felder, gezeigt mit dem Baustein „Feld“. */
/** ansichten: Kennung des LV-Blocks – dazu die Auswahlliste „Ansichten & Fotos“ (AnsichtenWahl) */
function stellschrauben(a: Ausdruck, m: ObjektModell, stelle: string): { titel: string; felder: (Feld & { stelle: string; vorgabe?: string })[]; ansichten?: string } {
  const zeigen = (s: string): Feld & { stelle: string } => ({ name: 'zeigen', titel: 'Im Ausdruck zeigen', art: 'ja_nein', stelle: `${s}.aus` });
  const [blockId, rest] = stelle.split('.') as [string, string | undefined];
  if (blockId === 'seite') return { titel: 'Seite', felder: [
    ...(a.vorlagen?.length || layoutsVon(a.id).length ? [{ name: 'vorlage', titel: 'Layout', art: 'auswahl' as const, alsListe: true, stelle: 'seite.vorlage', vorgabe: '',
      optionen: [{ wert: '', titel: a.vorlageTitel ?? 'Standard' }, ...(a.vorlagen ?? []).map((v) => ({ wert: v.id, titel: v.titel })),
        ...layoutsVon(a.id).map((l) => ({ wert: LAYOUT + l.id, titel: `${String(l.werte.name ?? '')} (Layout des Büros)` }))] }] : []),
    { name: 'format', titel: 'Papier', art: 'auswahl', optionen: FORMATE.map((f) => ({ wert: f.wert, titel: f.titel })), stelle: 'seite.format', vorgabe: a.format ?? 'hoch' },
    { name: 'schrift', titel: 'Schriftgröße', art: 'auswahl', optionen: Object.entries(SCHRIFT).map(([wert, s]) => ({ wert, titel: s.titel })), stelle: 'seite.schrift', vorgabe: 'normal' },
    // Briefbogen des Büros (Verwaltung → Büro) unter dem Ausdruck – die Vorschau zeigt ihn wie das PDF
    { name: 'briefbogen', titel: bueroDateiAdresse('briefbogen') ? 'Briefbogen des Büros' : 'Briefbogen des Büros – noch keiner hinterlegt (Verwaltung → Büro)', art: 'auswahl', optionen: BRIEFBOGEN_WAHL,
      stelle: 'seite.briefbogen', vorgabe: a.briefbogen ?? 'ohne' }] };
  const b = alleBloecke(a).find((x) => x.id === blockId)!;
  if (b.art === 'karte') return { titel: 'Karte', felder: [
    { name: 'angaben', titel: 'Angaben zum Grundstück rechts', art: 'ja_nein', stelle: `${b.id}.angaben.aus` },
    { name: 'legende', titel: 'Legende', art: 'auswahl', optionen: [{ wert: 'rechts', titel: 'rechts' }, { wert: 'unten', titel: 'unten' }, { wert: 'aus', titel: 'ohne' }], stelle: `${b.id}.legende`, vorgabe: 'rechts' }] };
  if (b.art === 'formularkopf') return { titel: 'Überschrift', felder: [{ name: 'text', titel: 'Überschrift', art: 'text', stelle: `${b.id}.text`, vorgabe: b.text }, zeigen(b.id)] };
  if (b.art === 'kasten') return { titel: b.titel, felder: [
    { name: 'titel', titel: 'Überschrift des Kastens', art: 'text', stelle: `${b.id}.titel`, vorgabe: b.titel }, zeigen(b.id),
    ...(b.immer ? [] : [{ name: 'leer', titel: 'Auch zeigen, wenn nichts eingetragen ist', art: 'ja_nein' as const, stelle: `${b.id}.leer` }])] };
  if (b.art === 'haken' && b.titel) return { titel: b.titel, felder: [{ name: 'titel', titel: 'Beschriftung', art: 'text', stelle: `${b.id}.titel`, vorgabe: b.titel }, zeigen(b.id)] };
  if (b.art === 'titel') return { titel: 'Überschrift', felder: [
    { name: 'text', titel: 'Überschrift', art: 'text', stelle: `${b.id}.text`, vorgabe: b.text },
    { name: 'unter', titel: 'Zeile darunter', art: 'text', stelle: `${b.id}.unter`, vorgabe: b.unter ?? '' }, zeigen(b.id)] };
  if (b.art === 'felder' && rest) { const f = m.felder.find((x) => x.name === rest)!; return { titel: f.titel, felder: [
    { name: 'titel', titel: 'Beschriftung', art: 'text', stelle: `${stelle}.titel`, vorgabe: f.titel }, zeigen(stelle)] }; }
  if (b.art === 'kapitel') return { titel: 'Kapitel', felder: [{ name: 'text', titel: 'Überschrift', art: 'text', stelle: `${b.id}.text`, vorgabe: b.text }, zeigen(b.id)] };
  if (b.art === 'schreiblinien') return { titel: b.titel, felder: [{ name: 'titel', titel: 'Überschrift', art: 'text', stelle: `${b.id}.titel`, vorgabe: b.titel }, zeigen(b.id)] };
  if (b.art === 'umbruch') return { titel: 'Neue Seite', felder: [zeigen(b.id)] };
  if (b.art === 'summenkasten') return { titel: b.titel, felder: [zeigen(b.id)] };
  if (b.art === 'absatz') return { titel: 'Text', felder: [{ name: 'text', titel: 'Text (Felder in geschweiften Klammern, z. B. {gegenstand})', art: 'langtext', stelle: `${b.id}.text`, vorgabe: b.text }, zeigen(b.id)] };
  if (b.art === 'text') { const f = m.felder.find((x) => x.name === b.feld)!; return { titel: b.titel ?? f.titel, felder: [
    { name: 'titel', titel: 'Überschrift des Abschnitts', art: 'text', stelle: `${b.id}.titel`, vorgabe: b.titel ?? f.titel }, zeigen(b.id),
    { name: 'leer', titel: 'Auch zeigen, wenn nichts eingetragen ist', art: 'ja_nein', stelle: `${b.id}.leer` }] }; }
  if ((b.art === 'liste' || b.art === 'verzeichnis') && rest) { const f = spaltenFeld(b.art === 'liste' ? modell(b.objekt) : m, rest, modell)!, t = (b.art === 'liste' ? b.spaltenTitel?.[f.name] : undefined) ?? f.titel;
    return { titel: `${b.titel ? `${b.titel} – ` : ''}Spalte ${t}`, felder: [
    { name: 'titel', titel: 'Beschriftung der Spalte', art: 'text', stelle: `${stelle}.titel`, vorgabe: t }, zeigen(stelle)] }; }
  if (b.art === 'bilder') return { titel: b.titel, felder: [
    { name: 'titel', titel: 'Überschrift des Abschnitts', art: 'text', stelle: `${b.id}.titel`, vorgabe: b.titel },
    { name: 'spalten', titel: 'Bilder je Zeile', art: 'auswahl', optionen: [{ wert: '3', titel: 'drei nebeneinander' }, { wert: '2', titel: 'zwei nebeneinander' }, { wert: '1', titel: 'eins, groß' }], stelle: `${b.id}.spalten`, vorgabe: String(b.spalten ?? 2) }, zeigen(b.id)] };
  if (b.art === 'lv') return { titel: b.titel, felder: [
    { name: 'titel', titel: 'Überschrift des Abschnitts', art: 'text', stelle: `${b.id}.titel`, vorgabe: b.titel }, zeigen(b.id),
    { name: 'preise', titel: 'Mit den geschätzten Preisen (sonst leer zum Ausfüllen)', kurz: 'mit Schätzpreisen', art: 'ja_nein', stelle: `${b.id}.preise` },
    { name: 'kurz', titel: 'Nur Kurztexte (ohne Langtexte)', kurz: 'nur Kurztexte', art: 'ja_nein', stelle: `${b.id}.kurz` },
    { name: 'titelseite', titel: 'Jeder Titel auf neuer Seite (oberste Gliederungsebene)', kurz: 'Titel auf neuer Seite', art: 'ja_nein', stelle: `${b.id}.titelseite` }], ansichten: b.id };
  if (b.art === 'berechnet') { const q = DRUCKQUELLEN[b.quelle]?.papier; return { titel: b.titel, felder: [
    { name: 'titel', titel: 'Überschrift des Abschnitts', art: 'text', stelle: `${b.id}.titel`, vorgabe: b.titel }, zeigen(b.id),
    ...(DRUCKQUELLEN[b.quelle]?.schalter ?? []).filter((s) => !s.oben).map((s) => ({ name: s.name, titel: s.titel, art: 'ja_nein' as const, stelle: `${b.id}.${s.name}` })),
    ...(q ? [{ name: 'papier', titel: q.titel, art: 'ja_nein' as const, stelle: `${b.id}.papier.aus` }] : [])] }; }
  if (b.art === 'liste' || b.art === 'verzeichnis') return { titel: b.titel, felder: [
    { name: 'titel', titel: 'Überschrift des Abschnitts', art: 'text', stelle: `${b.id}.titel`, vorgabe: b.titel }, zeigen(b.id),
    { name: 'leer', titel: 'Auch zeigen, wenn nichts eingetragen ist', art: 'ja_nein', stelle: `${b.id}.leer` }] };
  // Angaben ohne Überschrift heißen nach ihren ersten Feldern bzw. Zellen – sonst hießen mehrere gleich (z. B. in der Reihenfolge des Layouts)
  const erste = (t: string[]) => t.slice(0, 2).join(', ') + (t.length > 2 ? ' …' : '');
  const angaben = b.art === 'felder' ? erste(b.felder.map((n) => m.felder.find((f) => f.name === n)?.titel ?? n)) : b.art === 'raster' ? erste(b.zeilen.flatMap((z) => z.zellen.map((c) => c.titel)))
    : b.art === 'angaben' ? erste(b.zeilen.flatMap((z) => ('paar' in z ? z.paar.map((p) => p.titel) : [z.titel]))) : '';
  return { titel: b.art === 'briefkopf' ? 'Briefkopf' : b.art === 'haken' ? 'Kontrollen' : angaben || 'Angaben', felder: [zeigen(b.id)] };
}

/** Layouts des Büros zu einem Ausdruck. */
export const layoutsVon = (ausdruck: string) => [...lebendeMit('drucklayout', 'ausdruck', ausdruck)].sort((x, y) => String(x.werte.name).localeCompare(String(y.werte.name), 'de'));
/** Das gewählte Layout und die eigenen Variablen des Büros für die Druckdaten. */
export function layoutDaten(e: Einstellungen): Pick<Druckdaten, 'layout' | 'variablen'> {
  const w = e['seite.vorlage'] ?? '', z = w.startsWith(LAYOUT) ? sicht.drucklayout?.[w.slice(LAYOUT.length)] : undefined;
  return { layout: z && !z.geloescht ? layoutAus(z.id, z.werte) : undefined,
    variablen: Object.fromEntries(lebende('druckvariable').map((v) => [String(v.werte.name ?? '').trim(), String(v.werte.text ?? '')])) };
}

/** Druckdaten eines einzelnen Objekts (Vorschau, Dateiname) – aus dem, was das Gerät schon hat. */
function objektDaten(a: Ausdruck, m: ObjektModell, objekt: string): Druckdaten | null {
  const z = sicht[a.objekt]?.[objekt];
  if (!z || z.geloescht) return null;
  const pid = m.projektFeld === 'id' ? z.id : m.projektFeld ? String(z.werte[m.projektFeld] ?? '') : '';
  return { werte: { ...z.werte }, buero: { ...(sicht.buero?.[BUERO_ID]?.werte ?? {}) }, logo: logoAdresse(), projekt: pid ? verweisname('projekt', pid) : '', projektwerte: pid ? { ...(sicht.projekt?.[pid]?.werte ?? {}) } : undefined, verweis: verweisname, zielwerte: (o, id) => sicht[o]?.[id]?.werte, modell,
    kinder: (blockId) => {
      const lv = blockId.endsWith('.bilder') ? alleBloecke(a).find((x) => `${x.id}.bilder` === blockId) : undefined;
      if (lv?.art === 'lv' && lv.bilder) { const q = lv.bilder; const ids = new Set(Object.values(sicht[lv.objekt] ?? {}).filter((k) => !k.geloescht && k.werte[lv.ueber] === objekt).map((k) => k.id));
        return lebende(q.objekt).filter((k) => ids.has(String(k.werte[q.bezug] ?? '')) && !imPapierkorbAbgelegt(k.werte)).map((k) => ({ id: k.id, werte: { ...k.werte } })); }
      const b = alleBloecke(a).find((x) => x.id === blockId); if (b?.art !== 'liste' && b?.art !== 'bilder' && b?.art !== 'lv' && b?.art !== 'kasten') return [];
      const ueber = new Set(bloeckeUeber(b, objekt, z.werte));
      return Object.values(sicht[b.objekt] ?? {}).filter((k) => !k.geloescht && ueber.has(String(k.werte[b.ueber] ?? '')) && (b.art !== 'lv' || !b.ohne || k.werte[b.ohne] == null || k.werte[b.ohne] === '') && passt(b, k.werte)).sort(listenfolge).map((k) => ({ id: k.id, werte: { ...k.werte } })); },
    bild: (id, objekt = 'foto') => (objekt === 'bild' ? `/api/bild/${id}` : `/api/${objekt}/vorschau/${id}`),
    berechnet: (blockId, wahl) => { const b = alleBloecke(a).find((x) => x.id === blockId); const q = b?.art === 'berechnet' ? DRUCKQUELLEN[b.quelle] : undefined;
      return q ? q.tabellen((o, f, w) => lebende(o).filter((k) => (f === 'id' ? k.id : String(k.werte[f] ?? '')) === w), { id: z.id, werte: { ...z.werte } }, wahl) : []; },
    // Anlage: das jüngste PDF mit dem Bezug der Anlagequelle (bzw. alle) – angehängt wird im PDF vom Server, dieselbe Auswahl
    anlage: (blockId) => { const b = alleBloecke(a).find((x) => x.id === blockId); const q = b?.art === 'anlage' ? ANLAGEN[b.quelle] : undefined;
      const bezug = q ? anlageBezug(q, { id: z.id, werte: z.werte }) : '';
      if (!q || !bezug) return undefined;
      const D = lebende('dokument').filter((d) => d.werte.bezug_objekt === q.bezug && d.werte.bezug === bezug && alsAnlage(q, d.werte.name))
        .sort((x, y) => String(x.werte.eingang ?? '').localeCompare(String(y.werte.eingang ?? '')));
      return (q.alle ? D.slice(0, ANLAGEN_HOECHSTENS) : D.slice(-1)).map((d) => String(d.werte.name ?? '')).join(', ') || undefined; } };
}

/** Ausdruck per Mail (wie bisher „Senden“ und aus der Druckvorschau): an Beteiligte des Projekts, das PDF entsteht beim Versand aus dem dann aktuellen Stand. */
/** sign-me ist eingeschaltet (Verwaltung → Büro, wie bisher in den Büro-Einstellungen) – für Ausdrucke mit „signieren“ und den Bauantrag. */
export const signMeAn = () => sicht.buero?.[BUERO_ID]?.werte.signme === true;

export function perMailSenden(ausdruckId: string, objekt: string, ohne: string[] = [], karte?: KartenAuftrag, signiert?: Zeile) {
  const a = zustand()!.module.flatMap((x) => x.ausdrucke ?? []).find((x) => x.id === ausdruckId);
  if (!a) return;
  const m = modell(a.objekt), d = objektDaten(a, m, objekt), datei = karte ? `${karte.titel}.pdf` : d ? dateiname(a, m, d) : `${a.titel}.pdf`;
  const pid = m.projektFeld === 'id' ? objekt : m.projektFeld ? String(sicht[a.objekt]?.[objekt]?.werte[m.projektFeld] ?? '') : '';
  const ids = [...new Set(lebendeMit('projekt_kontakt', 'projekt', pid).map((z) => String(z.werte.kontakt ?? '')).filter(Boolean))];
  mailSchreiben({ titel: `${a.titel} per Mail senden`, projekt: pid || undefined, ids, vorab: [], betreff: datei.replace(/\.pdf$/, ''),
    // wie bisher: die Mail sagt, dass das Schreiben qualifiziert elektronisch unterschrieben ist
    ...(signiert ? { text: `{anrede}\n\nanbei erhalten Sie unser Schreiben – qualifiziert elektronisch unterschrieben (sign-me).\n\nMit freundlichen Grüßen\n${String(sicht.buero?.[BUERO_ID]?.werte.name ?? '')}` } : {}),
    // elektronisch unterschrieben (sign-me): genau das zurückgegebene PDF – nicht neu erzeugt, sonst wäre die Unterschrift weg
    anhaenge: [signiert ? { titel: String(signiert.werte.name ?? datei), anhang: { art: 'dokument', id: signiert.id } }
      : { titel: datei, anhang: { art: 'druck', ausdruck: a.id, id: objekt, ...(ohne.length ? { ohne } : {}), ...(karte ? { karte: JSON.stringify(karte) } : {}) } },
      // Stellschraube mailMit: weitere Ausdrucke desselben Eintrags, wenn ihre Bedingung gilt (z. B. Widerrufsbelehrung zum Vertrag)
      ...(signiert || karte ? [] : (a.mailMit ?? []).filter((x) => gilt({ name: '', titel: '', art: 'text', wenn: x.wenn }, sicht[a.objekt]?.[objekt]?.werte ?? {}, m)).flatMap((x) => {
        const b = zustand()!.module.flatMap((y) => y.ausdrucke ?? []).find((y) => y.id === x.ausdruck), bd = b ? objektDaten(b, modell(b.objekt), objekt) : undefined;
        return b ? [{ titel: bd ? dateiname(b, modell(b.objekt), bd) : `${b.titel}.pdf`, anhang: { art: 'druck' as const, ausdruck: b.id, id: objekt } }] : []; }))],
    quelle: () => `${a.objekt}|${objekt}` });   // die Mail gehört zum Ausgedruckten (z. B. die Rüge ist damit verschickt, Verlauf)
}

/** eingebettet: nur das Blatt (z. B. als Reiter „PDF“ in einer Karte, wie bisher die Vorschau rechts) – ohne Fenster, Leiste und Einstellungen;
 *  es zeichnet sich bei jeder Änderung neu, ein Klick auf einen Wert öffnet ihn wie in der Druckvorschau. */
function Druckfenster(p: { ausdruck: Ausdruck; objekt: string; umfaenge?: Umfang[]; mehrere?: string[]; unterschreiben?: string[]; layout?: string; modus?: 'ansehen' | 'skizzieren' | 'layout'; eingebettet?: boolean; karte?: KartenAuftrag; ohne?: string[]; auswahl?: string[] }) {
  const a = p.ausdruck;
  const [umfangNr, setUmfangNr] = createSignal(0);
  const umfang = () => p.umfaenge?.[umfangNr()];
  const m = modell(a.objekt);
  const einstellen = () => darf('druckeinstellung', 'schreiben');
  const [stelle, setStelle] = createSignal('seite');
  const einzeln = !a.verzeichnis && !p.mehrere;
  // Ansehen (wer darf, stellt dabei Überschriften, Kopf und Fuß ein), Skizzieren und (für die Büroleitung) Layout. Werte werden im
  // Ausdruck nicht getippt (29.11.2026 entfernt) – wie bisher öffnet ein Klick auf einen Wert das Fenster, wo er herkommt (01.12.2026).
  // Skizzieren nur, wo der Ausdruck es vorsieht (Stellschraube „skizzieren“) – sonst öffnet auch eine Einladung zum Skizzieren beim Ansehen
  const skizzierbar = !!p.ausdruck.skizzieren;
  const [modus, setModus] = createSignal<'ansehen' | 'skizzieren' | 'layout'>((p.modus === 'skizzieren' && !skizzierbar ? undefined : p.modus) ?? (p.layout && einzeln && einstellen() ? 'layout' : p.unterschreiben?.length && einzeln && skizzierbar ? 'skizzieren' : 'ansehen'));
  const [werkzeug, setWerkzeug] = createSignal(WERKZEUG_AB_WERK);
  const ziel = druckZiel(a.id, p.objekt);
  const skizze = createMemo(() => (einzeln ? angeheftet(striche(ziel)) : []));
  // gemeinsam (E5): beim Skizzieren die Zeiger der anderen auf diesem Ausdruck
  const [mit, setMit] = createSignal<{ zeiger: () => Zeiger[]; dabei: () => Dabei[]; zeigen: (anker: string, x: number, y: number, entwurf?: Zeiger['entwurf']) => void } | null>(null);
  createEffect(() => { if (modus() !== 'skizzieren') { setMit(null); return; } setMit(gemeinsam(ziel)); onCleanup(() => setMit(null)); });
  const [frageSkizze, setFrageSkizze] = createSignal<((mit: boolean) => void) | null>(null);
  /** „mit Skizze?“ (E4) – nur, wenn auf dem Ausdruck skizziert wurde */
  const mitSkizzeFragen = (tun: (mit: boolean) => void) => (skizze().length ? setFrageSkizze(() => tun) : tun(false));
  const [laeuft, setLaeuft] = createSignal(false);
  // elektronisch unterschreiben (Ausdruck mit „signieren“, z. B. Rügen): die zurückgegebenen PDFs dieses Eintrags, das neueste zuerst
  const [signieren, setSignieren] = createSignal(false);
  const signiertZurueck = () => lebende('dokument').filter((d) => d.werte.bezug_objekt === a.objekt && d.werte.bezug === p.objekt && d.werte.art === `${a.titel} (elektronisch unterschrieben)`)
    .sort((x, y) => String(y.werte.eingang ?? '').localeCompare(String(x.werte.eingang ?? '')) || String(y.werte.name ?? '').localeCompare(String(x.werte.name ?? '')));
  const [nachFormat, setNachFormat] = createSignal<{ blob: Blob; gruppen: Formatgruppe[] } | null>(null);
  const [gedruckt, setGedruckt] = createSignal(new Set<string>());   // gedruckte Formate – bleiben, solange die Druckvorschau offen ist
  const test = () => zustand()!.umgebung === 'test';   // der Testserver legt nichts im Projektordner ab
  const da = createMemo(() => eintraege(a.id));
  const buero = createMemo((): Einstellungen => Object.fromEntries(Object.entries(da()).map(([k, v]) => [k, v.wert])));
  // aus Verwaltung → Vorlagen: die Vorschau zeigt das Layout, das bearbeitet wird – gewählt bleibt, was das Büro eingestellt hat
  // im Layouteditor gezeigt/bearbeitet (Layout ▾): ohne Wahl das, was das Büro eingestellt hat
  const [bearbeitet, setBearbeitet] = createSignal<string | null>(p.layout ?? null);
  const schliessen = () => setOffen(null);
  const ausVerwaltung = p.layout != null || p.modus === 'layout';
  const e = createMemo((): Einstellungen => (bearbeitet() && modus() === 'layout' ? { ...buero(), 'seite.vorlage': LAYOUT + bearbeitet() } : buero()));
  // „Was mitdrucken?“ (wie bisher „mit Fotos“): gilt nur für diesen Ausdruck, die Einstellungen des Büros bleiben
  // Wählbare Einträge (Druckquelle „waehlbar“, z. B. die Bieter:innen im Preisspiegel): ab Werk ohne die, die die Quelle weglässt
  const waehlbar = a.bloecke.map((b) => (b.art === 'berechnet' ? DRUCKQUELLEN[b.quelle]?.waehlbar : undefined)).find(Boolean);
  const waehlbare = createMemo(() => (waehlbar ? lebende(waehlbar.objekt).filter((x) => x.werte[waehlbar.feld] === p.objekt) : []));
  const [ohne, setOhne] = createSignal<string[]>(p.ohne ?? (waehlbar ? waehlbare().filter((x) => waehlbar.ohne?.(x.werte)).map((x) => `${waehlbar.objekt}:${x.id}`) : []));
  // Schalter der Quelle, die oben unter „Was mitdrucken?“ stehen (Wunsch 10.12.2026: Schätzpreis und Mittelwert dort, wo man sie findet)
  const obenSchalter = a.bloecke.flatMap((b) => (b.art === 'berechnet' ? (DRUCKQUELLEN[b.quelle]?.schalter ?? []).filter((x) => x.oben).map((x) => ({ name: x.name, titel: x.titel, art: 'ja_nein' as const, stelle: `${b.id}.${x.name}` })) : []));
  const umschalten = (t: string) => setOhne((o) => (o.includes(t) ? o.filter((x) => x !== t) : [...o, t]));
  // Auswahl wie in ORCA (12.12.2026): Teile zum Abwählen und je LV-Block Preise, Kurztexte, Titel je Seite und Ansichten – nur für diesen Ausdruck
  const teile = teileVon(a);
  const lvWahl = createMemo(() => a.bloecke.filter((b) => b.art === 'lv').flatMap((b) => stellschrauben(a, m, b.id).felder.filter((f) => (LV_WAHL as readonly string[]).includes(f.name))));
  // Teil-LV (Wunsch 17.12.2026): statt Gliederungspunkte einzeln anzuhaken ein Schalter „Alles drucken | Nur Auswahl drucken“ – ab Werk alles
  const [nurAuswahl, setNurAuswahl] = createSignal(false);
  const wegDamit = () => (nurAuswahl() && p.auswahl ? [...ohne(), ...p.auswahl] : ohne());
  /** „stelle=wert“ in der Auswahl dieses Ausdrucks – ersetzt eine frühere Wahl derselben Stelle */
  const waehlen = (stelle: string, wert: string) => setOhne((o) => [...o.filter((x) => !x.startsWith(`${stelle}=`)), `${stelle}=${wert}`]);
  const mitTeilen = createMemo((): Einstellungen => ({ ...e(), ...ohneTeile(a, wegDamit()) }));
  // Karte (Grundstückskarte): der Ausschnitt gilt nur für diesen Ausdruck – in der Vorschau verschieben (ziehen) und zoomen (Rad, ＋/−)
  const [karte, setKarte] = createSignal(p.karte);
  const kartenWerte = kartenQuellen(karte);
  const kartenDaten = (): Pick<Druckdaten, 'karte' | 'extra'> => { const k = karte(); if (!k) return {};
    return { extra: { kartentitel: k.titel, datum: new Date().toLocaleDateString('de-DE'), massstab: `1 : ${k.massstab.toLocaleString('de-DE')}` },
      karte: (_id, mm) => kartenImBrowser(k, mm, kartenWerte()) }; };
  const freieDaten = (): Druckdaten => ({ werte: {}, buero: { ...(sicht.buero?.[BUERO_ID]?.werte ?? {}) }, logo: logoAdresse(), projekt: '', verweis: verweisname, zielwerte: (o, id) => sicht[o]?.[id]?.werte, modell, bild: () => '', kinder: () => [] });
  const daten = createMemo((): Druckdaten | null => {
    if (a.verzeichnis) {   // viele Einträge: die übergebenen, in ihrer Reihenfolge
      const zeilen = (umfang()?.ids ?? []).map((id) => sicht[a.objekt]?.[id]).filter((z) => z && !z.geloescht).map((z) => ({ id: z!.id, werte: { ...z!.werte } }));
      return { ...layoutDaten(e()), werte: {}, buero: { ...(sicht.buero?.[BUERO_ID]?.werte ?? {}) }, logo: logoAdresse(), projekt: '', verweis: verweisname, zielwerte: (o, id) => sicht[o]?.[id]?.werte, modell, bild: () => '',
        kinder: (blockId) => (alleBloecke(a).find((x) => x.id === blockId)?.art === 'verzeichnis' ? zeilen : []),
        extra: { anzahl: `${zeilen.length} ${zeilen.length === 1 ? m.titel : m.titelMehrzahl}`, filter: umfang()?.filter ?? '', datum: new Date().toLocaleDateString('de-DE') } };
    }
    const d = a.frei && !p.objekt ? freieDaten() : objektDaten(a, m, p.objekt);
    const l = layoutDaten(e());
    return d ? { ...d, ...l, layout: layoutFuer(a, m, e(), l.layout), ...kartenDaten() } : null;
  });

  // Die Vorschau lebt in einem abgeschirmten Kasten: Die Schrift des Ausdrucks und die der Oberfläche stören sich nicht.
  let blatt!: HTMLDivElement;
  // Das Blatt passt sich der Breite an – nie ein waagerechter Rollbalken
  const [breite, setBreite] = createSignal(0);
  const blattMass = () => { const d = daten(); return papier(a, e(), d ? { ...d, papier: papierNachInhalt(a, mitTeilen(), d, DRUCKQUELLEN) } : undefined); };
  const vorlage = () => vorlageVon(a, e(), daten()?.layout);
  onMount(() => { const b = new ResizeObserver(() => setBreite(blatt.parentElement!.clientWidth)); b.observe(blatt.parentElement!); onCleanup(() => b.disconnect()); });
  // Briefbogen wie im PDF (server/druck.ts): Ränder aus dem Briefbogen, sein Bild unter der ersten (oder jeder) Seite, ohne eigenen Briefkopf
  const bogenArt = () => (bueroDateiAdresse('briefbogen') ? briefbogenArt(a, mitTeilen()) : undefined);
  const [bogenRaender] = vomServer(() => (bogenArt() ? bueroDateiAdresse('briefbogen') : false), () => ruf<{ raender: { oben: number; unten: number } | null }>('/api/buero/briefbogen/raender').then((r) => r.raender), null as { oben: number; unten: number } | null);
  const bogen = () => { const r = bogenArt() && bogenRaender(); return r ? { ...r, alle: bogenArt() === 'alle', bild: bueroDateiAdresse('briefbogen.png', 'briefbogen') } : null; };
  // „auf Briefpapier“ (16.12.2026): der Briefbogen wird nicht gedruckt – in der Vorschau nur ganz blass, schräg darüber der Hinweis,
  // Briefpapier einzulegen; „unterlegen“: so, wie er im PDF steht
  const bogenHintergrund = () => {
    const b = bogen()!, m = blattMass(), lage = `top / ${m.breite}mm ${m.hoehe}mm ${b.alle ? 'repeat-y' : 'no-repeat'}`;
    if (briefbogenUnterlegt(a, mitTeilen())) return `url("${b.bild}") ${lage}, `;
    const hinweis = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${m.breite} ${m.hoehe}'><text x='50%' y='50%' text-anchor='middle' font-family='Arial' font-size='14' fill='rgba(180,40,40,.45)' transform='rotate(-35 ${m.breite / 2} ${m.hoehe / 2})'>Briefpapier einlegen</text></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(hinweis)}") ${lage}, linear-gradient(rgba(255,255,255,.85), rgba(255,255,255,.85)) ${lage}, url("${b.bild}") ${lage}, `;
  };
  const [gezeichnet, setGezeichnet] = createSignal(0);   // das Blatt ist neu gezeichnet
  createEffect(() => {
    const d = daten();
    const wurzel = blatt.shadowRoot ?? blatt.attachShadow({ mode: 'open' });
    if (!d) { wurzel.innerHTML = ''; return; }
    wurzel.innerHTML = `<style>${CSS(schriftgroesse(mitTeilen()))}
      .bogen { zoom: ${breite() ? Math.min(1, (breite() - 28) / (blattMass().breite / 25.4 * 96)) : 1}; box-sizing: border-box; width: ${blattMass().breite}mm; min-height: ${blattMass().hoehe}mm; margin: 0 auto; padding: ${bogen()?.oben ?? vorlage().rand.oben}mm ${vorlage().rand.rechts}mm ${bogen()?.unten ?? vorlage().rand.unten}mm ${vorlage().rand.links}mm; background: ${bogen() ? bogenHintergrund() : ''}${modus() === 'layout' ? '' : `repeating-linear-gradient(to bottom, transparent 0 ${blattMass().hoehe - 0.4}mm, #9aa0a6 ${blattMass().hoehe - 0.4}mm ${blattMass().hoehe}mm), `}#fff; box-shadow: 0 2px 14px rgba(0,0,0,.18); display: flex; flex-direction: column; }
      .seite { flex: 1; }
      .bogen.ohne-fuss > .fuss { visibility: hidden; }   /* letzte Seite auf dem Briefbogen: im PDF ohne Fußzeile */
      .leer { opacity: .45; }
      ${modus() === 'layout' ? LAYOUT_CSS : ''}
      ${modus() === 'ansehen' && einzeln ? `[data-wert].gewaehlt { outline: 2px solid #1d4ed8; outline-offset: 1px; background: #eef3ff; } [data-wert], [data-ziel]:not([data-ziel="blatt"]) { cursor: pointer; border-radius: 2px; } [data-wert]:hover, [data-ziel]:not([data-ziel="blatt"]):hover { outline: 1.5px solid #e0a800; outline-offset: 1px; background: #fff8dc; }` : ''}
      ${modus() === 'ansehen' && einstellen() ? '[data-stelle] { cursor: pointer; border-radius: 2px; } [data-stelle]:hover { outline: 1.5px dashed #2a5bd7; outline-offset: 2px; } [data-stelle].gewaehlt { outline: 2px solid #2a5bd7; outline-offset: 2px; }' : ''}
    </style><div class="bogen"><div class="seite${vorlage().stil ? ` ${vorlage().stil}` : ''}${bogen() ? ' mit-briefbogen' : ''}" data-ziel="blatt">${druckInhalt(a, m, d, mitTeilen(), modus() === 'ansehen' && einzeln)}</div><div class="fuss" data-stelle="seite">${fusszeile(a, m, d, mitTeilen()).replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[x]!)}&nbsp;</div></div>`;
    uebertragSetzen(wurzel, uebertragMasse(a, mitTeilen(), d, bogen() ?? undefined));   // Übertrag auf Folgeseiten wie im PDF (kern/uebertrag.ts)
    // Seiten wie im PDF (ui/seiten.ts) – neu, sobald die Bilder da sind (sie bestimmen die Höhe mit)
    if (modus() !== 'layout') {
      const bg = wurzel.querySelector<HTMLElement>('.bogen')!, inhalt = bg.querySelector<HTMLElement>(':scope > .seite')!;
      const bb = bogen(), mass = blattMass(), rand = vorlage().rand;
      const setzen = () => {
        const n = seitenSetzen(bg, inhalt, { hoeheMm: mass.hoehe, breiteMm: mass.breite, rand: (i) => (bb && (i === 0 || bb.alle) ? bb : rand) });
        bg.style.minHeight = `${n * mass.hoehe}mm`;
        bg.classList.toggle('ohne-fuss', !!bb && (bb.alle || n === 1));
      };
      setzen();
      const offen = Array.from(wurzel.querySelectorAll('img')).filter((i) => !i.complete);
      if (offen.length) void Promise.all(offen.map((i) => new Promise((f) => { i.addEventListener('load', f, { once: true }); i.addEventListener('error', f, { once: true }); }))).then(() => { if (bg.isConnected) { setzen(); setGezeichnet((n) => n + 1); } });
    }
    if (modus() === 'ansehen') wurzel.querySelector(`[data-stelle="${stelle()}"]`)?.classList.add('gewaehlt');
    if (modus() === 'ansehen' && karte()) kartenBedienung(wurzel, karte, setKarte, jePx);
    setGezeichnet((n) => n + 1);   // die Zeichenebene misst die Anker neu
    if (modus() === 'layout' && layoutWahl()) wurzel.querySelector(`[data-layoutfeld="${layoutWahl()}"]`)?.classList.add('gewaehlt');
  });
  // In der Vorschau bearbeiten wie bisher (ava-werkzeuge.js, PV-A1 B1): ein Wert aus den Daten öffnet nur dieses Feld – gespeichert, wo er
  // herkommt (der Eintrag, sein Projekt, das Büro oder der verwiesene Eintrag); ein Eintrag im Ausdruck (Position, Zeile, Foto) seine Eigenschaften.
  // Die Vorschau zeichnet sich danach von selbst neu. Überschriften, Kopf und Fuß: rechts ihre Druckeinstellungen.
  // Entschieden (Mock „Drucklayout direkt bearbeiten“, 09.12.2026): der angeklickte Wert steht rechts – ◀ vorige · Feld n von N · nächste ▶
  // in der Reihenfolge des Ausdrucks, Enter übernimmt und geht weiter; gespeichert, wo der Wert herkommt (mit Erben: „wie vom Büro“ usw.).
  const [wertWahl, setWertWahl] = createSignal<string | null>(null);
  const wertQuelle = (k: string) => {
    const [ebene, name] = (k.includes('.') ? k.split('.') : ['', k]) as [string, string];
    const verweis = ebene && ebene !== 'projekt' && ebene !== 'buero' ? m.felder.find((f) => f.name === ebene && f.art === 'verweis' && f.ziel) : undefined;
    const objekt = ebene === 'projekt' ? 'projekt' : ebene === 'buero' ? 'buero' : verweis ? verweis.ziel! : a.objekt;
    const id = ebene === 'projekt' ? projektId() : ebene === 'buero' ? BUERO_ID : verweis ? String(sicht[a.objekt]?.[p.objekt]?.werte[ebene] ?? '') : p.objekt;
    const z = sicht[objekt]?.[id];
    return z && !z.geloescht && modell(objekt).felder.some((x) => x.name === name) ? { objekt, z, name } : undefined;
  };
  const werteReihe = createMemo(() => { gezeichnet(); return [...new Set([...(blatt?.shadowRoot?.querySelectorAll('[data-wert]') ?? [])].map((x) => x.getAttribute('data-wert')!))].filter((k) => !!wertQuelle(k)); });
  const wertOeffnen = (k: string) => { if (wertQuelle(k)) { setWertWahl(k); setEinstellungOffen(true); } };
  // Esc nimmt erst den gewählten Wert zurück – vor dem Fenster drumherum (das hört auf dem Dokument, hier schon am window)
  createEffect(() => { if (!wertWahl()) return; const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !document.querySelector('.datum-fenster')) { ev.preventDefault(); ev.stopImmediatePropagation(); setWertWahl(null); } };
    addEventListener('keydown', esc, true); onCleanup(() => removeEventListener('keydown', esc, true)); });
  const wertSchritt = (d: -1 | 1) => { const l = werteReihe(), i = l.indexOf(wertWahl() ?? ''); const n = l[i + d]; if (n) setWertWahl(n); };
  createEffect(() => { const w = wertWahl(), wurzel = blatt?.shadowRoot; gezeichnet(); wurzel?.querySelectorAll('[data-wert].gewaehlt').forEach((x) => x.classList.remove('gewaehlt'));
    if (w) wurzel?.querySelectorAll('[data-wert]').forEach((x) => { if (x.getAttribute('data-wert') === w) x.classList.add('gewaehlt'); }); });
  const eintragOeffnen = (objekt: string, id: string) => {
    // eine Position: dasselbe Fenster wie aus der LV-Tabelle, ↑ ↓ in der Reihenfolge des Ausdrucks
    if (objekt === 'lv_position') { positionsfenster(id, { reihe: () => [...(blatt.shadowRoot?.querySelectorAll('[data-ziel^="lv_position:"]') ?? [])].map((x) => x.getAttribute('data-ziel')!.slice('lv_position:'.length)) }); return; }
    const mm = modell(objekt);
    karteOeffnen({ objekt, id, titel: `Eigenschaften · ${mm.titel} ${verweisname(objekt, id)}`.trim(),
      verborgen: mm.felder.filter((f) => f.art === 'verweis' && (f.ziel === a.objekt || f.ziel === 'projekt')).map((f) => f.name) });
  };
  // An Ort und Stelle bearbeiten (Wunsch 21.12.2026): Kurztext, Langtext, Menge und Einheit einer Position (data-feld im Ausdruck) direkt im
  // Blatt – das Eingabefeld liegt genau über dem Text, mit dem Wert aus den Daten (nicht dem gedruckten Text); nur der Doppelklick öffnet das
  // Positionsfenster. Der Klick wartet deshalb kurz, ob ein Doppelklick folgt.
  type Inline = { objekt: string; id: string; feld: Feld; text: string; links: number; oben: number; breite: number; hoehe: number; schrift: string; familie: string };
  const [inline, setInline] = createSignal<Inline | null>(null);
  let klickWarten: ReturnType<typeof setTimeout> | undefined;
  const inlineOeffnen = (el: Element, objekt: string, id: string, name: string): boolean => {
    const f = modell(objekt)?.felder.find((x) => x.name === name), z = sicht[objekt]?.[id];
    if (!f || !z || z.geloescht || f.nurLesen || !darf(objekt, 'schreiben')) return false;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), w = (el as HTMLElement).offsetWidth, mass = w ? r.width / w : 1, v = z.werte[name];
    setInline({ objekt, id, feld: f, text: v === null || v === undefined ? '' : f.art === 'zahl' ? String(v).replace('.', ',') : String(v),
      links: r.left, oben: r.top, breite: Math.max(r.width, f.art === 'langtext' ? 240 : 60), hoehe: r.height, schrift: `${parseFloat(cs.fontSize) * mass}px`, familie: cs.fontFamily });
    return true;
  };
  const inlineFertig = (text: string | null) => {
    const x = inline(); setInline(null); if (!x || text === null) return;
    let w: Wert = x.feld.art === 'langtext' ? text.replace(/\s+$/, '') : text.trim();
    if (x.feld.art === 'zahl') { const n = String(w) ? zahlAus(String(w)) : null; if (String(w) && n === null) { hinweis('Bitte eine Zahl eintragen, z. B. 12,5', { art: 'fehler' }); return; } w = n; }
    const alt = sicht[x.objekt]?.[x.id]?.werte[x.feld.name];
    if (String(w ?? '') === String(alt ?? '')) return;
    ausfuehren({ objekt: x.objekt, art: 'aendern', objektId: x.id, werte: { [x.feld.name]: w } }, x.feld.titel);
  };
  let inlineEl: HTMLInputElement | HTMLTextAreaElement | undefined;
  // Esc verwirft nur die Eingabe – vor dem Fenster drumherum (das hört schon am window, wie beim gewählten Wert oben)
  createEffect(() => { if (!inline()) return; const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); inlineFertig(null); } };
    addEventListener('keydown', esc, true); onCleanup(() => removeEventListener('keydown', esc, true)); });
  // das Eingabefeld über dem Text: Enter übernimmt (im Langtext Strg+Enter), Esc verwirft, Verlassen übernimmt
  const inlineEingabe = () => <Show when={inline()} keyed>{(x) => {
    const stil = { position: 'fixed', left: `${x.links}px`, top: `${x.oben}px`, width: `${x.breite}px`, 'min-height': `${x.hoehe}px`, 'font-size': x.schrift, 'font-family': x.familie } as JSX.CSSProperties;
    const taste = (e: KeyboardEvent) => { if (e.key === 'Enter' && (x.feld.art !== 'langtext' || e.ctrlKey || e.metaKey)) { e.preventDefault(); inlineFertig((e.currentTarget as HTMLInputElement).value); } };
    return <Portal mount={portalZiel()}>{x.feld.art === 'langtext'
      ? <textarea ref={(el) => { inlineEl = el; fokus(el); }} class="druck-inline" style={{ ...stil, height: `${Math.max(x.hoehe, 60)}px` }} aria-label={x.feld.titel} value={x.text} onKeyDown={taste} onBlur={(e) => inlineFertig(e.currentTarget.value)} />
      : <input ref={(el) => { inlineEl = el; fokus(el, () => el.select()); }} class="druck-inline" style={stil} aria-label={x.feld.titel} value={x.text} onKeyDown={taste} onBlur={(e) => inlineFertig(e.currentTarget.value)} />}</Portal>;
  }}</Show>;
  const doppelt = (ev: MouseEvent) => {
    if (modus() !== 'ansehen' || !einzeln) return;
    clearTimeout(klickWarten); setInline(null);
    const eintrag = (ev.composedPath()[0] as Element | undefined)?.closest?.('[data-ziel]:not([data-ziel="blatt"])');
    if (eintrag) { const [objekt, id] = eintrag.getAttribute('data-ziel')!.split(':') as [string, string]; if (sicht[objekt]?.[id]) eintragOeffnen(objekt, id); }
  };
  const klick = (ev: MouseEvent) => {
    if (modus() !== 'ansehen') return;
    const start = ev.composedPath()[0] as Element | undefined;
    const wert = einzeln ? start?.closest?.('[data-wert]') : null;
    if (wert) { wertOeffnen(wert.getAttribute('data-wert')!); return; }
    const eintrag = einzeln ? start?.closest?.('[data-ziel]:not([data-ziel="blatt"])') : null;
    if (eintrag) {
      const [objekt, id] = eintrag.getAttribute('data-ziel')!.split(':') as [string, string];
      const feld = start?.closest?.('[data-feld]');
      clearTimeout(klickWarten);
      if (feld && ev.detail < 2 && eintrag.contains(feld)) klickWarten = setTimeout(() => inlineOeffnen(feld, objekt, id, feld.getAttribute('data-feld')!), 250);
      if (sicht[objekt]?.[id]) return;
    }
    if (!einstellen()) return;
    const st = start?.closest?.('[data-stelle]');
    if (st) setStelle(st.getAttribute('data-stelle') ?? 'seite');
  };
  /** mm des Blatts je Bildschirmpunkt (die Vorschau ist auf die Breite gezoomt) */
  const jePx = () => { const b = blatt.shadowRoot?.querySelector('.bogen'); return b ? blattMass().breite / b.getBoundingClientRect().width : 1; };

  const setzen = (s: string, wert: string) => {
    const alt = da()[s];
    if ((alt?.wert ?? '') === wert) return;
    if (alt) ausfuehren({ objekt: 'druckeinstellung', art: 'aendern', objektId: alt.id, werte: { wert } }, 'Druckeinstellung ändern');
    else ausfuehren({ objekt: 'druckeinstellung', art: 'anlegen', objektId: neueKennung(), werte: { ausdruck: a.id, stelle: s, wert } }, 'Druckeinstellung ändern');
  };
  // „Im Ausdruck zeigen“ ist an, solange nicht „aus“ gespeichert ist; Texte zeigen die Vorgabe, solange nichts Eigenes da ist.
  /** Wert einer Stellschraube für die Anzeige (ja/nein als Schalter) – aus den Einstellungen des Büros oder (Auswahl) denen dieses Ausdrucks */
  const wertVon = (f: Feld & { stelle: string; vorgabe?: string }, q: Einstellungen = e()): Wert =>
    f.art === 'ja_nein' ? (f.stelle.endsWith('.aus') ? q[f.stelle] !== 'ja' : q[f.stelle] === 'ja') : (q[f.stelle] || f.vorgabe || '');
  const wertSetzen = (f: Feld & { stelle: string; vorgabe?: string }, w: Wert) =>
    setzen(f.stelle, f.art === 'ja_nein' ? ((f.stelle.endsWith('.aus') ? !w : !!w) ? 'ja' : '') : (String(w ?? '') === (f.vorgabe ?? '') ? '' : String(w ?? '')));

  const anfrage = (mitSkizze = false) => ({ ...(a.verzeichnis ? { ausdruck: a.id, ids: umfang()?.ids ?? [], filter: umfang()?.filter ?? '' } : p.mehrere ? { ausdruck: a.id, ids: p.mehrere } : { ausdruck: a.id, objekt: p.objekt }), ohne: wegDamit(), ...(mitSkizze ? { skizze: true } : {}), ...(karte() ? { karte: karte() } : {}) });
  const drucken = () => mitSkizzeFragen(async (mit) => {
    setLaeuft(true);
    // Seiten in mehreren Papierformaten (z. B. A4 + A3) → je Format ein Druckauftrag, sonst verkleinert der Browser (01.12.2026)
    try { const { blob } = await holeDatei('/api/druck/pdf', { ...anfrage(mit), erzeugen: true }); const g = await formateVon(blob);
      if (g.length > 1) setNachFormat({ blob, gruppen: g }); else if (!g[0] || g[0].lage === 'hoch') druckeBlob(blob); else druckeBlob(await teilPdf(blob, g[0].seiten)); }
    catch (err) { hinweis((err as Error).message); }
    finally { setLaeuft(false); }
  });
  const pdf = () => mitSkizzeFragen(async (mit) => {
    setLaeuft(true);
    try { await ladeDatei('/api/druck/pdf', { ...anfrage(mit), erzeugen: true }); }
    catch (err) { hinweis((err as Error).message); }
    finally { setLaeuft(false); }
  });
  // vor dem Speichern den Ordner zeigen, änderbar (Regel 10.12.2026, Baustein ablagefrage) – eindeutig: der Eintrag gehört zu diesem Ausdruck
  const ablegen = () => mitSkizzeFragen(async (mit) => {
    let ziel: { projekt: string; ordner: string; name: string };
    try { ziel = await ruf('/api/druck/ablageziel', { ausdruck: a.id, objekt: p.objekt }); } catch (err) { fehlerMelden(err); return; }
    ablegenFragen({ art: `druck:${a.id}`, titel: a.titel, projekt: ziel.projekt, ordner: ziel.ordner, name: ziel.name, weiter: (ordner) => ablegenNach(mit, ordner) });
  });
  const ablegenNach = async (mit: boolean, ordner: string) => {
    setLaeuft(true);
    try { const r = await ruf<{ pfad: string; kennwort?: boolean }>('/api/druck/ablegen', { ausdruck: a.id, objekt: p.objekt, ohne: wegDamit(), ordner, ...(mit ? { skizze: true } : {}), ...(karte() ? { karte: karte() } : {}) }); hinweis(`Im Projektordner abgelegt${r.kennwort ? ' (mit Kennwort)' : ''}: ${r.pfad}`); }
    catch (err) { fehlerMelden(err); }
    finally { setLaeuft(false); }
  };
  const projektId = () => (m.projektFeld === 'id' ? p.objekt : m.projektFeld ? String(sicht[a.objekt]?.[p.objekt]?.werte[m.projektFeld] ?? '') : '');
  const perMail = () => { const id = p.objekt, teile = wegDamit(), k = karte(); setOffen(null); perMailSenden(a.id, id, teile, k); };
  const schrauben = createMemo(() => stellschrauben(a, m, stelle()));
  // Arten der Vorschau: Ansehen, Skizzieren (wo der Ausdruck es vorsieht); Layout bearbeiten gehört in die Verwaltung (Entscheidung 11.12.2026) –
  // die Art „Layout“ gibt es nur, wenn die Vorschau von dort als Layouteditor geöffnet wurde
  const arten = () => [{ wert: 'ansehen', titel: 'Ansehen' }, ...(skizzierbar && darf('skizzenstrich', 'schreiben') && projektId() ? [{ wert: 'skizzieren', titel: 'Skizzieren' }] : []),
    ...(ausVerwaltung && einstellen() && darf('drucklayout', 'schreiben') ? [{ wert: 'layout', titel: 'Layout' }] : [])];
  const [einstellungOffen, setEinstellungOffen] = createSignal(false);

  // Angeklickt ist ein Verzeichnis (Überschrift oder Spalte): dann lassen sich die Spalten frei wählen und ordnen
  const verzeichnisBlock = () => { const b = alleBloecke(a).find((x) => x.id === stelle().split('.')[0]); return b?.art === 'verzeichnis' ? b : undefined; };
  // am Handy skizzieren (Entscheidung 18.12.2026): Vollbild, oben nur „Fertig“, unten bzw. quer rechts die kompakte Werkzeugleiste – Ansicht und Layout unter ⋯
  const handySkizze = () => telefon() && modus() === 'skizzieren';
  const werkzeugleiste = () => <Skizzenwerkzeug ziel={ziel} wert={werkzeug()} onWert={setWerkzeug} reihe={p.unterschreiben} dabei={() => mit()?.dabei() ?? []}
    einladen={() => skizzeEinladen({ ziel, projekt: projektId(), name: `${a.titel}${objektname(m, sicht[a.objekt]?.[p.objekt]?.werte ?? {}) ? ` ${objektname(m, sicht[a.objekt]?.[p.objekt]?.werte ?? {})}` : ''}` })}
    mehr={() => arten().filter((x) => x.wert !== 'skizzieren').map((x) => ({ titel: x.titel, tun: () => setModus(x.wert as 'ansehen') }))} imFluss={handySkizze()} />;
  if (p.eingebettet) return (
    <div class="druck druck-eingebettet"><div class="druck-blatt" onClick={klick} onDblClick={doppelt} onScroll={() => { if (inline()) inlineFertig(inlineEl?.value ?? null); }}><div class="druck-blatt-kasten"><div ref={blatt} class="druck-blatt-wurzel" /></div></div>{inlineEingabe()}</div>
  );
  return (
    <Dialog titel={`${a.titel}${p.mehrere ? ` – ${p.mehrere.length} in einem PDF, Vorschau des ersten` : handySkizze() ? ' – Skizzieren' : ' – Druckvorschau'}`} gross onAbbrechen={schliessen}
      vollbild={handySkizze()} titelRechts={handySkizze() ? <button type="button" class="knopf klein haupt" onClick={() => setModus('ansehen')}>Fertig</button> : undefined}
      knoepfe={handySkizze() ? undefined : <><button class="knopf" onClick={schliessen}>Schließen</button>
        {/* digital unterschreiben (12.12.2026: ein Knopf „Drucken“ statt „Digital“ und „PDF“) – öffnet das Skizzieren, dort fragt die Reihe der Unterschriften */}
        <Show when={p.unterschreiben?.length && modus() === 'ansehen' && skizzierbar && darf('skizzenstrich', 'schreiben')}><button class="knopf" onClick={() => setModus('skizzieren')}>Unterschreiben</button></Show>
        <Show when={a.rolle && !p.mehrere}><button class="knopf" disabled={laeuft() || !daten() || test()} title={test() ? 'Der Testserver darf den Dateiserver nur lesen – ablegen geht auf dem Produktivserver' : ''} onClick={ablegen}>Im Projektordner ablegen</button></Show><Show when={a.signieren && einzeln && projektId() && signMeAn()}><button class="knopf" disabled={laeuft() || !daten()} title="Qualifiziert unterschreiben bei sign-me – danach per Mail senden" onClick={() => setSignieren(true)}>✍ Unterschreiben …</button></Show><Show when={projektId() && !p.mehrere && !a.verzeichnis}><button class="knopf" disabled={laeuft() || !daten()} onClick={perMail}>Per Mail senden …</button></Show><button class="knopf" disabled={laeuft() || !daten()} onClick={pdf}>PDF herunterladen</button><button class="knopf haupt" disabled={laeuft() || !daten()} onClick={drucken}>{laeuft() ? 'PDF wird erzeugt …' : 'Drucken'}</button></>}>
      <div class="druck" classList={{ 'skizze-vollbild': handySkizze() }}>
        <div class="druck-blatt" onClick={klick} onDblClick={doppelt} onScroll={() => { if (inline()) inlineFertig(inlineEl?.value ?? null); }}><div class="druck-blatt-kasten"><div ref={blatt} class="druck-blatt-wurzel" />
          {/* Skizzieren: eine eigene Ebene über dem Blatt – das Blatt wird beim Zeichnen nie neu aufgebaut; Maße in mm des Blatts */}
          <Show when={einzeln && skizzierbar}><Skizzenebene an={() => modus() === 'skizzieren'} werkzeug={werkzeug} striche={() => skizze().map((x) => ({ ...x, gewaehlt: !!x.id && auswahl().has(x.id) }))}
            zeiger={() => zeigerAlsStriche(mit()?.zeiger() ?? [], 1.4)} stand={gezeichnet} jePx={jePx} dicke={0.6}
            onStrich={(anker, s) => { strichSpeichern(projektId(), ziel, anker, s); setWerkzeug(nachStrich(werkzeug())); }} onAendern={stricheAendern} onZeigen={(anker, x, y, entwurf) => mit()?.zeigen(anker, x, y, entwurf)} /></Show>
        </div></div>
        {inlineEingabe()}
        <Show when={handySkizze()}>{werkzeugleiste()}</Show>
        <Show when={!handySkizze() && (einzeln || einstellen() || (p.umfaenge?.length ?? 0) > 1 || teile.length)}>
          {/* am Handy (schmal) zugeklappt: unten nur die Leiste Ansehen · Skizzieren · Layout (beim Skizzieren dazu die Werkzeuge) – das Blatt bleibt frei */}
          <div class="druck-seite" classList={{ zu: einzeln && !einstellungOffen() }}>
            <Show when={einzeln}>
              <div class="druck-arten">
                <button type="button" class="knopf klein druck-einstellungen-knopf" aria-expanded={einstellungOffen()} onClick={() => setEinstellungOffen(!einstellungOffen())}>{einstellungOffen() ? 'Einstellungen ▾' : 'Einstellungen ▴'}</button>
                {/* nur, wenn es etwas zu wählen gibt (12.12.2026: „Ansicht: Ansehen“ allein war nur Platz) */}
                <Show when={arten().length > 1}><FeldEingabe knoepfeKlein feld={{ name: 'modus', titel: 'Ansicht', art: 'auswahl', optionen: arten() }}
                  wert={modus()} onWert={(w) => setModus((w as 'ansehen') || 'ansehen')} /></Show>
              </div>
            </Show>
            <Show when={karte() && modus() === 'ansehen'}>{(_) => <div class="druck-massstab">
              <span>Maßstab</span><button type="button" class="knopf klein" title="feiner (näher)" onClick={() => setKarte({ ...karte()!, massstab: massstabSchritt(karte()!.massstab, -1) })}>＋</button>
              <b>1 : {karte()!.massstab.toLocaleString('de-DE')}</b>
              <button type="button" class="knopf klein" title="gröber (weiter weg)" onClick={() => setKarte({ ...karte()!, massstab: massstabSchritt(karte()!.massstab, 1) })}>−</button>
              <p class="still-text klein-text">Die Karte in der Vorschau ziehen verschiebt den Ausschnitt, das Mausrad ändert den Maßstab – nur für diesen Ausdruck.</p></div>}</Show>
            <Show when={einzeln && modus() === 'ansehen' && wertWahl() ? wertQuelle(wertWahl()!) : undefined}>{(q) => (
              <div class="druck-wert" onKeyDown={(ev) => { if (ev.key === 'Enter' && !(ev.target as Element).closest('textarea') && !ev.defaultPrevented) { ev.preventDefault(); (ev.target as HTMLElement).blur?.(); queueMicrotask(() => wertSchritt(ev.shiftKey ? -1 : 1)); }}}>
                <div class="druck-wert-nav"><button type="button" class="knopf klein" disabled={werteReihe().indexOf(wertWahl()!) <= 0} onClick={() => wertSchritt(-1)}>◀ vorige</button>
                  <span class="still-text">Feld {werteReihe().indexOf(wertWahl()!) + 1} von {werteReihe().length}</span>
                  <button type="button" class="knopf klein haupt" disabled={werteReihe().indexOf(wertWahl()!) >= werteReihe().length - 1} onClick={() => wertSchritt(1)}>nächste ▶</button></div>
                <p class="still-text klein-text">{verweisname(q().objekt, q().z.id) || modell(q().objekt).titel} · {q().objekt === 'buero' ? 'gilt für das ganze Büro' : q().objekt === 'projekt' ? 'gilt für das Projekt' : q().objekt === a.objekt ? `gilt nur für dieses ${m.titel}` : `steht bei ${modell(q().objekt).titel}`}</p>
                <Detailkarte modell={modell(q().objekt)} zeile={q().z} nurFelder={[q().name]} ohneKopf ohneRahmen onZu={() => setWertWahl(null)} />
                <p class="still-text klein-text">Enter: übernehmen und nächstes Feld · Umschalt+Enter: voriges · Esc: zurück. Gespeichert wird sofort, Rückgängig wie überall.</p>
                <button type="button" class="knopf still klein" onClick={() => setWertWahl(null)}>Zurück zu den Einstellungen</button>
              </div>)}
            </Show>
            <Show when={modus() === 'skizzieren'}>{werkzeugleiste()}</Show>
            <Show when={modus() === 'layout'}><Layouteditor a={a} m={m} e={e} gilt={buero()['seite.vorlage'] ?? ''} setzen={setzen} blatt={blatt} jePx={jePx} blockTitel={(id) => stellschrauben(a, m, id).titel}
              zeigen={setBearbeitet} onFertig={() => setModus('ansehen')} /></Show>
            <Show when={modus() !== 'skizzieren' && modus() !== 'layout'}>
            {/* Auswahl wie in ORCA (12.12.2026): was in diesen einen Ausdruck kommt – Fassung, Teile, Positionen und Ansichten; die Vorschau folgt sofort.
                Gilt nur für diesen Ausdruck, die Einstellungen des Büros bleiben. */}
            <Show when={a.fassungen?.length || teile.length || lvWahl().length || obenSchalter.length || waehlbar}>
              <h3>Was drucken?</h3>
              <div class="druck-auswahl">
              <Show when={a.fassungen}>{(f) => <FeldEingabe knoepfeKlein feld={{ name: 'fassung', titel: 'Fassung', art: 'auswahl', optionen: f().map((x) => ({ wert: x.ausdruck, titel: x.titel })) }}
                wert={a.id} onWert={(w) => { if (w && w !== a.id) fassungWechseln(String(w)); }} />}</Show>
              {/* kompakt (Entwurf 14.12.2026): Häkchen zweispaltig, die Ansichten je eine Zeile mit kurzen Knöpfen */}
              <div class="druck-wahl-haken">
                <For each={teile}>{(t) => <FeldEingabe kompakt haken feld={{ name: `teil_${t.titel}`, titel: t.titel, art: 'ja_nein' }} wert={!ohne().includes(t.titel)} onWert={() => umschalten(t.titel)} />}</For>
                <For each={lvWahl().filter((f) => f.art === 'ja_nein')}>{(f) => <FeldEingabe kompakt haken kurz feld={f} wert={wertVon(f, mitTeilen())} onWert={(w) => waehlen(f.stelle, w === true ? 'ja' : 'nein')} />}</For>
              </div>
              <For each={lvWahl().filter((f) => f.art !== 'ja_nein')}>{(f) => <FeldEingabe kompakt knoepfeKlein kurz feld={f} wert={wertVon(f, mitTeilen())} onWert={(w) => waehlen(f.stelle, String(w ?? ''))} />}</For>
              <For each={a.bloecke.filter((b) => b.art === 'lv')}>{(b) => <AnsichtenWahl block={b.id} wert={(st) => mitTeilen()[st] ?? ''} setzen={waehlen} />}</For>
              <For each={obenSchalter.filter((f) => !f.name.endsWith('_schaetzung') || wertVon(obenSchalter.find((g) => f.name.startsWith(g.name) && g.name !== f.name) ?? f))}>{(f) =>
                <FeldEingabe knoepfeKlein feld={f} wert={wertVon(f)} onWert={(w) => wertSetzen(f, w)} />}</For>
              <Show when={waehlbar}>{(wb) => { const k = (id: string) => `${wb().objekt}:${id}`;
                return <HakenListe titel={wb().titel} einheit="" eintraege={waehlbare().map((x) => ({ wert: x.id, titel: wb().name(x.werte, (o, id) => sicht[o]?.[id]?.werte) }))}
                  an={(w) => !ohne().includes(k(w))} setzen={(w, an) => { if (an === ohne().includes(k(w))) umschalten(k(w)); }} />; }}</Show>
              <Show when={p.auswahl?.length}><Knopfreihe klein titel="Umfang" optionen={[{ wert: 'alles', titel: 'Alles drucken' }, { wert: 'auswahl', titel: 'Nur Auswahl drucken' }]} wert={nurAuswahl() ? 'auswahl' : 'alles'} onWert={(w) => setNurAuswahl(w === 'auswahl')} /></Show>
              </div>
            </Show>
            <Show when={(p.umfaenge?.length ?? 0) > 1}>
              <h3>Was drucken?</h3>
              <Knopfreihe senkrecht titel="Was drucken" optionen={(p.umfaenge ?? []).map((u, i) => ({ wert: String(i), titel: u.titel, inhalt: <>{u.titel} <span class="still-text">({u.ids.length})</span></> }))} wert={String(umfangNr())} onWert={(w) => setUmfangNr(Number(w))} />
            </Show>
            <Show when={modus() === 'ansehen' && einstellen() && !wertWahl()}>
            <h3>{schrauben().titel} <span class="still-text" title={`Die Einstellungen gelten für alle ${a.titel === m.titel ? m.titelMehrzahl : `Ausdrucke „${a.titel}“`} des Büros; Rückgängig wie überall.`}><Zeichen name="info" groesse={13} /></span></h3>
            <For each={schrauben().felder}>{(f) => <Show when={f.name === 'format'} fallback={<FeldEingabe knoepfeKlein feld={f} wert={wertVon(f)} onWert={(w) => wertSetzen(f, w)} />}>
              {/* Papier als Größe und Ausrichtung (14.12.2026) – gespeichert bleibt der eine Wert hoch/quer/a3/a3quer */}
              {(() => { const v = () => String(wertVon(f) ?? 'hoch'), a3 = () => v().startsWith('a3'), quer = () => v().endsWith('quer');
                const setzenAus = (g: boolean, q: boolean) => wertSetzen(f, g ? (q ? 'a3quer' : 'a3') : (q ? 'quer' : 'hoch'));
                return <div class="druck-zeile"><span class="still-text">Papier</span>
                  <FeldEingabe ohneBeschriftung knoepfeKlein feld={{ name: 'papier_groesse', titel: 'Papiergröße', art: 'auswahl', alsKnoepfe: true, optionen: [{ wert: 'a4', titel: 'A4' }, { wert: 'a3', titel: 'A3' }] }} wert={a3() ? 'a3' : 'a4'} onWert={(w) => setzenAus(w === 'a3', quer())} />
                  <FeldEingabe ohneBeschriftung knoepfeKlein feld={{ name: 'papier_lage', titel: 'Ausrichtung', art: 'auswahl', alsKnoepfe: true, optionen: [{ wert: 'hoch', titel: 'hoch' }, { wert: 'quer', titel: 'quer' }] }} wert={quer() ? 'quer' : 'hoch'} onWert={(w) => setzenAus(a3(), w === 'quer')} />
                </div>; })()}
            </Show>}</For>
            <Show when={schrauben().ansichten}>{(b) => <AnsichtenWahl block={b()} wert={(st) => e()[st] ?? ''} setzen={(st, w) => setzen(st, w === 'nein' ? '' : w)} />}</Show>
            <Show when={schrauben().felder.some((f) => f.art === 'text' && /\{/.test(f.vorgabe ?? ''))}>
              <p class="still-text klein-text">In geschweiften Klammern stehen Platzhalter, die beim Drucken ersetzt werden: {platzhalter(m).map((k) => `{${k}}`).join(' ')}</p>
            </Show>
            <Show when={verzeichnisBlock()}>{(b) => <SpaltenWahl block={b()} m={m} e={e()} onSetzen={(w) => setzen(`${b().id}.spalten`, w)} />}</Show>
            <Show when={stelle() !== 'seite'}><button class="knopf still" onClick={() => setStelle('seite')}>Einstellungen der Seite</button></Show>
            </Show>
            </Show>
          </div>
        </Show>
      </div>
      <Show when={signieren()}>
        <Dialog titel={`${a.titel} elektronisch unterschreiben`} onAbbrechen={() => setSignieren(false)} knoepfe={<button class="knopf" onClick={() => setSignieren(false)}>Schließen</button>}>
          <Unterschreiben erklaerung="Das Schreiben, wie es jetzt ist, als PDF/A laden, bei sign-me qualifiziert unterschreiben und hier zurückgeben – geprüft wird die Unterschrift und ob der Text unverändert ist. Danach per Mail senden."
            pdfa={async () => holeDatei('/api/druck/pdf', { ausdruck: a.id, objekt: p.objekt, pdfa: true })} dokumente={signiertZurueck}
            zurueckgeben={async (f) => (await ruf<{ signaturen: Signatur[] }>('/api/druck/unterschrieben', { ausdruck: a.id, objekt: p.objekt, inhalt: (await alsAnfrage(f)).inhalt })).signaturen}
            extra={(d) => <Show when={d === signiertZurueck()[0]}><button type="button" class="knopf klein" onClick={() => { setSignieren(false); setOffen(null); perMailSenden(a.id, p.objekt, [], undefined, d); }}>Per Mail senden …</button></Show>} />
        </Dialog>
      </Show>
      <Show when={nachFormat()}>{(n) => <DruckNachFormat titel={a.titel} blob={n().blob} gruppen={n().gruppen} gedruckt={gedruckt}
        onGedruckt={(k) => setGedruckt(new Set([...gedruckt(), k]))} onZu={() => setNachFormat(null)} />}</Show>
      <Show when={frageSkizze()}>{(tun) => (
        <Dialog titel="Mit Skizze?" onAbbrechen={() => setFrageSkizze(null)} knoepfe={<>
          <button class="knopf" onClick={() => setFrageSkizze(null)}>Abbrechen</button>
          <button class="knopf" onClick={() => { const f = tun(); setFrageSkizze(null); f(false); }}>Ohne Skizze</button>
          <button class="knopf haupt" onClick={() => { const f = tun(); setFrageSkizze(null); f(true); }}>Mit Skizze</button></>}>
          <p>Auf diesem Ausdruck ist skizziert ({skizze().length} {skizze().length === 1 ? 'Strich' : 'Striche'}). Soll die Skizze mit ins PDF?</p>
        </Dialog>)}
      </Show>
    </Dialog>
  );
}

/** Spalten eines Verzeichnisses wählen und ordnen – mit dem Baustein Spaltenfeld (Liste): Häkchen, ⋮⋮ ziehen; angehakte oben in ihrer Reihenfolge, darunter die übrigen Felder. */
function SpaltenWahl(p: { block: { id: string; spalten: string[]; waehlbar?: string[] }; m: ObjektModell; e: Einstellungen; onSetzen: (w: string) => void }) {
  const an = () => verzeichnisSpalten(p.block, p.m, p.e, modell);
  // wählbar: die eigenen Felder und die kurzen Felder der verwiesenen Einträge (z. B. Telefon der Bieter:in) – oder nur, was der Ausdruck nennt (Stellschraube „waehlbar“)
  const alle = (): { name: string; titel: string }[] => [
    ...p.m.felder.filter((f) => !f.verborgen && f.art !== 'langtext').map((f) => ({ name: f.name, titel: f.titel })),
    ...verweisSpalten(p.m, modell).flatMap((v) => v.felder.map((f) => ({ name: `${v.verweis.name}.${f.name}`, titel: `${v.verweis.titel} · ${f.titel}` }))),
  ];
  const moeglich = () => (p.block.waehlbar ? alle().filter((x) => p.block.waehlbar!.includes(x.name)).sort((x, y) => p.block.waehlbar!.indexOf(x.name) - p.block.waehlbar!.indexOf(y.name)) : alle());
  const titel = (n: string) => moeglich().find((x) => x.name === n)?.titel ?? spaltenFeld(p.m, n, modell)?.titel ?? n;
  const setzen = (namen: string[]) => p.onSetzen(namen.join(',') === p.block.spalten.join(',') ? '' : namen.join(','));
  // die Reihenfolge der Liste: angehakte, dann die übrigen; Ziehen eines nicht angehakten Felds zwischen die angehakten nimmt es dazu
  const reihe = () => [...an(), ...moeglich().map((f) => f.name).filter((n) => !an().includes(n))];
  const wahl: Spaltenwahl = {
    alle: () => reihe().map((n) => ({ name: n, titel: titel(n) })),
    istAn: (n) => an().includes(n),
    istFest: (n) => an().length === 1 && an()[0] === n,
    schalten: (n) => setzen(an().includes(n) ? an().filter((x) => x !== n) : [...an(), n]),
    schieben: (was, wohin) => {
      if (was === wohin || !an().includes(wohin)) return;
      const r = an().filter((n) => n !== was), vorher = an().includes(was) && an().indexOf(was) < an().indexOf(wohin);
      r.splice(r.indexOf(wohin) + (vorher ? 1 : 0), 0, was); setzen(r);
    },
    schritt: (n, d) => { const l = [...an()]; const i = l.indexOf(n), k = i + d; if (i < 0 || k < 0 || k >= l.length) return; [l[i], l[k]] = [l[k]!, l[i]!]; setzen(l); },
    zuruecksetzen: () => p.onSetzen(''),
  };
  return (
    <div class="spaltenwahl-druck">
      <h3>Spalten</h3>
      <SpaltenListe spalten={wahl} luftig />
      <Show when={an().join(',') !== p.block.spalten.join(',')}><button class="knopf still" onClick={() => p.onSetzen('')}>Spalten wie ab Werk</button></Show>
    </div>
  );
}

/** Das Blatt eines Ausdrucks zu einem Eintrag, eingebettet (Reiter „PDF“ einer Karte) – derselbe Baustein wie die Druckvorschau. */
export function DruckBlatt(p: { ausdruck: string; objekt: string }) {
  const a = () => zustand()!.module.flatMap((x) => x.ausdrucke ?? []).find((x) => x.id === p.ausdruck);
  return <Show when={a()} keyed>{(x) => <Druckfenster ausdruck={x} objekt={p.objekt} eingebettet />}</Show>;
}

export function Druck() {
  // je geöffnetem Auftrag ein eigenes Fenster (keyed): beim Schließen liest nichts mehr den leeren Auftrag
  const finden = (id: string) => zustand()!.module.flatMap((x) => x.ausdrucke ?? []).find((x) => x.id === id);
  return <Show when={offen()} keyed>{(o) => <Show when={finden(o.ausdruck)}>{(a) => <Druckfenster ausdruck={a()} objekt={o.objekt} umfaenge={o.umfaenge} mehrere={o.mehrere} unterschreiben={o.unterschreiben} layout={o.layout} modus={o.modus} karte={o.karte} ohne={o.ohne} auswahl={o.auswahl} />}</Show>}</Show>;
}

/** Ansichten & Fotos im LV (Wunsch 17.12.2026): eine Auswahlliste – Fenster und Türen je „wie Position / alle / keine“ und „mit Maßen“, dazu
 *  „Fotos mitdrucken“. Ab Werk: wie Position, mit Maßen, mit Fotos. Stellen „<block>.fenster“, „.fenster_ohne_mass“, „.tueren“, „.tueren_ohne_mass“, „.ohne_fotos“ (ja = weglassen). */
function AnsichtenWahl(p: { block: string; wert: (stelle: string) => string; setzen: (stelle: string, wert: string) => void }): JSX.Element {
  const s = (n: string) => `${p.block}.${n}`;
  const GATTUNG = [{ n: 'fenster', titel: 'Fenster' }, { n: 'tueren', titel: 'Türen' }];
  const WIE = [{ w: '', titel: 'wie Position' }, { w: 'alle', titel: 'alle' }, { w: 'keine', titel: 'keine' }];
  const optionen = [...GATTUNG.flatMap((g) => [...WIE.map((x) => ({ wert: `${g.n}=${x.w}`, titel: x.titel, gruppe: g.titel })), { wert: `${g.n}_ohne_mass`, titel: 'mit Maßen', gruppe: g.titel }]),
    { wert: 'ohne_fotos', titel: 'Fotos mitdrucken', gruppe: 'Fotos' }];
  const an = (w: string) => p.wert(s(w)) !== 'ja';   // Haken an = nicht weglassen
  const gewaehlt = (w: string) => { const [n, v] = w.split('='); return v === undefined ? an(w) : p.wert(s(n!)) === v; };
  const kurz = () => GATTUNG.map((g) => `${g.titel} ${WIE.find((x) => x.w === p.wert(s(g.n)))?.titel ?? 'wie Position'}${p.wert(s(g.n)) !== 'keine' && !an(`${g.n}_ohne_mass`) ? ', ohne Maße' : ''}`).join(' · ') + (an('ohne_fotos') ? ' · Fotos' : ' · ohne Fotos');
  return <div class="feld"><label>Ansichten & Fotos</label>
    <Auswahlliste titel="Ansichten & Fotos" wert={null} optionen={optionen} platzhalter={kurz()} gewaehlt={gewaehlt} offenLassen
      onWert={(w) => { const [n, v] = w.split('='); if (v === undefined) p.setzen(s(w), an(w) ? 'ja' : 'nein'); else p.setzen(s(n!), v); }}
      haken={{ titel: 'mitdrucken', bei: (w) => !w.includes('='), an, onHaken: (w, x) => p.setzen(s(w), x ? 'nein' : 'ja') }} /></div>;
}

/** Einträge zum An- und Abhaken für diesen Ausdruck (Bieter:innen im Preisspiegel, Gliederungspunkte im LV) – „n von m im Ausdruck“ */
function HakenListe(p: { titel: string; einheit: string; eintraege: { wert: string; titel: string }[]; an: (w: string) => boolean; setzen: (w: string, an: boolean) => void }): JSX.Element {
  return <div class="feld"><label>{p.titel}</label>
    <Auswahlliste titel={p.titel} wert={null} optionen={p.eintraege} platzhalter={`${p.eintraege.filter((x) => p.an(x.wert)).length} von ${p.eintraege.length}${p.einheit} im Ausdruck`}
      gewaehlt={p.an} onWert={(w) => p.setzen(w, !p.an(w))} haken={{ titel: 'mitdrucken', an: p.an, onHaken: p.setzen }} /></div>;
}
