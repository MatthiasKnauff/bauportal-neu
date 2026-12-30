// Baustein Fortschritt: ein Balken für Arbeiten, die länger dauern und im Hintergrund weiterlaufen (z. B. „Ablage aufräumen“) –
// Titel, Prozent mit geschätzter Restzeit, eine Zeile, was gerade passiert, und auf Wunsch ein Knopf (z. B. „Anhalten“).
import { zahlBis } from '../../kern/werttext';
import { Show, type JSX } from 'solid-js';

/** „noch etwa 12 Min.“ aus Beginn und Prozent – erst ab 3 %, darunter wäre es geraten. */
export function restzeit(start: string, prozent: number): string {
  if (!start || prozent < 3 || prozent >= 100) return '';
  const s = ((Date.now() - new Date(start).getTime()) / 1000) * (100 - prozent) / prozent;
  return s < 90 ? 'gleich fertig' : `noch etwa ${s < 3600 ? `${Math.round(s / 60)} Min.` : `${zahlBis(s / 3600, 1)} Std.`}`;
}

export function Fortschritt(p: { titel: string; prozent: number; start?: string; text?: string; knopf?: JSX.Element }): JSX.Element {
  const pz = () => Math.max(0, Math.min(100, Math.round(p.prozent)));
  return (
    <div class="fortschritt" role="status" aria-label={p.titel}>
      <div class="fortschritt-kopf"><b>{p.titel}</b><span class="still-text">{pz()} %{restzeit(p.start ?? '', pz()) ? ` · ${restzeit(p.start ?? '', pz())}` : ''}</span></div>
      <div class="fortschritt-spur" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pz()}><i style={{ width: `${pz()}%` }} /></div>
      <Show when={p.text || p.knopf}><div class="fortschritt-text still-text klein-text"><span>{p.text}</span>{p.knopf}</div></Show>
    </div>
  );
}
