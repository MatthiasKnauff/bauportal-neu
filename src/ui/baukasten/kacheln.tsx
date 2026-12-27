// Baustein „Kacheln“: dieselben Einträge wie die Tabelle, als Karten nebeneinander – am Handy die übliche Form.
// Was in einer Kachel steht, stellt das Modul über die Stellschraube „kachel“ ein. Mit Auswahl: Haken oben links,
// Strg/Umschalt+Klick, am Handy lange tippen (Baustein Auswahl).
import { For, Show, type JSX } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import { WahlHaken, auswahlKlick, langTippen, type Auswahl } from './auswahl';
import { zeigeMenue, type Menuepunkt } from './kontextmenue';

export function Kacheln(p: { zeilen: Zeile[]; gewaehlt: string | null; leer: string; inhalt: (z: Zeile) => JSX.Element; onWahl: (id: string) => void; onOeffnen: () => void; breite?: number;
  auswahl?: Auswahl; auswahlMenue?: (e: MouseEvent) => void; name?: (z: Zeile) => string;
  zeilenMenue?: (z: Zeile) => Menuepunkt[];   // rechte Maustaste auf einer Kachel – dasselbe Menü wie an der Zeile der Tabelle
  gruppe?: (z: Zeile) => string;              // Stellschraube: Zwischenüberschriften (z. B. „Diese Woche · Dieser Monat · Älter“) – die Zeilen kommen schon in dieser Reihenfolge
  ziehen?: (z: Zeile, e: DragEvent) => void;  // Stellschraube: Kachel lässt sich wegziehen (z. B. Dateien auf einen Ordner im Baum)
  onDoppelklick?: (z: Zeile) => void;         // Stellschraube: Doppelklick öffnet den Eintrag (wie in der Tabelle, z. B. Datei ansehen)
  alsZeilen?: boolean;                        // Stellschraube: eine Zeile je Eintrag, ohne Kartenrand (am Handy: Dateien, Pläne – 18.12.2026)
  dicht?: boolean;                            // Stellschraube: wenig Innenabstand – das Bild füllt die Kachel (Fotos, Dateien; 19.12.2026 statt CSS von außen)
}) {
  const reihe = () => p.zeilen.map((z) => z.id);
  return (
    <div class="kachelliste" classList={{ 'als-zeilen': !!p.alsZeilen, dicht: !!p.dicht }} style={p.breite ? { '--kachel-breite': `calc(${p.breite} * var(--px))` } : undefined}>
      <Show when={p.zeilen.length} fallback={<p class="leer">{p.leer}</p>}>
        <For each={p.zeilen}>{(z, i) => { const lang = langTippen(p.auswahl, z.id); const g = p.gruppe?.(z); return (<>
          <Show when={g && (i() === 0 || p.gruppe!(p.zeilen[i() - 1]!) !== g)}><div class="kachelliste-gruppe">{g}</div></Show>
          <div class="kachelliste-eintrag" classList={{ an: z.id === p.gewaehlt, markiert: !!p.auswahl?.hat(z.id), 'mit-haken': !!p.auswahl }} role="button" tabindex="0" aria-pressed={z.id === p.gewaehlt}
            draggable={!!p.ziehen} onDragStart={(e) => p.ziehen?.(z, e)}
            onClick={(e) => { if ((e.target as HTMLElement).closest('a') || lang.schlucken(e) || auswahlKlick(p.auswahl, e, z.id, reihe)) return; p.onWahl(z.id); p.onOeffnen(); }}
            onDblClick={(e) => { if (!p.onDoppelklick || (e.target as HTMLElement).closest('a, input')) return; p.onDoppelklick(z); }}
            onPointerDown={lang.onPointerDown} onPointerMove={lang.onPointerMove} onPointerUp={lang.onPointerUp} onPointerCancel={lang.onPointerCancel}
            onContextMenu={(e) => { lang.onContextMenu(e); if (e.defaultPrevented) return; if (p.auswahl?.hat(z.id) && p.auswahlMenue) { e.preventDefault(); p.auswahlMenue(e); return; } if (p.zeilenMenue) { p.onWahl(z.id); zeigeMenue(e, p.zeilenMenue(z)); } }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.onWahl(z.id); p.onOeffnen(); } }}>
            <Show when={p.auswahl}>{(a) => <WahlHaken auswahl={a()} id={z.id} name={p.name?.(z) ?? ''} reihe={reihe} />}</Show>
            {p.inhalt(z)}
          </div></>); }}</For>
      </Show>
    </div>
  );
}

/** Standardkarte: für Einträge ohne eigene Kachel des Moduls (am Handy, wo es keine Tabelle gibt) – Name fett, darunter
 *  die ersten Spalten der Tabelle mit kleiner Überschrift. Was drinsteht, kommt aus dem Beipackzettel (Spalten in der Liste). */
export function Standardkarte(p: { titel: string; zeilen: { titel: string; text: string }[] }) {
  return (
    <div class="standardkarte">
      <strong>{p.titel}</strong>
      <For each={p.zeilen}>{(x) => <span><small>{x.titel}</small>{x.text}</span>}</For>
    </div>
  );
}
