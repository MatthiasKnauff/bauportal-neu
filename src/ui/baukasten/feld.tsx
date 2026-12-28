// Baustein „Feld“: ein Eingabefeld, erzeugt aus der Feldbeschreibung im Datenmodell.
import { Schlagworte, vorkommen } from './schlagworte';
import { For, Match, Show, Switch, createEffect, createMemo, createSignal, createUniqueId, type JSX } from 'solid-js';
import { gilt, keineVon, type Feld, type ObjektModell, type Wert, type Werte } from '../../kern/modell';
import { HERKUNFT, type Zeile } from '../../kern/befehl';
import { ebenenFeld, geerbt } from '../../kern/erben';
import { feldtext } from '../../kern/druck';
import { ausfuehrenMehrere, ebenenWerte, feldWerte, gemerkt, lebende, objektname, sicht, verweisname } from '../unterbau/abgleich';
import { darf, ich, modell, neueKennung } from '../unterbau/api';
import { Auswahlliste } from './auswahlliste';
import { PersonenWahl } from './personenwahl';
import { Datumsfeld } from './datum';
import { geltendeVersion } from '../unterbau/versionswahl';
import { hinweis } from '../unterbau/meldungen';
import { vorschlagsliste } from './vorschlagsliste';
import { kiAn, kiOeffnen } from './ki';
import { setNeuAuftrag } from './neuimfenster';
import { fokus } from './fokus';
import { Knopfreihe } from './knopfreihe';

// Auswahl mit eigenen Werten (wie die Kontaktart im bisherigen Bauportal): die festen Optionen, dann die eigenen, die es
// schon gibt, zuletzt „eigene … “ – das öffnet an derselben Stelle ein Eingabefeld (kein Systemdialog).
const EIGEN = '\u0000eigen';
/** Optionen einer Auswahl, die im Zusammenhang gelten (Stellschraube „wenn“ an der Option). */
export const optionenFuer = (f: Feld, zusammenhang?: Werte) => [
  ...f.optionen!.filter((o) => !o.wenn || gilt({ ...f, wenn: o.wenn }, zusammenhang ?? {})),   // dieselbe Regel wie am Feld (auch Mehrfachfelder wie „Maßnahme“)
  ...weitereOptionen(f)];
/** Stellschraube optionenAus: die Zeilen des Textfelds im einzelnen Eintrag (z. B. eigene Tätigkeiten) – ohne die, die es schon gibt */
function weitereOptionen(f: Feld): NonNullable<Feld['optionen']> {
  if (!f.optionenAus) return [];
  const id = modell(f.optionenAus.objekt).einzeln, da = new Set(f.optionen!.map((o) => o.wert));
  const text = String((id ? sicht[f.optionenAus.objekt]?.[id]?.werte[f.optionenAus.feld] : '') ?? '');
  return [...new Set(text.split('\n').map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 60)).filter((x) => x && !da.has(x)))].map((w) => ({ wert: w, titel: w }));
}
/** Optionen einer Mehrfach-Auswahl: fest aus dem Modell oder – mit „ziel“ – die Einträge des Ziels (z. B. Benutzer:innen); Gewähltes bleibt. */
/** Ab so vielen Möglichkeiten zeigt „mehrfach“ nur die gewählten und eine Auswahl mit Suche zum Hinzufügen */
const MEHRFACH_VIELE = 12;
function mehrfachOptionen(f: Feld, wert: string): { wert: string; titel: string }[] {
  if (!f.ziel) return f.optionen!;
  const da = new Set(wert.split(',').filter(Boolean));
  return Object.values(sicht[f.ziel] ?? {}).filter((z) => (!z.geloescht && z.werte.gesperrt !== true) || da.has(z.id)).map((z) => ({ wert: z.id, titel: verweisname(f.ziel!, z.id) }))
    .sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
}
function EigeneAuswahl(p: { id: string; feld: Feld; wert: string; objekt?: string; gesperrt?: boolean; blass?: boolean; gleichAuf?: () => void; onWert: (w: Wert) => void }) {
  const [eingabe, setEingabe] = createSignal(false);
  const [angefasst, setAngefasst] = createSignal(!!p.gleichAuf);   // die eigenen Werte aller Einträge erst sammeln, wenn jemand die Auswahl öffnet
  const fest = () => p.feld.optionen!.filter((o) => o.wert !== '');
  const eigene = () => {
    const da = new Set(fest().map((o) => o.wert));
    const alle = new Set<string>(p.objekt && angefasst() ? feldWerte(p.objekt, p.feld.name) : []);
    if (p.wert) alle.add(p.wert);
    return [...alle].filter((w) => w && !da.has(w)).sort((a, b) => a.localeCompare(b, 'de'));
  };
  const optionen = () => [...fest(), ...eigene().map((w) => ({ wert: w, titel: w })), ...(p.gesperrt ? [] : [{ wert: EIGEN, titel: p.feld.eigenerWert?.titel ?? `eigene ${p.feld.titel} …` }])];
  const uebernehmen = (t: string) => { setEingabe(false); const w = t.replace(/\s+/g, ' ').trim(); if (w && w !== p.wert) p.onWert(w); p.gleichAuf?.(); };
  return (
    <Show when={eingabe()} fallback={<div class="eigene-auswahl" onPointerDown={() => setAngefasst(true)} onFocusIn={() => setAngefasst(true)} onKeyDown={() => setAngefasst(true)}>
      <Auswahlliste id={p.id} titel={p.feld.titel} optionen={optionen()} wert={p.wert} blass={p.blass} gesperrt={p.gesperrt} voll={!!p.gleichAuf} gleichAuf={!!p.gleichAuf}
        onZu={p.gleichAuf ? () => queueMicrotask(() => { if (!eingabe()) p.gleichAuf!(); }) : undefined} onWert={(w) => (w === EIGEN ? setEingabe(true) : p.onWert(w))} /></div>}>
      <input id={p.id} type="text" maxLength={60} autocomplete="off" placeholder={`${p.feld.eigenerWert?.beispiel ?? `Eigene ${p.feld.titel}, z. B. Planer:in, Versorger`} – Enter übernimmt`} aria-label={`Eigene ${p.feld.titel}`}
        ref={fokus}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); uebernehmen(e.currentTarget.value); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEingabe(false); } }}
        onBlur={(e) => uebernehmen(e.currentTarget.value)} />
    </Show>
  );
}

