// Baustein „Filterkästen“ und „Filtersuche“ – die Filterbedingung wie im bisherigen Bauportal sichtbar und bedienbar.
// Filterkästen (links über den Abschnitten): je Art ein farbiger Kasten mit ihren Werten. Ein Klick auf das Wort zwischen
// den Werten oder zwischen den Kästen tauscht UND ↔ ODER, ein Klick auf einen Wert dreht ihn zu NICHT, ✕ entfernt Wert
// oder Kasten; darunter die ganze Bedingung als Satz.
// Filtersuche (oben im Suchfeld): beim Tippen Vorschläge nach Art aus den Daten selbst, mit Anzahl; ein Vorschlag wird
// Filter, „-wort“ schlägt NICHT vor, freier Text bleibt Volltextsuche.
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount, untrack } from 'solid-js';
import { vorschlagsliste } from './vorschlagsliste';
import { umkreisAus, umkreisText, type Umkreis } from '../../kern/umkreis';
import { artWeg, hat, nichtWechseln, opWechseln, satz, umschalten, werteIn, wertText, wertWeg, gruppeWeg, wort, zwischenWechseln, type Bedingung } from '../../kern/filterbedingung';
import { Seitenliste, type SeitenAbschnitt } from './seitenliste';

export interface FilterArt { key: string; titel: string; werte: (id: string) => string[]; wertTitel?: (w: string) => string; vorschlagen?: boolean;
  /** Entfernung des Eintrags zur Baustelle in km (null: unbekannt) – dann lässt sich „im Umkreis von 30 km“ filtern (Ort) */
  abstand?: (id: string, um?: string) => number | null;   // vorschlagen: false – nicht im Suchfeld (eine andere Art zeigt dieselben Werte schon)
  /** Werte, die einander enthalten (z. B. „letzte 7 Tage“ ⊂ „letzte 30 Tage“): links wählt ein Klick nur diesen Wert, statt ihn dazuzunehmen (Wunsch 07.12.2026) */
  eineWahl?: boolean;
  /** Zahl hinter einem Vorschlag im Suchfeld, wenn sie nicht aus den Einträgen gezählt wird (z. B. Äste eines Katalogs, den der Server durchsucht) */
  anzahl?: (w: string) => number }

const FARBEN = ['#3b6fd8', '#2e9b57', '#8a5cc9', '#d9822b', '#c94a4a', '#22918f', '#b8902a', '#5a6b7d'];
const farbe = (arten: FilterArt[], key: string) => FARBEN[Math.max(0, arten.findIndex((a) => a.key === key)) % FARBEN.length];

/** Links in einer Liste (z. B. Pläne, Dateien): die Filterkästen und darunter je Art ihre Werte zum Anklicken – Kennung „Art:Wert“;
 *  ein Klick schaltet den Wert dazu bzw. weg, ein Wert unter NICHT steht durchgestrichen. Die Abschnitte kommen von der Liste. */
export function FilterLinks(p: { bedingung: Bedingung; arten: FilterArt[]; onAendern: (b: Bedingung) => void; abschnitte: SeitenAbschnitt[] }) {
  const teile = (id: string) => { const i = id.indexOf(':'); return [id.slice(0, i), id.slice(i + 1)] as const; };
  return <>
    <Filterkaesten bedingung={p.bedingung} arten={p.arten} onAendern={p.onAendern} />
    <Seitenliste name="Filter" art="filter" abschnitte={p.abschnitte} aktiv={(id) => { const [k, w] = teile(id); return werteIn(p.bedingung, k).includes(w); }}
      nicht={(id) => { const [k, w] = teile(id); return hat(p.bedingung, k, w) && !werteIn(p.bedingung, k).includes(w); }} onWahl={(id) => { const [k, w] = teile(id), eine = p.arten.find((a) => a.key === k)?.eineWahl && !werteIn(p.bedingung, k).includes(w);
        p.onAendern(umschalten(eine ? artWeg(p.bedingung, k) : p.bedingung, k, w)); }} />
  </>;
}

/** einzeilig (Wunsch 09.12.2026, Reiterzeile über der Tabelle): die Kästen in einer Zeile, von rechts – was nicht passt, steht hinter „+n“;
 *  ein Klick darauf zeigt alle (umgebrochen). Ohne den Satz darunter. */
