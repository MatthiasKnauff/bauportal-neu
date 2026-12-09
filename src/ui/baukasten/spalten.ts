// Spalten einer Tabelle: welche sichtbar sind, in welcher Reihenfolge und wie breit.
// Gilt je Benutzer und Gerät (im Browser gespeichert) – für jede Tabelle im Programm gleich, auch für die des Balkenplans.
import { createSignal } from 'solid-js';
import { createStore } from 'solid-js/store';
import type { Feld, ObjektModell } from '../../kern/modell';
import { holen, merken as speichern } from '../unterbau/speicher';
import { ziehenAmFenster } from '../unterbau/ziehen';

/** stehtBis: bis zu dieser Spalte (vorn) bleibt alles beim waagerechten Rollen stehen – null: keine, fehlt: wie ab Werk der Tabelle (Wunsch 09.12.2026) */
interface Stand { reihenfolge: string[]; aus: string[]; breiten: Record<string, number>; stehtBis?: string | null }
/** Was eine Spalte mindestens hat; „fest“ = lässt sich nicht ausblenden (z. B. Nr. und Leistung im Balkenplan). */
export interface Spaltenart { name: string; titel: string; breite?: number; inListe?: boolean; fest?: boolean }

/** Liegt der Zeiger an der linken Kante eines Spaltenkopfs (Trennlinie zur Spalte davor)? Dann der Griff der Spalte links davon –
 *  so greift man die Linie wie in Excel von beiden Seiten, nicht nur am schmalen Rand der linken Zelle. */
