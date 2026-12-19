// Gemeinsam skizzieren – einladen (wie bisher „Gemeinsam markieren“ im alten Bauportal): Kolleg:innen antippen und einladen – sie sehen
// in jeder App gleich einen Hinweis „Mitmachen · Später“; auf Wunsch zusätzlich per Mail (über den einen Mail-Dialog, d. h. die zentrale
// Versandstelle). Oder den Link kopieren bzw. per WhatsApp schicken. Wer den Link öffnet,
// ist dabei: dieselben Striche, die Zeiger der anderen. Externe ohne Anmeldung (18.12.2026 wieder, über das Partnerportal): im selben
// Fenster ein eigener, befristeter Link nur für diese Datei – sie skizzieren mit, laden den Plan herunter und löschen nur eigene Striche.
import { rueckfrage } from './rueckfrage';
import { vomServer } from './unterbau/vomserver';
import { springeZu } from './sprung';
import { For, Show, createMemo, createResource, createSignal } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht, verweisname } from './unterbau/abgleich';
import { ich, neueKennung, ruf } from './unterbau/api';
import { freigabeSenden, partnerLink } from './freigaben';
import { neuerSchluessel, skizzeDatei } from '../module/projekte/freigabe';
import { FeldEingabe } from './baukasten/feld';
import { datumText, heuteIso } from '../kern/datum';
import { ansehen } from './baukasten/ansehen';
import { druckOeffnen } from './druck';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { mailSchreiben } from './versand';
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
    // ein Plan des Projektordners (Wunsch 18.12.2026): wer ihn verlässt, kommt an seine Stelle in der Planliste – außer er verneint die Frage
    const zurListe = pfad.startsWith('dokument/') ? undefined : () => rueckfrage({ titel: 'Zur Planliste?', text: `„${name}“ in der Planliste zeigen?`, ja: 'Zur Planliste', nein: 'Hier bleiben',
      tun: async () => springeZu('plan_liste', pfad, { projekt, modul: 'dateien', ansicht: 'plaene' }) });
    ansehen([{ url, name, typ: 'pdf', skizze: { projekt, ziel } }], 0, true, zurListe);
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

/** Externe ohne Anmeldung (Entscheidung 18.12.2026): je Person ein eigener, befristeter Link nur für diese Datei – „gültig bis“ mit
 *  Schnellwahl 7 · 14 · 30 Tage, das Datum frei änderbar. Per E-Mail einladen (über den einen Mail-Dialog) oder nur den Link erzeugen;
 *  darunter die gültigen Links, einzeln oder alle zurückziehbar. Neue Striche von außen melden sich als To-do bei der Person, die den Link anlegt. */
