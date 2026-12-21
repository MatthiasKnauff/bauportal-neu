// Kostenliste einlesen (20.12.2026): die Excel-Kostenliste eines abgerechneten Projekts (Summen je Firma/Gewerk brutto) wird zum
// Vergleichsprojekt in den Katalogen – Flächen, Jahr und Gebäudeart trägt das Büro dazu ein, die Vorschau zeigt die Summen je Gewerk.
// Gelesen wird im Browser (kern/tabellendatei), die Datei wird nicht gespeichert; angelegt wird ein Eintrag (ein Rückgängig).
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Wert } from '../kern/modell';
import { euro } from '../kern/werttext';
import { xlsxLesen, csvLesen } from '../kern/tabellendatei';
import { gewerkeText, kostenlisteLesen, type Kostenliste } from '../module/kataloge/kostenliste';
import { dateiWaehlen, TABELLEN } from './baukasten/dateiwahl';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { ausfuehren } from './unterbau/abgleich';
import { modell, neueKennung } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';

const [offen, setOffen] = createSignal<{ datei: string; k: Kostenliste } | null>(null);
/** Knopf „Kostenliste einlesen …“: Datei wählen, lesen, Fenster öffnen. */
export function kostenlisteEinlesen(): void {
  dateiWaehlen(TABELLEN, async (f: File) => {
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      const zeilen = /\.xls[xm]?$/i.test(f.name) ? await xlsxLesen(b) : csvLesen(new TextDecoder().decode(b));
      setOffen({ datei: f.name, k: kostenlisteLesen(zeilen) });
    } catch (e) { fehlerMelden(e); }
  });
}

export function KostenlisteFenster(): JSX.Element {
  return <Show when={offen()}>{(o) => {
    const m = modell('vergleichsprojekt'), f = (n: string) => m.felder.find((x) => x.name === n)!;
    const k = o().k;
    const [w, setW] = createSignal<Record<string, Wert>>({ nummer: k.nummer, name: k.projekt || o().datei.replace(/\.[^.]+$/, ''), art: '', massnahme: 'neubau', jahr: null, bgf: null, bri: null, wohnflaeche: null,
      brutto: k.brutto, nebenkosten: k.nebenkosten || null, ust: 19, gewerke: gewerkeText(k), notiz: '', quelle: o().datei });
    const zu = () => setOffen(null);
    const anlegen = () => {
      if (!String(w().name ?? '').trim()) { hinweis('Bitte den Projektnamen eintragen.', { art: 'fehler' }); return; }
      ausfuehren({ objekt: 'vergleichsprojekt', art: 'anlegen', objektId: neueKennung(), werte: w() as never }, `Vergleichsprojekt „${String(w().name)}“ aus der Kostenliste`);
      hinweis(`Vergleichsprojekt angelegt – ${Number(w().bgf) > 0 ? 'es zählt jetzt in den Baukosten unter Kennwerte → Eigene Projekte.' : 'mit Brutto-Grundfläche zählt es in den Baukosten unter Kennwerte → Eigene Projekte.'}`);
      zu();
    };
    return (
      <Dialog titel={`Kostenliste einlesen – ${o().datei}`} breit onAbbrechen={zu} geaendert={() => true}
        knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={anlegen}>Als Vergleichsprojekt anlegen</button></>}>
        <p class="still-text klein-text">{k.zeilen} Rechnungszeilen gelesen · {euro(k.brutto)} brutto ohne Nebenkosten{k.nebenkosten ? ` · Nebenkosten ${euro(k.nebenkosten)}` : ''}. Flächen, Jahr und Gebäudeart stehen nicht in der Liste – bitte eintragen (BGF aus dem Bauantrag).</p>
        <For each={k.hinweise}>{(h) => <p class="feld-fehler" role="note">{h}</p>}</For>
        <div class="formular raster">
          <For each={['nummer', 'name', 'art', 'massnahme', 'jahr', 'bgf', 'bri', 'wohnflaeche', 'brutto', 'nebenkosten', 'ust']}>{(n) =>
            <FeldEingabe feld={f(n)} wert={w()[n] ?? null} sofort onWert={(x) => setW({ ...w(), [n]: x })} />}</For>
        </div>
        <details open><summary>Summen je Gewerk ({k.gewerke.length})</summary>
          <table class="kos-summen klein"><tbody><For each={k.gewerke}>{(g) => <tr><td>{g.gewerk}</td><td class="z">{euro(g.brutto)}</td></tr>}</For>
            <For each={Object.entries(k.spalten)}>{([n, v]) => <tr class="still-text"><td>Spalte {n}</td><td class="z">{euro(v)}</td></tr>}</For></tbody></table>
        </details>
      </Dialog>
    );
  }}</Show>;
}
