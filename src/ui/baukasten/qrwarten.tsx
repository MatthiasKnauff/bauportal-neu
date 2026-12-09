// Baustein „QR-Code und warten“: am PC einen QR-Code zeigen und warten, bis das Handy fertig ist (Handy-Anmeldung, Handy einrichten,
// am Handy unterschreiben) – fragt alle 1,5 s nach.
import { Show, createSignal, onCleanup, type JSX } from 'solid-js';
import { rufOhneUhr } from '../unterbau/api';

export interface HandyVorgang { vorgang: string; qr: string; adresse: string }

/** Am PC: QR-Code zeigen und warten, bis das Handy bestätigt (bzw. eingerichtet) hat. */
export function QrWarten(p: { v: HandyVorgang; pfad: string; text: JSX.Element; onFertig: () => void }): JSX.Element {
  const [fehler, setFehler] = createSignal('');
  let aus = false;
  const sehen = async () => {
    if (aus) return;
    try { const r = await rufOhneUhr<{ fertig: boolean }>(`${p.pfad}/${p.v.vorgang}`); if (r.fertig) { aus = true; p.onFertig(); } }
    catch (e) { aus = true; setFehler((e as Error).message); }
  };
  const uhr = setInterval(() => void sehen(), 1500);
  onCleanup(() => { aus = true; clearInterval(uhr); });
  return (
    <div class="handy-qr">
      {/* das SVG kommt vom eigenen Server (qrcode), nicht aus Eingaben */}
      <div class="handy-qr-bild" innerHTML={p.v.qr} role="img" aria-label="QR-Code für das Handy" />
      <div>{p.text}<Show when={fehler()}><p class="feld-fehler" role="alert">{fehler()}</p></Show>
        <p class="still-text klein-text">Der Code gilt 5 Minuten.</p></div>
    </div>
  );
}