export function Filterkaesten(p: { bedingung: Bedingung; arten: FilterArt[]; onAendern: (b: Bedingung) => void; einzeilig?: boolean;
  /** Stellschraube: ohne eigenen Rand (wo der Platz ringsum schon Rand hat, z. B. im Katalogbaum) */
  randlos?: boolean }) {
  const art = (key: string) => p.arten.find((a) => a.key === key);
  const titel = (key: string, w: string) => art(key)?.wertTitel?.(w) ?? w;
  let feld: HTMLDivElement | undefined;
  const [versteckt, setVersteckt] = createSignal(0), [alle, setAlle] = createSignal(false);
  // wie viele Kästen nicht in die Zeile passen: gemessen nach jedem Zeichnen (die Kästen stehen von rechts, der überzählige Anfang ist links abgeschnitten)
  const messen = () => { if (!feld || !p.einzeilig || alle()) { feld?.querySelectorAll<HTMLElement>('.filterkasten, .filter-zwischen').forEach((x) => { x.style.visibility = ''; }); setVersteckt(0); return; } const l = feld.getBoundingClientRect().left;
    const k = [...feld.querySelectorAll<HTMLElement>(':scope > .filterkasten, :scope > .filter-zwischen')];
    k.forEach((x) => { x.style.visibility = ''; }); const weg = k.filter((x) => x.getBoundingClientRect().left < l - 1);
    weg.forEach((x) => { x.style.visibility = 'hidden'; });   // angeschnittene nicht halb zeigen – sie stehen hinter „+n“
    setVersteckt(weg.filter((x) => x.classList.contains('filterkasten')).length); };
  onMount(() => { if (!p.einzeilig || !feld) return; const ro = new ResizeObserver(messen); ro.observe(feld); onCleanup(() => ro.disconnect()); });
  createMemo(() => { p.bedingung.gruppen.length; alle(); queueMicrotask(messen); });
  return (
    <Show when={p.bedingung.gruppen.length}>
      <Show when={p.einzeilig && (versteckt() || alle())}><button type="button" class="knopf klein still filter-mehr" aria-expanded={alle()} title={alle() ? 'Wieder in einer Zeile' : 'Alle Filter zeigen'}
        onClick={() => setAlle(!alle())}>{alle() ? '‹' : `+${versteckt()}`}</button></Show>
      <div class="filterkaesten" classList={{ einzeilig: !!p.einzeilig, randlos: !!p.randlos, alle: alle() }} ref={feld} aria-label="Filter">
        <For each={p.bedingung.gruppen}>{(g, i) => (<>
          <Show when={i() > 0}>
            <button type="button" class="filter-op filter-zwischen" title="Verknüpfung der Filter – Klick: UND ↔ ODER" onClick={() => p.onAendern(zwischenWechseln(p.bedingung, i() - 1))}>{wort(p.bedingung.zwischen[i() - 1] ?? 'und')}</button>
          </Show>
          <div class="filterkasten" style={{ '--f': farbe(p.arten, g.art) }}>
            {/* kompakt (08.12.2026): Feld, Werte und ✕ in einer Zeile – die Kästen stehen nebeneinander und brechen bei Bedarf um */}
            <span class="filterkasten-kopf">{art(g.art)?.titel ?? g.art}</span>
            <div class="filterkasten-werte">
              <For each={g.werte}>{(v, k) => (<>
                <Show when={k() > 0}><button type="button" class="filter-op" title="Verknüpfung innerhalb – Klick: ODER ↔ UND" onClick={() => p.onAendern(opWechseln(p.bedingung, i()))}>{wort(g.op)}</button></Show>
                <span class="filterwert" classList={{ nicht: v.nicht }}>
                  <button type="button" class="filterwert-text" aria-pressed={v.nicht} title={v.nicht ? 'NICHT – Klick: wieder einschließen' : 'Klick: NICHT (ausschließen)'} onClick={() => p.onAendern(nichtWechseln(p.bedingung, i(), k()))}>
                    {v.nicht ? 'nicht ' : ''}{wertText(v, (w) => titel(g.art, w), true)}
                  </button>
                  <button type="button" class="filter-x" aria-label={`${titel(g.art, v.w)} aus dem Filter nehmen`} title="Aus dem Filter nehmen" onClick={() => p.onAendern(wertWeg(p.bedingung, i(), k()))}>✕</button>
                </span>
              </>)}</For>
            </div>
            <button type="button" class="filter-x" title={`Filter „${art(g.art)?.titel ?? g.art}“ entfernen`} aria-label={`Filter ${art(g.art)?.titel ?? g.art} entfernen`} onClick={() => p.onAendern(gruppeWeg(p.bedingung, i()))}>✕</button>
          </div>
        </>)}</For>
        <Show when={!p.einzeilig}><p class="filtersatz">{satz(p.bedingung, (k) => art(k)?.titel ?? k, titel)}</p></Show>
      </div>
    </Show>
  );
}

