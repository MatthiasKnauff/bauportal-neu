// Baustein „Fenster“: eigenes Fenster statt Browser-Rückfrage. Schließt nur über seine Knöpfe.
// Abbrechen verwirft mit Rückfrage: Hat das Fenster ungespeicherte Änderungen (geaendert), fragt es vor dem Schließen –
// beim Knopf „Abbrechen“ und bei Esc. OK speichert und schließt. Sagt ein Fenster nicht selbst, ob sich etwas geändert hat, merkt es das Fenster:
// Hat es einen Knopf „Abbrechen“ und steht in einem Schreibfeld etwas anderes als am Anfang, wird gefragt (29.12.2026 – eine geschriebene Mail war
// sonst mit einem Esc weg).
// Verschiebbar am Titel; das große Fenster (z. B. Druckvorschau) zusätzlich an der Ecke unten rechts in der Größe veränderbar. „Loslösen“ oben
// rechts macht es zum freien Fenster außerhalb des Browsers (baukasten/hinausknopf) – z. B. auf dem zweiten Bildschirm.
import type { JSX } from 'solid-js';
import { Show, createSignal, onCleanup, onMount } from 'solid-js';
import { Portal } from 'solid-js/web';
import { herausziehen, hereinholen, portalZiel, type Loesart } from '../unterbau/ausserhalb';
import { HinausKnopf } from './hinausknopf';
import { handy, tippen } from '../unterbau/geraet';
import { ziehenAmFenster } from '../unterbau/ziehen';

