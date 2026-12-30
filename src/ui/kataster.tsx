// „Aus dem Kataster holen“ an der Projektkarte (Gruppe Grundstück): Gemarkung, Flur, Flurstück, Fläche und Geländehöhe von
// Geobasis NRW (ALKIS, DGM1) – wie das Wetter am Tagesbericht: ein Knopf, die Werte tragen danach „aus dem Kataster“.
import { kommaText } from '../kern/werttext';
import { Show, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { ausfuehren, rueckgaengig } from './unterbau/abgleich';
import { darf, ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { grundstueckOeffnen } from './grundstueckskarte';

export function KatasterHolen(p: { projekt: Zeile }) {
  const [laeuft, setLaeuft] = createSignal(false);
  const holen = async () => {
    setLaeuft(true);
    try {
      const r = await ruf<{ werte: Record<string, string | number>; flurstuecke: unknown[]; hinweise: string[] }>('/api/kataster', { projekt: p.projekt.id });
      if (Object.keys(r.werte).length) {
        ausfuehren({ objekt: 'projekt', art: 'aendern', objektId: p.projekt.id, werte: r.werte, herkunft: 'kataster' }, 'Grundstück aus dem Kataster');
        const w = r.werte;
        hinweis([w.gemarkung ? `Gemarkung ${w.gemarkung}, Flur ${w.flur}, Flurstück ${w.flurstueck}` : '', w.hoehe_nhn != null ? `Gelände ${kommaText(w.hoehe_nhn)} m ü. NHN` : '', ...r.hinweise].filter(Boolean).join(' · '),
          { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
      } else hinweis(r.hinweise.join(' ') || 'Im Kataster wurde nichts gefunden.', { art: 'fehler' });
    } catch (e) { fehlerMelden(e); }
    finally { setLaeuft(false); }
  };
  return (
    <div class="knopf-reihe">
      <button type="button" class="knopf klein" title="Kataster, Luftbild, Bodenrichtwerte um die Baustelle – mit den Werten daneben" onClick={() => grundstueckOeffnen(p.projekt.id)}>Grundstückskarte …</button>
      <Show when={darf('projekt', 'schreiben')}>
        <button type="button" class="knopf klein" title="Gemarkung, Flur, Flurstück, Fläche und Geländehöhe von Geobasis NRW (ALKIS, DGM1) – aus der Anschrift der Baustelle" disabled={laeuft()} onClick={holen}>
          {laeuft() ? 'Kataster wird abgefragt …' : '🗺 Aus dem Kataster holen'}</button>
      </Show>
    </div>
  );
}
