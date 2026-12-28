// Baustein „Tabelle“ (Platz Mitte): Spalten aus dem Datenmodell. Sortieren, Filtern je Spalte, Spalten einstellen,
// Bearbeiten direkt in der Zelle wie im bisherigen Bauportal: Zelle anklicken und tippen (oder F2); Doppelklick öffnet den
// Eintrag (onDoppelklick, z. B. im Schwebefenster). Tastatur, Kontextmenü.
// Im Dokument stehen nur die sichtbaren Zeilen – die Tabelle bleibt auch mit tausenden Einträgen schnell.
import { Objektzeichen } from './objektzeichen';
import { dateienVomRechner } from './dateienziehen';
import { hinweis } from '../unterbau/meldungen';
import { tasteAusFenster } from './tasten';
import { datumAusText, datumText } from '../../kern/datum';
import { For, Show, createEffect, createMemo, createSelector, createSignal, onCleanup, onMount, untrack, type JSX } from 'solid-js';
import { unwrap } from 'solid-js/store';
import { mengenSumme, type Feld, type ObjektModell, type Wert } from '../../kern/modell';
import { alsTabellenText, reiheFortsetzen, tabellenText, vergleich } from '../../kern/werttext';
import { HERKUNFT, type Zeile } from '../../kern/befehl';
import { verweisname } from '../unterbau/abgleich';
import { nachSortierwert, sortierwert } from '../../kern/druck';
import { anzeige, excelWert } from './feld';
import { woerter } from './schlagworte';
import { zeigeMenue, type Menuepunkt } from './kontextmenue';
import { spaltenFuer, zusatzMessen, type Spaltensatz } from './spalten';
import { Spaltenfeld } from './spaltenfeld';
import { vorschlagsliste } from './vorschlagsliste';
import { WahlHaken, KopfHaken, auswahlKlick, langTippen, type Auswahl } from './auswahl';
import { objektname } from '../unterbau/abgleich';
import { handy } from '../unterbau/geraet';
import { masz } from '../unterbau/design';
import { holen, merken } from '../unterbau/speicher';
import { fokus } from './fokus';
import { WertMitBeleg, hatStufe } from './belegstufe';

/** Zeilenhöhe wie in stil.css (.tabelle td) – mit dem Maßstab der Oberfläche */
const ZEILE_AB_WERK = 37;
/** Diese Feldarten lassen sich in der Zelle schreiben; Ja/Nein schaltet der Doppelklick um. Alles andere öffnet die Karte. */
const IN_ZELLE = ['text', 'zahl', 'datum', 'email', 'telefon'];
/** In der Zelle änderbar: die Art passt und das Feld ist nicht nur zum Lesen (z. B. „Angelegt von“, Rechenspalten). */
const inZelle = (f: Feld) => IN_ZELLE.includes(f.art) && !f.nurLesen;

// ☎ und ✉ hinter Telefonnummern und E-Mail-Adressen – direkt anrufen oder schreiben (wie im bisherigen Bauportal)
function Verbinden(p: { f: Feld; w: Wert | undefined }) {
  const ziel = () => (!p.w ? '' : p.f.art === 'telefon' ? `tel:${String(p.w).replace(/[^\d+]/g, '')}` : p.f.art === 'email' ? `mailto:${String(p.w)}` : '');
  return <Show when={ziel()}><a class="zelle-verbinden" href={ziel()} title={p.f.art === 'telefon' ? 'Anrufen' : 'E-Mail schreiben'} aria-label={p.f.art === 'telefon' ? `${String(p.w)} anrufen` : `E-Mail an ${String(p.w)}`}
    onClick={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()}>{p.f.art === 'telefon' ? '☎' : '✉'}</a></Show>;
}

// Filterfeld mit Vorschlägen aus den Einträgen der Spalte: Der Filter nimmt alles, was den Text enthält
// („dach“ → Dach, Dachdecker, Dacharbeiten); die Liste darunter zeigt diese Werte mit Anzahl – ↑↓ wählen, Enter übernimmt.
export function FilterFeld(p: { f: Feld; text: string; werte: () => string[]; onText: (t: string) => void; onFest?: (t: string) => void; onWeiter: () => void }) {
  const v = vorschlagsliste({ eintraege: () => vorschlaege(), nehmen: (x: [string, number]) => nehmen(x[0]) });
  const vorschlaege = createMemo(() => {
    if (!v.offen()) return [];
    const t = p.text.trim().toLowerCase();
    const zahl = new Map<string, number>();
    for (const w of p.werte()) if (w && (!t || w.toLowerCase().includes(t))) zahl.set(w, (zahl.get(w) ?? 0) + 1);
    return [...zahl].sort((a, b) => Number(!a[0].toLowerCase().startsWith(t)) - Number(!b[0].toLowerCase().startsWith(t)) || vergleich.compare(a[0], b[0])).slice(0, 12);
  });
  const nehmen = (w: string) => { if (p.onFest) p.onFest(w); else p.onText(w); };
  return (
    <div class="filterfeld">
      <input type="search" aria-label={`${p.f.titel} filtern`} placeholder={p.f.umkreis ? "filtern · 30 km" : "filtern"} title={p.f.umkreis ? "Text filtert den Ort; „30 km“ zeigt, was im Umkreis der Baustelle liegt (oben gewähltes Projekt)" : undefined} value={p.text} autocomplete="off" role="combobox" aria-expanded={v.offen() && vorschlaege().length > 0}
        onInput={(e) => { p.onText(e.currentTarget.value); v.getippt(); }} onFocus={v.oeffnen} onBlur={v.schliessen}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') { e.preventDefault(); v.schliessen(); p.onText(''); return; }   // im Spaltenfilter leert Esc gleich (wie bisher)
          if (v.taste(e)) return;
          if (e.key === 'Enter' && p.text.trim() && p.onFest) { e.preventDefault(); v.schliessen(); nehmen(p.text); }
          else if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); v.schliessen(); p.onWeiter(); }
        }} />
      <Show when={v.offen() && vorschlaege().length > 0}>
        <ul class="filter-vorschlaege" {...v.kasten} aria-label={`Werte in ${p.f.titel}`}>
          <For each={vorschlaege()}>{([w, n], i) => (
            <li {...v.eintrag(i())}>
              <span>{w}</span><span class="anzahl">{n}</span>
            </li>
          )}</For>
        </ul>
      </Show>
    </div>
  );
}

export interface Sortierung { feld: string; ab: boolean }
/** Zeilen nach einem Feld sortieren (kern/druck.ts: sortierwert – Zahlen und Daten nach ihrem Wert, Texte wie angezeigt) – für Tabelle und Kacheln gleich. */
export function sortieren(zeilen: Zeile[], m: ObjektModell, s: Sortierung): Zeile[] {
  const f = m.felder.find((x) => x.name === s.feld) ?? m.felder.find((x) => x.name === m.anzeigeFeld)!;
  // ohne Abhören lesen: die Zeilen kommen bei jeder Änderung neu, das genügt als Auslöser
  // je Zeile der Schlüssel einmal; sortiert wird die Stelle – beim Vergleichen wird keine Zeile mehr gelesen (5000 Zeilen: halbe Zeit)
  const schluessel = zeilen.map((z) => { const r = unwrap(z); return sortierwert(f, r.werte[f.name], verweisname); }), richtung = s.ab ? -1 : 1;
  return zeilen.map((_, i) => i).sort((a, b) => nachSortierwert(schluessel[a]!, schluessel[b]!) * richtung).map((i) => zeilen[i]!);
}
/** Stellschraube excel: was die Tabelle zum Schreiben braucht. onZellen bekommt die Texte je Zelle (ein Schritt, ein Rückgängig);
 *  onNeueZeilen die Zeilen, die beim Einfügen über das Ende hinausgehen (Text je Feld); die übrigen für das Kontextmenü. */
