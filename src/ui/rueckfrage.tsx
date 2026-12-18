// Rückfrage vor einem Schritt mit Folgen (14.12.2026, zuerst für „Projekt archivieren“): Titel, Text, ein Hauptknopf. Ist der Schritt
// unterwegs (z. B. ein Ordner wird verschoben), bleibt das Fenster offen und zeigt, dass gearbeitet wird – erst danach schließt es.
// Ein Fenster für alle Stellen; es hängt einmal in der App (App.tsx).
import { Show, createSignal, type JSX } from 'solid-js';
import { Dialog } from './baukasten/dialog';

export interface Rueckfrage { titel: string; text: string; ja: string; /** Beschriftung des linken Knopfs (sonst „Abbrechen“) */ nein?: string; laeuft?: string; tun: () => Promise<void> }
const [frage, setFrage] = createSignal<Rueckfrage | null>(null);
const [laeuft, setLaeuft] = createSignal(false);
export const rueckfrage = (f: Rueckfrage): void => { setFrage(f); };

export function RueckfrageFenster(): JSX.Element {
  const ja = async (f: Rueckfrage) => { setLaeuft(true); try { await f.tun(); } finally { setLaeuft(false); setFrage(null); } };
  return <Show when={frage()}>{(f) => <Dialog titel={f().titel} breite={520} onAbbrechen={() => { if (!laeuft()) setFrage(null); }} knoepfe={<>
    <button type="button" class="knopf klein" disabled={laeuft()} onClick={() => setFrage(null)}>{f().nein ?? 'Abbrechen'}</button>
    <button type="button" class="knopf klein haupt" disabled={laeuft()} onClick={() => void ja(f())}>{f().ja}</button></>}>
    <p>{f().text}</p>
    <Show when={laeuft()}><p class="still-text" role="status">{f().laeuft ?? 'Bitte warten …'}</p></Show>
  </Dialog>}</Show>;
}
