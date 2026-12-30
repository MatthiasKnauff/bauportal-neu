// Baustein „Abweichung“ (Wunsch 10.12.2026, wie bisher der Balken „Ist gegenüber Soll“ bei Aufmaß und Bauzeitenplan): ein ganz flacher
// Farbverlauf Grün → Rot ohne Maßstab, die Mitte ist der Vergleichswert (weißer Strich), ein dunkler Strich zeigt, wo der Wert liegt –
// links günstiger/weniger, rechts teurer/mehr; jenseits von ±50 % steht er am Rand und wird rot. Die genaue Abweichung steht als Zahl daneben.
// Ein Stück HTML mit eigenen Stilen: dieselbe Zeichnung am Bildschirm (innerHTML) und im Ausdruck (Druckwerk).

import { zahlBis } from './werttext';
const STUFEN: [number, [number, number, number]][] = [[0, [58, 167, 109]], [35, [140, 201, 122]], [50, [246, 194, 122]], [65, [240, 138, 60]], [100, [217, 48, 37]]];
const VERLAUF = `linear-gradient(90deg,${STUFEN.map(([p, c]) => `rgb(${c.join(',')}) ${p}%`).join(',')})`;
const GRENZE = 50;   // ±50 % füllen den Balken; darüber steht der Strich am Rand

/** Abweichung in % von einem Vergleichswert – null, wenn es keinen gibt. */
export function abweichungProzent(wert: number | null | undefined, bezug: number | null | undefined): number | null {
  if (wert == null || bezug == null || !Number.isFinite(wert) || !Number.isFinite(bezug) || bezug === 0) return null;
  return (wert / bezug - 1) * 100;
}

/** Die Abweichung als Text, z. B. „+12 %“, „−3 %“, „±0 %“. */
export function abweichungText(prozent: number): string {
  const r = Math.round(prozent);
  return r === 0 ? '±0 %' : `${r > 0 ? '+' : '−'}${zahlBis(Math.abs(r), 3)} %`;
}

/** Balken mit Zahl als HTML – gross: etwas größer (z. B. in einer Karte). */
export function abweichungHtml(prozent: number, gross = false): string {
  const lage = 50 + Math.max(-GRENZE, Math.min(GRENZE, prozent)) / GRENZE * 50, draussen = Math.abs(prozent) > GRENZE;
  const b = gross ? 4.4 : 2.6, h = gross ? 1.6 : 1.1;   // in em: Breite und Höhe des Balkens
  return `<span class="abweichung" title="${abweichungText(prozent)} gegenüber dem Vergleichswert" style="display:inline-flex;align-items:center;gap:.3em;white-space:nowrap;font-size:.85em;line-height:1">`
    + `<span style="position:relative;display:inline-block;width:${b}em;height:${h * 0.28}em;border-radius:.2em;background:${VERLAUF};-webkit-print-color-adjust:exact;print-color-adjust:exact">`
    + `<span style="position:absolute;left:50%;top:0;bottom:0;width:1px;background:#fff;opacity:.9"></span>`
    + `<span style="position:absolute;left:${lage.toFixed(1)}%;top:-.22em;bottom:-.22em;width:.16em;margin-left:-.08em;border-radius:.1em;background:${draussen ? '#d93025' : '#222'};box-shadow:0 0 0 .05em #fff"></span></span>`
    + `<span>${abweichungText(prozent)}</span></span>`;
}
