// Baustein „Spaltenfeld“: das kleine Feld „Spalten“ am Kopf einer Tabelle – Häkchen, Verschieben, „Standard“.
// Gilt für jede Tabelle: die aus dem Datenmodell (Baustein Tabelle) und die des Balkenplans.
import { Haken } from './haken';
import { For, Show, onCleanup, onMount } from 'solid-js';
import type { Spaltenwahl } from './spalten';
import { fixLage } from '../unterbau/design';
import { Kreuz } from './kreuz';

/** Das kleine Feld „Spalten“: Häkchen zum Zeigen, Griff ⋮⋮ zum Verschieben (oder Alt+↑/↓), „Standard“ – wie im bisherigen Bauportal. */
/** stehend: die Spalten, die gerade beim waagerechten Rollen stehen bleiben – dann zeigt jede sichtbare Zeile einen Pin „bis hier stehen lassen“ (Wunsch 09.12.2026). */
export function Spaltenfeld(p: { spalten: Spaltenwahl; ort: { x: number; y: number }; onZu: () => void; stehend?: () => string[] }) {
  let feld!: HTMLDivElement;
  const draussen = (e: PointerEvent) => { if (!feld.contains(e.target as Node)) p.onZu(); };
  const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); p.onZu(); } };
  onMount(() => {
    fixLage(feld, p.ort.x, p.ort.y);   // im Fenster halten
    feld.querySelector<HTMLElement>('input')?.focus();
    document.addEventListener('pointerdown', draussen, true); document.addEventListener('keydown', taste, true);
  });
  onCleanup(() => { document.removeEventListener('pointerdown', draussen, true); document.removeEventListener('keydown', taste, true); });
  return (
    <div class="spaltenfeld" ref={feld} role="dialog" aria-label="Spalten">
      <div class="spaltenfeld-kopf"><strong>Spalten</strong><Kreuz titel="Spalten schließen" onZu={p.onZu} /></div>
      <SpaltenListe spalten={p.spalten} stehend={p.stehend} />
      <div class="spaltenfeld-fuss"><button class="verweis" onClick={p.spalten.zuruecksetzen}>Standard</button><span class="still-text klein-text">Ziehen am ⋮⋮ ändert die Reihenfolge</span></div>
    </div>
  );
}

/** Die Liste darin: Häkchen zum Zeigen, ⋮⋮ ziehen ordnet (oder Alt+↑/↓). Auch für sich allein nutzbar, z. B. in den Einstellungen eines Ausdrucks. */
export function SpaltenListe(p: { spalten: Spaltenwahl; stehend?: () => string[]; luftig?: boolean }) {
  let gezogen = '';
  // Pin: bis zu dieser Spalte bleibt alles stehen; am Pin der letzten stehenden Spalte wieder eine weniger
  const pin = (n: string) => { const st = p.stehend!(); if (st[st.length - 1] === n) p.spalten.setzeStehtBis?.(st[st.length - 2] ?? null); else p.spalten.setzeStehtBis?.(n); };
  return (
    <ul class="spaltenliste" classList={{ luftig: !!p.luftig }}>
      <For each={p.spalten.alle()}>{(f) => (
        <li draggable={true} onKeyDown={(e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); p.spalten.schritt(f.name, e.key === 'ArrowUp' ? -1 : 1); } }} onDragStart={(e) => { gezogen = f.name; e.dataTransfer!.effectAllowed = 'move'; }} onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); if (gezogen) p.spalten.schieben(gezogen, f.name); gezogen = ''; }}>
          <span class="griff" aria-hidden="true">⋮⋮</span>
          <Haken text wachsen gesperrt={p.spalten.istFest(f.name)} titel={f.titel} wert={p.spalten.istAn(f.name)} onWert={() => p.spalten.schalten(f.name)} />
          <Show when={p.stehend && p.spalten.istAn(f.name)}><button type="button" class="spalte-pin" classList={{ an: p.stehend!().includes(f.name) }} aria-pressed={p.stehend!().includes(f.name)}
            title={p.stehend!().includes(f.name) ? 'Steht beim waagerechten Rollen – Klick an der letzten stehenden Spalte löst sie' : 'Bis hier beim waagerechten Rollen stehen lassen'} aria-label={`${f.titel} stehen lassen`} onClick={() => pin(f.name)}>📌</button></Show>
        </li>
      )}</For>
    </ul>
  );
}
