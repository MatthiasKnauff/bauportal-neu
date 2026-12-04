// Handy-Anmeldung (server/handy.ts): am PC der QR-Code nach dem Kennwort bzw. zum Einrichten, am Handy die Seite, die der QR-Code
// öffnet (Face ID oder Fingerabdruck), dazu die eigenen Geräte unter „Mein Konto“ und die Geräte einer Person in der Verwaltung.
import { For, Show, createResource, createSignal, onCleanup, type JSX } from 'solid-js';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { Dialog } from './baukasten/dialog';
import { ruf, rufOhneUhr } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

export interface HandyVorgang { vorgang: string; qr: string; adresse: string }

/** Am PC: QR-Code zeigen und warten, bis das Handy bestätigt (bzw. eingerichtet) hat. */
export function QrWarten(p: { v: HandyVorgang; pfad: string; text: JSX.Element; onFertig: () => void }): JSX.Element {
  const [fehler, setFehler] = createSignal('');
  let aus = false;
  const sehen = async () => {
    if (aus) return;
    try { const r = await rufOhneUhr<{ fertig: boolean }>(`${p.pfad}/${p.v.vorgang}`); if (r.fertig) { aus = true; p.onFertig(); } }
    catch (e) { aus = true; setFehler((e as Error).message); }
  };
  const uhr = setInterval(() => void sehen(), 1500);
  onCleanup(() => { aus = true; clearInterval(uhr); });
  return (
    <div class="handy-qr">
      {/* das SVG kommt vom eigenen Server (qrcode), nicht aus Eingaben */}
      <div class="handy-qr-bild" innerHTML={p.v.qr} role="img" aria-label="QR-Code für das Handy" />
      <div>{p.text}<Show when={fehler()}><p class="feld-fehler" role="alert">{fehler()}</p></Show>
        <p class="still-text klein-text">Der Code gilt 5 Minuten.</p></div>
    </div>
  );
}

/** Nach dem Kennwort außerhalb des Büronetzes. */
export function AnmeldungAmHandy(p: { v: HandyVorgang; onZurueck: () => void }): JSX.Element {
  return (
    <div class="formular">
      <h1>Mit dem Handy bestätigen</h1>
      <QrWarten v={p.v} pfad="/api/handy/anmeldung" onFertig={() => location.reload()}
        text={<><p>Scanne den Code mit der Kamera deines Handys und bestätige dort mit Face ID oder Fingerabdruck.</p>
          <p class="still-text klein-text">Dieser PC wird danach 30 Tage gemerkt. Im Büronetz reicht das Kennwort.</p></>} />
      <button type="button" class="knopf" onClick={p.onZurueck}>Abbrechen</button>
    </div>
  );
}

const aufgeben = (e: unknown) => ((e as Error).name === 'NotAllowedError' ? 'Abgebrochen.' : (e as Error).message);