export function Dialog(p: { titel: string; children: JSX.Element; knoepfe?: JSX.Element; onAbbrechen?: () => void; geaendert?: () => boolean; breit?: boolean; gross?: boolean;
  /** Stellschraube: feste Breite in px (höchstens der Bildschirm), z. B. „Arbeitszeit & Feiertage“ wie bisher 860 */
  breite?: number;
  /** Stellschraube: still neben dem Titel (z. B. „LV 01 Dachabdichtungsarbeiten“ neben „Ausschreibungsdaten“) */
  unter?: string;
  /** Stellschraube: füllt das ganze Browserfenster (z. B. die Druckvorschau in einem eigenen Fenster) */
  vollbild?: boolean;
  /** Stellschraube: kommt am Handy von unten (wie bisher „Hinzufügen“ im Bautagebuch) – geschlossen über ✕ im Titel statt einer Knopfreihe */
  vonUnten?: boolean;
  /** Stellschraube: ein Knopf rechts im Titel (z. B. „Fertig“ beim Skizzieren am Handy im Vollbild, 18.12.2026) */
  titelRechts?: JSX.Element }) {
  let kasten!: HTMLDivElement;
  // ein Fenster, das aufgeht, während „Ansehen“ offen ist (Rückfrage, Einladen, Mail …), liegt darüber – das zuletzt geöffnete oben
  const ueberAnsehen = !!document.querySelector('.ansehen');
  const [frage, setFrage] = createSignal<(() => void) | null>(null);
  const [versatz, setVersatz] = createSignal({ x: 0, y: 0 });
  const [draussen, setDraussen] = createSignal(false);
  const hinaus = (art: Loesart = 'oben') => {
    const hinter = kasten.parentElement!, alt = versatz();
    void herausziehen(hinter, { b: kasten.offsetWidth, h: kasten.offsetHeight }, () => { setDraussen(false); setVersatz(alt); }, art).then((ok) => {
      if (!ok) return;
      setDraussen(true); setVersatz({ x: 0, y: 0 });
      hinter.ownerDocument.addEventListener('keydown', taste, true);
    });
  };
  // Am Titel ziehen: das Fenster folgt der Maus, bleibt aber mit dem Titel im Bild
  const ziehen = (e: PointerEvent) => {
    if (e.button !== 0 || handy() || draussen() || p.vollbild) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const start = { x: e.clientX, y: e.clientY }, v0 = versatz(), r0 = kasten.getBoundingClientRect();
    const lage = (x: PointerEvent) => setVersatz({ x: v0.x + Math.min(innerWidth - 80 - r0.left, Math.max(80 - r0.right, x.clientX - start.x)), y: v0.y + Math.min(innerHeight - 40 - r0.top, Math.max(-r0.top, x.clientY - start.y)) });
    ziehenAmFenster(lage, lage);
  };
  // was in den Schreibfeldern stand, als man hineinging – Suchfelder (type=search) zählen nicht, dort steht nichts, was verloren geht
  const anfang = new Map<HTMLElement, string>();
  const text = (x: HTMLElement) => ('value' in x ? String(x.value) : x.textContent ?? '');
  const hinein = (e: Event) => { const x = (e.target as HTMLElement).closest<HTMLElement>('textarea, [contenteditable="true"], input:is([type="text"], [type="number"], [type="email"], [type="tel"], [type="url"], :not([type]))');
    if (x && !anfang.has(x) && !x.closest('.schwebt')) anfang.set(x, text(x)); };
  const abbrechenKnopf = (k: Element | null) => !!k && (k.hasAttribute('data-abbrechen') || k.textContent?.trim() === 'Abbrechen');
  const geaendert = () => (p.geaendert ? p.geaendert() : [...kasten.querySelectorAll('.fenster-knoepfe button')].some(abbrechenKnopf) && [...anfang].some(([x, wert]) => kasten.contains(x) && text(x) !== wert));
  /** Schließen über Abbrechen: bei Änderungen erst fragen. */
  const abbrechen = (tun: () => void) => { if (geaendert()) setFrage(() => tun); else tun(); };
  // Tab läuft im Fenster im Kreis: Nach dem letzten Knopf kommt das erste Feld, nicht die verdeckte Seite dahinter (28.12.2026)
  const imKreis = (e: KeyboardEvent) => {
    const jetzt = kasten.ownerDocument.activeElement;
    if (!kasten.contains(jetzt)) return;
    const ziele = [...kasten.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, iframe, [contenteditable="true"], [tabindex]')]
      .filter((x) => x.tabIndex >= 0 && !(x as HTMLButtonElement).disabled && x.getClientRects().length > 0);
    const erstes = ziele[0], letztes = ziele[ziele.length - 1];
    if (!erstes || !letztes) { e.preventDefault(); return; }
    if (e.shiftKey ? jetzt === erstes || jetzt === kasten : jetzt === letztes) { e.preventDefault(); (e.shiftKey ? letztes : erstes).focus(); }
  };
  const taste = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' && (e.key !== 'Escape' || !p.onAbbrechen)) return;
    // Tasten gelten dem obersten Fenster (z. B. die Karte, die aus der Druckvorschau geöffnet wurde) – nicht allen offenen
    const alle = kasten.ownerDocument.querySelectorAll('.fenster-hinter, .schwebefenster');
    if (alle[alle.length - 1] !== kasten.parentElement) return;
    if (e.key === 'Tab') { imKreis(e); return; }
    // Wird gerade direkt im Inhalt geschrieben (z. B. ein Wert im Ausdruck), verwirft Esc dort – nicht das ganze Fenster
    if ((e.composedPath()[0] as HTMLElement | undefined)?.isContentEditable) return;
    // eine offene Auswahl (Liste, Menü) im Fenster schließt Esc selbst – erst das nächste Esc gilt dem Fenster
    if ((e.composedPath()[0] as HTMLElement | undefined)?.closest?.('.schwebt, [role=listbox], [role=menu]')) return;
    e.stopPropagation();
    if (frage()) setFrage(null); else abbrechen(p.onAbbrechen!);
  };
  // „Abbrechen“ unten im Fenster und Knöpfe mit data-abbrechen laufen über dieselbe Rückfrage
  let verworfen = false;
  const klick = (e: MouseEvent) => {
    const k = (e.target as HTMLElement).closest('[data-abbrechen], .fenster-knoepfe button') as HTMLElement | null;
    if (verworfen || !abbrechenKnopf(k) || !geaendert() || frage()) return;
    e.stopPropagation(); e.preventDefault();
    setFrage(() => () => { verworfen = true; k!.click(); verworfen = false; });
  };
  const vorher = document.activeElement as HTMLElement | null;   // wo man war – dorthin geht es nach dem Schließen zurück
  const ziel = portalZiel();   // aus einem herausgezogenen Fenster geöffnet: dort (unterbau/ausserhalb)
  onMount(() => {
    ziel.ownerDocument.addEventListener('keydown', taste, true);
    kasten.addEventListener('click', klick, true);
    kasten.addEventListener('focusin', hinein); kasten.addEventListener('beforeinput', hinein, true);   // beforeinput: ein Feld, das schon beim Aufgehen den Fokus hatte
    // Im großen Fenster (z. B. Druckvorschau) steht oben etwas zum Ansehen – dort bleibt der Blick, kein Sprung ins erste Feld
    // mit dem Finger ebenso: der Sprung ins erste Feld öffnete die Tastatur und schob die Seite (16.12.2026)
    // Stellschraube autofocus: ein Feld damit geht vor (z. B. die Suche unter Umschaltern) – sonst das erste Feld (17.12.2026: das Attribut
    // allein wirkte im Dialog nicht, der Sprung ins erste Feld kam danach)
    if (p.gross || tippen(kasten.ownerDocument.defaultView ?? window)) kasten.focus(); else (kasten.querySelector<HTMLElement>('[autofocus]') ?? kasten.querySelector<HTMLElement>('input, textarea, button'))?.focus();
  });
  onCleanup(() => { ziel.ownerDocument.removeEventListener('keydown', taste, true); kasten.ownerDocument.removeEventListener('keydown', taste, true); hereinholen(kasten.parentElement!);
    // nur, wenn danach nichts anderes den Fokus hat (ein nächstes Fenster) – und nicht mit dem Finger: ein Feld öffnete die Tastatur
    if (vorher && !tippen(window)) queueMicrotask(() => { if (vorher.isConnected && document.activeElement === document.body) vorher.focus({ preventScroll: true }); }); });
  return (
    <Portal mount={ziel}>
      <div class="fenster-hinter" classList={{ 'ueber-ansehen': ueberAnsehen, vollbild: p.vollbild, unten: p.vonUnten, draussen: draussen() }}>
        <div class="fenster" classList={{ breit: p.breit, gross: p.gross, vollbild: p.vollbild, unten: p.vonUnten }} role="dialog" aria-modal="true" aria-label={p.titel} tabindex="-1" ref={kasten}
          style={{ ...(p.vollbild || p.vonUnten || draussen() ? {} : { translate: `${versatz().x}px ${versatz().y}px` }), ...(p.breite ? { width: `min(calc(${p.breite} * var(--px)), 100%)`, 'max-width': p.gross ? '100%' : `min(calc(${p.breite} * var(--px)), 100%)` } : {}) }}>
          <h2 class="fenster-titel" onPointerDown={ziehen} title={draussen() ? 'Freies Fenster außerhalb des Browsers – Schließen holt es zurück' : 'Zum Verschieben ziehen'}>{p.titel}<Show when={p.unter}><span class="fenster-unter">{p.unter}</span></Show>
            <Show when={!draussen() && !handy() && !p.vollbild && !p.vonUnten}><HinausKnopf hinaus={hinaus} /></Show>
            <Show when={p.vonUnten && p.onAbbrechen}><button type="button" class="fenster-zu" aria-label="Schließen" onClick={() => abbrechen(p.onAbbrechen!)}>✕</button></Show>
            <Show when={p.titelRechts}><span class="fenster-titel-rechts">{p.titelRechts}</span></Show></h2>
          <div class="fenster-inhalt">{p.children}</div>
          {/* Die Knöpfe bleiben im Fenster (nur verdeckt), damit „Verwerfen“ den gedrückten Knopf danach wirklich auslöst */}
          <Show when={p.knoepfe}><div class="fenster-knoepfe" hidden={!!frage()}>{p.knoepfe}</div></Show>
          <Show when={frage()}><VerwerfenFrage onWeiter={() => setFrage(null)} onVerwerfen={() => { const t = frage()!; setFrage(null); t(); }} /></Show>
        </div>
      </div>
    </Portal>
  );
}

/** Die Rückfrage vor dem Verwerfen – im Fenster und unter einer Karte mit OK/Abbrechen (Detailkarte „bestaetigen“). */
export function VerwerfenFrage(p: { onWeiter: () => void; onVerwerfen: () => void }) {
  return (
    <div class="fenster-knoepfe fenster-frage" role="alertdialog" aria-label="Änderungen verwerfen?">
      <span>Änderungen verwerfen?</span>
      <button class="knopf" onClick={() => p.onWeiter()}>Weiter bearbeiten</button>
      <button class="knopf gefahr" onClick={() => p.onVerwerfen()}>Verwerfen</button>
    </div>
  );
}
