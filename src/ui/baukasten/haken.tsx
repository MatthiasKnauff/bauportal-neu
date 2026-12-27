// Baustein „Haken“ (20.12.2026; seit 27.12.2026 überall): ein Häkchen mit Beschriftung (an/aus) – kein eigenes label mit checkbox in den Apps.
// Eigen gebaut bleiben nur Zeilen und Karten mit mehreren Spalten (Löschassistent, Auswahlkarten) und Häkchen ohne Beschriftung in Tabellen.
import type { JSX } from 'solid-js';

/** Stellschrauben: ohne – klein neben anderem (z. B. im Druckfenster) · zeile – Zeile einer Liste (etwas mehr Abstand, ganze Zeile anklickbar) ·
 *  text – so groß wie der Text ringsum · mehrzeilig – wie text, das Häkchen steht oben an der ersten Zeile · einzeilig – was nicht passt, wird
 *  abgeschnitten (…) · wachsen – nimmt in einer Zeile den Rest · schalter – für Vorleseprogramme ein Schalter statt eines Häkchens. */
export function Haken(p: { titel: JSX.Element; wert: boolean; onWert: (an: boolean) => void; gesperrt?: boolean; /** Hinweis beim Darüberfahren */ hinweis?: string;
  zeile?: boolean; text?: boolean; mehrzeilig?: boolean; einzeilig?: boolean; wachsen?: boolean; schalter?: boolean }) {
  return (
    <label class="haken" classList={{ zeile: !!p.zeile, text: !!p.text, mehrzeilig: !!p.mehrzeilig, einzeilig: !!p.einzeilig, wachsen: !!p.wachsen }} title={p.hinweis}>
      <input type="checkbox" role={p.schalter ? 'switch' : undefined} checked={p.wert} disabled={p.gesperrt} onChange={(e) => p.onWert(e.currentTarget.checked)} /> {p.titel}
    </label>
  );
}
