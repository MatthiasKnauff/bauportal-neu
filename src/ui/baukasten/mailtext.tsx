// Baustein „Mailtext“: der Text einer Mail wie geschrieben – im Postfach und beim Ansehen einer gespeicherten Mail (.eml) gleich.
import { Show, createSignal, type JSX } from 'solid-js';
import { ruf } from '../unterbau/api';
import { vomServer } from '../unterbau/vomserver';

/** Der Text einer Mail (Wunsch 11.12.2026): als HTML, wie sie geschrieben ist – in einem abgeschotteten Rahmen (keine Skripte, kein Zugriff
 *  aufs Bauportal; entschärft vom Server, kern/mailhtml). Bilder von fremden Servern erst nach Klick. Ohne HTML (oder auf Wunsch) der reine Text. */
export function MailText(p: { adresse: string | null; text: string | undefined; laedt: boolean }): JSX.Element {
  const [bilder, setBilder] = createSignal(false), [nurText, setNurText] = createSignal(false);
  const [h] = vomServer(() => (p.adresse ? `${p.adresse}${bilder() ? '&bilder=1' : ''}` : null), (u) => ruf<{ html: string; fremdeBilder: boolean }>(u), { html: '', fremdeBilder: false });
  return <Show when={h()?.html && !nurText()} fallback={<>
    <Show when={h()?.html}><p class="ml-leiste"><button type="button" class="knopf klein still" onClick={() => setNurText(false)}>Wie geschrieben zeigen</button></p></Show>
    <div class="ml-text">{p.laedt ? 'Wird geladen …' : p.text}</div></>}>
    <p class="ml-leiste"><Show when={h()!.fremdeBilder && !bilder()}><button type="button" class="knopf klein" title="Bilder von fremden Servern laden – der Absender kann dann sehen, dass die Mail geöffnet wurde" onClick={() => setBilder(true)}>Bilder laden</button></Show>
      <button type="button" class="knopf klein still" onClick={() => setNurText(true)}>Nur Text</button></p>
    <iframe class="ml-html" title="Text der Mail" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" srcdoc={h()!.html} />
  </Show>;
}
