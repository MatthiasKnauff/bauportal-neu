// Baustein „Abfolge-Leiste“: für Apps, die in Schritten ablaufen (Kosten, AVA, Wärmeschutz, Einrichtung).
// aktiv = wie weit es ist (davor: erledigt); hier = der Schritt, dessen Ansicht offen ist (ohne Angabe: der aktive);
// weg = Schritt entfällt (z. B. Aufmaß, wenn ein LV nicht vergeben wurde) – bleibt sichtbar, ausgegraut.
import { For } from 'solid-js';

/** offen: so viele Angaben fehlen hier noch – rot mit Zahl (wie bisher im Bauantrag). */
/** zeile: zweite Zeile im Pfeil-Kasten (Datum, „jetzt“ …); abgelehnt: rot (z. B. Honorarangebot abgelehnt). */
export interface Schritt { id: string; titel: string; weg?: boolean; offen?: number; zeile?: string; abgelehnt?: boolean }

export function Abfolgeleiste(p: { schritte: Schritt[]; aktiv: string; hier?: string; onWahl?: (id: string) => void; bisher?: boolean;
  /** ohne eigene Fläche und Linie – z. B. oben in einem Formular (Einrichtung) */
  eingebettet?: boolean;
  /** Stufen als Pfeil-Kästen mit zweiter Zeile – wie bisher im Honorar-Ablauf (16.12.2026) */
  pfeile?: boolean }) {
  const stelle = () => p.schritte.findIndex((s) => s.id === p.aktiv);
  const hier = () => p.hier ?? p.aktiv;
  return (
    <ol class="abfolge" classList={{ eingebettet: !!p.eingebettet, pfeile: !!p.pfeile }} aria-label="Abfolge">
      <For each={p.schritte}>{(s, i) => (
        <li classList={{ rot: !!s.offen, aktiv: i() === stelle(), erledigt: i() < stelle(), hier: s.id === hier() && hier() !== p.aktiv, weg: !!s.weg, abgelehnt: !!s.abgelehnt }} aria-current={s.id === hier() ? 'step' : undefined}>
          {/* bisher = nur schon erreichte Schritte sind anklickbar (Assistent); sonst alle (App mit freier Abfolge) */}
          <button type="button" disabled={!p.onWahl || s.weg || (p.bisher && i() > stelle())} onClick={() => p.onWahl?.(s.id)}><b>{i() + 1}</b><span>{s.titel}</span>{p.pfeile ? <small>{s.zeile ?? '–'}</small> : null}{s.offen ? <em class="abfolge-offen" title={`${s.offen} Pflichtangaben fehlen`}>{s.offen}</em> : null}</button>
        </li>
      )}</For>
    </ol>
  );
}