// Textvorlagen als Karten (Wunsch 09.12.2026, alle Auswahlfelder mit eigenen Werten und langen Texten): der ganze Text statt einer
// abgeschnittenen Zeile; oben der Standard der Ebene darüber („vom Büro“), jederzeit wieder wählbar; zuletzt der eigene Text als Feld.
// Ein Klick wählt – nie muss erst etwas anderes eingetragen werden, um den gewünschten Wert zu bekommen.
export const istTextvorlage = (f: Feld) => f.art === 'auswahl' && !!f.eigeneWerte && !!f.textvorlage;
function TextKarten(p: { id: string; feld: Feld; wert: string; erbe?: { wert: Wert; von?: string }; gesperrt?: boolean; onWert: (w: Wert) => void }) {
  const fest = () => p.feld.optionen!.filter((o) => o.wert !== '');
  const eigenGewaehlt = () => !!p.wert && !fest().some((o) => o.wert === p.wert);
  // der eigene Text bleibt stehen, auch wenn man zwischendurch eine Vorlage wählt – ein Klick holt ihn zurück
  const [eigen, setEigen] = createSignal(eigenGewaehlt() ? p.wert : '');
  createEffect(() => { if (eigenGewaehlt()) setEigen(p.wert); });
  const [schreibt, setSchreibt] = createSignal(false);
  // an als Abfrage (Fehler 15.12.2026: als fester Wert übergeben, zeigte die Karte die Wahl erst nach dem erneuten Öffnen – es sah aus, als ließe sie sich nicht wählen)
  const karte = (an: () => boolean, titel: JSX.Element, tun: () => void) => (
    <button type="button" role="radio" class="textkarte" aria-checked={an()} classList={{ aktiv: an() }} disabled={p.gesperrt && !an()} onClick={() => { if (!p.gesperrt) tun(); }}>{titel}</button>);
  return (
    <div class="textkarten" role="radiogroup" id={p.id} aria-label={p.feld.titel}>
      <Show when={p.erbe?.von}>{karte(() => !p.wert, <span><b>Standard {p.erbe!.von}</b><small>{String(p.erbe!.wert ?? '') || '– nichts –'}</small></span>, () => p.onWert(null))}</Show>
      <For each={fest()}>{(o) => karte(() => p.wert === o.wert, <span>{o.titel}</span>, () => p.onWert(o.wert))}</For>
      <div class="textkarte eigen" classList={{ aktiv: eigenGewaehlt() || schreibt() }}>
        <button type="button" role="radio" class="textkarte-kopf" aria-checked={eigenGewaehlt()} disabled={p.gesperrt} onClick={() => { if (eigen().trim()) p.onWert(eigen().trim()); else setSchreibt(true); }}><b>Eigener Text</b>
          <small>{eigen() && !eigenGewaehlt() ? ' – gemerkt, ein Klick nimmt ihn wieder' : ''}</small></button>
        <Show when={eigenGewaehlt() || schreibt() || eigen()}>
          <textarea rows={2} value={eigen()} readOnly={p.gesperrt} aria-label={`${p.feld.titel}: eigener Text`} placeholder="eigenen Text schreiben …" ref={(el) => { if (schreibt()) queueMicrotask(() => el.focus()); }}
            onInput={(e) => setEigen(e.currentTarget.value)} onChange={(e) => { setSchreibt(false); const t = e.currentTarget.value.replace(/\s+/g, ' ').trim(); if (t && t !== p.wert) p.onWert(t); }} />
        </Show>
      </div>
    </div>
  );
}

