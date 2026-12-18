// Verwaltung → Telefonanlage: Schlüssel erzeugen und die Adressen zum Eintragen zeigen – für die Anlage (FreePBX: Name zur
// Nummer) und die Telefone (Yealink: Remote-Telefonbuch). Der Schlüssel wird genau einmal angezeigt; ein neuer ersetzt den alten.
import { Show, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { ruf } from './unterbau/api';
import { Dialog } from './baukasten/dialog';
import { hinweis, fehlerMelden } from './unterbau/meldungen';

const wann = (iso: unknown) => { const d = new Date(String(iso ?? '')); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }); };

export function TelefonSchluessel(p: { anlage: Zeile }) {
  const [frage, setFrage] = createSignal(false), [schluessel, setSchluessel] = createSignal('');
  const erzeugen = async () => {
    setFrage(false);
    try { setSchluessel((await ruf<{ schluessel: string }>('/api/telefon/schluessel', { anlage: p.anlage.id })).schluessel); }
    catch (e) { fehlerMelden(e); }
  };
  const adressen = () => {
    const s = schluessel(), b = `${location.origin}/api/telefon`;
    return `Telefonanlage – Name zur Nummer (FreePBX: CallerID Lookup Sources bzw. CID Superfecta, Art HTTPS):\n${b}/name?schluessel=${s}&nummer=[NUMBER]\n\n`
      + `Telefone – Remote-Telefonbuch (Yealink: Verzeichnis → Remote-Telefonbuch):\n${b}/yealink.xml?schluessel=${s}&suche=#SEARCH`;
  };
  return (
    <fieldset>
      <legend>Schlüssel</legend>
      <p class="still-text klein-text">Mit dem Schlüssel fragen Anlage und Telefone die Namen aus den Adressen ab – nur aus dem Büronetz, nur lesen, nur Name und Nummern. Ausschalten sperrt sofort.</p>
      <p class="klein-text">{p.anlage.werte.schluessel_am ? `Schlüssel erzeugt am ${wann(p.anlage.werte.schluessel_am)}` : 'noch kein Schlüssel'}</p>
      <div class="reihe"><button class="knopf" onClick={() => setFrage(true)}>Schlüssel erzeugen …</button></div>
      <Show when={frage()}>
        <Dialog titel="Schlüssel erzeugen" onAbbrechen={() => setFrage(false)}
          knoepfe={<><button class="knopf" onClick={() => setFrage(false)}>Abbrechen</button><button class="knopf haupt" onClick={() => void erzeugen()}>Erzeugen</button></>}>
          <p>Ein neuer Schlüssel ersetzt den bisherigen – Anlage und Telefone brauchen dann die neuen Adressen.</p>
        </Dialog>
      </Show>
      <Show when={schluessel()}>
        <Dialog titel="Adressen für Anlage und Telefone" breit onAbbrechen={() => setSchluessel('')}
          knoepfe={<><button class="knopf" onClick={() => void navigator.clipboard.writeText(adressen()).then(() => hinweis('Adressen kopiert'))}>Adressen kopieren</button><button class="knopf haupt" onClick={() => setSchluessel('')}>Fertig</button></>}>
          <p>Wird nur jetzt angezeigt. In der Telefonanlage und in den Telefonen eintragen.</p>
          <pre class="pruef-schluessel">{adressen()}</pre>
        </Dialog>
      </Show>
    </fieldset>
  );
}