/** Am Handy: die Seite hinter dem QR-Code der Anmeldung (?handy=…). */
export function HandyBestaetigen(p: { token: string }): JSX.Element {
  const [info] = createResource(() => rufOhneUhr<{ name: string; geraet: string; ip: string; optionen: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>(`/api/handy/anmeldung/${p.token}/optionen`));
  const [stand, setStand] = createSignal<'' | 'laeuft' | 'fertig'>('');
  const [fehler, setFehler] = createSignal('');
  const bestaetigen = async () => {
    setStand('laeuft'); setFehler('');
    try { const antwort = await startAuthentication({ optionsJSON: info()!.optionen }); await ruf(`/api/handy/anmeldung/${p.token}`, { antwort }); setStand('fertig'); }
    catch (e) { setFehler(aufgeben(e)); setStand(''); }
  };
  return (
    <div class="mitte"><div class="formular">
      <h1>Anmeldung bestätigen</h1>
      <Show when={!info.error} fallback={<p class="feld-fehler" role="alert">{(info.error as Error)?.message}</p>}>
        <Show when={stand() !== 'fertig'} fallback={<><p>Erledigt – der PC ist angemeldet. Dieses Handy bleibt 30 Tage angemeldet.</p><button type="button" class="knopf haupt" onClick={() => location.replace('/')}>Zum Bauportal</button></>}>
          <p><b>{info()?.name}</b> meldet sich gerade an: {info()?.geraet} · {info()?.ip}</p>
          <p class="still-text klein-text">Nur bestätigen, wenn du das selbst am PC bist.</p>
          <Show when={fehler()}><p class="feld-fehler" role="alert">{fehler()}</p></Show>
          <button type="button" class="knopf haupt" disabled={!info() || stand() === 'laeuft'} onClick={() => void bestaetigen()}>Ja, das bin ich</button>
        </Show>
      </Show>
    </div></div>
  );
}

/** Am Handy: die Seite hinter dem QR-Code zum Einrichten (?handy-einrichten=…). */
export function HandyEinrichten(p: { token: string }): JSX.Element {
  const [info] = createResource(() => rufOhneUhr<{ name: string; optionen: Parameters<typeof startRegistration>[0]['optionsJSON'] }>(`/api/handy/einrichten/${p.token}/optionen`));
  const [stand, setStand] = createSignal<'' | 'laeuft' | 'fertig'>('');
  const [fehler, setFehler] = createSignal('');
  const einrichten = async () => {
    setStand('laeuft'); setFehler('');
    try { const antwort = await startRegistration({ optionsJSON: info()!.optionen }); await ruf(`/api/handy/einrichten/${p.token}`, { antwort }); setStand('fertig'); }
    catch (e) { setFehler(aufgeben(e)); setStand(''); }
  };
  return (
    <div class="mitte"><div class="formular">
      <h1>Handy einrichten</h1>
      <Show when={!info.error} fallback={<p class="feld-fehler" role="alert">{(info.error as Error)?.message}</p>}>
        <Show when={stand() !== 'fertig'} fallback={<><p>Eingerichtet. Außerhalb des Büros bestätigst du Anmeldungen ab jetzt mit diesem Handy.</p><button type="button" class="knopf haupt" onClick={() => location.replace('/')}>Zum Bauportal</button></>}>
          <p>Für <b>{info()?.name}</b>: Das Handy legt einen Passkey an – geschützt mit Face ID, Fingerabdruck oder der Displaysperre.</p>
          <Show when={fehler()}><p class="feld-fehler" role="alert">{fehler()}</p></Show>
          <button type="button" class="knopf haupt" disabled={!info() || stand() === 'laeuft'} onClick={() => void einrichten()}>Einrichten</button>
        </Show>
      </Show>
    </div></div>
  );
}

interface Geraet { id: string; name: string; angelegt: string; zuletzt: string | null; gesperrt: boolean }
const tag = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('de-DE') : '–');

/** Geräte einer Person – unter „Mein Konto“ (eigene, mit „Handy einrichten“) und an der Karte der Person in der Verwaltung. */
export function HandyGeraete(p: { benutzer?: string; einrichten?: boolean }): JSX.Element {
  const [liste, { refetch }] = createResource(() => p.benutzer ?? '', (b) => ruf<Geraet[]>(`/api/handy/geraete${b ? `?benutzer=${encodeURIComponent(b)}` : ''}`));
  const [qr, setQr] = createSignal<HandyVorgang | null>(null);
  // verbundene PDF-Editoren (server/pdfeditor.ts) – gleiche Liste, Trennen statt Sperren
  const [editoren, { refetch: editorenNeu }] = createResource(() => p.benutzer ?? '', (b) => ruf<Geraet[]>(`/api/pdfeditor/geraete${b ? `?benutzer=${encodeURIComponent(b)}` : ''}`));
  const trennen = async (g: Geraet) => { await ruf('/api/pdfeditor/geraet/trennen', { id: g.id }).then(() => { hinweis('Bauportal PDF-Editor getrennt.'); void editorenNeu(); }, (e: Error) => hinweis(e.message, { art: 'fehler' })); };
  const sperren = async (g: Geraet) => { await ruf('/api/handy/geraet/sperren', { id: g.id, gesperrt: !g.gesperrt }).then(() => { hinweis(g.gesperrt ? 'Gerät wieder freigegeben.' : 'Gerät gesperrt – gemerkte PCs fragen wieder nach dem Handy.'); void refetch(); }, (e: Error) => hinweis(e.message, { art: 'fehler' })); };
  return (
    <div class="handy-geraete">
      <h3>Handy-Anmeldung</h3>
      <p class="still-text klein-text">Außerhalb des Büronetzes bestätigst du die Anmeldung am PC mit dem Handy (Face ID oder Fingerabdruck). Ob das für dich gilt, stellt die Verwaltung je Rolle ein.</p>
      <Show when={liste()?.length} fallback={<p class="still-text">Noch kein Handy eingerichtet.</p>}>
        <ul class="handy-liste"><For each={liste()}>{(g) => <li classList={{ aus: g.gesperrt }}><span><b>{g.name}</b> <small class="still-text">eingerichtet {tag(g.angelegt)} · zuletzt {tag(g.zuletzt)}{g.gesperrt ? ' · gesperrt' : ''}</small></span>
          <button type="button" class="knopf klein" classList={{ gefahr: !g.gesperrt }} onClick={() => void sperren(g)}>{g.gesperrt ? 'Freigeben' : 'Sperren'}</button></li>}</For></ul>
      </Show>
      <h3>Bauportal PDF-Editor</h3>
      <Show when={editoren()?.length} fallback={<p class="still-text">Kein Bauportal PDF-Editor verbunden.</p>}>
        <ul class="handy-liste"><For each={editoren()}>{(g) => <li><span><b>{g.name}</b> <small class="still-text">verbunden {tag(g.angelegt)} · zuletzt {tag(g.zuletzt)}</small></span>
          <button type="button" class="knopf klein gefahr" onClick={() => void trennen(g)}>Trennen</button></li>}</For></ul>
      </Show>
      <Show when={p.einrichten}><button type="button" class="knopf" onClick={() => void ruf<HandyVorgang>('/api/handy/einrichten', {}).then(setQr, (e: Error) => hinweis(e.message, { art: 'fehler' }))}>📱 Handy einrichten …</button></Show>
      <Show when={qr()} keyed>{(v) => (
        <Dialog titel="Handy einrichten" breite={560} onAbbrechen={() => setQr(null)} knoepfe={<button type="button" class="knopf" onClick={() => setQr(null)}>Schließen</button>}>
          <QrWarten v={v} pfad="/api/handy/einrichten" onFertig={() => { setQr(null); hinweis('Handy eingerichtet.'); void refetch(); }}
            text={<p>Scanne den Code mit der Kamera deines Handys und tippe dort auf „Einrichten“. Das Handy fragt nach Face ID, Fingerabdruck oder der Displaysperre.</p>} />
        </Dialog>
      )}</Show>
    </div>
  );
}