// Text mit Wortvervollständigung (Feld „vorschlagen“): beim Tippen die Werte, die an anderen Einträgen schon stehen –
// die häufigsten zuerst, passende Anfänge vorn; bei Listen („Dachdecker, Zimmerer“) für den Teil nach dem letzten Komma.
// Gesammelt wird erst, wenn das Feld den Fokus hat (sonst kostet jede Karte Zeit).
const TRENN = /\s*[,;]\s*/;
function TextVorschlag(p: { id: string; feld: Feld; wert: string; objekt: string; gesperrt?: boolean; sofort?: boolean; onWert: (w: Wert) => void }) {
  const [text, setText] = createSignal(p.wert);
  const v = vorschlagsliste({ eintraege: () => vorschlaege(), nehmen: (x: { wort: string }) => nehmen(x.wort) });
  let feld!: HTMLInputElement;
  // eigene Sätze und ausgeblendete Vorschläge – nur meine (Wunsch 12.12.2026, überall, wo ein Feld Vorschläge macht)
  const schluessel = `${p.objekt}.${p.feld.name}`, klein = (w: string) => w.trim().toLocaleLowerCase('de');
  const meine = createMemo(() => lebende('feld_eintrag').filter((x) => x.werte.feld === schluessel && x.werte.benutzer === ich().id));
  /** Liste aus den Daten (übliche Angaben, dann was schon eingetragen ist), dazu meine Sätze, ohne was ich ausgeblendet habe */
  const alle = () => { const m = meine(), aus = new Set(m.filter((x) => x.werte.aus === true).map((x) => klein(String(x.werte.text)))), da = new Set<string>();
    const liste = [...m.filter((x) => x.werte.aus !== true).map((x) => ({ wort: String(x.werte.text), anzahl: 0 })), ...ausDaten()]
      .filter((x) => { const k = klein(x.wort); if (da.has(k) || aus.has(k)) return false; da.add(k); return true; });
    return liste; };
  /** × an einem Vorschlag: mein Satz geht weg, ein Vorschlag aus den Daten oder eine übliche Angabe wird für mich ausgeblendet (19.12.2026: auch die üblichen – die Liste ist erweiter- und löschbar) */
  const weg = (w: string) => {
    const k = klein(w), eigen = meine().filter((x) => klein(String(x.werte.text)) === k);
    ausfuehrenMehrere([...eigen.map((x) => ({ objekt: 'feld_eintrag', art: 'loeschen' as const, objektId: x.id })),
      { objekt: 'feld_eintrag', art: 'anlegen' as const, objektId: neueKennung(), werte: { benutzer: ich().id, feld: schluessel, text: w.trim(), aus: true } }], `„${w}“ nicht mehr vorschlagen`);
  };
  /** Getipptes merken: als mein Satz (bei Feldern mit üblichen Angaben der ganze Text, sonst je Teil), ein Ausblenden geht dabei weg */
  const merken = (wert: string) => {
    const teile = (p.feld.uebliche ? [wert] : wert.split(TRENN)).map((x) => x.trim()).filter((x) => x && x.length <= 300);
    const befehle = teile.flatMap((t) => { const m = meine().filter((x) => klein(String(x.werte.text)) === klein(t));
      if (m.some((x) => x.werte.aus !== true)) return [];
      return [...m.map((x) => ({ objekt: 'feld_eintrag', art: 'loeschen' as const, objektId: x.id })), { objekt: 'feld_eintrag', art: 'anlegen' as const, objektId: neueKennung(), werte: { benutzer: ich().id, feld: schluessel, text: t, aus: false } }]; });
    if (befehle.length) ausfuehrenMehrere(befehle, 'Eigenen Satz gemerkt');
  };
  const ausDaten = () => gemerkt(p.objekt, `vorschlag:${p.feld.name}`, () => {
    const z = new Map<string, { wort: string; anzahl: number }>();
    for (const r of lebende(p.objekt)) for (const w of new Set(String(r.werte[p.feld.name] ?? '').split(TRENN).map((x) => x.trim()).filter(Boolean))) {
      const k = w.toLocaleLowerCase('de'), e = z.get(k); if (e) e.anzahl++; else z.set(k, { wort: w, anzahl: 1 });
    }
    // übliche Angaben des Felds (Stellschraube uebliche) stehen von Anfang an zur Wahl – hinter dem, was schon öfter eingetragen wurde, in ihrer Reihenfolge
    const gelernt = [...z.values()].sort((a, b) => b.anzahl - a.anzahl || a.wort.localeCompare(b.wort, 'de'));
    return [...gelernt, ...(p.feld.uebliche ?? []).filter((w) => !z.has(w.toLocaleLowerCase('de'))).map((w) => ({ wort: w, anzahl: 0 }))];
  });
  const teile = () => text().split(TRENN);
  // wie eine Auswahl (Wunsch 12.12.2026): beim Betreten oder über ▾ alle Angaben, gefiltert wird erst, wenn getippt wurde
  const [getippt, setGetippt] = createSignal(false);
  const vorschlaege = createMemo(() => {
    if (!v.offen()) return [];
    const t = teile(), q = getippt() ? (t[t.length - 1] ?? '').trim().toLocaleLowerCase('de') : '', schon = new Set(t.slice(0, -1).map((x) => x.trim().toLocaleLowerCase('de')));
    return alle().filter((x) => { const k = x.wort.toLocaleLowerCase('de'); return (!getippt() || k !== q) && !schon.has(k) && k.includes(q); })
      .sort((a, b) => Number(!a.wort.toLocaleLowerCase('de').startsWith(q)) - Number(!b.wort.toLocaleLowerCase('de').startsWith(q))).slice(0, getippt() ? 8 : 20);
  });
  const nehmen = (w: string) => {
    const t = text(), k = Math.max(t.lastIndexOf(','), t.lastIndexOf(';'));
    const neu = (k >= 0 ? t.slice(0, k + 1) + ' ' : '') + w;
    setText(neu); feld.value = neu;
    if (neu !== p.wert) p.onWert(neu);
  };
  return (
    <div class="filterfeld textvorschlag">
      <input ref={feld} id={p.id} type="text" value={p.wert} autocomplete="off" readOnly={p.gesperrt} role="combobox" aria-expanded={v.offen() && vorschlaege().length > 0}
        onFocus={(e) => { setText(e.currentTarget.value); setGetippt(false); if (!p.gesperrt) v.oeffnen(); }} onBlur={v.schliessen}
        onInput={(e) => { setText(e.currentTarget.value); setGetippt(true); v.getippt(); if (p.sofort) p.onWert(e.currentTarget.value); }}
        onChange={(e) => { const w = e.currentTarget.value; if (w.trim() && darf('feld_eintrag', 'schreiben')) merken(w); if (!p.sofort && w !== p.wert) p.onWert(w); }}
        onKeyDown={(e) => { if (!v.taste(e) && e.key === 'Enter') e.currentTarget.blur(); }} />
      <Show when={!p.gesperrt}><button type="button" class="textvorschlag-pfeil" tabindex="-1" aria-label="Auswahl öffnen"
        onMouseDown={(e) => { e.preventDefault(); if (v.offen() && document.activeElement === feld) v.schliessen(); else { setGetippt(false); feld.focus(); v.oeffnen(); } }}>▾</button></Show>
      <Show when={v.offen() && vorschlaege().length > 0}>
        <ul class="filter-vorschlaege" {...v.kasten} aria-label={`Vorschläge für ${p.feld.titel}`}>
          <For each={vorschlaege()}>{(x, i) => (
            <li {...v.eintrag(i())}>
              <span>{x.wort}</span><Show when={x.anzahl}><span class="anzahl">{x.anzahl}</span></Show>
              <Show when={darf('feld_eintrag', 'schreiben')}><button type="button" class="textvorschlag-weg" tabindex="-1" aria-label={`„${x.wort}“ nicht mehr vorschlagen`} title="Nicht mehr vorschlagen (nur für dich)"
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); weg(x.wort); }}>×</button></Show>
            </li>
          )}</For>
        </ul>
      </Show>
    </div>
  );
}

/** Stellschraube erbe für ein Feld eines Eintrags, der erbt (kern/erben.ts): Wert und Herkunft der Ebene darüber, „↑ fürs Projekt“ setzt den
 *  eigenen Wert dort und leert ihn hier – ein Schritt. Für die Detailkarte und alles, was dieselben Felder zeigt (z. B. Angaben fürs Deckblatt). */
