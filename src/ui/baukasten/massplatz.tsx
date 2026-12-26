// Baustein Maßplatz (17.12.2026, „überall einheitlich das Eingeben der Maße in der Maßlinie“): eine Zeichnung mit Maßkette, deren Zahlen
// man anklickt und an Ort und Stelle eintippt – Enter oder Verlassen übernimmt, Esc verwirft. Die Zeichnung markiert ihre Maßzahlen mit
// data-mass (Schlüssel) und data-mm (Wert in mm); ob als SolidJS-SVG (Fensterbau) oder als fertiger SVG-Text (Türbauer) ist gleich.
import { Show, createSignal, type JSX } from 'solid-js';
import { fokus } from './fokus';
import { zahlLesen } from '../../kern/modell';

export function MassPlatz(p: { onMass?: (schluessel: string, mm: number) => void; children?: JSX.Element; svg?: string; klasse?: string }): JSX.Element {
  let platz!: HTMLDivElement;
  const [bearb, setBearb] = createSignal<{ schluessel: string; mm: number; x: number; y: number } | null>(null);
  const klick = (e: MouseEvent) => {
    const el = p.onMass && (e.target as Element).closest?.('[data-mass]');
    if (!el) return;
    const r = el.getBoundingClientRect(), o = platz.getBoundingClientRect();
    setBearb({ schluessel: el.getAttribute('data-mass')!, mm: Number(el.getAttribute('data-mm')) || 0, x: r.left + r.width / 2 - o.left, y: r.top + r.height / 2 - o.top });
  };
  const fertig = (el: HTMLInputElement, uebernehmen: boolean) => { const b = bearb(); if (!b) return; setBearb(null);
    const v = Math.round(zahlLesen(el.value) ?? 0); if (uebernehmen && v > 0 && v !== Math.round(b.mm)) p.onMass!(b.schluessel, v); };
  return (
    <div class={`massplatz ${p.klasse ?? ''}`} classList={{ bearbeitbar: !!p.onMass }} ref={platz} onClick={klick}>
      <Show when={p.svg !== undefined} fallback={p.children}><div innerHTML={p.svg} /></Show>
      <Show when={bearb()}>{(b) => (
        <input type="number" step="10" class="fb-zahl massplatz-eingabe" aria-label="Maß in mm" style={{ left: `${b().x}px`, top: `${b().y}px` }} value={Math.round(b().mm)}
          ref={(el) => fokus(el, () => { el.select(); })}
          onKeyDown={(e) => { if (e.key === 'Enter') fertig(e.currentTarget, true); else if (e.key === 'Escape') { e.stopPropagation(); fertig(e.currentTarget, false); } }}
          onBlur={(e) => fertig(e.currentTarget, true)} />)}</Show>
    </div>
  );
}
