// Stempel des Büros (wie bisher Verwaltung → Stempel): hochladen, umbenennen, entfernen. Zum Setzen wählen: baukasten/stempel.tsx.
// Das Bild liegt in der Datenbank (server/bild.ts); gesetzt wird es wie eine Unterschrift als Skizzenstrich der Form „bild“.
import { For, Show } from 'solid-js';
import { verkleinern } from './buerodatei';
import { stempelListe } from './baukasten/stempel';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { ausfuehren } from './unterbau/abgleich';
import { darf, neueKennung } from './unterbau/api';


async function hochladen(datei: File): Promise<void> {
  const png = await verkleinern(datei, { breite: 600, hoehe: 600 });
  const bild = await createImageBitmap(png);
  const r = await fetch('/api/bild', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'image/png' }, body: png });
  const j = await r.json().catch(() => ({})) as { id?: string; fehler?: string };
  if (!r.ok || !j.id) throw new Error(j.fehler ?? `Fehler ${r.status}`);
  ausfuehren({ objekt: 'stempel', art: 'anlegen', objektId: neueKennung(), werte: { name: datei.name.replace(/\.[^.]+$/, ''), bild: j.id, verhaeltnis: Math.round((bild.width / bild.height) * 1000) / 1000 } }, 'Stempel anlegen');
}

/** Verwaltung → Büro & Standort: die Stempel des Büros. */
export function BueroStempel() {
  const schreiben = () => darf('stempel', 'schreiben');
  return (
    <fieldset class="buero-stempel"><legend>Stempel</legend>
      <p class="still-text klein-text">Bürostempel, Prüfstempel, „Zahlbetrag siehe Anlage“ … als Foto oder Scan (PNG, JPG, WEBP). Gesetzt werden sie in der Druckvorschau und auf PDFs unter „Skizzieren“ → „Stempel …“.</p>
      <Show when={stempelListe().length} fallback={<p class="still-text">Noch keine Stempel.</p>}>
        <div class="stempel-liste">
          <For each={stempelListe()}>{(z) => <div class="stempel-eintrag">
            <img src={`/api/bild/${String(z.werte.bild)}`} alt={String(z.werte.name ?? '')} />
            <input aria-label="Name des Stempels" value={String(z.werte.name ?? '')} disabled={!schreiben()}
              onChange={(e) => { const n = e.currentTarget.value.trim(); if (n) ausfuehren({ objekt: 'stempel', art: 'aendern', objektId: z.id, werte: { name: n } }, 'Stempel umbenennen'); }} />
            <Show when={darf('stempel', 'loeschen')}><button type="button" class="knopf klein gefahr" aria-label={`Stempel ${String(z.werte.name ?? '')} entfernen`}
              onClick={() => ausfuehren({ objekt: 'stempel', art: 'loeschen', objektId: z.id }, 'Stempel entfernen')}>Entfernen</button></Show>
          </div>}</For>
        </div>
      </Show>
      <Show when={schreiben()}>
        <div class="knopf-reihe"><button type="button" class="knopf" onClick={() => dateiWaehlen('image/png,image/jpeg,image/webp', hochladen, { mehrere: true })}>Stempel hochladen …</button></div>
      </Show>
    </fieldset>
  );
}