export function erbeAmFeld(m: ObjektModell, z: Zeile, f: Feld): { wert: Wert; von?: string; hoch?: () => void; hochTitel?: string } | undefined {
  const e = m.erben; if (!f.erbt || !e) return undefined;
  const g = geerbt(m, f, ebenenWerte(m, z.werte)), oben = e.ebenen[0]!, ziel = oben.ueber ? String(z.werte[oben.ueber] ?? '') : modell(oben.objekt).einzeln ?? '';
  const w = z.werte[f.name];
  return { wert: g?.wert ?? null, von: g ? e.ebenen[g.ebene]!.titel : undefined, hochTitel: oben.titel.replace(/^vom /, 'fürs '),
    hoch: ziel && w != null && w !== '' && darf(oben.objekt, 'schreiben') ? () => ausfuehrenMehrere([
      { objekt: oben.objekt, art: 'aendern', objektId: ziel, werte: { [ebenenFeld(m, f)]: w } },
      { objekt: m.name, art: 'aendern', objektId: z.id, werte: { [f.name]: null } }], `${f.titel} ${oben.titel.replace(/^vom /, 'fürs ')} übernehmen`) : undefined };
}

/** Breite für Felder bekannter Länge (Stellschraube passend) – undefined: so breit wie der Platz */
const passendeBreite = (f: Feld): string | undefined => (f.name === 'plz' ? '7em' : f.art === 'datum' ? '12em' : /(^|_)(zeit|uhrzeit)$/.test(f.name) ? '8em'
  : f.art === 'zahl' ? (f.geld ? '11em' : '8em') : f.art === 'telefon' ? '15em' : f.art === 'email' ? '24em' : undefined);

