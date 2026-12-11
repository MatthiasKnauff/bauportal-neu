// Baustein „Fenster“: eigenes Fenster statt Browser-Rückfrage. Schließt nur über seine Knöpfe.
// Abbrechen verwirft mit Rückfrage: Hat das Fenster ungespeicherte Änderungen (geaendert), fragt es vor dem Schließen –
// beim Knopf mit data-abbrechen und bei Esc. OK speichert und schließt.
// Verschiebbar am Titel; das große Fenster (z. B. Druckvorschau) zusätzlich an der Ecke unten rechts in der Größe veränderbar. Über den Rand
// des Browsers hinaus gezogen steht es als eigenes Fenster außerhalb (Wunsch 11.12.2026, unterbau/ausserhalb) – z. B. auf dem zweiten Bildschirm.
import type { JSX } from 'solid-js';
import { Show, createSignal, onCleanup, onMount } from 'solid-js';
import { Portal } from 'solid-js/web';
import { amRandDerSeite, ausserhalbDerSeite, herausziehbar, hinausMoeglich, herausziehen, hereinholen, portalZiel } from '../unterbau/ausserhalb';
import { handy } from '../unterbau/geraet';
import { ziehenAmFenster } from '../unterbau/ziehen';

export function Dialog(p: { titel: string; children: JSX.Element; knoepfe?: JSX.Element; onAbbrechen?: () => void; geaendert?: () => boolean; breit?: boolean; gross?: boolean;
  /** Stellschraube: feste Breite in px (höchstens der Bildschirm), z. B. „Arbeitszeit & Feiertage“ wie bisher 860 */
  breite?: number;
  /** Stellschraube: still neben dem Titel (z. B. „LV 01 Dachabdichtungsarbeiten“ neben „Ausschreibungsdaten“) */
  unter?: string;
  /** Stellschraube: füllt das ganze Browserfenster (z. B. die Druckvorschau in einem eigenen Fenster) */
  vollbild?: boolean;
  /** Stellschraube: kommt am Handy von unten (wie bisher „Hinzufügen“ im Bautagebuch) – geschlossen über ✕ im Titel statt einer Knopfreihe */
  vonUnten?: boolean }) {
  let kasten!: HTMLDivElement;
  // ein Fenster, das aufgeht, während „Ansehen“ offen ist (Rückfrage, Einladen, Mail …), liegt darüber – das zuletzt geöffnete oben
  const ueberAnsehen = !!document.querySelector('.ansehen');
  const [frage, setFrage] = createSignal<(() => void) | null>(null);
  const [versatz, setVersatz] = createSignal({ x: 0, y: 0 });
  const [draussen, setDraussen] = createSignal(false);
  const hinaus = () => {
    const hinter = kasten.parentElement!, alt = versatz();
    void herausziehen(hinter, { b: kasten.offsetWidth, h: kasten.offsetHeight }, () => { setDraussen(false); setVersatz(alt); }).then((ok) => {
      if (!ok) return;
      setDraussen(true); setVersatz({ x: 0, y: 0 });
      hinter.ownerDocument.addEventListener('keydown', taste, true);
    });
  };
  // Am Titel ziehen: das Fenster folgt der Maus, bleibt aber mit dem Titel im Bild
  const ziehen = (e: PointerEvent) => {
    if (e.button !== 0 || handy() || draussen() || p.vollbild) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);   // auch über den Rand des Browsers hinaus
    const start = { x: e.clientX, y: e.clientY }, v0 = versatz(), r0 = kasten.getBoundingClientRect();
    const bewegt = (x: PointerEvent) => {
      // beim Ziehen frei, auch über den Rand (wie das bewegliche Fenster) – beim Loslassen in der Seite bleibt der Titel im Bild
      // am Rand der Seite angekommen: jetzt hinaus (siehe unterbau/ausserhalb)
      if (herausziehbar() && amRandDerSeite(x.clientX, x.clientY)) { ende(); setVersatz(v0); hinaus(); return; }
      setVersatz({ x: v0.x + x.clientX - start.x, y: v0.y + x.clientY - start.y });
    };
    const ende = ziehenAmFenster(bewegt, (x) => {
      const dx = Math.min(innerWidth - 80 - r0.left, Math.max(80 - r0.right, x.clientX - start.x));
      const dy = Math.min(innerHeight - 40 - r0.top, Math.max(-r0.top, x.clientY - start.y));
      const draussenLos = x.type === 'pointerup' && ausserhalbDerSeite(x.clientX, x.clientY);
      setVersatz(draussenLos ? v0 : { x: v0.x + dx, y: v0.y + dy });
      if (draussenLos && hinausMoeglich()) hinaus();
    });
  };
  /** Schließen über Abbrechen: bei Änderungen erst fragen. */
  const abbrechen = (tun: () => void) => { if (p.geaendert?.()) setFrage(() => tun); else tun(); };
  const taste = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !p.onAbbrechen) return;
    // Esc gilt dem obersten Fenster (z. B. die Karte, die aus der Druckvorschau geöffnet wurde) – nicht allen offenen
    const alle = kasten.ownerDocument.querySelectorAll('.fenster-hinter, .schwebefenster');
    if (alle[alle.length - 1] !== kasten.parentElement) return;
    // Wird gerade direkt im Inhalt geschrieben (z. B. ein Wert im Ausdruck), verwirft Esc dort – nicht das ganze Fenster
    if ((e.composedPath()[0] as HTMLElement | undefined)?.isContentEditable) return;
    // eine offene Auswahl (Liste, Menü) im Fenster schließt Esc selbst – erst das nächste Esc gilt dem Fenster
    if ((e.composedPath()[0] as HTMLElement | undefined)?.closest?.('.schwebt, [role=listbox], [role=menu]')) return;
    e.stopPropagation();
    if (frage()) setFrage(null); else abbrechen(p.onAbbrechen);
  };
  // Knöpfe mit data-abbrechen laufen über dieselbe Rückfrage
  const klick = (e: MouseEvent) => {
    const k = (e.target as HTMLElement).closest('[data-abbrechen]') as HTMLElement | null;
    if (!k || !p.geaendert?.() || frage()) return;
    e.stopPropagation(); e.preventDefault();
    setFrage(() => () => { k.removeAttribute('data-abbrechen'); k.click(); });
  };
  const ziel = portalZiel();   // aus einem herausgezogenen Fenster geöffnet: dort (unterbau/ausserhalb)
  onMount(() => {
    ziel.ownerDocument.addEventListener('keydown', taste, true);
    kasten.addEventListener('click', klick, true);
    // Im großen Fenster (z. B. Druckvorschau) steht oben etwas zum Ansehen – dort bleibt der Blick, kein Sprung ins erste Feld
    if (p.gross) kasten.focus(); else (kasten.querySelector('input, textarea, button') as HTMLElement | null)?.focus();
  });
  onCleanup(() => { ziel.ownerDocument.removeEventListener('keydown', taste, true); kasten.ownerDocument.removeEventListener('keydown', taste, true); hereinholen(kasten.parentElement!); });
  return (
    <Portal mount={ziel}>
      <div class="fenster-hinter" classList={{ 'ueber-ansehen': ueberAnsehen, vollbild: p.vollbild, unten: p.vonUnten, draussen: draussen() }}>
        <div class="fenster" classList={{ breit: p.breit, gross: p.gross, vollbild: p.vollbild, unten: p.vonUnten }} role="dialog" aria-modal="true" aria-label={p.titel} tabindex="-1" ref={kasten}
          style={{ ...(p.vollbild || p.vonUnten || draussen() ? {} : { translate: `${versatz().x}px ${versatz().y}px` }), ...(p.breite ? { 'max-width': `min(calc(${p.breite} * var(--px)), 100%)` } : {}) }}>
          <h2 class="fenster-titel" onPointerDown={ziehen} title={draussen() ? 'Eigenes Fenster außerhalb des Browsers – Schließen holt es zurück' : 'Zum Verschieben ziehen – über den Rand des Browsers hinaus: als eigenes Fenster'}>{p.titel}<Show when={p.unter}><span class="fenster-unter">{p.unter}</span></Show>
            <Show when={p.vonUnten && p.onAbbrechen}><button type="button" class="fenster-zu" aria-label="Schließen" onClick={() => abbrechen(p.onAbbrechen!)}>✕</button></Show></h2>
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
