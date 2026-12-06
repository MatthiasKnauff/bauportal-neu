// Baustein „Prüfzeile“: eine Zeile unter Knöpfen wie „Verbindung prüfen“ – erst „Einen Moment …“, dann das Ergebnis
// (grün) oder die Meldung des Servers (rot). Für Ablage, Postfach, KI-Anbindung und alles, was eine Verbindung prüft.
// Stellschrauben: pruefen(warten, tun) – tun liefert den Satz bei Erfolg; melden(gut, text) für Sätze ohne Prüfung.
import { Show, createSignal, type JSX } from 'solid-js';

export function pruefzeile() {
  const [stand, setStand] = createSignal<{ gut: boolean; text: string } | null>(null);
  const melden = (gut: boolean, text: string) => setStand({ gut, text });
  const pruefen = async (warten: string, tun: () => Promise<string>) => {
    melden(true, warten);
    try { melden(true, await tun()); } catch (e) { melden(false, (e as Error).message); }
  };
  const Zeile = (): JSX.Element => <Show when={stand()}>{(e) => <p classList={{ 'feld-fehler': !e().gut, 'gut-text': e().gut }} role="status">{e().text}</p>}</Show>;
  return { pruefen, melden, Zeile };
}
