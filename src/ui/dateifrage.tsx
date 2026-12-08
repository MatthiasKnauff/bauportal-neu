// Rückfrage „auch im Verzeichnis löschen?“ (08.12.2026): Wird etwas gelöscht, an dem Dateien aus dem Projektordner hängen – ein Foto an einer
// LV-Position oder die ganze Position –, fragt das Bauportal: die Dateien auch im Verzeichnis löschen (Vorgabe; sie kommen in den Papierkorb
// des Projektordners) oder dort behalten. Ein Fenster für alle Stellen; es hängt einmal in der App (App.tsx).
import { Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { imPapierkorbAbgelegt } from '../kern/ablageordner';
import { Dialog } from './baukasten/dialog';
import { loeschen as dateienLoeschen } from './dateiaktionen';
import { lebende } from './unterbau/abgleich';

/** behaltenTitel/behalten: der Weg ohne Löschen im Verzeichnis · auch: der Weg mit (die Dateien selbst legt `imVerzeichnisLoeschen` in den Papierkorb) */
export interface DateiFrage { titel: string; text: string; behaltenTitel: string; behalten: () => void; auch: () => void }
const [frage, setFrage] = createSignal<DateiFrage | null>(null);
export const dateiFrage = (f: DateiFrage): void => { setFrage(f); };

/** Dokumente im Projektordner, die an diesen Einträgen hängen (nicht die schon im Papierkorb). */
export const dateienAn = (ids: Set<string>): Zeile[] => lebende('dokument').filter((d) => ids.has(String(d.werte.bezug ?? '')) && d.werte.ort === 'ablage' && !!d.werte.pfad && !imPapierkorbAbgelegt(d.werte));
/** Die Dateien in den Papierkorb ihres Projektordners (wie in „Pläne und Dateien“, mit Rückgängig). */
export function imVerzeichnisLoeschen(dokumente: Zeile[]): void {
  const je = new Map<string, string[]>();
  for (const d of dokumente) je.set(String(d.werte.projekt ?? ''), [...(je.get(String(d.werte.projekt ?? '')) ?? []), String(d.werte.pfad)]);
  for (const [projekt, pfade] of je) dateienLoeschen({ projekt, nachher: () => undefined }, pfade);
}

export function DateiFrageFenster(): JSX.Element {
  const zu = (tun?: () => void) => { setFrage(null); tun?.(); };
  return <Show when={frage()}>{(f) => <Dialog titel={f().titel} breite={560} onAbbrechen={() => zu()} knoepfe={<>
    <button type="button" class="knopf klein" onClick={() => zu()}>Abbrechen</button>
    <span class="knopf-paar"><button type="button" class="knopf klein" onClick={() => zu(f().behalten)}>{f().behaltenTitel}</button>
      <button type="button" class="knopf klein haupt" onClick={() => zu(f().auch)}>Auch im Verzeichnis löschen</button></span></>}>
    <p>{f().text}</p>
  </Dialog>}</Show>;
}
