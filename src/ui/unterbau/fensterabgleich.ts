// Abgleich zwischen dem Bauportal und der rechten Seite im eigenen Browserfenster (?details=…): Das eigene Fenster zeigt immer, was rechts
// stünde – den gewählten Eintrag und den gewählten Reiter –, und solange es offen ist, ist die rechte Seite im Bauportal zu (sie wird durch das
// Fenster ersetzt). Die Daten selbst gleichen sich ohnehin ab; hier geht es nur um die Wahl. Ein Kanal je Ansicht (BroadcastChannel, nur
// zwischen Fenstern desselben Browsers).
import { createEffect, onCleanup } from 'solid-js';

export interface DetailsStand { gewaehlt: string | null; reiter: string | null; extra?: unknown }   // extra: Stellschraube fensterStand der Ansicht
type Nachricht = { art: 'hallo' } | { art: 'tschuess' } | { art: 'wer' } | ({ art: 'stand' } & DetailsStand);

const kanal = (schluessel: string): BroadcastChannel | null => (typeof BroadcastChannel === 'function' ? new BroadcastChannel(`bp-details-${schluessel}`) : null);

/** Im Bauportal: die Wahl an das eigene Fenster schicken (bei jeder Änderung und wenn es sich meldet); abgedockt meldet, ob es offen ist. */
export function detailsSenden(schluessel: string, stand: () => DetailsStand, abgedockt: (offen: boolean) => void): void {
  const k = kanal(schluessel); if (!k) return;
  const senden = () => k.postMessage({ art: 'stand', ...stand() } satisfies Nachricht);
  k.onmessage = (e: MessageEvent<Nachricht>) => {
    if (e.data.art === 'hallo') { abgedockt(true); senden(); }
    else if (e.data.art === 'tschuess') abgedockt(false);
  };
  createEffect(senden);
  k.postMessage({ art: 'wer' } satisfies Nachricht);   // ist schon ein Fenster offen (z. B. nach dem Neuladen)?
  onCleanup(() => k.close());
}

/** Im eigenen Fenster: melden, die Wahl übernehmen, beim Schließen abmelden. */
export function detailsEmpfangen(schluessel: string, anwenden: (s: DetailsStand) => void): void {
  const k = kanal(schluessel); if (!k) return;
  k.onmessage = (e: MessageEvent<Nachricht>) => {
    if (e.data.art === 'stand') anwenden({ gewaehlt: e.data.gewaehlt, reiter: e.data.reiter, extra: e.data.extra });
    else if (e.data.art === 'wer') k.postMessage({ art: 'hallo' } satisfies Nachricht);
  };
  const tschuess = () => k.postMessage({ art: 'tschuess' } satisfies Nachricht);
  addEventListener('pagehide', tschuess);
  k.postMessage({ art: 'hallo' } satisfies Nachricht);
  onCleanup(() => { removeEventListener('pagehide', tschuess); tschuess(); k.close(); });
}