export interface ExcelBedienung {
  onZellen: (a: { z: Zeile; f: Feld; text: string }[], titel: string) => void;
  onNeueZeilen?: (zeilen: Record<string, string>[]) => void;
  onZeileEinfuegen?: (nach: Zeile | undefined) => void;
  onDuplizieren?: (ids: string[]) => void;
  onZeilenLoeschen?: (ids: string[]) => void;
}
export interface TabellenSteuer { spaltenEinstellen: () => void; fokus: () => void; ersteWaehlen: () => void; alsZeilen: (ids?: Set<string>) => (string | number | Date | null)[][] }

export function Tabelle(p: {
  modell: ObjektModell;
  zeilen: Zeile[];                              // schon gefiltert; sortiert wird hier
  onReihe?: (ids: string[]) => void;            // meldet die gezeigte Reihenfolge (z. B. zum Blättern in der Karte)
  gewaehlt: string | null;
  onWahl: (id: string | null) => void;
  onOeffnen?: (z: Zeile) => void;               // Enter: den Eintrag rechts in der Karte zeigen
  onDoppelklick?: (z: Zeile) => void;           // Doppelklick: den Eintrag öffnen (ohne Angabe wie Enter)
  // Filterzeile (14.12.2026: in jeder Tabelle): ohne Angabe filtert die Tabelle selbst – „enthält“ je Spalte, verglichen mit dem Text der Zelle.
  // filter/onFilter: die Ansicht filtert selbst (z. B. wenn ein Spaltenfilter fest werden und links in die Filter wandern soll)
  filter?: Record<string, string>;
  onFilter?: (feld: string, text: string) => void;
  ohneFilterzeile?: boolean;                    // Stellschraube: keine Filterzeile
  onFilterFest?: (feld: string, text: string) => void;   // Enter oder Vorschlag: der Wert wird ein fester Filter (wandert nach links)
  filterWerte?: (f: Feld) => string[];          // alle Werte der Spalte (ungefiltert) – für die Vorschläge im Filterfeld
  onZelle?: (z: Zeile, f: Feld, w: Wert) => string | undefined;   // Wert aus der Zelle übernehmen; liefert den Fehlertext, wenn er nicht passt
  onLoeschen?: (z: Zeile) => void;              // Entf
  onSuche?: () => void;                         // Taste /
  zeilenMenue?: (z: Zeile) => Menuepunkt[];
  /** Zeile lässt sich wegziehen (z. B. Dateien auf einen Ordner im Baum) – nicht zusammen mit excel */
  ziehen?: (z: Zeile, e: DragEvent) => void;
  /** Dateien vom Rechner auf eine Zeile ziehen (z. B. auf einen Plan: abgelegt in seinem Ordner) – die Zeile ist beim Ziehen markiert */
  zeileDateien?: (z: Zeile, dateien: File[]) => void;
  zelle?: (f: Feld, z: Zeile) => JSX.Element | undefined;
  vorName?: (z: Zeile) => JSX.Element;          // ein weiteres Zeichen vor dem Namen des Eintrags (Anzeigefeld), hinter dem Objektzeichen
  leer: string;
  steuer?: (s: TabellenSteuer) => void;
  sort?: () => Sortierung; onSort?: (s: Sortierung) => void;   // Sortierung von außen (sonst eigene)
  // Wunsch 07.12.2026: auch dann sortiert ein Klick auf den Spaltenkopf – auf, ab, beim dritten Klick wieder die gegebene Reihenfolge
  reihenfolgeFest?: boolean;                    // Zeilen bleiben in der gegebenen Reihenfolge (z. B. vom Server sortiert und seitenweise geladen) – mit onSort sortiert der Kopf trotzdem: außen (am Server)
  onEnde?: () => void;                          // die letzten Zeilen kommen in Sicht – z. B. um die nächste Seite zu holen
  auswahl?: Auswahl;                            // mehrere wählen: Haken vorn, Strg/Umschalt+Klick, Strg+A (Baustein Auswahl)
  auswahlMenue?: (e: MouseEvent) => void;       // rechte Maustaste auf einer gewählten Zeile
  zeilenKlasse?: (z: Zeile) => Record<string, boolean>;   // Zeile hervorheben (z. B. „Nachfassen fällig“, „gibt nicht ab“)
  summe?: (f: Feld, zeilen: Zeile[]) => string | undefined;   // Summenzeile je Spalte (der gezeigten Zeilen); in der ersten Spalte ohne Summe steht „Summe“
  spaltenSatz?: Spaltensatz;                    // ein benannter Satz Spalten (z. B. Reiter der Türliste) – eigene Auswahl, Reihenfolge, Breiten
  gruppenKopf?: boolean;                        // über den Spaltenköpfen die Gruppen der Felder (Lage, Element, Maße …); Klick klappt eine Gruppe zu
  zeilenHoehe?: number;                         // Stellschraube: höhere Zeilen für mehrzeilige Zellen (z. B. Pläne wie bisher) – ab Werk 37
  zeilenNummern?: boolean;                      // vorn die laufende Nummer der Zeile (wie in Excel)
  festeSpalten?: string[];                      // diese Spalten (vorn) bleiben beim waagerechten Rollen stehen
  excel?: ExcelBedienung;                       // Bedienung wie in Excel: Bereiche markieren, kopieren/einfügen (auch aus Excel), ausfüllen, Kontextmenü
}) {
  const vorZeichen = (f: Feld, z: Zeile) => <><Objektzeichen objekt={f.name === p.modell.anzeigeFeld ? p.modell.name : f.art === 'verweis' && z.werte[f.name] ? f.ziel : undefined} />{f.name === p.modell.anzeigeFeld ? p.vorName?.(z) : undefined}</>;
  const ZEILENHOEHE = () => masz(p.zeilenHoehe ?? ZEILE_AB_WERK);
  const m = p.modell;
  const spalten = spaltenFuer(m, p.spaltenSatz);
  // Gruppen zugeklappt (Stellschraube gruppenKopf): je Tabelle und Spaltensatz gemerkt; statt der Spalten steht ein schmaler Streifen
  const zuSchluessel = `bp_gruppen_zu_${m.name}_${p.spaltenSatz?.id ?? ''}`;
  const [zu, setZu] = createSignal<string[]>(holen<string[]>(zuSchluessel, []));
  const gruppeSchalten = (g: string) => { const n = zu().includes(g) ? zu().filter((x) => x !== g) : [...zu(), g]; setZu(n); merken(zuSchluessel, n); };
  const streifen = (g: string): Feld => ({ name: `__zu_${g}`, titel: '', art: 'text', gruppe: g, breite: 18 });
  /** Was gezeigt wird: die sichtbaren Spalten, zugeklappte Gruppen als ein Streifen. */
  const gezeigt = createMemo((): Feld[] => {
    if (!p.gruppenKopf || !zu().length) return spalten.sichtbare();
    const aus: Feld[] = [];
    for (const f of spalten.sichtbare()) { const g = f.gruppe ?? ''; if (!zu().includes(g)) aus.push(f); else if (aus[aus.length - 1]?.name !== `__zu_${g}`) aus.push(streifen(g)); }
    return aus;
  });
  const istStreifen = (f: Feld) => f.name.startsWith('__zu_');
  /** Gruppen der gezeigten Spalten nacheinander (für die Kopfzeile darüber). */
  // ---- Bedienung wie in Excel (Stellschraube excel): Bereich aus Zeile × Spalte, die Ecke „ende“ ist die aktive Zelle ----
  const nutz = createMemo(() => gezeigt().filter((f) => !f.name.startsWith('__zu_')));   // markierbare Spalten
  const [anker, setAnker] = createSignal<{ r: number; c: number } | null>(null);
  const [ende, setEnde] = createSignal<{ r: number; c: number } | null>(null);
  const bereich = () => { const a = anker(), e = ende(); return a && e ? { r1: Math.min(a.r, e.r), r2: Math.max(a.r, e.r), c1: Math.min(a.c, e.c), c2: Math.max(a.c, e.c) } : null; };
  const imBereich = (r: number, c: number) => { const b = bereich(); return !!b && r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2 && (b.r1 !== b.r2 || b.c1 !== b.c2); };
  const [fuellZiel, setFuellZiel] = createSignal<number | null>(null);   // Ausfüllkästchen: bis zu welcher Zeile
  let ziehen: 'markieren' | 'fuellen' | null = null;
  // Stellschraube zeileDateien: Dateien vom Rechner auf eine Zeile – die Zeile unter dem Zeiger ist markiert
  const [dateiZeile, setDateiZeile] = createSignal('');
  const mitDateien = (e: DragEvent) => dateienVomRechner(e.dataTransfer);
  const dateienZiel = (z: Zeile) => ({
    onDragOver: (e: DragEvent) => { if (!mitDateien(e)) return; e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; setDateiZeile(z.id); },
    onDragLeave: (e: DragEvent) => { if (!(e.currentTarget as Element).contains(e.relatedTarget as Node | null) && dateiZeile() === z.id) setDateiZeile(''); },
    onDrop: (e: DragEvent) => { setDateiZeile(''); if (!mitDateien(e)) return; e.preventDefault(); e.stopPropagation(); p.zeileDateien!(z, [...e.dataTransfer!.files]); },
  });
  const zellText = (z: Zeile, f: Feld) => { const w = z.werte[f.name]; return f.art === 'ja_nein' ? (w ? 'x' : '') : anzeige(f, w); };
  const gehe = (r: number, c: number, erweitern = false) => {
    const l = sortiert(); r = Math.max(0, Math.min(l.length - 1, r)); c = Math.max(0, Math.min(nutz().length - 1, c));
    if (!erweitern || !anker()) setAnker({ r, c }); setEnde({ r, c });
    const z = l[r], f = nutz()[c]; if (z && f) { setZelle({ id: z.id, feld: f.name }); if (p.gewaehlt !== z.id) waehle(z); }
  };
  const bereichZellen = () => { const b = bereich(), l = sortiert(), sp = nutz(); return b ? l.slice(b.r1, b.r2 + 1).map((z) => ({ z, felder: sp.slice(b.c1, b.c2 + 1) })) : []; };
  const kopieren = () => alsTabellenText(bereichZellen().map(({ z, felder }) => felder.map((f) => zellText(z, f))));
  const leeren = () => { const a = bereichZellen().flatMap(({ z, felder }) => felder.map((f) => ({ z, f, text: '' }))); if (a.length) p.excel!.onZellen(a, 'Inhalte löschen'); };
  const einfuegen = (text: string) => {
    const b = bereich(); if (!b) return;
    const daten = tabellenText(text), l = sortiert(), sp = nutz();
    // ein Wert in einen größeren Bereich: überall hinein (wie Excel)
    const einer = daten.length === 1 && daten[0]!.length === 1;
    const hoehe = einer ? b.r2 - b.r1 + 1 : daten.length, breite_ = einer ? b.c2 - b.c1 + 1 : Math.max(...daten.map((d) => d.length));
    const a: { z: Zeile; f: Feld; text: string }[] = [], neu: Record<string, string>[] = [];
    for (let i = 0; i < hoehe; i++) {
      const z = l[b.r1 + i], werte: Record<string, string> = {};
      for (let k = 0; k < breite_; k++) { const f = sp[b.c1 + k]; if (!f) continue; const t = einer ? daten[0]![0]! : daten[i]?.[k] ?? ''; if (z) a.push({ z, f, text: t }); else werte[f.name] = t; }
      if (!z && Object.values(werte).some(Boolean)) neu.push(werte);
    }
    if (a.length) p.excel!.onZellen(a, 'Einfügen');
    if (neu.length) p.excel!.onNeueZeilen?.(neu);
    setAnker({ r: b.r1, c: b.c1 }); setEnde({ r: Math.min(l.length + neu.length, b.r1 + hoehe) - 1, c: Math.min(sp.length, b.c1 + breite_) - 1 });
  };
  /** Ausfüllen: nach unten (oberste Zeile des Bereichs) oder rechts (linke Spalte); mit Reihe (Ausfüllkästchen) zählt es hoch. */
  const ausfuellen = (richtung: 'unten' | 'rechts', reihe = false, bisZeile?: number) => {
    const b = bereich(); if (!b) return; const l = sortiert(), sp = nutz(), a: { z: Zeile; f: Feld; text: string }[] = [];
    if (richtung === 'unten') {
      const quelle = reihe ? l.slice(b.r1, b.r2 + 1) : [l[b.r1]!], ziel = reihe ? l.slice(b.r2 + 1, (bisZeile ?? b.r2) + 1) : l.slice(b.r1 + 1, b.r2 + 1);
      for (const f of sp.slice(b.c1, b.c2 + 1)) { const werte = reihe ? reiheFortsetzen(quelle.map((z) => zellText(z, f)), ziel.length) : ziel.map(() => zellText(quelle[0]!, f)); ziel.forEach((z, i) => a.push({ z, f, text: werte[i]! })); }
      if (reihe && bisZeile !== undefined) setEnde({ r: bisZeile, c: b.c2 });
    } else for (const z of l.slice(b.r1, b.r2 + 1)) { const t = zellText(z, sp[b.c1]!); for (const f of sp.slice(b.c1 + 1, b.c2 + 1)) a.push({ z, f, text: t }); }
    if (a.length) p.excel!.onZellen(a, richtung === 'unten' ? 'Nach unten ausfüllen' : 'Nach rechts ausfüllen');
  };
  // ohne Zugriff auf die Zwischenablage (Browser fragt nicht oder lehnt ab) sagen wir es – sonst wäre z. B. Ausgeschnittenes still weg
  const ablageFehler = () => hinweis('Kein Zugriff auf die Zwischenablage – bitte im Browser erlauben.', { art: 'fehler' });
  const zwischenablage = (t: string) => navigator.clipboard.writeText(t).then(() => true, () => { ablageFehler(); return false; });
  const excelMenue = (z: Zeile): Menuepunkt[] => { const b = bereich()!, ids = sortiert().slice(b.r1, b.r2 + 1).map((x) => x.id); return [
    { titel: 'Ausschneiden (Strg+X)', tun: () => { void zwischenablage(kopieren()).then((ok) => { if (ok) leeren(); }); } },
    { titel: 'Kopieren (Strg+C)', tun: () => { void zwischenablage(kopieren()); } },
    { titel: 'Einfügen (Strg+V)', tun: () => { void navigator.clipboard.readText().then(einfuegen, ablageFehler); } },
    { titel: 'Nach unten ausfüllen (Strg+D)', gesperrt: b.r1 === b.r2, tun: () => ausfuellen('unten') },
    { titel: 'Nach rechts ausfüllen (Strg+R)', gesperrt: b.c1 === b.c2, tun: () => ausfuellen('rechts') },
    { titel: 'Inhalte löschen (Entf)', tun: leeren },
    ...(p.excel!.onZeileEinfuegen ? [{ titel: 'Zeile einfügen', tun: () => p.excel!.onZeileEinfuegen!(z) }] : []),
    ...(p.excel!.onDuplizieren ? [{ titel: ids.length > 1 ? `${ids.length} Zeilen duplizieren` : 'Zeile duplizieren', tun: () => p.excel!.onDuplizieren!(ids) }] : []),
    ...(p.excel!.onZeilenLoeschen ? [{ titel: ids.length > 1 ? `${ids.length} Zeilen löschen` : 'Zeile löschen', gefahr: true, tun: () => p.excel!.onZeilenLoeschen!(ids) }] : []),
  ]; };
  onMount(() => { const los = () => { if (ziehen === 'fuellen' && fuellZiel() !== null) ausfuellen('unten', true, fuellZiel()!); ziehen = null; setFuellZiel(null); };
    document.addEventListener('pointerup', los); onCleanup(() => document.removeEventListener('pointerup', los)); });
  const NUMMER = () => masz(38);   // Spalte mit der Zeilennummer
  const nummer = () => (p.zeilenNummern ? NUMMER() : 0);
  // Sortierung: eigene, oder von außen geführt (Stellschraube sort/onSort – z. B. gemeinsam mit den Kacheln derselben Ansicht)
  const [eigen, setEigen] = createSignal<Sortierung>({ feld: m.sortierFeld ?? m.anzeigeFeld, ab: false });
  const sort = () => p.sort?.() ?? eigen();
  const setSort = (f: (s: Sortierung) => Sortierung) => { const n = f(sort()); if (p.onSort) p.onSort(n); else setEigen(n); };
  const [spaltenFeld, setSpaltenFeld] = createSignal<{ x: number; y: number } | null>(null);   // kleines Feld „Spalten“ am Tabellenkopf
  // ohne Mausposition (Knopf ☰): oben rechts an der Tabelle
  const spaltenAuf = (e?: MouseEvent) => { const r = kasten.getBoundingClientRect(); setSpaltenFeld(e ? { x: e.clientX, y: e.clientY } : { x: r.right - 250, y: r.top + 8 }); };
  const [rollen, setRollen] = createSignal({ oben: 0, hoehe: 600 });
  const [platz, setPlatz] = createSignal(0);   // Breite, die die Tabelle hat – kein waagerechtes Rollen in der Standardbreite
  const istGewaehlt = createSelector(() => p.gewaehlt);
  const [inArbeit, setInArbeit] = createSignal<{ id: string; feld: string; fehler?: string; start?: string } | null>(null);
  const [zelle, setZelle] = createSignal<{ id: string; feld: string } | null>(null);   // zuletzt angeklickte Zelle – Tippen schreibt hinein
  const kopfHoehe = () => (filterZeile() ? 71 : 35) + (p.gruppenKopf ? 24 : 0);
  let kasten!: HTMLDivElement;

  // feste Reihenfolge: gilt, bis im Kopf sortiert wird (ohne onSort – mit onSort sortiert außen, z. B. der Server)
  const [kopfSort, setKopfSort] = createSignal<Sortierung | null>(null);
  const zeigt = (): Sortierung | null => (p.reihenfolgeFest && !p.onSort ? kopfSort() : sort());
  const kopfKlick = (feld: string) => {
    if (!p.reihenfolgeFest || p.onSort) { setSort((s) => ({ feld, ab: s.feld === feld ? !s.ab : false })); return; }
    const k = kopfSort(); setKopfSort(k?.feld !== feld ? { feld, ab: false } : k.ab ? null : { feld, ab: true });
  };
  // Filterzeile: von außen gesteuert oder hier – dann zählt der Text, den die Zelle zeigt
  const [eigenerFilter, setEigenerFilter] = createSignal<Record<string, string>>({});
  // ohne eine einzige Zeile gibt es nichts zu filtern (16.12.2026) – die Filterzeile kommt mit der ersten Zeile; ist ein Filter gesetzt, bleibt sie
  const filterZeile = () => !p.ohneFilterzeile && (p.zeilen.length > 0 || Object.values((p.onFilter ? p.filter : eigenerFilter()) ?? {}).some(Boolean));
  const filterText = (f: string) => (p.onFilter ? p.filter?.[f] : eigenerFilter()[f]) ?? '';
  const filterSetzen = (f: string, t: string) => (p.onFilter ? p.onFilter(f, t) : setEigenerFilter({ ...eigenerFilter(), [f]: t }));
  const gefiltert = createMemo(() => {
    const aktiv = p.onFilter ? [] : Object.entries(eigenerFilter()).filter(([, t]) => t.trim()).map(([n, t]) => [m.felder.find((f) => f.name === n), t.trim().toLocaleLowerCase('de')] as const).filter((x): x is readonly [Feld, string] => !!x[0]);
    return aktiv.length ? p.zeilen.filter((z) => aktiv.every(([f, t]) => zellText(z, f).toLocaleLowerCase('de').includes(t))) : p.zeilen;
  });
  const sortiert = createMemo(() => (p.reihenfolgeFest ? (kopfSort() && !p.onSort ? sortieren(gefiltert(), m, kopfSort()!) : gefiltert()) : sortieren(gefiltert(), m, sort())));
  createEffect(() => p.onReihe?.(sortiert().map((z) => z.id)));
  const fenster = createMemo(() => {
    const von = Math.max(0, Math.floor(rollen().oben / ZEILENHOEHE()) - 8);
    const bis = Math.min(sortiert().length, Math.ceil((rollen().oben + rollen().hoehe) / ZEILENHOEHE()) + 8);
    return { von, bis, teil: sortiert().slice(von, bis) };
  });
  createEffect(() => { const f = fenster(); if (p.onEnde && sortiert().length && f.bis >= sortiert().length - 20) untrack(() => p.onEnde!()); });
  const reihe = () => sortiert().map((z) => z.id);
  const HAKEN = () => masz(34);   // Spalte für die Haken der Auswahl
  const haken = () => (p.auswahl ? HAKEN() : 0);   // feste Breite – schmaler werden nur die Spalten
  const summe = createMemo(() => gezeigt().reduce((s, f) => s + (istStreifen(f) ? 18 : spalten.breite(f)), 0));
  // Voreingestellt passen die Spalten in den Platz: zu breite werden alle im selben Verhältnis schmaler – kein waagerechtes Rollen.
  // Hat der Benutzer Breiten gezogen, gelten sie genau wie in Excel; wird die Tabelle breiter als der Platz, rollt sie waagerecht.
  // Schmale Zahlenspalten (Preise, Mengen – bis 120 px) behalten dabei ihre Breite, sonst wird aus „1.234,56“ ein „1.2…“ (08.12.2026, Kataloge:
  // Tief · Mittel · Hoch); schmaler werden die übrigen – solange denen wenigstens ein Drittel bleibt
  // (25.12.2026, Bauteile auf 1.440 px: bei 39 % verschwand die Menge hinter ihrer Belegstufe).
  const starr = (f: Feld) => !istStreifen(f) && f.art === 'zahl' && spalten.breite(f) <= 120;
  const summeStarr = createMemo(() => gezeigt().reduce((s, f) => s + (starr(f) ? spalten.breite(f) : 0), 0));
  const eng = () => !spalten.eigeneBreiten() && !!platz() && summe() + haken() + nummer() > platz() && !stehend().length;
  const schonend = () => eng() && summe() > summeStarr() && (platz() - haken() - nummer() - summeStarr()) / (summe() - summeStarr()) >= 1 / 3;
  const faktor = () => (!eng() ? 1 : schonend() ? (platz() - haken() - nummer() - summeStarr()) / (summe() - summeStarr()) : (platz() - haken() - nummer()) / summe());
  const spaltenbreite = (f: Feld) => (istStreifen(f) ? 18 : schonend() && starr(f) ? spalten.breite(f) : spalten.breite(f) * faktor());
  const breite = () => gezeigt().reduce((s, f) => s + spaltenbreite(f), 0) + haken() + nummer();
  // feste Spalten: bleiben beim waagerechten Rollen stehen – ab Werk die Stellschraube festeSpalten, in der Spaltenwahl per 📌 „bis hier“ (09.12.2026)
  const stehend = createMemo(() => { const bis = spalten.stehtBis(), vorn = gezeigt().map((f) => f.name);
    if (bis === null) return [];
    if (bis !== undefined && vorn.includes(bis)) return vorn.slice(0, vorn.indexOf(bis) + 1);
    const aus: string[] = []; for (const n of vorn) { if (!p.festeSpalten?.includes(n)) break; aus.push(n); } return aus; });
  const links = createMemo(() => { const aus: Record<string, number> = {}; let x = haken() + nummer();
    for (const f of gezeigt()) { if (!stehend().includes(f.name)) break; aus[f.name] = x; x += spaltenbreite(f); } return aus; });
  const letzteFeste = () => Object.keys(links()).pop();
  // an der Grenze der festen Spalten geteilt (09.12.2026): der feste Teil einer Gruppe steht beim Rollen mit seinen Spalten still, sonst rollte
  // „Lage“ über Nr./Geschoss/Raum weg und darunter schimmerte die Tabelle durch
  const gruppenZeile = createMemo(() => { const aus: { titel: string; n: number; zu: boolean; fest?: string; letzte?: boolean; weiter?: boolean }[] = [];
    for (const f of gezeigt()) { const g = f.gruppe ?? '', l = aus[aus.length - 1], fs = links()[f.name] !== undefined ? f.name : undefined;
      if (l && l.titel === g && !!l.fest === !!fs) { l.n++; if (fs) l.letzte = fs === letzteFeste(); } else aus.push({ titel: g, n: 1, zu: istStreifen(f), fest: fs, letzte: !!fs && fs === letzteFeste(), weiter: !!l && l.titel === g }); }   // weiter: der rollende Rest einer geteilten Gruppe – ohne Beschriftung
    return aus; });
  // z-Ebene über die Klasse (feste-spalte): im Kopf liegen die festen Zellen über den rollenden (inline gesetzt lag „Raum“ über „Nr.“)
  const fest = (f: Feld) => (links()[f.name] !== undefined ? { position: 'sticky' as const, left: `${links()[f.name]}px` } : undefined);
  /** Zeilennummer steht beim waagerechten Rollen rechts neben dem Haken (beide fest, sonst rollten Inhalte unter die festen Spalten) */
  const nummerLinks = () => ({ left: `${haken()}px` });

  const waehle = (z: Zeile | undefined) => {
    if (!z) return;
    p.onWahl(z.id);
    const oben = sortiert().indexOf(z) * ZEILENHOEHE(), kopf = kopfHoehe();
    if (handy()) return;   // am Handy rollt die Seite – angetippt wird ohnehin, was zu sehen ist; nichts springt
    if (oben < kasten.scrollTop) kasten.scrollTop = oben;
    else if (oben + ZEILENHOEHE() + kopf > kasten.scrollTop + kasten.clientHeight) kasten.scrollTop = oben + ZEILENHOEHE() + kopf - kasten.clientHeight;
  };
  onMount(() => {
    // am Handy rollt die ganze Seite (wie bisher): die sichtbaren Zeilen rechnen mit dem Fenster statt mit dem eigenen Kasten
    const seite = () => { if (handy()) setRollen({ oben: Math.max(0, -kasten.getBoundingClientRect().top), hoehe: innerHeight }); };
    addEventListener('scroll', seite, { passive: true }); addEventListener('resize', seite); seite();
    onCleanup(() => { removeEventListener('scroll', seite); removeEventListener('resize', seite); });
    const b = new ResizeObserver(() => { if (!handy()) setRollen((r) => ({ ...r, hoehe: kasten.clientHeight })); setPlatz(kasten.clientWidth); });
    b.observe(kasten);
    onCleanup(() => b.disconnect());
    p.steuer?.({
      spaltenEinstellen: () => spaltenAuf(),
      fokus: () => kasten.focus(),
      ersteWaehlen: () => { kasten.scrollTop = 0; if (!sortiert().some((z) => z.id === p.gewaehlt)) waehle(sortiert()[0]); },
      // so, wie die Tabelle gerade aussieht: gezeigte Spalten in ihrer Reihenfolge, gefilterte Zeilen in ihrer Sortierung
      alsZeilen: (ids) => [spalten.sichtbare().map((f) => f.titel), ...sortiert().filter((z) => !ids || ids.has(z.id)).map((z) => spalten.sichtbare().map((f) => excelWert(f, z.werte[f.name])))],
    });
  });

  const tasten = (e: KeyboardEvent) => {
    if (tasteAusFenster(e)) return;   // Spaltenfeld, Dialoge und Menüs in der Tabelle behalten ihre Tasten
    if (p.excel && ende() && !inArbeit()) {
      const en = ende()!, strg = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      const schritt: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [e.shiftKey ? -1 : 1, 0], Tab: [0, e.shiftKey ? -1 : 1] };
      if (e.key in schritt && !strg) { e.preventDefault(); const [dr, dc] = schritt[e.key]!; gehe(en.r + dr, en.c + dc, e.shiftKey && e.key.startsWith('Arrow')); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); leeren(); return; }
      if (strg && k === 'd') { e.preventDefault(); ausfuellen('unten'); return; }
      if (strg && k === 'r') { e.preventDefault(); ausfuellen('rechts'); return; }
      if (e.key === 'Escape' && bereich() && (bereich()!.r1 !== bereich()!.r2 || bereich()!.c1 !== bereich()!.c2)) { e.preventDefault(); setAnker(en); return; }
    }
    const l = sortiert();
    const i = l.findIndex((z) => z.id === p.gewaehlt);
    const seite = Math.max(1, Math.floor(kasten.clientHeight / ZEILENHOEHE()) - 2);
    const schritt: Record<string, number> = { ArrowDown: i + 1, ArrowUp: i - 1, PageDown: i + seite, PageUp: i - seite, Home: 0, End: l.length - 1 };
    if (e.key in schritt) { e.preventDefault(); waehle(l[Math.max(0, Math.min(l.length - 1, schritt[e.key]!))]); }
    else if (e.key === 'Enter' && l[i] && p.onOeffnen) { e.preventDefault(); p.onOeffnen(l[i]); }
    else if (e.key === 'F2' && l[i]) { const f = (zelle()?.id === l[i].id && spalten.sichtbare().find((x) => x.name === zelle()!.feld && inZelle(x))) || spalten.sichtbare().find((x) => p.onZelle && inZelle(x)); if (f && p.onZelle) { e.preventDefault(); setInArbeit({ id: l[i].id, feld: f.name }); } }
    else if (e.key === ' ' && l[i] && p.onZelle && zelle()?.id === l[i].id) {   // Leertaste schaltet Ja/Nein in der angeklickten Zelle
      const f = m.felder.find((x) => x.name === zelle()!.feld); if (f?.art === 'ja_nein' && !f.nurLesen && !p.zelle?.(f, l[i])) { e.preventDefault(); p.onZelle(l[i], f, l[i].werte[f.name] !== true); } }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && l[i] && p.onZelle && zelle()?.id === l[i].id) {   // Zelle angeklickt und tippen
      const f = m.felder.find((x) => x.name === zelle()!.feld); if (f && inZelle(f) && f.art !== 'datum') { e.preventDefault(); setInArbeit({ id: l[i].id, feld: f.name, start: e.key }); } }
    else if (e.key === 'Delete' && l[i] && p.onLoeschen) { e.preventDefault(); const z = l[i]; waehle(l[i + 1] ?? l[i - 1]); p.onLoeschen(z); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && p.auswahl) { e.preventDefault(); p.auswahl.alle(reihe(), true); }
    else if (e.key === 'Escape' && p.auswahl?.anzahl()) { e.preventDefault(); p.auswahl.leeren(); }
    else if (e.key === 'Escape' && p.gewaehlt) { e.preventDefault(); p.onWahl(null); }
    else if (e.key === '/' && p.onSuche) { e.preventDefault(); p.onSuche(); }
  };

  // ---- Bearbeiten in der Zelle ----
  const zeigen = (f: Feld, w: Wert | undefined) => (w === null || w === undefined ? '' : typeof w === 'number' ? String(w).replace('.', ',') : f.art === 'datum' ? datumText(w) : String(w));
  // Der erste Klick eines Doppelklicks wählt die Zeile – dabei kann die Karte aufgehen und die Spalten rücken.
  // Gemeint ist die Zelle des ersten Klicks, deshalb wird sie gemerkt.
  const doppelklick = (z: Zeile) => (p.onDoppelklick ?? p.onOeffnen)?.(z);
  /** Übernimmt die Eingabe. weiter: +1/-1 = danach die nächste/vorige schreibbare Zelle der Zeile öffnen (Tab). */
  const fertig = (z: Zeile, f: Feld, feld: HTMLInputElement, weiter = 0) => {
    if (inArbeit()?.id !== z.id || inArbeit()?.feld !== f.name) return;   // schon weitergezogen (Tab) oder abgebrochen
    const iso = f.art === 'datum' ? datumAusText(feld.value) : feld.value;   // Datum wie man es schreibt (27.11.26, +1w) → JJJJ-MM-TT
    const fehler = feld.value === zeigen(f, z.werte[f.name]) ? undefined : iso === null ? 'Bitte ein Datum eintragen (TT.MM.JJJJ)' : p.onZelle!(z, f, iso);
    if (fehler) { setInArbeit({ id: z.id, feld: f.name, fehler }); feld.focus(); return; }
    const reihe = spalten.sichtbare().filter((x) => inZelle(x));
    const naechste = weiter ? reihe[reihe.indexOf(f) + weiter] : undefined;
    setInArbeit(naechste ? { id: z.id, feld: naechste.name } : null);
    if (!naechste) kasten.focus();
  };
  const eingabeTaste = (e: KeyboardEvent, z: Zeile, f: Feld) => {
    e.stopPropagation();
    const feld = e.currentTarget as HTMLInputElement;
    if (e.key === 'Enter') { e.preventDefault(); fertig(z, f, feld); }
    else if (e.key === 'Tab') { e.preventDefault(); fertig(z, f, feld, e.shiftKey ? -1 : 1); }
    else if (e.key === 'Escape') { e.preventDefault(); setInArbeit(null); kasten.focus(); }
  };

  // Bevor zum ersten Mal eine Breite gesetzt wird, bleiben alle Spalten so breit, wie sie gerade zu sehen sind – nichts springt
  const festhalten = () => spalten.festhaltenAus(kasten);   // die Breiten, wie sie zu sehen sind (gestreckt auf die Fensterbreite)
  // Vorläufige Summe unten: je Menge mit Einheitsfeld (Stellschraube „einheit“ im Datenmodell) über alle gezeigten Zeilen –
  // eine Summe, wenn die Einheiten passen; sonst „Einheiten gemischt“ mit den Summen je Einheit im Hinweis.
  const summenSpalten = createMemo(() => spalten.sichtbare().filter((f) => f.art === 'zahl' && f.einheit));
  /** Eine Menge steht mit ihrer Einheit da, solange die Einheit keine eigene Spalte hat. */
  const mitEinheit = (f: Feld, z: Zeile) => { const t = anzeige(f, z.werte[f.name]), e = f.einheit && t && !spalten.sichtbare().some((x) => x.name === f.einheit) ? String(z.werte[f.einheit] ?? '') : ''; return e ? `${t} ${einheitText(f, e)}` : t; };
  const einheitText = (f: Feld, e: string) => { const ef = m.felder.find((x) => x.name === f.einheit); return ef ? anzeige(ef, e) || e : e; };
  // Summe je Spalte (Stellschraube summe): eine Zeile unter den gezeigten Zeilen, in der Reihenfolge der gewählten Spalten
  const spaltenSumme = () => <tr class="summenzeile spaltensumme"><Show when={p.auswahl}><td /></Show><Show when={p.zeilenNummern}><td /></Show>
    <For each={gezeigt()}>{(f, i) => { const w = () => p.summe!(f, sortiert()); return <td classList={{ zahl: f.art === 'zahl' }}>{w() ?? (i() === 0 ? 'Summe' : '')}</td>; }}</For></tr>;
  const summenZeile = () => {
    const werte = sortiert().map((z) => unwrap(z).werte);
    // über die ganze Breite: eine schmale Mengenspalte schneidet die Zahl sonst ab
    const teile = () => summenSpalten().map((f) => {
      const l = mengenSumme(werte, f);
      return l.length === 1 ? `${f.titel} ${anzeige(f, l[0]!.summe)} ${einheitText(f, l[0]!.einheit)}`.trim()
        : l.length ? `${f.titel}: Einheiten gemischt (${l.map((x) => `${anzeige(f, x.summe)} ${einheitText(f, x.einheit)}`.trim()).join(' · ')})` : '';
    }).filter(Boolean);
    return (
      <tr class="summenzeile">
        <td colSpan={gezeigt().length + (p.auswahl ? 1 : 0) + (p.zeilenNummern ? 1 : 0)}><span>Summe ({werte.length})</span><For each={teile()}>{(t) => <b>{t}</b>}</For></td>
      </tr>
    );
  };
  // Doppelklick auf eine Trennlinie: alle Spalten so breit wie ihr längster Inhalt (alle Zeilen, nicht nur die sichtbaren)
  const passend = () => {
    const zelle = kasten.querySelector('tbody td:not(.haken-zelle)') ?? kasten;
    // was eine Zelle außer dem Text zeigt (Symbol, Abstand eines Bausteins) – an den gezeigten Zeilen gemessen
    const sp = spalten.sichtbare(), gezeigt = sortiert().slice(fenster().von), zellen: Parameters<typeof zusatzMessen>[0] = [];
    kasten.querySelectorAll('tbody tr:not([aria-hidden]):not(.summenzeile)').forEach((tr, k) => tr.querySelectorAll('td:not(.haken-zelle)').forEach((td, i) => {
      const f = sp[i], z = gezeigt[k]; if (f && z) zellen.push({ spalte: f.name, el: td, text: anzeige(f, unwrap(z).werte[f.name]) });
    }));
    const zusatz = zusatzMessen(zellen, getComputedStyle(zelle).font);
    spalten.allePassend((n) => { const f = sp.find((x) => x.name === n)!; return sortiert().map((z) => anzeige(f, unwrap(z).werte[n])); },
      getComputedStyle(zelle).font, `600 13px ${getComputedStyle(kasten).fontFamily}`, zusatz);
  };

  return (
    <>
      <div class="tabelle-rollen" classList={{ excel: !!p.excel }} tabindex="0" ref={kasten} onKeyDown={tasten}
        onCopy={(e) => { if (!p.excel || !bereich() || inArbeit()) return; e.preventDefault(); e.clipboardData?.setData('text/plain', kopieren()); }}
        onCut={(e) => { if (!p.excel || !bereich() || inArbeit()) return; e.preventDefault(); e.clipboardData?.setData('text/plain', kopieren()); leeren(); }}
        onPaste={(e) => { if (!p.excel || !bereich() || inArbeit()) return; e.preventDefault(); einfuegen(e.clipboardData?.getData('text/plain') ?? ''); }} onScroll={() => { if (!handy()) setRollen({ oben: kasten.scrollTop, hoehe: kasten.clientHeight }); }}>
        <table class="tabelle" classList={{ "mit-gruppen": !!p.gruppenKopf, 'eigene-breiten': spalten.eigeneBreiten() }} style={{ width: `${breite()}px`, ...(p.zeilenHoehe ? { '--zeile': String(p.zeilenHoehe) } : {}) }}>
          <colgroup><Show when={p.auswahl}><col style={{ width: `${HAKEN()}px` }} /></Show><Show when={p.zeilenNummern}><col style={{ width: `${NUMMER()}px` }} /></Show><For each={gezeigt()}>{(f) => <col style={{ width: `${spaltenbreite(f)}px` }} />}</For></colgroup>
          <thead>
          <Show when={p.gruppenKopf}>
            <tr class="gruppenkopf">
              <Show when={p.auswahl}><th class="haken-zelle" /></Show><Show when={p.zeilenNummern}><th class="nummer-zelle" style={nummerLinks()} /></Show>
              <For each={gruppenZeile()}>{(g) => <th colSpan={g.n} style={g.fest ? { position: 'sticky', left: `${links()[g.fest]}px` } : undefined} classList={{ zu: g.zu, 'feste-spalte': !!g.fest, 'feste-letzte': !!g.letzte }} title={g.zu ? `${g.titel} wieder aufklappen` : `${g.titel} – Klick klappt die Gruppe zu`}>
                <button type="button" onClick={() => gruppeSchalten(g.titel)} aria-expanded={!g.zu} aria-label={g.weiter ? g.titel : undefined}>{g.zu ? '▸' : g.weiter ? '' : g.titel}</button></th>}</For>
            </tr>
          </Show>
          <tr onContextMenu={(e) => { e.preventDefault(); spaltenAuf(e); }}>
            <Show when={p.auswahl}>{(a) => <th class="haken-zelle" rowSpan={filterZeile() ? 2 : 1}><KopfHaken auswahl={a()} reihe={reihe} /></th>}</Show>
            <Show when={p.zeilenNummern}><th class="nummer-zelle" style={nummerLinks()} rowSpan={filterZeile() ? 2 : 1} /></Show>
            <For each={gezeigt()}>{(f) => istStreifen(f) ? <th class="streifen" /> : (
              <th style={fest(f)} classList={{ zahl: f.art === 'zahl', 'feste-spalte': links()[f.name] !== undefined, 'feste-letzte': f.name === letzteFeste() }} aria-sort={zeigt()?.feld === f.name ? (zeigt()!.ab ? 'descending' : 'ascending') : 'none'} {...spalten.ziehbar(f.name)}>
                <button onClick={() => kopfKlick(f.name)}>
                  <span title={f.kurz ? f.titel : undefined}>{f.kurz ?? f.titel}</span><span class="pfeil">{zeigt()?.feld === f.name ? (zeigt()!.ab ? '▼' : '▲') : ''}</span>
                </button>
                <i class="griff" {...spalten.griff(f.name, { vorher: festhalten, passend })} />
              </th>
            )}</For>
          </tr>
          <Show when={filterZeile()}>
            <tr class="filterzeile">
              <For each={gezeigt()}>{(f) => istStreifen(f) ? <th class="streifen" /> : (
                <th style={fest(f)} classList={{ 'feste-spalte': links()[f.name] !== undefined, 'feste-letzte': f.name === letzteFeste() }}><FilterFeld f={f} text={filterText(f.name)} werte={() => p.filterWerte?.(f) ?? [...new Set(p.zeilen.map((z) => zellText(z, f)).filter(Boolean))]} onText={(t) => filterSetzen(f.name, t)} onFest={p.onFilterFest ? (t) => p.onFilterFest!(f.name, t) : undefined}
                  onWeiter={() => { kasten.focus(); if (!sortiert().some((z) => z.id === p.gewaehlt)) waehle(sortiert()[0]); }} /></th>
              )}</For>
            </tr>
          </Show>
          </thead>
          <tbody>
            <tr aria-hidden="true" style={{ height: `${fenster().von * ZEILENHOEHE()}px` }} />
            <For each={fenster().teil}>{(z, i) => { const lang = langTippen(p.auswahl, z.id); return (
              <tr classList={{ ...p.zeilenKlasse?.(z), gewaehlt: istGewaehlt(z.id), markiert: !!p.auswahl?.hat(z.id), 'datei-ziel': dateiZeile() === z.id }} draggable={!!p.ziehen && !p.excel} onDragStart={(e) => p.ziehen?.(z, e)}
                {...(p.zeileDateien ? dateienZiel(z) : {})}
                onClick={(e) => { if (lang.schlucken(e)) return; if ((!p.excel || (e.target as Element).closest('.haken-zelle')) && auswahlKlick(p.auswahl, e, z.id, reihe)) return; p.onWahl(z.id); }}
                onPointerDown={lang.onPointerDown} onPointerMove={lang.onPointerMove} onPointerUp={lang.onPointerUp} onPointerCancel={lang.onPointerCancel}
                onContextMenu={(e) => { lang.onContextMenu(e); if (e.defaultPrevented) return; if (p.excel && bereich()) { e.preventDefault(); zeigeMenue(e, excelMenue(z)); return; } if (p.auswahl?.hat(z.id) && p.auswahlMenue) { e.preventDefault(); p.auswahlMenue(e); return; } if (!p.zeilenMenue) return; p.onWahl(z.id); zeigeMenue(e, p.zeilenMenue(z)); }}>
                <Show when={p.auswahl}>{(a) => <td class="haken-zelle"><WahlHaken auswahl={a()} id={z.id} name={objektname(m, z.werte)} reihe={reihe} /></td>}</Show>
                <Show when={p.zeilenNummern}><td class="nummer-zelle" style={nummerLinks()} onPointerDown={(e) => { if (!p.excel || e.button !== 0) return; const r = fenster().von + i(); if (e.shiftKey && anker()) setEnde({ r, c: nutz().length - 1 }); else { setAnker({ r, c: 0 }); setEnde({ r, c: nutz().length - 1 }); } ziehen = 'markieren'; }}
                  onPointerEnter={(e) => { if (ziehen === 'markieren' && e.buttons & 1) setEnde({ r: fenster().von + i(), c: nutz().length - 1 }); }}>{fenster().von + i() + 1}</td></Show>
                <For each={gezeigt()}>{(f) => istStreifen(f) ? <td class="streifen" /> : (
                  <td style={fest(f)} class={z.herkunft?.[f.name] ? `herkunft-${z.herkunft[f.name]}` : undefined} classList={{ zahl: f.art === 'zahl', 'feste-spalte': links()[f.name] !== undefined, 'feste-letzte': f.name === letzteFeste(), 'in-arbeit': inArbeit()?.id === z.id && inArbeit()?.feld === f.name, 'aktiv-zelle': zelle()?.id === z.id && zelle()?.feld === f.name && istGewaehlt(z.id) && !inArbeit(),
                      'im-bereich': !!p.excel && imBereich(fenster().von + i(), nutz().indexOf(f)), 'fuell-ziel': fuellZiel() !== null && !!bereich() && fenster().von + i() > bereich()!.r2 && fenster().von + i() <= fuellZiel()! && nutz().indexOf(f) >= bereich()!.c1 && nutz().indexOf(f) <= bereich()!.c2 }}
                    title={z.herkunft?.[f.name] ? HERKUNFT[z.herkunft[f.name]!] : undefined}
                    onMouseDown={(e) => { if (e.detail > 1) e.preventDefault(); }}   /* Doppelklick öffnet den Eintrag – kein Wort markieren */
                    onPointerDown={(e) => { if (!p.excel || e.button !== 0 || inArbeit()) return; const r = fenster().von + i(), c = nutz().indexOf(f); if (e.shiftKey && anker()) { e.preventDefault(); setEnde({ r, c }); } else { setAnker({ r, c }); setEnde({ r, c }); } ziehen = 'markieren'; }}
                    onPointerEnter={(e) => { if (!p.excel || !(e.buttons & 1)) return; const r = fenster().von + i(); if (ziehen === 'markieren') setEnde({ r, c: nutz().indexOf(f) }); else if (ziehen === 'fuellen' && bereich()) setFuellZiel(r > bereich()!.r2 ? r : null); }}
                    onClick={() => setZelle({ id: z.id, feld: f.name })} onDblClick={() => { if (p.excel && p.onZelle && inZelle(f)) setInArbeit({ id: z.id, feld: f.name }); else doppelklick(z); }}>
                    <Show when={p.excel && bereich() && fenster().von + i() === bereich()!.r2 && nutz().indexOf(f) === bereich()!.c2 && !inArbeit()}>
                      <i class="fuellgriff" title="Ziehen: nach unten ausfüllen (Zahlen und Nummern zählen hoch) · Doppelklick: bis zur letzten Zeile" onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); ziehen = 'fuellen'; }}
                        onDblClick={(e) => { e.stopPropagation(); ziehen = null; setFuellZiel(null); const bis = sortiert().length - 1; if (bis > bereich()!.r2) ausfuellen('unten', true, bis); }} />
                    </Show>
                    <Show when={inArbeit()?.id === z.id && inArbeit()?.feld === f.name} fallback={p.zelle?.(f, z) ?? (f.art === 'schlagworte' ? <span class="marken"><For each={woerter(String(z.werte[f.name] ?? ''))}>{(w) => <span class="marke-klein">{w}</span>}</For></span> : <><Verbinden f={f} w={z.werte[f.name]} /><Show when={hatStufe(z, f.name)} fallback={<>{vorZeichen(f, z)}{mitEinheit(f, z)}</>}><WertMitBeleg zeile={z} feld={f.name} vor={vorZeichen(f, z)}>{mitEinheit(f, z)}</WertMitBeleg></Show></>)}>
                      <input ref={(el) => fokus(el, () => { if (inArbeit()?.start === undefined) el.select?.(); })} type="text" placeholder={f.art === 'datum' ? 'TT.MM.JJJJ' : undefined} inputMode={f.art === 'zahl' ? 'decimal' : undefined} value={inArbeit()?.start ?? zeigen(f, z.werte[f.name])}
                        aria-label={f.titel} aria-invalid={!!inArbeit()?.fehler} title={inArbeit()?.fehler} classList={{ falsch: !!inArbeit()?.fehler }}
                        onKeyDown={(e) => eingabeTaste(e, z, f)} onBlur={(e) => fertig(z, f, e.currentTarget)} onClick={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()} />
                    </Show>
                  </td>
                )}</For>
              </tr>); }}</For>
            <tr aria-hidden="true" style={{ height: `${(sortiert().length - fenster().bis) * ZEILENHOEHE()}px` }} />
          </tbody>
          <Show when={p.summe ? spaltenSumme() : summenSpalten().length && sortiert().length > 1 ? summenZeile() : undefined}>{(fuss) => <tfoot>{fuss()}</tfoot>}</Show>
        </table>
        <Show when={!sortiert().length}><div class="leer">{p.leer}</div></Show>
      </div>
      <Show when={spaltenFeld()}>{(o) => <Spaltenfeld spalten={spalten} ort={o()} onZu={() => setSpaltenFeld(null)} stehend={stehend} />}</Show>
    </>
  );
}

