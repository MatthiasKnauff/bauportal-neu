// Vorführen (Entscheidung 08.12.2026): Interessierten das Bauportal zeigen – Bildschirm und Mikrofon teilen, ein Link für bis zu 5
// Zuschauer:innen, geleitet über den eigenen Server (server/vorfuehren.ts). Etwa zwei Bilder je Sekunde (nur bei Änderung, Baustein
// Bildschirmbilder wie die Live-Hilfe) und der Ton in Stücken von zwei Sekunden, die jedes für sich abspielbar sind. Oben eine Leiste:
// wer zusieht, Link kopieren, Beenden. Die Zuschauerseite braucht keine Anmeldung; mit dem Ende ist alles weg.
import { For, Show, createSignal, onCleanup, onMount, type JSX } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { rufOhneUhr } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { bildschirmBilder } from './unterbau/bildschirmbilder';
import { partnerLink } from './freigaben';
import { FeldEingabe } from './baukasten/feld';

const [lauf, setLauf] = createSignal<{ schluessel: string; titel: string; bild: MediaStream; ton: MediaStream | null } | null>(null);
export const fuehrtGeradeVor = () => !!lauf();
const TON_STUECK = 2000;   // ms
const ohneKopf = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);
const base64 = async (b: Blob) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
/** Der Link der Zuschauerseite – dort, wo die Partnerseiten laufen. */
export const vorfuehrLink = (schluessel: string) => partnerLink(`vorfuehren/${schluessel}`);

/** Fenster vor dem Start: Titel und ob der Ton mitgeht. */
export function VorfuehrenStarten(p: { onZu: () => void }): JSX.Element {
  const [titel, setTitel] = createSignal('');
  const [mitTon, setMitTon] = createSignal(true);
  const [laeuft, setLaeuft] = createSignal(false);
  const starten = async () => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getDisplayMedia) { hinweis('Vorführen geht nur über https und in einem aktuellen Browser.', { art: 'fehler' }); return; }
    setLaeuft(true);
    const bild = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false } as DisplayMediaStreamOptions).catch((e: Error) => {
      if (e.name !== 'NotAllowedError') hinweis(`Teilen hat nicht geklappt: ${e.message}`, { art: 'fehler' }); return null; });
    if (!bild) { setLaeuft(false); return; }
    const ton = mitTon() ? await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => { hinweis('Ohne Mikrofon – der Browser hat es nicht freigegeben. Die Vorführung läuft ohne Ton.'); return null; }) : null;
    try {
      const r = await rufOhneUhr<{ schluessel: string }>('/api/vorfuehren', { titel: titel().trim() });
      setLauf({ schluessel: r.schluessel, titel: titel().trim(), bild, ton });
      p.onZu();
    } catch (e) { bild.getTracks().forEach((t) => t.stop()); ton?.getTracks().forEach((t) => t.stop()); fehlerMelden(e); setLaeuft(false); }
  };
  return (
    <Dialog titel="Vorführen" onAbbrechen={p.onZu} knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button>
      <button type="button" class="knopf haupt" disabled={laeuft()} onClick={() => void starten()}>{laeuft() ? 'startet …' : 'Bildschirm teilen und starten'}</button></>}>
      <p class="still-text">Bis zu 5 Personen sehen über einen Link deinen Bildschirm und hören dich – ohne Anmeldung. Nach dem Start steht oben der Link zum Kopieren.</p>
      <div class="formular">
        <FeldEingabe sofort feld={{ name: 'titel', titel: 'Titel für die Zuschauer:innen (leer: „Vorführung“ und das Büro)', art: 'text' }} wert={titel()} onWert={(w) => setTitel(String(w ?? ''))} />
        <label class="druck-haken"><input type="checkbox" checked={mitTon()} onChange={(e) => setMitTon(e.currentTarget.checked)} /> mit Ton (Mikrofon)</label>
      </div>
    </Dialog>
  );
}

/** Die Leiste, solange vorgeführt wird (in der App immer eingebunden). */
export function VorfuehrenLeiste(): JSX.Element {
  return <Show when={lauf()} keyed>{(l) => <Leiste {...l} />}</Show>;
}