export function FeldEingabe(p: {
  feld: Feld; wert: Wert; fehler?: string; onWert: (w: Wert, herkunft?: string) => void; sofort?: boolean; gesperrt?: boolean;
  herkunft?: string;     // woher der Wert stammt, wenn nicht von Hand
  /** Stellschraube: ein Zeichen neben der Beschriftung (z. B. die Belegstufe eines Werts im Gebäudemodell) */
  marke?: JSX.Element;
  zusammenhang?: Werte;  // Projekt und Version des Eintrags: Verweise bieten nur an, was dazugehört
  ohneKi?: boolean;             // ohne Knopf „KI-Vorschlag“ an langen Texten
  ohneBeschriftung?: boolean;   // die Beschriftung steht schon daneben (z. B. in einer Tabelle) – für Vorleser bleibt sie da
  objekt?: string;       // Modell des Eintrags: Schlagworte schlagen vor, was an anderen Einträgen schon steht
  breit?: boolean;       // über die ganze Breite (z. B. der Name in der Karte)
  klein?: boolean;       // kleine Beschriftung (z. B. Felder neben einer Zeile der Unterliste)
  /** Stellschraube kompakt (12.12.2026): eng untereinander, kleiner Schalter, Text einzeilig – für Listen von Schaltern (z. B. „Was drucken?“) */
  kompakt?: boolean;
  /** Stellschraube haken (14.12.2026): Ja/Nein als Häkchen vor dem Text statt Schalter dahinter – für dichte Listen (z. B. „Was drucken?“ zweispaltig) */
  haken?: boolean;
  kurz?: boolean;        // Stellschraube: Kurzname des Feldes als Beschriftung (der volle Titel als Hinweis) – wo wenig Platz ist
  /** Stellschraube: kleine Auswahlknöpfe (z. B. die Einstellungen neben der Druckvorschau – sonst wirkt es vollgestopft) */
  knoepfeKlein?: boolean;
  /** Feld erbt (kern/erben.ts): leer zeigt es den Wert der Ebene darüber („vom Projekt“); eigener Wert: ↺ zurück, ↑ für die Ebene darüber übernehmen. */
  erbe?: { wert: Wert; von?: string; hoch?: () => void; hochTitel?: string };
  /** Stellschraube: eigenes Kontextmenü am langen Text (z. B. Bietertextergänzung im Langtext einer Position) */
  kontext?: (e: MouseEvent, el: HTMLTextAreaElement) => void;
  /** Stellschraube: Blase direkt unter der Eingabe, über dem Folgenden – schiebt nichts (z. B. „Schon vorhanden“ beim Anlegen) */
  blase?: JSX.Element;
  /** Stellschraube passend (16.12.2026): Felder, deren Länge man kennt (Datum, Uhrzeit, Zahl, PLZ, Telefon …), nur so breit wie nötig – z. B. in Abfragen */
  passend?: boolean;
  /** Stellschraube innen (19.12.2026): die Beschriftung klein oben im Feld statt darüber – sehr dichte Karten (z. B. Rücklauf je Bieter:in) */
  innen?: boolean;
  /** Stellschraube links (19.12.2026): Beschriftung links neben der Eingabe, Spaltenbreite in px (z. B. Angaben zum LV) */
  links?: number;
  /** Stellschraube platzhalter: grauer Text im leeren Feld bzw. in der leeren Auswahl (z. B. was gilt, wenn nichts eingetragen ist) */
  platzhalter?: string;
  /** Stellschraube fokus (20.12.2026): die Eingabe ist beim Öffnen gleich angewählt (Fenster mit einem Feld) – über den Baustein fokus */
  fokus?: boolean | ((el: HTMLInputElement | HTMLTextAreaElement) => void);   // als Funktion: was danach geschieht (z. B. nur den Namen ohne Endung markieren)
  /** Stellschraube beiEnter: Enter in einer einzeiligen Eingabe löst das aus (z. B. OK im Fenster) statt nur das Feld zu verlassen */
  beiEnter?: () => void;
  /** Stellschraube neu (Auswahl als Liste): Getipptes, das es noch nicht gibt, als neuen Eintrag anlegen (z. B. „als neue Firma anlegen“) */
  neu?: { titel: string; tun: (text: string) => void };
  /** Stellschraube gleichAuf (21.12.2026, Auswahl in der Tabellenzelle): die Auswahl ist beim Erscheinen offen, immer als Liste; aufgerufen, wenn sie zugeht */
  gleichAuf?: () => void;
}) {
  const id = createUniqueId();
  const eigen = () => p.wert !== null && p.wert !== undefined && p.wert !== '';
  const geerbt = () => !eigen() && !!p.erbe?.von;
  const wert = (): Wert => (geerbt() ? p.erbe!.wert : p.wert);
  // Zahlen stehen mit Komma da, wie man sie hier schreibt
  const [imFeld, setImFeld] = createSignal(false);
  // Stellschraube geld: außerhalb der Eingabe 850.000,00 – beim Tippen die Zahl ohne Tausenderpunkte
  const text = () => (wert() === null || wert() === undefined ? '' : typeof wert() === 'number'
    ? (p.feld.geld && !imFeld() ? (wert() as number).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(wert()).replace('.', ',')) : String(wert()));
  // sofort = jede Eingabe melden (Fenster „Neu“), sonst erst beim Verlassen des Feldes (Detailkarte)
  const melden = (e: Event) => {
    const w = (e.currentTarget as HTMLInputElement | HTMLTextAreaElement).value;
    if (w !== text()) p.onWert(w);
  };
  const ereignis = () => (p.sofort ? { onInput: melden } : { onChange: melden });
  const eingabe = () => <input id={id} type={typ()} placeholder={p.platzhalter} inputMode={p.feld.art === 'zahl' ? 'decimal' : undefined} value={text()} autocomplete="off" readOnly={p.gesperrt} maxLength={p.feld.art === 'text' && p.feld.grenze ? p.feld.grenze : undefined} ref={(el) => { const f = p.fokus; if (f) fokus(el, typeof f === 'function' ? () => f(el) : undefined); }}
    onKeyDown={(e) => { if (e.key !== 'Enter') return; if (p.beiEnter) { e.preventDefault(); p.beiEnter(); } else e.currentTarget.blur(); }} {...ereignis()}
    onFocus={(e) => { if (p.feld.geld) { setImFeld(true); e.currentTarget.value = text(); e.currentTarget.select(); } }}   /* der neue Text ist markiert – Tippen ersetzt ihn (16.12.2026: vorher hing es sich an den alten an) */ onBlur={() => setImFeld(false)} />;
  // Stellschraube „ki“: die Felder, die als Grundlage mitgehen (z. B. Kurztext und Einheit), vor dem eigenen Text
  const projektDes = () => String(p.zusammenhang?.projekt ?? '') || undefined;   // Projekt des Eintrags (Keine externe KI)
  const kiText = () => [...(p.objekt ? p.feld.ki?.aus ?? [] : []).map((n) => [n, String(p.zusammenhang?.[n] ?? '').trim()]).filter(([, w]) => w).map(([n, w]) => `${modell(p.objekt!).felder.find((f) => f.name === n)?.titel ?? n}: ${w}`), text()].filter(Boolean).join('\n\n');
  /** Auswahl als Knöpfe nebeneinander (nicht als Liste) – in einer schmalen Karte braucht sie die ganze Zeile, sonst brechen die Knöpfe um (breiter gesetzte wie der Projektstatus bleiben). */
  const knoepfe = () => p.feld.art === 'auswahl' && !p.feld.eigeneWerte && (p.feld.kartenBreite ?? 3) === 3 && (!!p.feld.alsKnoepfe || !(p.feld.alsListe || p.feld.optionen!.length > 4));
  const typ = () => (p.feld.art === 'email' ? 'email' : p.feld.art === 'telefon' ? 'tel' : 'text');
  return (
    <div class="feld" data-art={p.feld.art} data-geerbt={geerbt() || undefined} style={{ ...(p.links ? { '--beschriftung-breite': `calc(${p.links} * var(--px))` } : {}), ...(p.feld.kartenBreite ? { '--karten-breite': String(p.feld.kartenBreite) } : {}), ...(p.passend && passendeBreite(p.feld) ? { '--feld-max': passendeBreite(p.feld) } : {}) }} classList={{ innen: !!p.innen, links: !!p.links, 'mit-fehler': !!p.fehler, klein: !!p.klein, kompakt: !!p.kompakt, 'mit-haken': !!p.haken && p.feld.art === 'ja_nein', knoepfe: knoepfe(), quer: p.feld.art === 'ja_nein', 'ohne-beschriftung': !!p.ohneBeschriftung,
      breit: p.breit || istTextvorlage(p.feld) || (!p.feld.kartenBreite && ['langtext', 'mehrfach', 'schlagworte'].includes(p.feld.art)) || (!p.feld.kartenBreite && p.feld.art === 'auswahl' && p.feld.kacheln) || (!p.feld.kartenBreite && p.feld.art === 'auswahl' && !p.feld.eigeneWerte && !p.feld.alsListe && p.feld.optionen!.length <= 4 && p.feld.optionen!.length > 2) }}>
      <label for={id} title={p.kurz && p.feld.kurz ? p.feld.titel : undefined}>{p.kurz && p.feld.kurz ? p.feld.kurz : (p.feld.titelJe?.titel[String(p.zusammenhang?.[p.feld.titelJe.feld] ?? '')] ?? p.feld.titel)}{p.feld.pflicht ? ' *' : ''}<Show when={geerbt()}><span class="herkunft herkunft-geerbt" title="Leer – es gilt dieser Wert. Wer hier etwas einträgt, weicht davon ab.">{p.erbe!.von}</span></Show>
        {/* aus einer Aussage errechnet (Gebäudemodell): statt der Marke steht die Belegstufe – Stellschraube „marke“ */}
        {p.marke}
        <Show when={p.herkunft && p.herkunft !== 'aussage'}><span class={`herkunft herkunft-${p.herkunft}`} title={p.gesperrt ? 'Dieser Wert wurde nicht von Hand eingegeben und lässt sich hier nicht ändern.' : 'Dieser Wert wurde nicht von Hand eingegeben. Sobald du ihn änderst, gilt er als eingegeben.'}>{HERKUNFT[p.herkunft!] ?? p.herkunft}</span></Show>
        {/* Lange Texte: Wenn das Büro eine KI eingeschaltet hat, kann sie hier einen Vorschlag machen */}
        <Show when={p.feld.art === 'langtext' && !p.gesperrt && !p.ohneKi && kiAn(projektDes())}><button type="button" class="ki-knopf" title="Die KI macht einen Vorschlag – übernommen wird erst nach deiner Bestätigung" onClick={() => kiOeffnen({ titel: p.feld.titel, text: kiText(), projekt: projektDes(), aufgaben: p.feld.ki?.aufgaben, onUebernehmen: (t) => p.onWert(t, 'ki') })}>✦ KI</button></Show>
      </label>
      {/* neben der Beschriftung, rechtsbündig (Raster in stil.css) – nicht darübergelegt und nicht in <label> (sonst öffnete ein Klick auch die Auswahl), 15.12.2026 */}
        <Show when={p.erbe && eigen() && !p.gesperrt}>
        <span class="feld-erbe">
          <button type="button" class="knopf mini still" title={p.erbe!.von ? `Zurück auf den Wert ${p.erbe!.von}` : 'Leeren'} aria-label={`${p.feld.titel} zurücksetzen`} onClick={() => p.onWert(null)}>↺</button>
          <Show when={p.erbe!.hoch}><button type="button" class="knopf mini still" title={`Diesen Wert ${p.erbe!.hochTitel ?? ''} übernehmen – hier gilt er dann geerbt`} onClick={() => p.erbe!.hoch!()}>↑ {p.erbe!.hochTitel}</button></Show>
        </span>
      </Show>
      <Switch fallback={
        <Show when={p.feld.art === 'telefon' || p.feld.art === 'email'} fallback={eingabe()}>
          {/* Nummer und E-Mail: daneben kopieren (wie im bisherigen Bauportal) – der Knopf steht immer da, damit beim Tippen nichts springt */}
          <div class="feld-mit-knopf">{eingabe()}
            <button type="button" class="knopf klein still feld-kopieren" disabled={!text()} title={`${p.feld.titel} kopieren`} aria-label="In die Zwischenablage"
              onClick={() => void navigator.clipboard.writeText(text()).then(() => hinweis(`${p.feld.titel} kopiert`), () => hinweis('Kopieren ist in diesem Browser nicht erlaubt.'))}>⧉</button>
          </div>
        </Show>
      }>
        {/* Stellschraube regler (16.12.2026, wie bisher der Honorarsatz): Schieber mit Beschriftung links/rechts, daneben der Wert */}
        <Match when={p.feld.art === 'zahl' && p.feld.regler}>{(r) => (
          <span class="feld-regler"><small>{r().links}</small>
            <input id={id} type="range" min={r().min} max={r().max} step={r().schritt ?? 1} value={Number(wert() ?? r().min)} disabled={p.gesperrt}
              onChange={(e) => p.onWert(e.currentTarget.value)} />
            <small>{r().rechts}</small><b>{text() || String(r().min)}{r().einheit ? ` ${r().einheit}` : ''}</b></span>)}</Match>
        <Match when={p.feld.art === 'text' && p.feld.vorschlagen && p.objekt}>
          <TextVorschlag id={id} feld={p.feld} wert={text()} objekt={p.objekt!} gesperrt={p.gesperrt} sofort={p.sofort} onWert={p.onWert} />
        </Match>
        <Match when={p.feld.art === 'datum'}>
          <Datumsfeld id={id} wert={text()} titel={p.feld.titel} gesperrt={p.gesperrt} sofort={p.sofort} vorschlaege={p.feld.datumVorschlaege} zusammenhang={p.zusammenhang} onWert={(w) => p.onWert(w)} />
        </Match>
        <Match when={p.feld.art === 'zeitpunkt'}>
          {/* vom Programm gesetzt (Eingang einer Mail): nur zum Lesen, in Ortszeit */}
          <input id={id} type="text" readOnly value={feldtext(p.feld, p.wert ?? null, () => '')} />
        </Match>
        <Match when={p.feld.art === 'langtext'}>
          <textarea id={id} rows={p.feld.zeilen ?? 5} placeholder={p.platzhalter} maxLength={p.feld.grenze} value={text()} readOnly={p.gesperrt} ref={(el) => { const f = p.fokus; if (f) fokus(el, typeof f === 'function' ? () => f(el) : undefined); }} {...ereignis()} onContextMenu={p.kontext && !p.gesperrt ? (e) => p.kontext!(e, e.currentTarget) : undefined} />
        </Match>
        <Match when={p.feld.art === 'auswahl' && p.feld.kacheln}>
          <div class="auswahl-kacheln" role="radiogroup" id={id} aria-label={p.feld.titel}>
            <For each={p.feld.optionen!.filter((o) => o.wert)}>{(o) => (
              <button type="button" role="radio" aria-checked={wert() === o.wert} classList={{ aktiv: wert() === o.wert }} disabled={p.gesperrt && wert() !== o.wert}
                onClick={() => { if (wert() !== o.wert && !p.gesperrt) p.onWert(o.wert); }}>
                <Show when={o.zeichen}><span class="auswahl-kachel-zeichen" aria-hidden="true">{o.zeichen}</span></Show>
                <span><b>{/* nach einem Schrägstrich im Wort darf der Name umbrechen („Ein-/Zweifamilienhaus“) */}<For each={o.titel.split(/(?<=\S\/)(?=\S)/)}>{(t, i) => <>{i() ? <wbr /> : null}{t}</>}</For></b><Show when={o.beschreibung}><small>{o.beschreibung}</small></Show></span>
              </button>
            )}</For>
          </div>
        </Match>
        <Match when={istTextvorlage(p.feld)}>
          <TextKarten id={id} feld={p.feld} wert={eigen() ? String(p.wert) : ''} erbe={p.erbe} gesperrt={p.gesperrt} onWert={p.onWert} />
        </Match>
        <Match when={p.feld.art === 'auswahl' && p.feld.eigeneWerte}>
          <EigeneAuswahl id={id} feld={p.feld} wert={text()} blass={geerbt()} objekt={p.objekt} gesperrt={p.gesperrt} gleichAuf={p.gleichAuf} onWert={p.onWert} />
        </Match>
        <Match when={p.feld.art === 'auswahl' && (p.gleichAuf || (!p.feld.alsKnoepfe && (p.feld.alsListe || p.feld.optionen!.length > 4 || (p.feld.kartenBreite ?? 3) < 3)))}>
          <Auswahlliste id={id} titel={p.feld.titel} platzhalter={p.platzhalter} optionen={optionenFuer(p.feld, p.zusammenhang)} wert={text()} blass={geerbt()} gesperrt={p.gesperrt} neu={p.neu} onWert={p.onWert} voll={!!p.gleichAuf} gleichAuf={!!p.gleichAuf} onZu={p.gleichAuf} />
        </Match>
        <Match when={p.feld.art === 'auswahl'}>
          <Knopfreihe id={id} titel={p.feld.titel} optionen={optionenFuer(p.feld, p.zusammenhang)} wert={wert() as string | null} klein={p.knoepfeKlein} gesperrt={p.gesperrt} farben={p.feld.alsFarben} onWert={(w) => p.onWert(w)} />
        </Match>
        <Match when={p.feld.art === 'mehrfach' && p.feld.ziel === 'benutzer'}>
          <PersonenWahl id={id} titel={p.feld.titel} wert={text()} gesperrt={p.gesperrt} klein={!!p.knoepfeKlein} teams={!!p.feld.teams} zustaendig={!!p.feld.zustaendig} zusammenhang={p.zusammenhang} onWert={(w) => p.onWert(w)} />
        </Match>
        <Match when={p.feld.art === 'mehrfach' && mehrfachOptionen(p.feld, text()).length > MEHRFACH_VIELE}>
          {/* viele zur Wahl (z. B. 100 Mitarbeiter:innen, 05.12.2026): nur die gewählten als Knöpfe (Klick nimmt heraus), dazu „＋“ mit Suche */}
          {(() => { const alle = () => mehrfachOptionen(p.feld, text()), drin = () => new Set(text().split(',').filter(Boolean));
            return <div class="auswahl" classList={{ klein: !!p.knoepfeKlein }} role="group" id={id} aria-label={p.feld.titel}>
              {/* wie die Personenwahl (05.12.2026): Knopf mit ✕ daneben, „＋ Projekt …“ benannt nach dem, was gewählt wird */}
              <For each={alle().filter((o) => drin().has(o.wert))}>{(o) => <span class="personenwahl-chip mit-weg"><button type="button" class="aktiv" disabled={p.gesperrt}>{o.titel}</button>
                <button type="button" class="personenwahl-weg" disabled={p.gesperrt} aria-label={`${o.titel} herausnehmen`} title="Herausnehmen"
                  onClick={() => p.onWert(text().split(',').filter((w) => w && w !== o.wert).join(','))}>✕</button></span>}</For>
              <Show when={!p.gesperrt}><Auswahlliste titel={`${p.feld.titel}: hinzufügen`} aussehen="chip" platzhalter={`＋ ${p.feld.ziel ? modell(p.feld.ziel).titel : 'Wert'} …`} wert={null} optionen={alle().filter((o) => !drin().has(o.wert))}
                onWert={(w) => { if (w) p.onWert([...drin(), w].join(',')); }} /></Show>
            </div>; })()}
        </Match>
        <Match when={p.feld.art === 'mehrfach'}>
          {/* lange Sätze (z. B. „Sonstige Vereinbarungen“): gleich breite Kästchen in zwei Spalten statt unterschiedlich langer Ovale (15.12.2026) */}
          <div class="auswahl" classList={{ klein: !!p.knoepfeKlein, saetze: mehrfachOptionen(p.feld, text()).some((o) => o.titel.length > 30) }} role="group" id={id} aria-label={p.feld.titel}>
            {/* nichts zur Wahl (z. B. noch keine Projektteams, 07.12.2026): sagen, statt nur die Überschrift zu zeigen */}
            <For each={mehrfachOptionen(p.feld, text())} fallback={<span class="still-text klein-text">Noch {p.feld.ziel ? keineVon(modell(p.feld.ziel)) : 'keine Werte'} angelegt.</span>}>{(o) => {
              const an = () => text().split(',').includes(o.wert);
              return <button type="button" role="checkbox" aria-checked={an()} classList={{ aktiv: an() }} disabled={p.gesperrt}
                onClick={() => p.onWert(mehrfachOptionen(p.feld, text()).filter((x) => (x.wert === o.wert) !== text().split(',').includes(x.wert)).map((x) => x.wert).join(','))}>{o.titel}</button>;
            }}</For>
          </div>
        </Match>
        <Match when={p.feld.art === 'schlagworte'}>
          <Schlagworte id={id} titel={p.feld.titel} wert={text()} gesperrt={p.gesperrt} onWert={p.onWert}
            vorschlaege={p.objekt ? () => gemerkt(p.objekt!, `vorkommen:${p.feld.name}`, () => vorkommen(lebende(p.objekt!), p.feld.name)) : undefined} />
        </Match>
        <Match when={p.feld.art === 'ja_nein'}>
          <Show when={p.haken} fallback={<button type="button" id={id} role="switch" aria-checked={wert() === true} class="schalter" classList={{ aktiv: wert() === true }} disabled={p.gesperrt}
            onClick={() => p.onWert(wert() !== true)}><span /></button>}>
            <input type="checkbox" id={id} checked={wert() === true} disabled={p.gesperrt} onChange={(e) => p.onWert(e.currentTarget.checked)} />
          </Show>
        </Match>
        <Match when={p.feld.art === 'verweis'}>
          {(() => { const wahl = () => verweisWahl(p.feld, p.zusammenhang, p.objekt); return <Auswahlliste id={id} titel={p.feld.titel} platzhalter="wählen …" blass={geerbt()} wert={wert() === null ? null : String(wert())} gesperrt={p.gesperrt} onWert={(w) => p.onWert(w || null)}
            optionen={[...(p.feld.pflicht ? [] : [{ wert: '', titel: `– ohne ${modell(p.feld.ziel!)?.titel ?? 'Eintrag'} –` }]), ...wahl().optionen]} weitere={wahl().weitere}
            neu={verweisNeu(p.feld, (id) => p.onWert(id))} />; })()}
        </Match>
      </Switch>
      <Show when={p.fehler}><div class="feld-fehler">{p.fehler}</div></Show>
      <Show when={p.blase}><div class="feld-blase" role="status">{p.blase}</div></Show>
    </div>
  );
}

