// Gemeinsam skizzieren – einladen (wie bisher „Gemeinsam markieren“ im alten Bauportal): Kolleg:innen antippen und per Mail einladen
// (über den einen Mail-Dialog, d. h. die zentrale Versandstelle), den Link kopieren oder per WhatsApp schicken. Wer den Link öffnet,
// ist dabei: dieselben Striche, die Zeiger der anderen. Externe ohne Anmeldung: bei Dateien über „Freigeben“ (Partnerportal, mit
// Ablauf und Skizzieren) – ein Ausdruck aus dem Bauportal lässt sich so nicht freigeben, das steht dann da.
import { For, Show, createSignal } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { lebende } from './unterbau/abgleich';
import { ich } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { mailSchreiben } from './versand';
import { freigeben } from './freigaben';
import { setEinladenBeimSkizzieren } from './baukasten/ansehen';

export interface Einladung { ziel: string; projekt: string; name: string;
  /** bei einer Datei im Projektordner: Pfad – dann lässt sie sich auch für Externe freigeben */
  pfad?: string }

const [offen, setOffen] = createSignal<Einladung | null>(null);
export const skizzeEinladen = (e: Einladung) => setOffen(e);
setEinladenBeimSkizzieren(() => skizzeEinladen);   // Stellschraube des Bausteins „Ansehen“

/** Der Link, mit dem man genau hier landet – Druckvorschau oder Datei, gleich beim Skizzieren. */
export const skizzeLink = (e: Einladung) => `${location.origin}${location.pathname}?skizze=${encodeURIComponent(e.ziel)}&projekt=${encodeURIComponent(e.projekt)}&name=${encodeURIComponent(e.name)}`;

export function SkizzeEinladenFenster() {
  return <Show when={offen()} keyed>{(e) => <Fenster e={e} onZu={() => setOffen(null)} />}</Show>;
}

function Fenster(p: { e: Einladung; onZu: () => void }) {
  const link = skizzeLink(p.e);
  const kolleg = () => lebende('benutzer').filter((b) => b.id !== ich().id && b.werte.gesperrt !== true && String(b.werte.email ?? '').includes('@'))
    .sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de'));
  const [wahl, setWahl] = createSignal<Set<string>>(new Set());
  const umschalten = (id: string) => { const s = new Set(wahl()); if (s.has(id)) s.delete(id); else s.add(id); setWahl(s); };
  const text = `Ich lade dich ein, mit mir gemeinsam zu skizzieren: „${p.e.name}“ im Bauportal.\n${link}\n\nWer den Link öffnet, sieht die Striche und Zeiger aller gleichzeitig.`;
  const perMail = () => {
    const an = kolleg().filter((b) => wahl().has(b.id)).map((b) => String(b.werte.email));
    p.onZu();
    mailSchreiben({ ids: [], titel: 'Zum gemeinsamen Skizzieren einladen', projekt: p.e.projekt || undefined, freie: an, betreff: `Gemeinsam skizzieren: ${p.e.name}`, text: `Hallo,\n\n${text}` });
  };
  const kopieren = async () => { try { await navigator.clipboard.writeText(link); hinweis('Link kopiert – z. B. in Teams oder per Mail schicken. Wer ihn öffnet, ist sofort dabei.'); } catch { hinweis(link); } };
  return (
    <Dialog titel="Gemeinsam skizzieren" onAbbrechen={p.onZu} knoepfe={<><button class="knopf" onClick={p.onZu}>Schließen</button>
      <button class="knopf haupt" disabled={!wahl().size} onClick={perMail}>Per Mail einladen …</button></>}>
      <div class="einladen">
        <p class="still-text">Kolleg:innen antippen und per Mail einladen – oder den Link selbst verschicken. Striche und Zeiger sehen alle gleichzeitig.</p>
        <Show when={kolleg().length} fallback={<p class="still-text">Keine weiteren Benutzer:innen mit E-Mail-Adresse.</p>}>
          <div class="einladen-leute">
            <For each={kolleg()}>{(b) => <button type="button" class="chip" classList={{ aktiv: wahl().has(b.id) }} aria-pressed={wahl().has(b.id)} onClick={() => umschalten(b.id)}>{String(b.werte.name ?? '')}</button>}</For>
          </div>
        </Show>
        <div class="einladen-wege">
          <button type="button" class="knopf klein" onClick={() => void kopieren()}>Link kopieren</button>
          <a class="knopf klein" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener">Per WhatsApp</a>
          <a class="knopf klein" href={`mailto:?subject=${encodeURIComponent(`Gemeinsam skizzieren: ${p.e.name}`)}&body=${encodeURIComponent(text)}`}>Mailprogramm</a>
        </div>
        <h3>Externe ohne Anmeldung</h3>
        <Show when={p.e.pfad && p.e.projekt} fallback={<p class="still-text klein-text">Für Externe (z. B. Fachplaner:in, Bauherr:in) eine Datei aus „Pläne und Dateien“ freigeben – dort mit eigenem, befristetem Link und Skizzieren. Ein Ausdruck aus dem Bauportal lässt sich vorher als PDF im Projektordner ablegen.</p>}>
          <p class="still-text klein-text">Ein eigener, befristeter Link nur für diese Datei – Externe sehen nichts anderes, skizzieren mit und löschen nur ihre eigenen Striche.</p>
          <button type="button" class="knopf klein" onClick={() => { const pf = p.e.pfad!; p.onZu(); freigeben({ projekt: p.e.projekt, inhalt: 'dokumente', titel: 'Dokumente und Fotos', dateien: [{ pfad: pf, name: pf.split('/').pop()! }] }); }}>Für Externe freigeben …</button>
        </Show>
      </div>
    </Dialog>
  );
}