const KANTE = 6;
function linkeKante(e: MouseEvent): HTMLElement | null {
  const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect();
  if (e.clientX - r.left > KANTE) return null;
  const vor = el.previousElementSibling;
  return vor?.querySelector<HTMLElement>(':scope > .griff') ?? null;
}
export function spaltenwahl<S extends Spaltenart>(schluessel: string, moeglich: S[]) {
  const werk = (): Stand => ({ reihenfolge: moeglich.map((f) => f.name), aus: moeglich.filter((f) => !f.inListe && !f.fest).map((f) => f.name), breiten: {} });
  let start = werk();
  try {
    const g = JSON.parse(localStorage.getItem(schluessel) ?? 'null') as Stand | null;
    if (g) {
      // Spalten, die es inzwischen neu gibt, kommen hinten dazu; entfallene fliegen raus.
      const namen = moeglich.map((f) => f.name);
      const reihenfolge = [...g.reihenfolge.filter((n) => namen.includes(n)), ...namen.filter((n) => !g.reihenfolge.includes(n))];
      start = { reihenfolge, aus: [...g.aus.filter((n) => namen.includes(n) && !moeglich.find((f) => f.name === n)!.fest), ...namen.filter((n) => !g.reihenfolge.includes(n) && !moeglich.find((f) => f.name === n)!.inListe)], breiten: g.breiten ?? {}, ...(g.stehtBis === null || (g.stehtBis && namen.includes(g.stehtBis)) ? { stehtBis: g.stehtBis } : {}) };
    }
  } catch { /* unlesbar: Werkseinstellung */ }
  const [stand, setStand] = createStore<Stand>(start);
  const merken = () => speichern(schluessel, stand);
  const spalte = (n: string) => moeglich.find((f) => f.name === n)!;
  const [zug, setZug] = createSignal<{ was: string; ziel: string; seite: 'links' | 'rechts' } | null>(null);   // Spalte, die gerade mit der Maus verschoben wird
  let kante = false;   // gerade wird an einer Kante die Breite gezogen – dann ist es kein Verschieben
  const this_ = {
    alle: () => stand.reihenfolge.map(spalte),
    sichtbare: (): S[] => stand.reihenfolge.filter((n) => !stand.aus.includes(n)).map(spalte),
    istAn: (n: string) => !stand.aus.includes(n),
    istFest: (n: string) => !!spalte(n).fest,
    /** Bis zu welcher Spalte bleibt alles beim Rollen stehen? undefined: wie ab Werk der Tabelle, null: keine. */
    stehtBis: (): string | null | undefined => stand.stehtBis,
    setzeStehtBis(n: string | null) { setStand('stehtBis', n); merken(); },
    breite: (f: S) => stand.breiten[f.name] ?? f.breite ?? 160,
    schalten(n: string) {
      if (spalte(n).fest) return;
      if (stand.aus.includes(n)) setStand('aus', (a) => a.filter((x) => x !== n));
      else if (stand.reihenfolge.length - stand.aus.length > 1) setStand('aus', (a) => [...a, n]);   // eine Spalte bleibt immer
      merken();
    },
    /** Spalte „was“ an die Stelle von „wohin“ setzen. */
    schieben(was: string, wohin: string) {
      if (was === wohin) return;
      const r = stand.reihenfolge.filter((n) => n !== was);
      r.splice(r.indexOf(wohin) + (stand.reihenfolge.indexOf(was) < stand.reihenfolge.indexOf(wohin) ? 1 : 0), 0, was);
      setStand('reihenfolge', r); merken();
    },
    schritt(n: string, d: -1 | 1) {
      const r = [...stand.reihenfolge]; const i = r.indexOf(n); const k = i + d;
      if (k < 0 || k >= r.length) return;
      [r[i], r[k]] = [r[k]!, r[i]!];
      setStand('reihenfolge', r); merken();
    },
    /** Hat der Benutzer schon Breiten gezogen? Dann gelten sie wie in Excel genau – sonst passt die Tabelle sich dem Platz an. */
    eigeneBreiten: () => Object.keys(stand.breiten).length > 0,
    /** Alle Breiten auf einmal festhalten (z. B. die gerade sichtbaren, bevor zum ersten Mal gezogen wird). */
    setzeBreiten(b: Record<string, number>, fertig = false) { setStand('breiten', Object.fromEntries(Object.entries(b).map(([n, px]) => [n, Math.max(40, Math.round(px))]))); if (fertig) merken(); },
    /** Doppelklick auf eine Trennlinie (in jeder Tabelle gleich): alle sichtbaren Spalten so breit wie ihr längster Inhalt.
     *  texte(n): die Inhalte der Spalte, wie sie in den Zellen stehen; schrift: die Schrift der Zellen. */
    allePassend(texte: (n: string) => string[], schrift: string, kopfschrift: string, zusatz: Record<string, number> = {}) {   // zusatz: was eine Zelle außer dem Text zeigt (z. B. ☎ vor der Nummer)
      const stift = document.createElement('canvas').getContext('2d')!;
      const b: Record<string, number> = {};
      for (const f of this_.sichtbare()) {
        stift.font = schrift; let breit = 0;
        for (const t of texte(f.name)) breit = Math.max(breit, stift.measureText(t).width);
        stift.font = kopfschrift;
        b[f.name] = Math.min(800, Math.ceil(Math.max(breit + (zusatz[f.name] ?? 0) + 21, stift.measureText(f.titel).width + 21 + 18)));   // Innenabstand und Trennlinie; im Kopf Platz für den Sortierpfeil
      }
      this_.setzeBreiten(b, true);
    },
    setzeBreite(n: string, px: number, fertig: boolean) { setStand('breiten', n, Math.max(40, Math.round(px))); if (fertig) merken(); },
    zuruecksetzen() { setStand(werk()); merken(); },
    /** Kopfzelle wie in Excel an eine andere Stelle ziehen – in jeder Tabelle gleich: ab ein paar Pixeln Weg wird gezogen (ein Klick
     *  sortiert weiter), die gezogene Spalte wird blass, eine Linie zeigt, wo sie landet; Esc bricht ab. Feste Spalten bleiben, wo sie sind. */
    ziehbar: (n: string) => ({
      'data-spalte': n,
      get 'data-spalte-gezogen'() { return zug()?.was === n ? '' : undefined; },
      get 'data-spalte-ziel'() { const z = zug(); return z && z.ziel === n && z.was !== n ? z.seite : undefined; },
      // Die Trennlinie gehört wie in Excel zur Spalte links davon – auch wer knapp rechts der Linie greift, zieht deren Breite
      onPointerMove: (e: PointerEvent) => { (e.currentTarget as HTMLElement).style.cursor = linkeKante(e) ? 'col-resize' : ''; },
      onPointerLeave: (e: PointerEvent) => { (e.currentTarget as HTMLElement).style.cursor = ''; },
      onDblClick: (e: MouseEvent) => { const g = linkeKante(e); if (g) { e.stopPropagation(); g.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: e.clientX })); } },
      onPointerDown: (e: PointerEvent) => {
        { const g = linkeKante(e); if (g && e.button === 0) { e.preventDefault(); e.stopPropagation(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId })); return; } }
        if (e.button !== 0 || kante || (e.target as Element).closest('.griff, input')) return;
        const kopf = (e.currentTarget as HTMLElement).parentElement!, x0 = e.clientX;
        let laeuft = false;
        const unter = (ev: PointerEvent) => {
          const el = [...kopf.querySelectorAll<HTMLElement>('[data-spalte]')].find((x) => { const r = x.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX < r.right; });
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { ziel: el.dataset.spalte!, seite: (ev.clientX < r.left + r.width / 2 ? 'links' : 'rechts') as 'links' | 'rechts' };
        };
        const bewegt = (ev: PointerEvent) => {
          if (!laeuft) { if (Math.abs(ev.clientX - x0) < 6) return; laeuft = true; }
          const u = unter(ev); if (u) setZug({ was: n, ...u });
        };
        const ende = () => { removeEventListener('pointermove', bewegt); removeEventListener('pointerup', los); removeEventListener('keydown', taste, true); setZug(null); };
        const los = () => {
          const z = zug(); ende(); if (!laeuft || !z) return;
          // der Klick nach dem Ziehen sortiert nicht
          addEventListener('click', (k) => { k.stopPropagation(); k.preventDefault(); }, { capture: true, once: true });
          this_.setzen(z.was, z.ziel, z.seite);
        };
        const taste = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && laeuft) { ev.stopPropagation(); laeuft = false; ende(); } };
        addEventListener('pointermove', bewegt); addEventListener('pointerup', los); addEventListener('keydown', taste, true);
      },
    }),
    /** Griff an der rechten Kante eines Spaltenkopfs – in jeder Tabelle gleich, wie in Excel: ziehen ändert die Breite dieser
     *  Spalte, Doppelklick macht alle Spalten so breit wie ihr Inhalt. Auf ein <i class="griff"> legen. */
    griff: (n: string, o: { vorher?: () => void; passend: () => void }) => ({
      title: 'Ziehen: Breite ändern · Doppelklick: alle Spalten passend zum Inhalt', 'aria-hidden': 'true' as const,
      onPointerDown: (e: PointerEvent) => this_.breiteZiehen(e, n, o.vorher),
      onClick: (e: MouseEvent) => e.stopPropagation(),
      onDblClick: (e: MouseEvent) => { e.stopPropagation(); o.passend(); },
    }),
    /** Einfache HTML-Tabelle: die Breiten, wie sie gerade zu sehen sind, festhalten (vor dem ersten Ziehen). */
    festhaltenAus(tabelle: Element) {
      if (this_.eigeneBreiten()) return;
      this_.setzeBreiten(Object.fromEntries([...tabelle.querySelectorAll<HTMLElement>('thead th[data-spalte]')].map((th) => [th.dataset.spalte!, th.getBoundingClientRect().width])));
    },
    /** Einfache HTML-Tabelle: Doppelklick – alle Spalten passend zu dem, was in ihren Zellen steht (alle Zeilen der Tabelle). */
    passendAus(tabelle: Element) {
      const koepfe = [...tabelle.querySelectorAll<HTMLElement>('thead tr:last-child th')], zeilen = [...tabelle.querySelectorAll('tbody tr')];
      const zelle = tabelle.querySelector('tbody td') ?? tabelle, kopf = tabelle.querySelector('thead th') ?? tabelle;
      const texte = (n: string) => { const i = koepfe.findIndex((th) => th.dataset.spalte === n); return i < 0 ? [] : zeilen.flatMap((tr) => ((tr.children[i] as HTMLElement | undefined)?.innerText ?? '').split('\n')); };   // je Zeile im Feld
      this_.allePassend(texte, getComputedStyle(zelle).font, getComputedStyle(kopf).font);
    },
    /** Einfache HTML-Tabelle: Stil der Tabelle – mit eigenen Breiten fest (wie in Excel), sonst wie bisher. dazu: Breite weiterer Spalten ohne Wahl. */
    // min-width 0: sonst hält die Mindestbreite der Tabelle (z. B. 100 % in Preisspiegel und Bieterlisten) sie so breit wie den Platz – der Browser
    // verteilt dann, was eine Spalte schmaler wird, auf die anderen (08.12.2026: „Spalten ziehen wie in Excel klappt noch nicht“)
    tabellenStil: (dazu = 0): Record<string, string> => (this_.eigeneBreiten() ? { 'table-layout': 'fixed', 'min-width': '0', width: `${this_.sichtbare().reduce((x, f) => x + this_.breite(f), 0) + dazu}px` } : {}),
    /** Einfache HTML-Tabelle: Breite eines Spaltenkopfs (eigene Breite, sonst sonst). */
    kopfBreite: (n: string, sonst?: string): string | undefined => (this_.eigeneBreiten() ? `${this_.breite(spalte(n))}px` : sonst),
    /** Spalte „was“ links oder rechts neben „wohin“ setzen. */
    setzen(was: string, wohin: string, seite: 'links' | 'rechts') {
      if (was === wohin || !stand.reihenfolge.includes(wohin)) return;   // z. B. auf eine Spalte außerhalb der Wahl (je Bieter:in)
      const r = stand.reihenfolge.filter((x) => x !== was), i = r.indexOf(wohin);
      r.splice(seite === 'links' ? i : i + 1, 0, was);
      setStand('reihenfolge', r); merken();
    },
    /** Wie in Excel: Ziehen an der rechten Kante ändert nur diese Spalte. vorher: z. B. die gerade sichtbaren Breiten festhalten. */
    breiteZiehen(e: PointerEvent, n: string, vorher?: () => void) {
      e.preventDefault(); e.stopPropagation();
      vorher?.(); kante = true;
      const start = e.clientX, b0 = this_.breite(spalte(n));
      const bewegt = (x: PointerEvent) => this_.setzeBreite(n, b0 + x.clientX - start, false);
      ziehenAmFenster(bewegt, (x) => { kante = false; this_.setzeBreite(n, b0 + x.clientX - start, true); });
    },
  };
  return this_;
}
/** Was gezeigte Zellen außer ihrem Text zeigen (Symbol, Einrückung, Klappe): Breite des Inhalts minus Breite des Texts, je Spalte das Größte.
 *  Für „alle Spalten passend“ – gemessen an den Zellen, die gerade zu sehen sind. */