/** Im Browser: den PDF-Editor für Windows verbinden (?pdfeditor=…, nach der Anmeldung). Beide zeigen dieselbe Prüfzahl. */
export function PdfEditorVerbinden(p: { code: string }): JSX.Element {
  const [info] = createResource(() => ruf<{ pruefzahl: string; name: string; ip: string }>(`/api/pdfeditor/verbinden/${encodeURIComponent(p.code)}`));
  const [stand, setStand] = createSignal<'' | 'laeuft' | 'fertig'>('');
  const [fehler, setFehler] = createSignal('');
  const verbinden = async () => {
    setStand('laeuft'); setFehler('');
    try { await ruf(`/api/pdfeditor/verbinden/${encodeURIComponent(p.code)}`, {}); setStand('fertig'); }
    catch (e) { setFehler((e as Error).message); setStand(''); }
  };
  return (
    <div class="mitte"><div class="formular">
      <h1>Bauportal PDF-Editor verbinden</h1>
      <Show when={!info.error} fallback={<p class="feld-fehler" role="alert">{(info.error as Error)?.message}</p>}>
        <Show when={stand() !== 'fertig'} fallback={<><p>Verbunden – du kannst zum Bauportal PDF-Editor zurückwechseln. Die Verbindung gilt 30 Tage ab der letzten Nutzung; trennen kannst du sie unter „Mein Konto“.</p><button type="button" class="knopf haupt" onClick={() => location.replace('/')}>Zum Bauportal</button></>}>
          <p>Der Bauportal PDF-Editor <b>{info()?.name}</b> ({info()?.ip}) möchte mit deinen Rechten Projekte und Dateien sehen und Pläne kommentieren.</p>
          <p>Prüfzahl: <b style={{ "font-size": "1.6em", "letter-spacing": ".08em" }}>{info()?.pruefzahl.replace(/(\d{3})(\d{3})/, '$1 $2')}</b></p>
          <p class="still-text klein-text">Nur verbinden, wenn im Bauportal PDF-Editor dieselbe Prüfzahl steht und du ihn gerade selbst bedienst.</p>
          <Show when={fehler()}><p class="feld-fehler" role="alert">{fehler()}</p></Show>
          <div class="reihe"><button type="button" class="knopf" onClick={() => location.replace("/")}>Abbrechen</button>
            <button type="button" class="knopf haupt" disabled={!info() || stand() === 'laeuft'} onClick={() => void verbinden()}>Verbinden</button></div>
        </Show>
      </Show>
    </div></div>
  );
}
