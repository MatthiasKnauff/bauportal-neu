// Baustein „Kontextmenü“: kurzes Menü an der Maus – höchstens 9 Punkte (Regel seit 27.11.2026, vorher 6), überall gleich.
import { tippen } from '../unterbau/geraet';
import { For, Show, createEffect, createSignal, onCleanup } from 'solid-js';
import { fixLage } from '../unterbau/design';
import { hinweis } from '../unterbau/meldungen';

export const HOECHSTENS = 9;
export interface Menuepunkt {
  titel: string; tun?: () => void; gefahr?: boolean; gesperrt?: boolean;
  an?: boolean;              // ✓ davor (z. B. die Art, die die Position schon hat)
  unter?: Menuepunkt[];      // Untermenü (▸): ersetzt das Menü an derselben Stelle – so bleibt jedes bei höchstens 9 Punkten
  zeichen?: string;          // kleines Zeichen davor (z. B. im Hilfemenü wie bisher 📖 ✨ 💬)
  hinweis?: string;          // leiser Zusatz hinter dem Titel (z. B. „neu für dich“)
  kuerzel?: string;          // Tastenkürzel rechts (wie bisher: Doppelklick, Strg+C, Entf …) – nur Anzeige, die Taste gilt im Bereich selbst
}
const [menue, setMenue] = createSignal<{ x: number; y: number; punkte: Menuepunkt[] } | null>(null);

/** Menü unter einem Knopf (z. B. „?“ in der Kopfleiste), rechtsbündig daran. */
export function zeigeMenueUnter(el: Element, punkte: Menuepunkt[]): void {
  const r = el.getBoundingClientRect();
  oeffnen(Math.max(8, r.right - 360), r.bottom + 6, punkte);
}
export function zeigeMenue(e: MouseEvent, punkte: Menuepunkt[]): void {
  e.preventDefault();
  oeffnen(e.clientX, e.clientY, punkte);
}
function oeffnen(x: number, y: number, punkte: Menuepunkt[]): void {
  if (punkte.length > HOECHSTENS) console.warn(`Kontextmenü mit mehr als ${HOECHSTENS} Punkten – gekürzt`);
  const p = punkte.slice(0, HOECHSTENS);
  setMenue({ x: Math.min(x, innerWidth - 250), y: Math.min(y, innerHeight - p.length * 38 - 16), punkte: p });
}