const TAGE = [7, 14, 30];
const inTagen = (t: number) => { const d = new Date(); d.setDate(d.getDate() + t); return d.toLocaleDateString('sv'); };
function Externe(p: { projekt: string; pfad: string; name: string }) {
  const [kontakt, setKontakt] = createSignal<string | null>(null), [frei, setFrei] = createSignal(''), [bis, setBis] = createSignal(inTagen(14));
  const [neu, setNeu] = createSignal<{ url: string; bis: string } | null>(null);
  const mail = () => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(frei().trim()) ? frei().trim() : '');
  const wer = () => (kontakt() ? verweisname('kontakt', kontakt()!) : '') || frei().trim();
  const links = () => lebende('freigabe').filter((f) => f.werte.projekt === p.projekt && f.werte.inhalt === 'skizze' && f.werte.zurueckgezogen !== true
    && (!f.werte.gueltig_bis || String(f.werte.gueltig_bis).slice(0, 10) >= heuteIso()) && skizzeDatei(f.werte)?.pfad === p.pfad);
  const anlegen = (perMail: boolean) => {
    if (!wer()) { hinweis('Bitte aus den Adressen wählen oder Name bzw. E-Mail eintragen.', { art: 'fehler' }); return; }
    if (perMail && !kontakt() && !mail()) { hinweis('Für die Einladung per E-Mail bitte eine gültige E-Mail-Adresse eintragen oder aus den Adressen wählen.', { art: 'fehler' }); return; }
    const werte = { projekt: p.projekt, name: wer(), kontakt: kontakt(), inhalt: 'skizze', art: 'mitlaufend', ziel: JSON.stringify({ pfad: p.pfad, name: p.name }),
      gueltig_bis: bis() || null, zurueckgezogen: false, schluessel: neuerSchluessel(), erstellt: new Date().toISOString() };
    ausfuehren({ objekt: 'freigabe', art: 'anlegen', objektId: neueKennung(), werte }, `Link zum Einzeichnen für ${wer()}`);
    if (perMail) freigabeSenden({ werte }, `Plan „${p.name}“`, p.projekt, mail() ? [mail()] : []);
    else setNeu({ url: partnerLink(werte.schluessel), bis: bis() });
    setKontakt(null); setFrei('');
  };
  const zurueck = (ids: string[]) => ausfuehrenMehrere(ids.map((id) => ({ objekt: 'freigabe', art: 'aendern' as const, objektId: id, werte: { zurueckgezogen: true } })), ids.length === 1 ? 'Link zurückgezogen' : 'Alle Links zurückgezogen');
  return <div class="einladen-extern">
    <p class="still-text klein-text">Ein eigener, befristeter Link nur für diese Datei – z. B. für Fachplaner:in oder Bauherr:in. Externe sehen nichts anderes, skizzieren mit, laden den Plan herunter und löschen nur ihre eigenen Striche. Zurückziehen geht jederzeit.</p>
    <div class="raster">
      <FeldEingabe feld={{ name: 'kontakt', titel: 'Aus den Adressen', art: 'verweis', ziel: 'kontakt' }} wert={kontakt()} onWert={(w) => setKontakt(w ? String(w) : null)} />
      <Show when={!kontakt()}><FeldEingabe feld={{ name: 'frei', titel: 'oder E-Mail / Name', art: 'text' }} wert={frei()} sofort onWert={(w) => setFrei(String(w ?? ''))} /></Show>
    </div>
    <div class="einladen-wege">
      <For each={TAGE}>{(t) => <button type="button" class="chip" classList={{ aktiv: bis() === inTagen(t) }} aria-pressed={bis() === inTagen(t)} onClick={() => setBis(inTagen(t))}>{t} Tage</button>}</For>
      <FeldEingabe feld={{ name: 'bis', titel: 'gültig bis', art: 'datum' }} wert={bis()} onWert={(w) => setBis(String(w ?? ''))} />
    </div>
    <div class="einladen-wege">
      <button type="button" class="knopf klein haupt" onClick={() => anlegen(true)}>✉ Per E-Mail einladen …</button>
      <button type="button" class="knopf klein" onClick={() => anlegen(false)}>🔗 Nur Link erzeugen</button>
    </div>
    <Show when={neu()}>{(n) => <div class="einladen-neu">
      <input readOnly value={n().url} aria-label="Link für Externe" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" class="knopf klein" onClick={() => void navigator.clipboard.writeText(n().url).then(() => hinweis('Link kopiert.'), () => hinweis(n().url))}>Kopieren</button>
      <small class="still-text">Den Link nur an die vorgesehenen Personen schicken – wer ihn hat, kommt bis zum {datumText(n().bis)} auf diesen Plan.</small>
    </div>}</Show>
    <Show when={links().length}>
      <p class="still-text klein-text einladen-links">Gültige Links: <For each={links()}>{(f) => <span class="chip">bis {datumText(f.werte.gueltig_bis)} · {String(f.werte.name ?? '')}
        <button type="button" class="knopf mini still" title="Link zurückziehen – er funktioniert dann sofort nicht mehr" aria-label={`Link für ${String(f.werte.name ?? '')} zurückziehen`} onClick={() => zurueck([f.id])}>✕</button></span>}</For>
        <Show when={links().length > 1}><button type="button" class="knopf klein" onClick={() => zurueck(links().map((f) => f.id))}>alle zurückziehen</button></Show></p>
    </Show>
  </div>;
}