function Leiste(p: { schluessel: string; titel: string; bild: MediaStream; ton: MediaStream | null }): JSX.Element {
  const [zuschauer, setZuschauer] = createSignal<string[]>([]);
  const quelle = bildschirmBilder(p.bild, { breite: 1600, qualitaet: 0.6 });
  let aus = false, sendet = false;
  const senden = async (t: { bild?: string; ton?: string; tonTyp?: string; ende?: boolean }) => {
    const r = await rufOhneUhr<{ zuschauer: string[]; ende: boolean }>(`/api/vorfuehren/${p.schluessel}/takt`, t);
    setZuschauer(r.zuschauer);
    if (r.ende && !t.ende) void ende(true);
  };
  const ende = async (vomServer = false) => {
    if (aus) return; aus = true; clearInterval(uhr); clearInterval(tonUhr); rec?.stop();
    p.bild.getTracks().forEach((t) => t.stop()); p.ton?.getTracks().forEach((t) => t.stop()); setLauf(null);
    if (!vomServer) await senden({ ende: true }).catch(() => undefined);
    hinweis(vomServer ? 'Die Vorführung ist zu Ende.' : 'Vorführung beendet – der Link zeigt nichts mehr.');
  };
  // Bild: alle 500 ms nachsehen, geschickt wird nur bei Änderung (spätestens alle 5 s, das hält die Zuschauer:innen verbunden)
  const uhr = setInterval(() => {
    if (aus || sendet) return; const b = quelle.bild(); if (!b) return;
    sendet = true; void senden({ bild: ohneKopf(b) }).catch(() => undefined).finally(() => { sendet = false; });
  }, 500);
  // Ton: alle 2 s ein neues, für sich abspielbares Stück (eine neue Aufnahme je Stück)
  const typ = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((x) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(x)) ?? '';
  let rec: MediaRecorder | null = null;
  const stueck = () => {
    if (aus || !p.ton) return;
    const r = new MediaRecorder(p.ton, typ ? { mimeType: typ, audioBitsPerSecond: 32000 } : undefined), teile: Blob[] = [];
    r.ondataavailable = (e) => { if (e.data.size) teile.push(e.data); };
    r.onstop = () => { if (!teile.length) return; const b = new Blob(teile, { type: r.mimeType || typ }); void base64(b).then((x) => senden({ ton: x, tonTyp: b.type })).catch(() => undefined); };
    r.start(); const alt = rec; rec = r; alt?.stop();
  };
  const tonUhr = setInterval(stueck, TON_STUECK);
  onMount(() => { stueck(); p.bild.getVideoTracks()[0]?.addEventListener('ended', () => void ende()); });
  onCleanup(() => { if (!aus) { aus = true; clearInterval(uhr); clearInterval(tonUhr); rec?.stop(); p.bild.getTracks().forEach((t) => t.stop()); p.ton?.getTracks().forEach((t) => t.stop()); } });
  const kopieren = () => void navigator.clipboard?.writeText(vorfuehrLink(p.schluessel)).then(() => hinweis('Link kopiert – an die Zuschauer:innen schicken.'));
  return (
    <div class="live-leiste vorfuehr-leiste" role="status">
      <span>🎥 <b>Du führst vor</b>{p.ton ? ' (mit Ton)' : ' (ohne Ton)'} · {zuschauer().length ? <>{zuschauer().length} {zuschauer().length === 1 ? 'sieht' : 'sehen'} zu<Show when={zuschauer().some((n) => n !== 'Gast')}>: <For each={zuschauer()}>{(n, i) => <>{i() ? ', ' : ''}{n}</>}</For></Show></> : 'noch niemand sieht zu'}</span>
      <input class="vorfuehr-link" type="text" readOnly value={vorfuehrLink(p.schluessel)} aria-label="Link für die Zuschauer:innen" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" class="knopf klein" onClick={kopieren}>Link kopieren</button>
      <button type="button" class="knopf klein gefahr" onClick={() => void ende()}>Beenden</button>
    </div>
  );
}