/** Stellschraube „neuAnlegen“ für die Auswahlliste: „＋ … anlegen“ unter den Treffern, wenn man darf – öffnet das Fenster zum Anlegen,
 *  vorbelegt mit dem Getippten, mit der Prüfung auf Vorhandenes (07.12.2026); angelegt oder genommen wird der Eintrag gewählt. */
/** Ein freier Schalter (Ja/Nein) ohne Feld im Modell – z. B. die Optionen in den Einlese-Fenstern */
export const Schalter = (p: { titel: string; wert: boolean; onWert: (an: boolean) => void; gesperrt?: boolean }): JSX.Element =>
  <FeldEingabe feld={{ name: p.titel, titel: p.titel, art: 'ja_nein' }} wert={p.wert} gesperrt={p.gesperrt} onWert={(w) => p.onWert(w === true)} />;
export function verweisNeu(f: Feld, onId: (id: string) => void): { titel: string; tun: (text: string) => void } | undefined {
  const z = f.ziel ? modell(f.ziel) : undefined;
  // ein Feld „Firma“ legt eine Firma an (sonst entscheidet man im Fenster)
  const start = f.neuAnlegen ?? (z?.ausVerweisAnlegen ? { ...z.ausVerweisAnlegen, ...(f.name === 'firma' && z.felder.some((x) => x.name === 'art') ? { art: 'firma' } : {}) } : undefined);
  // getippt wird Firma, Name oder E-Mail-Adresse (Wunsch 17.12.2026): eine Adresse kommt ins Feld E-Mail, sonst in den Namen
  const feldFuer = (text: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim()) && z?.felder.some((x) => x.name === 'email') ? 'email' : z!.anzeigeFeld);
  return z && start && darf(z.name, 'schreiben') ? { titel: `als ${z.titel} anlegen …`,
    tun: (text) => setNeuAuftrag({ objekt: z.name, start: { ...start, [feldFuer(text)]: text.trim() }, onId }) } : undefined;
}