function Fenster(p: { e: Einladung; onZu: () => void }) {
  const link = skizzeLink(p.e);
  const kolleg = () => lebende('benutzer').filter((b) => b.id !== ich().id && b.werte.gesperrt !== true)
    .sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de'));
  const [wahl, setWahl] = createSignal<Set<string>>(new Set());
  const [mail, setMail] = createSignal(false);
  const [da] = createResource(() => ruf<{ ids: string[] }>('/api/angemeldet').then((r) => new Set(r.ids), () => new Set<string>()));
  // offene eigene Einladungen auf dieses Blatt – zurückziehen mit ✕ (Wunsch 18.12.2026), der Hinweis verschwindet bei der Person sofort
  const [offen, { refetch: offenNeu }] = vomServer(() => true, () => ruf<{ einladungen: { id: string; an: string; name: string }[] }>(`/api/skizze/einladungen?ziel=${encodeURIComponent(p.e.ziel)}`).then((r) => r.einladungen), [] as { id: string; an: string; name: string }[]);
  const zurueckziehen = async (id: string, wer: string) => { try { await ruf('/api/skizze/zurueckziehen', { id }); hinweis(`Einladung an ${wer} zurückgezogen.`); void offenNeu(); } catch (e) { fehlerMelden(e); } };
  const umschalten = (id: string) => { const s = new Set(wahl()); if (s.has(id)) s.delete(id); else s.add(id); setWahl(s); };
  const text = `Ich lade dich ein, mit mir gemeinsam zu skizzieren: „${p.e.name}“ im Bauportal.\n${link}\n\nWer den Link öffnet, sieht die Striche und Zeiger aller gleichzeitig.`;
  // wie bisher: einladen heißt, der Hinweis erscheint bei ihnen im Bauportal; die Mail mit dem Link kommt auf Wunsch dazu
  const einladen = async () => {
    const ids = [...wahl()], an = kolleg().filter((b) => wahl().has(b.id)).map((b) => String(b.werte.email));
    try { await ruf('/api/skizze/einladen', { an: ids, ziel: p.e.ziel, projekt: p.e.projekt, name: p.e.name }); }
    catch (e) { fehlerMelden(e); return; }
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
            <For each={kolleg()}>{(b) => <button type="button" class="chip" classList={{ aktiv: wahl().has(b.id), da: !!da()?.has(b.id) }} aria-pressed={wahl().has(b.id)} title={da()?.has(b.id) ? 'gerade angemeldet' : undefined} onClick={() => umschalten(b.id)}>{String(b.werte.name ?? '')}</button>}</For>
          </div>
          <label class="einladen-mail"><input type="checkbox" checked={mail()} onChange={(e) => setMail(e.currentTarget.checked)} /> zusätzlich per E-Mail (mit Link)</label>
          <Show when={offen()?.length}><p class="still-text klein-text einladen-links">Eingeladen, noch nicht dabei: <For each={offen()}>{(x) => <span class="chip">{x.name}
            <button type="button" class="knopf mini still" title="Einladung zurückziehen" aria-label={`Einladung an ${x.name} zurückziehen`} onClick={() => void zurueckziehen(x.id, x.name)}>✕</button></span>}</For></p></Show>
        </Show>
        <div class="einladen-wege">
          <button type="button" class="knopf klein" onClick={() => void kopieren()}>Link kopieren</button>
          <a class="knopf klein" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener">Per WhatsApp</a>
          <a class="knopf klein" href={`mailto:?subject=${encodeURIComponent(`Gemeinsam skizzieren: ${p.e.name}`)}&body=${encodeURIComponent(text)}`}>Mailprogramm</a>
        </div>
        <h3>Externe ohne Anmeldung</h3>
        <Show when={p.e.pfad && p.e.projekt && /\.pdf$/i.test(p.e.pfad)} fallback={<p class="still-text klein-text">Für Externe (z. B. Fachplaner:in, Bauherr:in) einen PDF-Plan aus „Pläne und Dateien“ öffnen und dort einladen – ein Ausdruck aus dem Bauportal lässt sich so nicht freigeben.</p>}>
          <Externe projekt={p.e.projekt} pfad={p.e.pfad!} name={p.e.name} />
        </Show>
      </div>
    </Dialog>
  );
}