export function zusatzMessen(zellen: { spalte: string; el: Element; text: string }[], schrift: string): Record<string, number> {
  const stift = document.createElement('canvas').getContext('2d')!; stift.font = schrift;
  const bereich = document.createRange(), aus: Record<string, number> = {};
  for (const z of zellen) {
    if (!z.text) continue;
    bereich.selectNodeContents(z.el);
    aus[z.spalte] = Math.max(aus[z.spalte] ?? 0, Math.ceil(bereich.getBoundingClientRect().width - stift.measureText(z.text).width));
  }
  return aus;
}
/** Was das Spaltenfeld von einer Spaltenwahl braucht – gleich, welche Art Spalten sie verwaltet. */
export type Spaltenwahl = Pick<ReturnType<typeof spaltenwahl<Spaltenart>>, 'alle' | 'istAn' | 'istFest' | 'schalten' | 'schieben' | 'schritt' | 'zuruecksetzen'>
  & Partial<Pick<ReturnType<typeof spaltenwahl<Spaltenart>>, 'stehtBis' | 'setzeStehtBis'>>;   // stehen lassen: nur wo eine Tabelle rollt

/** Die Spalten einer Tabelle aus dem Datenmodell: jedes Feld außer langen Texten und verborgenen Feldern. */
export const spaltenFuer = (m: ObjektModell, satz?: Spaltensatz) => {
  if (!satz) return spaltenwahl<Feld>(`bp_spalten_${m.name}`, m.felder.filter((f) => (f.inListe || f.spalte) && f.art !== 'langtext' && !f.verborgen));
  // Spaltensatz (z. B. ein Reiter der Türliste): seine Spalten ab Werk an, in seiner Reihenfolge; die übrigen Felder wählbar dahinter
  const feld = (n: string) => m.felder.find((f) => f.name === n);
  const an = satz.spalten.map(feld).filter((f): f is Feld => !!f);
  const rest = m.felder.filter((f) => !satz.spalten.includes(f.name) && (f.inListe || f.spalte) && f.art !== 'langtext' && !f.verborgen);
  return spaltenwahl<Feld>(`bp_spalten_${m.name}_${satz.id}`, [...an.map((f) => ({ ...f, inListe: true })), ...rest.map((f) => ({ ...f, inListe: false }))]);
};
/** Ein benannter Satz Spalten einer Tabelle (Reiter über der Tabelle) – je Satz merkt sich die Tabelle Auswahl, Reihenfolge und Breiten. */
export interface Spaltensatz { id: string; titel: string; spalten: string[] }

