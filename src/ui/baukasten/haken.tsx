// Baustein „Haken“ (20.12.2026): ein Häkchen mit Beschriftung (an/aus), vorher an über 30 Stellen einzeln als label + checkbox gebaut.
// Stellschraube zeile: als Zeile einer Liste (etwas mehr Abstand, ganze Zeile anklickbar) – sonst klein neben anderem (z. B. im Druckfenster).
import type { JSX } from 'solid-js';

export function Haken(p: { titel: JSX.Element; wert: boolean; onWert: (an: boolean) => void; gesperrt?: boolean; zeile?: boolean; /** Hinweis beim Darüberfahren */ hinweis?: string }) {
  return (
    <label class="haken" classList={{ zeile: !!p.zeile }} title={p.hinweis}>
      <input type="checkbox" checked={p.wert} disabled={p.gesperrt} onChange={(e) => p.onWert(e.currentTarget.checked)} /> {p.titel}
    </label>
  );
}
