// Verrechnungslöhne des Büros (Entscheidung 05.12.2026, wie bisher „Preise & Faktoren …“ in den Katalogen): je Gewerk der
// Positionsdatenbank der Lohn in €/h. Damit rechnet das Bauportal die Katalogpreise: Zeitansatz × Lohn des Büros + Stoff und Gerät
// (über Index und Regionalfaktor) – in der Liste, an der Karte, im Korb, im LV und in den Kosten (src/ui/umrechnung.ts). Leer = der Lohn
// des Katalogs. Gespeichert am Büro (Feld verrechnungsloehne), geändert mit einem Befehl.
import { For, Show, createSignal } from 'solid-js';
import { vomServer } from './unterbau/vomserver';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { Dialog } from './baukasten/dialog';
import { ausfuehren } from './unterbau/abgleich';
import { darf, ruf } from './unterbau/api';
import { loehne } from './umrechnung';
import { geld } from '../kern/werttext';

const zahl = (t: string) => { const n = Number(t.replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };

export function VerrechnungsloehneKnopf() {
  const [offen, setOffen] = createSignal(false);
  return <>
    <button type="button" class="knopf klein still" onClick={() => setOffen(true)}>Verrechnungslöhne …</button>
    <Show when={offen()}><Verrechnungsloehne onZu={() => setOffen(false)} /></Show>
  </>;
}

function Verrechnungsloehne(p: { onZu: () => void }) {
  const [liste] = vomServer(() => true, () => ruf<{ loehne: { gewerk: string; n: number; lohn: number }[] }>('/api/nachschlagen/katalogposition/loehne').then((r) => r.loehne), [] as { gewerk: string; n: number; lohn: number }[]);
  const [eingabe, setEingabe] = createSignal<Record<string, string>>(Object.fromEntries(Object.entries(loehne()).map(([k, v]) => [k, geld(v)])));
  const schreiben = () => darf('buero', 'schreiben');
  const geaendert = () => JSON.stringify(neu()) !== JSON.stringify(loehne());
  const neu = () => Object.fromEntries(Object.entries(eingabe()).map(([k, v]) => [k, zahl(v)]).filter(([, v]) => v != null)) as Record<string, number>;
  const ok = () => {
    if (geaendert()) ausfuehren({ objekt: 'buero', art: 'aendern', objektId: BUERO_ID, werte: { verrechnungsloehne: Object.keys(neu()).length ? JSON.stringify(neu()) : null } }, 'Verrechnungslöhne ändern');
    p.onZu();
  };
  return (
    <Dialog titel="Verrechnungslöhne" onAbbrechen={p.onZu} geaendert={geaendert}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button>
        <button type="button" class="knopf haupt" disabled={!schreiben()} onClick={ok}>OK</button></>}>
      <p class="still-text">Lohn je Gewerk in €/h mit Lohnnebenkosten, Gemeinkosten, Wagnis und Gewinn. Die Katalogpreise rechnen dann mit
        Zeitansatz × diesem Lohn; Stoff und Gerät wie bisher über Baupreisindex und Regionalfaktor. Leer lassen = Lohn des Katalogs.</p>
      <Show when={liste()} fallback={<p class="still-text">lädt …</p>}>
        <table class="form-tabelle">
          <thead><tr><th>Gewerk</th><th class="zahl">Positionen</th><th class="zahl">Katalog €/h</th><th class="zahl">Büro €/h</th></tr></thead>
          <tbody><For each={liste()}>{(l) => <tr>
            <td>{l.gewerk}</td><td class="zahl">{l.n.toLocaleString('de-DE')}</td><td class="zahl">{geld(l.lohn)}</td>
            <td class="zahl"><div class="feld"><input inputmode="decimal" aria-label={`Verrechnungslohn ${l.gewerk}`} placeholder={geld(l.lohn)} value={eingabe()[l.gewerk] ?? ''} disabled={!schreiben()}
              onInput={(e) => setEingabe({ ...eingabe(), [l.gewerk]: e.currentTarget.value })} /></div></td>
          </tr>}</For></tbody>
        </table>
      </Show>
    </Dialog>
  );
}