// ---------- überall (wie bisher, head.js): wo eine App kein eigenes Menü hat, das Menü aus dem, was dort ist ----------
// im Eingabefeld die Grundpunkte zum Bearbeiten; an einer Zeile oder Karte ihre Knöpfe (dasselbe wie ein Klick, Löschen zuletzt), dazu Text bzw.
// Markiertes kopieren und Links; ohne eigene Knöpfe die Knöpfe der Menüleiste (17.12.2026). Umschalt + rechte Maustaste: das Menü des Browsers.
const FELD = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=range]):not([type=color]), textarea, [contenteditable=""], [contenteditable="true"]';
const ZEILE = 'tr, li, [role="listitem"], [role="row"], [role="treeitem"], .karte, .kachel, .bt-karte, .kq-zeile, fieldset';
const kopieren = (t: string) => void navigator.clipboard?.writeText(t).then(() => hinweis('Kopiert.'), () => hinweis('Kopieren bitte mit Strg+C.'));
const knopfText = (b: HTMLElement) => (b.getAttribute('aria-label') || b.textContent || b.title || '').replace(/\s+/g, ' ').trim();
const sichtbar = (b: HTMLElement) => !!(b.offsetWidth || b.offsetHeight) && getComputedStyle(b).visibility !== 'hidden';
function feldPunkte(f: HTMLInputElement | HTMLTextAreaElement | HTMLElement): Menuepunkt[] {
  const ro = 'readOnly' in f ? (f as HTMLInputElement).readOnly || (f as HTMLInputElement).disabled : false;
  const sel = 'selectionStart' in f ? ((f as HTMLInputElement).selectionEnd ?? 0) > ((f as HTMLInputElement).selectionStart ?? 0) : !!String(getSelection() ?? '');
  const tun = (c: string) => () => { f.focus(); document.execCommand(c); };
  return [{ titel: 'Rückgängig', kuerzel: 'Strg+Z', tun: tun('undo'), gesperrt: ro },
    { titel: 'Ausschneiden', kuerzel: 'Strg+X', tun: tun('cut'), gesperrt: ro || !sel },
    { titel: 'Kopieren', kuerzel: 'Strg+C', tun: tun('copy'), gesperrt: !sel },
    { titel: 'Einfügen', kuerzel: 'Strg+V', gesperrt: ro, tun: () => void navigator.clipboard?.readText().then((t) => { f.focus(); document.execCommand('insertText', false, t); }, () => hinweis('Einfügen bitte mit Strg+V – der Browser erlaubt das hier nicht.')) },
    { titel: 'Alles markieren', kuerzel: 'Strg+A', tun: () => { f.focus(); if ('select' in f) (f as HTMLInputElement).select(); else document.execCommand('selectAll'); } }];
}
/** Die Knöpfe der Menüleiste (dasselbe wie ein Klick darauf) – Rückgängig und Wiederholen ans Ende */
function leistenPunkte(): Menuepunkt[] {
  const leiste = document.querySelector('[role="toolbar"][aria-label="Menüleiste"]'), gesehen = new Set<string>();
  const alle = leiste ? Array.from(leiste.querySelectorAll<HTMLElement>('button.band-knopf:not([disabled])')).filter(sichtbar).flatMap((b): Menuepunkt[] => {
    const tx = knopfText(b); if (!tx || gesehen.has(tx)) return []; gesehen.add(tx);
    return [{ titel: tx, tun: () => b.click(), gefahr: b.classList.contains('rot') || /lösch|entfern|papierkorb/i.test(tx) }];
  }) : [];
  const rueck = (k: Menuepunkt) => /^(Zurück|Wieder)$/.test(k.titel);
  return [...alle.filter((k) => !rueck(k)), ...alle.filter(rueck)];
}
function zeilenPunkte(t: Element): Menuepunkt[] {
  let z: Element | null = t.closest(ZEILE);
  const z0 = z;   // die Zeile bzw. Karte unter der Maus – für „Text kopieren“, auch wenn sie selbst keine Knöpfe hat
  while (z && (z.getBoundingClientRect().height > innerHeight * 0.75 || !z.querySelector('button, a[href]'))) z = z.parentElement?.closest(ZEILE) ?? null;
  const knoepfe: Menuepunkt[] = [], gesehen = new Set<string>();
  if (z) for (const b of Array.from(z.querySelectorAll<HTMLElement>('button:not([disabled]):not([role="tab"]):not([role="menuitem"])'))) {
    const tx = knopfText(b);
    if (!tx || !sichtbar(b) || gesehen.has(tx) || /^[▸▾▴▹◂›‹»«×✕⋯…]+$/.test(tx) || b.closest('.kontextmenue')) continue;
    gesehen.add(tx); knoepfe.push({ titel: tx, tun: () => b.click(), gefahr: /lösch|entfern|🗑|papierkorb/i.test(`${tx} ${b.title}`) });
  }
  const sel = String(getSelection() ?? '').trim(), link = t.closest<HTMLAnchorElement>('a[href]'), extra: Menuepunkt[] = [];
  if (sel) extra.push({ titel: 'Kopieren', kuerzel: 'Strg+C', tun: () => kopieren(sel) });
  else if (z) { const zt = (z as HTMLElement).innerText.replace(/\n{2,}/g, '\n').trim(); if (zt && zt.length < 2000) extra.push({ titel: 'Text kopieren', tun: () => kopieren(zt.replace(/\t/g, ' ')) }); }
  if (link && !/^javascript:/i.test(link.getAttribute('href') ?? '')) extra.push({ titel: 'Link öffnen', tun: () => link.click() }, { titel: 'Link kopieren', tun: () => kopieren(link.href) });
  // ohne eigene Knöpfe (leere Fläche, Summenzeile, Kärtchen …): die Knöpfe der Menüleiste dieser Ansicht (17.12.2026: „konsequent überall
  // die rechte Maustaste als Kontextmenü“) – Rückgängig/Wiederholen hinten, Löschen zuletzt
  if (!knoepfe.length && !link) {
    if (z0 && !sel) { const zt = (z0 as HTMLElement).innerText.replace(/\n{2,}/g, '\n').trim(); if (zt && zt.length < 2000 && !extra.length) extra.push({ titel: 'Text kopieren', tun: () => kopieren(zt.replace(/\t/g, ' ')) }); }
    knoepfe.push(...leistenPunkte());
    if (!knoepfe.length) return extra;
  }
  const gefahr = knoepfe.filter((k) => k.gefahr), normal = knoepfe.filter((k) => !k.gefahr);
  return [...normal.slice(0, HOECHSTENS - extra.length - (gefahr.length ? 1 : 0)), ...extra, ...gefahr.slice(0, 1)];   // Löschen immer zuletzt
}
function ueberall(e: MouseEvent): void {
  if (e.defaultPrevented || e.shiftKey || tippen()) return;   // eigenes Menü der App · Browser gewünscht · Touch
  const t = e.target instanceof Element ? e.target : (e.target as Node | null)?.parentElement;
  if (!t || t.closest('.kontextmenue, canvas, iframe, embed, object, video')) return;
  const f = t.closest<HTMLElement>(FELD);
  const punkte = f ? feldPunkte(f) : zeilenPunkte(t);
  if (punkte.length) zeigeMenue(e, punkte);
}

