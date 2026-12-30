// Ein Ordner im Projektordner zum Eintippen, daneben „Neuer Ordner …“ – fürs Ablegen und neue Office-Dateien.
import { Show, type JSX } from 'solid-js';
import { darf } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';
import { neuerOrdner } from './dateiaktionen';
import { kette, ordnerHolen, ordnerInhalt } from './ordnerbaum';

/** Der Ordner im Projektordner zum Eintippen (Ablegen-Fenster) – daneben „＋ Neuer Ordner …“ im eingetragenen Ordner, danach gewählt
 *  (Wunsch 15.12.2026: neben dem Ordnernamen); ähnliche Ordner dort fragt das Namensfenster vorher ab. */
export function OrdnerFeld(p: { projekt: string; wurzel: string; wert: string; onWert: (pfad: string) => void; gesperrt?: boolean }): JSX.Element {
  const ziel = () => p.wert.trim().replace(/^\/+|\/+$/g, '');
  // nach dem Anlegen den Ordner neu lesen (neu = true – sonst blieb der gemerkte Stand ohne den neuen Ordner stehen); ein Lesefehler wird gemeldet
  // auch die Ordner darüber: Ein vorgeschlagener entsteht dabei oft erst mit
  const holen = (pfad: string) => Promise.all(kette(pfad).map((x) => ordnerHolen(p.projekt, x, true))).catch(fehlerMelden);
  return (
    <div class="ordner-feld">
      <input value={p.wert} disabled={p.gesperrt} onInput={(e) => p.onWert(e.currentTarget.value)} aria-label="Ordner im Projektordner" />
      <Show when={!p.gesperrt && darf('dokument', 'schreiben')}>
        <button type="button" class="knopf klein" title={`Neuer Ordner in „${ziel().split('/').pop() || p.wurzel}“`}
          onClick={() => neuerOrdner({ projekt: p.projekt, nachher: () => void holen(ziel()) }, ziel(), (pfad) => p.onWert(pfad),
            (ordnerInhalt(p.projekt, ziel()) ?? []).filter((e) => e.ordner).map((e) => e.name))}>＋ Neuer Ordner …</button>
      </Show>
    </div>
  );
}