/** Spaltenbreite wie in Excel auch in einfachen Tabellen (Fenster, Vorschauen, Karten): als ref an die <table> – an jeder Kopfzelle der
 *  ersten Kopfzeile ein Griff; Ziehen (auch an der linken Kante der nächsten Spalte) ändert diese Spalte, Doppelklick stellt die Breiten
 *  wieder wie ab Werk (nach dem Inhalt). Gemerkt je Tabelle (schluessel) im Browser. */
export function spaltenZiehbar(schluessel: string) {
  const k = `bp.spalten.${schluessel}`;
  const lies = (): number[] | null => { const w = holen<unknown>(k, null); return Array.isArray(w) && w.every((x) => typeof x === 'number') ? w : null; };
  return (t: HTMLTableElement) => {
    const koepfe = () => [...t.querySelectorAll<HTMLTableCellElement>(":scope > thead > tr:first-child > th")];
    const anwenden = (b: number[] | null) => {
      const K = koepfe();
      if (!b || b.length !== K.length) { t.style.tableLayout = ''; t.style.width = ''; K.forEach((th) => { th.style.width = ''; }); return; }
      t.style.tableLayout = 'fixed'; t.style.width = `${b.reduce((s, x) => s + x, 0)}px`; K.forEach((th, i) => { th.style.width = `${b[i]}px`; });
    };
    const ziehen = (e: PointerEvent, i: number) => {
      e.preventDefault(); e.stopPropagation();
      const b = lies() ?? koepfe().map((th) => th.getBoundingClientRect().width), x0 = e.clientX, b0 = b[i]!;
      const setze = (x: number) => { b[i] = Math.max(32, Math.round(b0 + x - x0)); anwenden(b); };
      const bewegt = (x: PointerEvent) => setze(x.clientX);
      ziehenAmFenster(bewegt, (x) => { setze(x.clientX); speichern(k, b); });
    };
    const ausstatten = () => {
      koepfe().forEach((th, i) => {
        if (th.colSpan > 1 || th.querySelector(':scope > .griff')) return;
        th.dataset.spalte ??= String(i);
        const g = document.createElement('i'); g.className = 'griff'; g.title = 'Ziehen: Breite ändern · Doppelklick: wieder nach dem Inhalt'; g.setAttribute('aria-hidden', 'true');
        g.addEventListener('pointerdown', (e) => ziehen(e, i));
        g.addEventListener('click', (e) => e.stopPropagation());
        g.addEventListener('dblclick', (e) => { e.stopPropagation(); try { localStorage.removeItem(k); } catch { /* ohne Speicher */ } anwenden(null); });
        th.append(g);
        // die Trennlinie auch von rechts greifen (wie in Excel): linke Kante der Spalte gehört zum Griff davor
        th.addEventListener('pointerdown', (e) => { if (i > 0 && e.clientX - th.getBoundingClientRect().left <= KANTE && e.button === 0) ziehen(e, i - 1); });
      });
      anwenden(lies());
    };
    queueMicrotask(ausstatten);
    const mo = new MutationObserver(() => { if (koepfe().some((th) => th.colSpan <= 1 && !th.querySelector(':scope > .griff'))) ausstatten(); });
    mo.observe(t, { childList: true, subtree: true });
  };
}
