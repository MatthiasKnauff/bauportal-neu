// Ansicht als … (Entscheidung 14.12.2026): Admins sehen das Bauportal als eine Person oder eine Rolle – nur ansehen, protokolliert.
// Der Server sieht die Sitzung dann als diese Person bzw. Rolle (Rechte aus der Datenbank) und lehnt jede Änderung ab; oben steht rot,
// als wen man gerade sieht, mit „Beenden“.
import { For, Show, createSignal, type JSX } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { lebende } from './unterbau/abgleich';
import { ich, ruf, zustand } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';
import { vomServer } from './unterbau/vomserver';

const [offen, setOffen] = createSignal(false);
export const ansichtAlsOeffnen = () => setOffen(true);
/** im Benutzermenü: nur für Admins, nicht aus einer anderen Ansicht heraus */
export const ansichtAlsMoeglich = () => !!zustand()?.benutzer?.admin && !zustand()?.benutzer?.als;

const starten = (w: { benutzer?: string; rolle?: string }) => ruf('/api/ansicht-als', w).then(() => location.reload(), fehlerMelden);
const beenden = () => ruf('/api/ansicht-als/ende', {}).then(() => location.reload(), fehlerMelden);

/** Oben über allem, solange die Ansicht läuft */
export function AnsichtAlsBanner(): JSX.Element {
  return <Show when={zustand()?.benutzer?.als}>{(a) => <div class="banner ansicht-als" role="status">
    Ansicht als <b>{a().titel}</b> – nur ansehen ({a().echtName} ist angemeldet). <button type="button" class="knopf klein" onClick={() => void beenden()}>Beenden</button></div>}</Show>;
}

/** Person oder Rolle wählen, darunter das Protokoll */
export function AnsichtAlsFenster(): JSX.Element {
  return <Show when={offen()}>{(() => {
    const [art, setArt] = createSignal<'benutzer' | 'rolle'>('benutzer'), [wahl, setWahl] = createSignal('');
    const [protokoll] = vomServer(() => true, () => ruf<{ von: string; bis: string | null; wer: string; als: string }[]>('/api/ansicht-als/protokoll'), [] as { von: string; bis: string | null; wer: string; als: string }[]);
    const personen = () => lebende('benutzer').filter((b) => b.id !== ich().id && b.werte.gesperrt !== true).map((b) => ({ wert: b.id, titel: String(b.werte.name ?? '') }));
    const rollen = () => lebende('rolle').map((r) => ({ wert: r.id, titel: String(r.werte.titel ?? '') }));
    const zeit = (t: string | null) => (t ? new Date(t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'läuft');
    return <Dialog titel="Ansicht als …" onAbbrechen={() => setOffen(false)}
      knoepfe={<><button type="button" class="knopf" onClick={() => setOffen(false)}>Abbrechen</button>
        <button type="button" class="knopf haupt" disabled={!wahl()} onClick={() => void starten({ [art()]: wahl() })}>Ansehen</button></>}>
      <div class="formular">
        <p class="still-text">Du siehst das Bauportal so, wie die Person oder Rolle es sieht – nur ansehen, ändern geht in dieser Ansicht nicht. Jede Ansicht wird protokolliert.</p>
        <div class="auswahl" role="radiogroup" aria-label="Ansicht als">
          <button type="button" role="radio" aria-checked={art() === 'benutzer'} classList={{ aktiv: art() === 'benutzer' }} onClick={() => { setArt('benutzer'); setWahl(''); }}>Person</button>
          <button type="button" role="radio" aria-checked={art() === 'rolle'} classList={{ aktiv: art() === 'rolle' }} onClick={() => { setArt('rolle'); setWahl(''); }}>Rolle</button>
        </div>
        <div class="feld"><label>{art() === 'benutzer' ? 'Person' : 'Rolle'}</label>
          <Auswahlliste titel={art() === 'benutzer' ? 'Person' : 'Rolle'} wert={wahl() || null} optionen={art() === 'benutzer' ? personen() : rollen()} onWert={(w) => setWahl(w)} /></div>
        <Show when={protokoll()?.length}><h4>Protokoll</h4>
          <table class="kos-summen klein" aria-label="Protokoll Ansicht als"><tbody><For each={protokoll()!.slice(0, 20)}>{(z) =>
            <tr><td>{zeit(z.von)} – {zeit(z.bis)}</td><td>{z.wer} als {z.als}</td></tr>}</For></tbody></table></Show>
      </div>
    </Dialog>;
  })()}</Show>;
}
