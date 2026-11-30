// Baustein „Stempel“: die Stempel des Büros zum Setzen wählen (Skizze → Stempel). Hochladen und benennen: Verwaltung → Büro (ui/stempel.tsx).
import { For } from 'solid-js';
import { Dialog } from './dialog';
import { lebende } from '../unterbau/abgleich';

export const stempelListe = () => lebende('stempel').filter((z) => z.werte.bild).sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de'));

/** Stempel zum Setzen wählen – danach die Stelle im Ausdruck antippen. */
export function StempelWahl(p: { onWahl: (bild: string, verhaeltnis: number) => void; onZu: () => void }) {
  return (
    <Dialog titel="Stempel" onAbbrechen={p.onZu} knoepfe={<button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button>}>
      <div class="stempel-liste">
        <For each={stempelListe()}>{(z) => <button type="button" class="stempel-eintrag waehlbar" onClick={() => p.onWahl(String(z.werte.bild), Number(z.werte.verhaeltnis) || 1)}>
          <img src={`/api/bild/${String(z.werte.bild)}`} alt="" /><span>{String(z.werte.name ?? '')}</span></button>}</For>
      </div>
      <p class="still-text klein-text">Danach die Stelle antippen, an die der Stempel kommt. Er liegt als eigene Ebene darauf – „Meinen letzten Strich löschen“ nimmt ihn wieder weg.</p>
    </Dialog>
  );
}
