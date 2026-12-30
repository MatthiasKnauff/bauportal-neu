// Assistent, KI-Schicht: eine Mail zum Projekt als Unterlage wählen (Plan zur KI-Schicht, Schritt 3: „Auch Mails werden zu Angaben mit Beleg“). Zur Wahl stehen
// die Mails, die dem Projekt zugeordnet sind und die diese Person selbst sieht. Gelesen wird der Text der Mail oder ein Anhang – was, sagt der Klick.
import { For, Show, createMemo, createResource, createSignal } from 'solid-js';
import { datumText, tagVonZeit } from '../../kern/datum';
import type { Zeile } from '../../kern/befehl';
import { Dialog } from '../baukasten/dialog';
import { DOKUMENTE } from '../dateilesen';
import { lebendeMit } from '../unterbau/abgleich';
import { ruf } from '../unterbau/api';

/** Was gelesen werden soll. `quelle`: wie der Beleg heißt. */
export type Mailstueck = { quelle: string } & ({ text: string } | { url: string; name: string });
interface Inhalt { text: string; anhaenge: { id: string; name: string; groesse: number }[]; nurVorschau: boolean }
const ZEIGEN = 40, LESBAR = new RegExp(`(${DOKUMENTE.replace(/\./g, '\\.').replace(/,/g, '|')})$`, 'i');
export const projektMails = (projekt: string): Zeile[] => (projekt ? lebendeMit('eingang', 'projekt', projekt) : []);
const betreff = (z: Zeile) => String(z.werte.betreff ?? '').trim() || '(ohne Betreff)', tag = (z: Zeile) => datumText(tagVonZeit(String(z.werte.zeit ?? '')));

export function MailWahl(p: { projekt: string; onWahl: (m: Mailstueck) => void; onZu: () => void }) {
  const [suche, setSuche] = createSignal(''), [mail, setMail] = createSignal<Zeile | null>(null);
  const alle = createMemo(() => [...projektMails(p.projekt)].sort((a, b) => String(b.werte.zeit ?? '').localeCompare(String(a.werte.zeit ?? ''))));
  const passend = createMemo(() => { const w = suche().toLowerCase().split(/\s+/).filter(Boolean); return alle().filter((z) => { const t = [z.werte.betreff, z.werte.von_name, z.werte.von, z.werte.anhaenge, tag(z)].join(' ').toLowerCase(); return w.every((x) => t.includes(x)); }); });
  const [inhalt] = createResource(mail, (z) => ruf<Inhalt>(`/api/mail/inhalt?id=${encodeURIComponent(z.id)}`).then((x) => ({ ...x, fehler: '' }), (e: Error) => ({ text: '', anhaenge: [], nurVorschau: false, fehler: e.message })));
  const quelle = (z: Zeile) => `Mail „${betreff(z)}“, ${tag(z)}`;
  return <Dialog titel="Mail lesen" breit onAbbrechen={p.onZu} knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><Show when={mail()}><button type="button" class="knopf" onClick={() => setMail(null)}>Andere Mail</button></Show></>}>
    <Show when={mail()} keyed fallback={<>
      <Show when={alle().length > 6}><input type="search" class="feld" aria-label="Mails durchsuchen" placeholder="Betreff, Absender, Anhang …" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} /></Show>
      <ul class="unterlage-funde mailwahl"><For each={passend().slice(0, ZEIGEN)}>{(z) => <li><button type="button" onClick={() => setMail(z)}><b>{betreff(z)}</b>
        <small class="still-text">{String(z.werte.von_name || z.werte.von || '')} · {tag(z)}{z.werte.anhaenge ? ` · Anhänge: ${String(z.werte.anhaenge)}` : ''}</small></button></li>}</For></ul>
      <Show when={!passend().length}><p class="still-text">Dazu gibt es keine Mail in diesem Projekt.</p></Show>
      <Show when={passend().length > ZEIGEN}><p class="still-text klein-text">Die neuesten {ZEIGEN} von {passend().length} – mit der Suche findest du ältere.</p></Show></>}>{(z) => <>
      <p><b>{betreff(z)}</b> <span class="still-text">{String(z.werte.von_name || z.werte.von || '')} · {tag(z)}</span></p>
      <Show when={inhalt()} fallback={<p class="still-text">Die Mail wird geholt …</p>}>{(i) => <>
        <Show when={i().fehler}><p class="feld-fehler" role="alert">{i().fehler}</p></Show>
        <Show when={i().text.trim()}><p class="mailwahl-text">{i().text.trim()}</p>
          <Show when={i().nurVorschau}><p class="still-text klein-text">Von dieser Mail kennt das Bauportal nur den Anfang.</p></Show></Show>
        <div class="knopf-reihe"><Show when={i().text.trim()}><button type="button" class="knopf klein" onClick={() => p.onWahl({ quelle: quelle(z), text: i().text })}>✨ Text der Mail lesen</button></Show>
          <For each={i().anhaenge.filter((a) => LESBAR.test(a.name))}>{(a) => <button type="button" class="knopf klein" onClick={() => p.onWahl({ quelle: `${a.name} (Anhang zu ${quelle(z)})`, name: a.name, url: `/api/mail/anhang?id=${encodeURIComponent(z.id)}&a=${encodeURIComponent(a.id)}` })}>✨ {a.name} lesen</button>}</For></div>
        <Show when={i().anhaenge.some((a) => !LESBAR.test(a.name))}><p class="still-text klein-text">Nicht lesbar: {i().anhaenge.filter((a) => !LESBAR.test(a.name)).map((a) => a.name).join(', ')}</p></Show></>}</Show></>}</Show>
  </Dialog>;
}