const klein = (s: string) => s.toLocaleLowerCase('de');
type Vorschlag = { art: FilterArt; w: string; n: number } | { art: FilterArt; umkreis: Umkreis } | { text: true };

/** Suchfeld mit Vorschlägen nach Art. ids: die Einträge, aus denen die Vorschläge kommen. */
export function Filtersuche(p: {
  text: string; onText: (t: string) => void; arten: FilterArt[]; ids: () => string[];
  onNehmen: (art: string, w: string, nicht: boolean, umkreis?: Umkreis) => void; onWeiter: () => void; platzhalter: string; ref?: (el: HTMLInputElement) => void; name?: string;
  /** Enter ohne gewählten Vorschlag: das Getippte als „enthält …“ für die Art des ersten Vorschlags übernehmen (auch unvollständig, z. B. „tier“) */
  onEnthaelt?: (art: string, text: string) => void;
  /** flach: niedriges Feld für schmale Köpfe (z. B. Kataloge neben dem LV) */
  flach?: boolean;
  /** breit: nimmt die ganze Breite des Platzes (ohne Höchstbreite) – z. B. über einem Baum oder als Kopf einer Auswahl (Stellschraube statt CSS von außen, 19.12.2026) */
  breit?: boolean;
}) {
  const v = vorschlagsliste({ eintraege: () => flach(), nehmen: (x: Vorschlag) => nimm(x) });
  // Je Art einmal je Datenstand: welche Werte es gibt, wie oft, und ihr Titel klein geschrieben – beim Tippen wird nur noch darin
  // gesucht (vorher bei jedem Tastendruck alle Einträge mal alle Arten: bei 2000 Adressen über 100 ms).
  // 17.12.2026: gezählt wird nicht mehr im Tastendruck – bei 5000 Adressen kostete schon das Öffnen der Liste über 200 ms. Die Zählung
  // läuft in der Leerlaufzeit nach dem ersten Tippen und gilt, bis sich die Einträge (ids) oder die Arten ändern; die Vorschläge
  // erscheinen einen Augenblick später, das Tippen und die gefilterte Tabelle sind sofort da.
  type Verzeichnis = { art: FilterArt; werte: { w: string; n: number; t: string }[] }[];
  const zaehlen = (ids: string[], arten: FilterArt[]): Verzeichnis => arten.filter((art) => art.vorschlagen !== false).map((art) => {
    const z = new Map<string, number>();
    for (const id of ids) for (const w of new Set(art.werte(id))) if (w) z.set(w, (z.get(w) ?? 0) + 1);
    return { art, werte: [...z].map(([w, n]) => ({ w, n: art.anzahl?.(w) ?? n, t: klein(art.wertTitel?.(w) ?? w) })) };
  });
  const [gezaehlt, setGezaehlt] = createSignal<{ ids: string[]; arten: FilterArt[]; v: Verzeichnis } | null>(null);
  createEffect(() => {
    if (!v.offen()) return;
    const ids = p.ids(), arten = p.arten, g = untrack(gezaehlt);
    if (g && g.ids === ids && g.arten === arten) return;
    // kurz nach dem Öffnen, damit das Feld gleich dasteht (kein requestIdleCallback: das kennt nicht jeder Safari, auf iPhone und iPad bliebe die Liste sonst leer)
    const h = setTimeout(() => setGezaehlt({ ids, arten, v: untrack(() => zaehlen(ids, arten)) }), 50);
    onCleanup(() => clearTimeout(h));
  });
  const verzeichnis = (): Verzeichnis => (v.offen() ? gezaehlt()?.v ?? [] : []);
  const liste = createMemo((): { art: FilterArt; l: [string, number][] }[] => {
    const roh = p.text.trim(), q = klein(roh.startsWith('-') ? roh.slice(1) : roh);
    if (!v.offen() || !q) return [];
    return verzeichnis().map(({ art, werte }) => ({ art, l: werte.filter((x) => x.t.includes(q))
      .sort((x, y) => Number(!x.t.startsWith(q)) - Number(!y.t.startsWith(q)) || y.n - x.n).slice(0, 6).map((x): [string, number] => [x.w, x.n]) }))
      .filter((x) => x.l.length);
  });
  // „30 km“ / „+10 km“ getippt: im Umkreis der Baustelle, „Essen + 50 km“: um Essen (bei Arten mit Entfernung, z. B. Ort)
  const umkreis = createMemo((): Vorschlag[] => { const u = v.offen() ? umkreisAus(p.text) : null; return u ? p.arten.filter((a) => a.abstand).map((art) => ({ art, umkreis: u })) : []; });
  const flach = createMemo((): Vorschlag[] => [...umkreis(), ...liste().flatMap((x) => x.l.map(([w, n]) => ({ art: x.art, w, n }))), ...(liste().length ? [{ text: true as const }] : [])]);
  const nicht = () => p.text.trim().startsWith('-');
  const nimm = (x: Vorschlag | undefined) => {
    if (!x || 'text' in x) return;
    if ('umkreis' in x) { p.onNehmen(x.art.key, '', false, x.umkreis); p.onText(''); return; }
    p.onNehmen(x.art.key, x.w, nicht()); p.onText('');
  };
  return (
    <div class="filtersuche" classList={{ flach: !!p.flach, breit: !!p.breit }}>
      <input ref={p.ref} class="suche" type="search" placeholder={p.platzhalter} aria-label={p.name ?? 'Suchen und filtern'} value={p.text} autocomplete="off" role="combobox" aria-expanded={v.offen() && flach().length > 0}
        onInput={(e) => { p.onText(e.currentTarget.value); v.getippt(); }} onFocus={v.oeffnen} onBlur={v.schliessen}
        onKeyDown={(e) => {
          if (v.taste(e)) return;
          if (e.key === 'Enter' && umkreis().length) { e.preventDefault(); v.waehlen(umkreis()[0]); }
          else if (e.key === 'Enter' && p.onEnthaelt && p.text.trim() && !nicht() && liste().length) { e.preventDefault(); const art = liste()[0]!.art.key; v.schliessen(); p.onEnthaelt(art, p.text.trim()); p.onText(''); }
          else if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); v.schliessen(); p.onWeiter(); }
        }} />
      <Show when={v.offen() && flach().length > 0}>
        <div class="filter-vorschlaege filtersuche-liste" {...v.kasten} aria-label="Vorschläge">
          <For each={umkreis()}>{(u) => { const i = flach().indexOf(u); return (<>
            <h5 style={{ '--f': farbe(p.arten, (u as { art: FilterArt }).art.key) }}><i />{(u as { art: FilterArt }).art.titel}</h5>
            <div {...v.eintrag(i)}>
              <span>{umkreisText((u as { umkreis: Umkreis }).umkreis)}</span></div></>); }}</For>
          <For each={liste()}>{(x) => (<>
            <h5 style={{ '--f': farbe(p.arten, x.art.key) }}><i />{x.art.titel}</h5>
            <For each={x.l}>{([w, n]) => { const i = flach().findIndex((v) => 'w' in v && v.art === x.art && v.w === w); return (
              <div {...v.eintrag(i)}>
                <span>{nicht() ? <b class="feld-fehler">NICHT </b> : ''}{x.art.wertTitel?.(w) ?? w}</span><span class="anzahl">{n}</span>
              </div>); }}</For>
          </>)}</For>
          <h5><i />Text</h5>
          <div {...v.eintrag(flach().length - 1)}>
            <span>„{p.text.trim()}“ im Text suchen</span><span class="anzahl">Enter</span>
          </div>
        </div>
      </Show>
    </div>
  );
}