/** Stellschraube „imProjekt“: zur Wahl stehen erst die Ziele, die im Projekt schon vorkommen – in diesem Feld früherer Einträge
 *  und z. B. bei den Beteiligten; alle anderen erst über die Suche unten in der Liste (Auswahlliste „weitere“). */
/** Stellschraube der App: welche Ziele ein Verweisfeld überhaupt anbietet, abhängig vom Eintrag (z. B. „Bezug auf Position“: nur Positionen,
 *  die nach den GAEB-Regeln in Frage kommen). Schlüssel „<Objekt>.<Feld>“ – das Modell bleibt beschreibend, die Regel steht bei der App. */
const ZIEL_NUR = new Map<string, (eintrag: Werte) => (zielId: string) => boolean>();
export const verweisNur = (objekt: string, feld: string, regel: (eintrag: Werte) => (zielId: string) => boolean): void => { ZIEL_NUR.set(`${objekt}.${feld}`, regel); };
export function verweisWahl(f: Feld, zusammenhang?: Werte, objekt?: string): { optionen: { wert: string; titel: string }[]; weitere?: { titel: string; optionen: { wert: string; titel: string }[] } } {
  const regel = objekt && zusammenhang ? ZIEL_NUR.get(`${objekt}.${f.name}`)?.(zusammenhang) : undefined;
  const alle = regel ? verweisziele(f, zusammenhang).filter((o) => regel(o.wert)) : verweisziele(f, zusammenhang), projekt = zusammenhang?.projekt;
  if (!f.imProjekt || !projekt) return { optionen: alle };
  const quellen = [...(objekt ? [{ objekt, feld: f.name }] : []), ...f.imProjekt];
  const da = new Set(quellen.flatMap((q) => lebende(q.objekt).filter((z) => z.werte.projekt === projekt).map((z) => String(z.werte[q.feld] ?? ''))));
  return { optionen: alle.filter((o) => da.has(o.wert)), weitere: { titel: `Weitere ${modell(f.ziel!).titelMehrzahl}`, optionen: alle.filter((o) => !da.has(o.wert)) } };
}

