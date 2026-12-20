// Baustein „Knopfreihe“ (20.12.2026): eine Wahl aus wenigen Möglichkeiten als Reihe von Knöpfen, einer ist gewählt (role radiogroup).
// Vorher in FeldEingabe und an rund 40 Stellen einzeln gebaut (Filter „Welche Projekte“, Stufe, Umfang …). Stellschrauben: klein,
// segment (Knöpfe aneinander), senkrecht (untereinander), gesperrt, farben (Farbfelder statt Text, Name nur für Vorleser).
import { For, Show, type JSX } from 'solid-js';

export interface KnopfWahl { wert: string; titel: string; zeichen?: string; /** Hinweis beim Darüberfahren */ hinweis?: string; /** eigener Inhalt statt des Titels (z. B. mit Zähler) */ inhalt?: JSX.Element; /** nur diese Möglichkeit gesperrt */ aus?: boolean }

export function Knopfreihe(p: {
  titel: string; optionen: KnopfWahl[]; wert: string | null | undefined; onWert: (w: string) => void;
  id?: string; klein?: boolean; segment?: boolean; senkrecht?: boolean; gesperrt?: boolean; farben?: boolean;
}) {
  return (
    <div class="auswahl" classList={{ klein: !!p.klein, segment: !!p.segment, senkrecht: !!p.senkrecht }} role="radiogroup" id={p.id} aria-label={p.titel}>
      <For each={p.optionen}>{(o) => (
        <button type="button" role="radio" aria-checked={p.wert === o.wert} disabled={(p.gesperrt || o.aus) && p.wert !== o.wert}
          title={p.farben ? o.titel : o.hinweis} classList={{ aktiv: p.wert === o.wert, 'auswahl-farbe': !!p.farben }} style={p.farben ? { '--farbe': o.wert } : undefined}
          onClick={() => { if (p.wert !== o.wert && !p.gesperrt && !o.aus) p.onWert(o.wert); }}>
          <Show when={o.zeichen}><span class="auswahl-zeichen" aria-hidden="true">{o.zeichen}</span></Show>
          <Show when={p.farben} fallback={o.inhalt ?? o.titel}><span class="nur-vorlesen">{o.titel}</span></Show>
        </button>
      )}</For>
    </div>
  );
}