export function Kontextmenue() {
  const zu = () => setMenue(null);
  // als letzte Stelle (Blasen bis zum Dokument): eigene Menüe der Apps haben preventDefault schon gerufen
  document.addEventListener('contextmenu', ueberall);
  onCleanup(() => document.removeEventListener('contextmenu', ueberall));
  // Esc schließt nur das Menü – nicht zugleich, was darunter auf Esc hört (z. B. die Auswahl)
  // stopImmediatePropagation (18.12.2026): das Fenster hört ebenfalls am Dokument – stopPropagation hielt es nicht auf, Esc schloss Menü und Fenster
  const taste = (e: KeyboardEvent) => { if (e.key === 'Escape' && menue()) { e.preventDefault(); e.stopImmediatePropagation(); zu(); } };
  const draussen = (e: MouseEvent) => { if (!(e.target as Element).closest?.('.kontextmenue')) zu(); };
  document.addEventListener('mousedown', draussen);
  document.addEventListener('keydown', taste, true);
  window.addEventListener('blur', zu);
  onCleanup(() => { document.removeEventListener('mousedown', draussen); document.removeEventListener('keydown', taste, true); window.removeEventListener('blur', zu); });
  return (
    <Show when={menue()}>{(m) => (
      <div class="kontextmenue" role="menu" onContextMenu={(e) => e.preventDefault()} ref={(el) => createEffect(() => fixLage(el, m().x, m().y))}>   {/* ganz im Bild – sonst wird die Seite breiter und das Handy zoomt heraus */}
        <For each={m().punkte}>{(p) => (
          <button role="menuitem" classList={{ gefahr: p.gefahr, an: p.an }} aria-haspopup={p.unter ? 'menu' : undefined} disabled={p.gesperrt}
            onClick={() => { if (p.unter) { oeffnen(m().x, m().y, p.unter); return; } zu(); p.tun?.(); }}>
            <Show when={p.zeichen}><span class="km-zeichen" aria-hidden="true">{p.zeichen}</span></Show>{p.an ? '✓ ' : ''}{p.titel}{p.unter ? ' ▸' : ''}<Show when={p.hinweis}> <small class="km-hinweis">{p.hinweis}</small></Show><Show when={p.kuerzel}><small class="km-kuerzel" aria-hidden="true">{p.kuerzel}</small></Show></button>
        )}</For>
      </div>
    )}</Show>
  );
}
