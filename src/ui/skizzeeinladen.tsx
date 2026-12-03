// Gemeinsam skizzieren – einladen (wie bisher „Gemeinsam markieren“ im alten Bauportal): Kolleg:innen antippen und einladen – sie sehen
// in jeder App gleich einen Hinweis „Mitmachen · Später“; auf Wunsch zusätzlich per Mail (über den einen Mail-Dialog, d. h. die zentrale
// Versandstelle). Oder den Link kopieren bzw. per WhatsApp schicken. Wer den Link öffnet,
// ist dabei: dieselben Striche, die Zeiger der anderen. Externe ohne Anmeldung: bei Dateien über „Freigeben“ (Partnerportal, mit
// Ablauf und Skizzieren) – ein Ausdruck aus dem Bauportal lässt sich so nicht freigeben, das steht dann da.
import { For, Show, createMemo, createSignal } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { ich, ruf } from './unterbau/api';
import { ansehen } from './baukasten/ansehen';
import { druckOeffnen } from './druck';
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

/** Ein Blatt zum Skizzieren öffnen (Link der Einladung, Hinweis „Mitmachen“): Druckvorschau oder Datei, gleich beim Skizzieren. */
export function skizzeOeffnen(ziel: string, projekt: string, name: string): void {
  const [art, ...rest] = ziel.split(':');
  if (art === 'druck' && rest.length === 2) druckOeffnen(rest[0]!, rest[1]!, undefined, 'skizzieren');
  else if (art === 'datei') {
    const pfad = rest.join(':');
    const url = pfad.startsWith('dokument/') ? `/api/dokument/original/${pfad.slice(9)}` : `/api/ablage/datei?projekt=${encodeURIComponent(projekt)}&pfad=${encodeURIComponent(pfad)}`;
    ansehen([{ url, name, typ: 'pdf', skizze: { projekt, ziel } }], 0, true);
  }
}

/** Einladungen an mich (wie bisher unten rechts in jeder App): immer nur die neueste offene, nur der letzten drei Tage – „Später“ legt sie
 *  weg, „Mitmachen“ öffnet das Blatt beim Skizzieren. */
export function SkizzeEinladungen() {
  const offen = createMemo(() => { const grenze = new Date(Date.now() - 3 * 864e5).toISOString();
    return lebende('skizze_einladung').filter((z) => z.werte.an === ich().id && z.werte.erledigt !== true && String(z.werte.zeit ?? '') >= grenze)
      .sort((a, b) => String(b.werte.zeit).localeCompare(String(a.werte.zeit)))[0]; });
  const erledigt = (id: string) => ausfuehren({ objekt: 'skizze_einladung', art: 'aendern', objektId: id, werte: { erledigt: true } }, 'Einladung erledigt');
  return <Show when={offen()} keyed>{(z) => (
    <div class="einladung-hinweis" role="alert">
      <p><b>👥 {String(sicht.benutzer?.[String(z.werte.von)]?.werte.name ?? 'Jemand')}</b> möchte mit dir <b>„{String(z.werte.name ?? 'Blatt')}“</b> gemeinsam ansehen und skizzieren.</p>
      <div class="einladung-knoepfe"><button type="button" class="knopf" onClick={() => erledigt(z.id)}>Später</button>
        <button type="button" class="knopf haupt" onClick={() => { erledigt(z.id); skizzeOeffnen(String(z.werte.ziel), String(z.werte.projekt ?? ''), String(z.werte.name ?? 'Datei.pdf')); }}>Mitmachen</button></div>
    </div>)}</Show>;
}

/** Der Link, mit dem man genau hier landet – Druckvorschau oder Datei, gleich beim Skizzieren. */
export const skizzeLink = (e: Einladung) => `${location.origin}${location.pathname}?skizze=${encodeURIComponent(e.ziel)}&projekt=${encodeURIComponent(e.projekt)}&name=${encodeURIComponent(e.name)}`;

export function SkizzeEinladenFenster() {
  return <Show when={offen()} keyed>{(e) => <Fenster e={e} onZu={() => setOffen(null)} />}</Show>;
}

function Fenster(p: { e: Einladung; onZu: () => void }) {
  const link = skizzeLink(p.e);
  const kolleg = () => lebende('benutzer').filter((b) => b.id !== ich().id && b.werte.gesperrt !== true)
    .sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de'));
  const [wahl, setWahl] = createSignal<Set<string>>(new Set());
  const [mail, setMail] = createSignal(true);
  const umschalten = (id: string) => { const s = new Set(wahl()); if (s.has(id)) s.delete(id); else s.add(id); setWahl(s); };
  const text = `Ich lade dich ein, mit mir gemeinsam zu skizzieren: „${p.e.name}“ im Bauportal.\n${link}\n\nWer den Link öffnet, sieht die Striche und Zeiger aller gleichzeitig.`;
  // wie bisher: einladen heißt, der Hinweis erscheint bei ihnen im Bauportal; die Mail mit dem Link kommt auf Wunsch dazu
  const einladen = async () => {
    const ids = [...wahl()], an = kolleg().filter((b) => wahl().has(b.id)).map((b) => String(b.werte.email));
    try { await ruf('/api/skizze/einladen', { an: ids, ziel: p.e.ziel, projekt: p.e.projekt, name: p.e.name }); }
    catch (e) { hinweis((e as Error).message, { art: 'fehler' }); return; }
    p.onZu();
    if (mail()) mailSchreiben({ ids: [], titel: 'Zum gemeinsamen Skizzieren einladen', projekt: p.e.projekt || undefined, freie: an, betreff: `Gemeinsam skizzieren: ${p.e.name}`, text: `Hallo,\n\n${text}` });
    else hinweis(`Eingeladen – sobald ${ids.length === 1 ? 'sie oder er mitmacht' : 'sie mitmachen'}, siehst du die Zeiger.`);
  };
  const kopieren = async () => { try { await navigator.clipboard.writeText(link); hinweis('Link kopiert – z. B. in Teams oder per Mail schicken. Wer ihn öffnet, ist sofort dabei.'); } catch { hinweis(link); } };
  return (
    <Dialog titel="Gemeinsam skizzieren" onAbbrechen={p.onZu} knoepfe={<><button class="knopf" onClick={p.onZu}>Schließen</button>
      <button class="knopf haupt" disabled={!wahl().size} onClick={() => void einladen()}>Einladen</button></>}>
      <div class="einladen">
        <p class="still-text">Kolleg:innen antippen und einladen – sie sehen es gleich im Bauportal. Oder den Link selbst verschicken. Striche und Zeiger sehen alle gleichzeitig.</p>
        <Show when={kolleg().length} fallback={<p class="still-text">Keine weiteren Benutzer:innen.</p>}>
          <div class="einladen-leute">
            <For each={kolleg()}>{(b) => <button type="button" class="chip" classList={{ aktiv: wahl().has(b.id) }} aria-pressed={wahl().has(b.id)} onClick={() => umschalten(b.id)}>{String(b.werte.name ?? '')}</button>}</For>
          </div>
          <label class="einladen-mail"><input type="checkbox" checked={mail()} onChange={(e) => setMail(e.currentTarget.checked)} /> zusätzlich per E-Mail (mit Link)</label>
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