/** Was ein Verweis zur Wahl stellt: die Einträge des Ziels aus demselben Projekt und derselben Version. */
export function verweisziele(f: Feld, zusammenhang?: Werte): { wert: string; titel: string }[] {
  const m = modell(f.ziel!);
  // Version: die des Eintrags nur, wenn das Ziel im selben Versionsbereich liegt – sonst die geltende Version seines Bereichs
  // (z. B. ein Bauteil im Wärmeschutznachweis zeigt auf einen Aufbau des Gebäudemodells)
  const v = zusammenhang?.version, bereich = v ? sicht.version?.[String(v)]?.werte.bereich : undefined;
  const zus: Werte = { ...zusammenhang, ...(v && m.versionsBereich && bereich !== m.versionsBereich ? { version: geltendeVersion(String(zusammenhang?.projekt ?? ''), m.versionsBereich)?.id ?? null } : {}) };
  const gleich = ['projekt', 'version', ...(f.gleich ?? [])].filter((k) => zus[k] && m.felder.some((x) => x.name === k));
  const nur = Object.entries(f.nurWo ?? {});   // Stellschraube „nurWo“: feste Werte am Ziel
  const alle = gemerkt(f.ziel!, `ziele:${gleich.map((k) => `${k}=${String(zus[k])}`).join(':')}:${nur.map(([k, w]) => `${k}==${String(w)}`).join(':')}:${f.zeigeDavor ?? ''}`, () => lebende(f.ziel!).filter((z) => gleich.every((k) => z.werte[k] === zus[k]) && nur.every(([k, w]) => (z.werte[k] ?? null) === w))
    .map((z) => ({ wert: z.id, titel: [f.zeigeDavor ? String(z.werte[f.zeigeDavor] ?? '').trim() : '', objektname(m, z.werte)].filter(Boolean).join(' ') })).sort((a, b) => a.titel.localeCompare(b.titel, 'de', { numeric: true })));
  // Stellschraube „zuerst“: die passenden oben (z. B. Firmen, deren Gewerk zum Gewerk der Leistung passt), sonst wie gehabt
  const such = f.zuerst ? String(zusammenhang?.[f.zuerst.feld] ?? '').trim().toLowerCase() : '';
  if (!such) return alle;
  const passt = (id: string) => String(sicht[f.ziel!]?.[id]?.werte[f.zuerst!.ziel] ?? '').toLowerCase().includes(such);
  return [...alle.filter((o) => passt(o.wert)), ...alle.filter((o) => !passt(o.wert))];
}

/** Wert so, wie er in einer Tabelle steht – derselbe Text wie im Ausdruck. */
export const anzeige = (f: Feld, w: Wert | undefined): string => feldtext(f, w, verweisname);
/** Wert für Excel: Zahlen bleiben Zahlen, Daten echte Daten, alles andere wie angezeigt. */
export const excelWert = (f: Feld, w: Wert | undefined): string | number | Date | null => {
  if (w == null || w === '') return null;
  if (f.art === 'zahl' && typeof w === 'number') return w;
  if (f.art === 'datum' && /^\d{4}-\d{2}-\d{2}/.test(String(w))) { const [j, m, t] = String(w).slice(0, 10).split('-').map(Number); return new Date(j!, m! - 1, t!); }
  return anzeige(f, w);
};
