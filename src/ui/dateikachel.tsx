// Eine Datei oder ein Ordner als Kachel – in den Dateien, in der Planliste und beim Ablegen.
import { Show, createSignal, type JSX } from 'solid-js';
import { endungVon as endung } from '../kern/ablageordner';

/** Eine Kachel: Vorschaubild (oder bei anderen Arten die Endung groß), darunter der Name. */
/** Stellschrauben: zeichen statt der Endung (z. B. 📄 für PDF), unterzeile unter dem Namen (z. B. Größe · Datum), folgt: Vorschaubild kommt noch. */
/** zeile: als Zeile mit kleinem Vorschaubild links (am Handy, Entscheidung 18.12.2026) */
export function DateiKachel(p: { name: string; ordner?: boolean; vorschau?: string; folgt?: (el: HTMLElement) => void; zeichen?: string; unterzeile?: string; zeile?: boolean; titel?: JSX.Element }) {
  const [fehlt, setFehlt] = createSignal(false);
  return (
    <figure class="datei-kachel" classList={{ zeile: !!p.zeile }} title={p.name}>
      <Show when={p.vorschau && !fehlt()} fallback={<div class="datei-kachel-art" classList={{ ordner: !!p.ordner, zeichen: !!p.zeichen }} ref={(el) => p.folgt?.(el)}>{p.ordner ? '▤' : p.zeichen ?? (endung(p.name).toUpperCase() || 'Datei')}
        <Show when={p.folgt}><span class="datei-kachel-folgt">Vorschau folgt</span></Show></div>}>
        <img src={p.vorschau} alt="" loading="lazy" decoding="async" onError={() => setFehlt(true)} />
      </Show>
      <figcaption>{p.titel ?? p.name}<Show when={p.zeile && p.unterzeile}><small class="datei-kachel-unter">{p.unterzeile}</small></Show></figcaption>
      <Show when={!p.zeile && p.unterzeile}><small class="datei-kachel-unter">{p.unterzeile}</small></Show>
    </figure>
  );
}
