// Adressen → „Vom Bildschirm …“ (Wunsch 04.12.2026): einen beliebigen Bildschirminhalt (anderes Fenster, Browser-Tab, ganzer Bildschirm)
// einmal aufnehmen, darin wie beim Bildschirmfoto einen Rahmen um die Anschrift ziehen – die Texterkennung des Dateidienstes liest den
// Ausschnitt (gespeichert wird nichts), kern/kontaktlesen macht daraus einen Vorschlag. In der Vorschau lässt sich alles ändern; angelegt
// wird erst mit „Anlegen“, als ein Befehl wie jede Änderung. Das Bild verlässt das Bauportal nicht (keine KI).
// Unter Windows (Wunsch 04.12.2026, ohne Fensterauswahl): der Knopf öffnet den Rahmen des Ausschneide-Werkzeugs (ms-screenclip:) über dem ganzen
// Bildschirm; der Ausschnitt kommt aus der Zwischenablage, sobald das Bauportal wieder vorn ist – sonst mit Strg+V. Ein Bild, das in Adressen
// eingefügt wird, geht immer direkt in die Vorschau.
import { For, Show, createSignal, onCleanup, type JSX } from 'solid-js';
import { kontaktAusText, type KontaktVorschlag } from '../kern/kontaktlesen';
import { Dialog } from './baukasten/dialog';
import { springeZu } from './sprung';
import { ausfuehren } from './unterbau/abgleich';
import { neueKennung, ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

type Rahmen = { x: number; y: number; b: number; h: number };
const [bild, setBild] = createSignal<HTMLCanvasElement | null>(null);
const [vorschlag, setVorschlag] = createSignal<KontaktVorschlag | null>(null);
const [liest, setLiest] = createSignal(false);
/** Einfügen eines Bilds startet die Erkennung – nur in Adressen und mit Recht zum Anlegen (setzt das Portal). */
export const [einfuegenAn, setEinfuegenAn] = createSignal(false);
const WINDOWS = /Windows/i.test(navigator.userAgent);

/** Den Ausschnitt lesen (Rahmen in Bildpunkten des Bilds, ohne Rahmen das ganze Bild) und die Vorschau zeigen. */
async function lesen(c: HTMLCanvasElement, rahmen: Rahmen | null): Promise<void> {
  const r = rahmen && rahmen.b > 20 && rahmen.h > 10 ? rahmen : { x: 0, y: 0, b: c.width, h: c.height };
  // vergrößert und ohne Farbe liest die Texterkennung kleine Bildschirmschrift sicherer
  const k = Math.max(1, Math.min(3, 1800 / r.b)), aus = document.createElement('canvas'); aus.width = Math.round(r.b * k); aus.height = Math.round(r.h * k);
  const g = aus.getContext('2d')!; g.filter = 'grayscale(1) contrast(1.3)'; g.drawImage(c, r.x, r.y, r.b, r.h, 0, 0, aus.width, aus.height);
  setLiest(true);
  try {
    const inhalt = aus.toDataURL('image/png').split(',')[1]!;
    const t = await ruf<{ seiten: string[] }>('/api/dokument/lesen', { name: 'Bildschirmausschnitt.png', inhalt });
    const v = kontaktAusText(t.seiten.join('\n'));
    if (!v.name && !v.email && !v.plz && !v.telefon) { hinweis('Im Ausschnitt habe ich keine Anschrift erkannt – Rahmen enger um die Anschrift ziehen.', { art: 'fehler' }); return; }
    setVorschlag(v);
  } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); } finally { setLiest(false); }
}

/** Ein ausgeschnittenes Bild (Zwischenablage, Einfügen): es ist schon der Ausschnitt – gleich lesen, das Bild bleibt für „Anderer Ausschnitt“. */
export async function kontaktAusBild(b: Blob): Promise<void> {
  const i = await createImageBitmap(b), c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
  c.getContext('2d')!.drawImage(i, 0, 0); i.close(); setBild(c); await lesen(c, null);
}

// Kennzeichen eines Bilds in der Zwischenablage – damit ein abgebrochener Ausschnitt nicht das alte Bild noch einmal liest
const kennzeichen = async (b: Blob) => `${b.size}:${new Uint8Array(await b.slice(-64).arrayBuffer()).join(',')}`;
async function bildInAblage(): Promise<Blob | null> {
  try { for (const x of await navigator.clipboard.read()) { const t = x.types.find((y) => y.startsWith('image/')); if (t) return await x.getType(t); } } catch { /* nicht erlaubt oder leer */ }
  return null;
}

/** Unter Windows: Rahmen des Ausschneide-Werkzeugs über dem ganzen Bildschirm; sonst den Bildschirm einmal aufnehmen (der Browser fragt,
 *  welches Fenster) – danach den Rahmen ziehen. */
export async function kontaktVomBildschirm(): Promise<void> {
  if (WINDOWS) {
    const vorher = await bildInAblage().then((b) => (b ? kennzeichen(b) : '')).catch(() => '');
    const a = document.createElement('a'); a.href = 'ms-screenclip:'; a.click();
    hinweis('Rahmen um die Anschrift ziehen – danach erscheint hier die Vorschau (sonst Strg+V).');
    const bis = Date.now() + 120_000;
    const holen = async () => {
      if (Date.now() > bis) { removeEventListener('focus', holen); return; }
      const b = await bildInAblage();
      if (!b || (await kennzeichen(b)) === vorher) return;
      removeEventListener('focus', holen); await kontaktAusBild(b);
    };
    addEventListener('focus', holen);
    return;
  }
  if (!navigator.mediaDevices?.getDisplayMedia) { hinweis('Dieser Browser kann den Bildschirm nicht aufnehmen.', { art: 'fehler' }); return; }
  let strom: MediaStream;
  try { strom = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }); } catch { return; }   // abgebrochen: nichts
  try {
    const v = document.createElement('video'); v.muted = true; v.srcObject = strom; await v.play();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));   // ein fertiges Bild abwarten
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0); setBild(c);
  } finally { for (const t of strom.getTracks()) t.stop(); }
}

const FELDER: [keyof KontaktVorschlag, string][] = [['name', 'Firma / Name'], ['anrede', 'Anrede'], ['ansprechpartner', 'Ansprechpartner:in'], ['funktion', 'Funktion'],
  ['strasse', 'Straße, Nr.'], ['plz', 'PLZ'], ['ort', 'Ort'], ['telefon', 'Telefon'], ['mobil', 'Mobil'], ['email', 'E-Mail'], ['web', 'Internet']];

/** Das Fenster dazu – einmal im Portal eingehängt (App.tsx). */
export function KontaktVomBildschirm(): JSX.Element {
  const [rahmen, setRahmen] = createSignal<Rahmen | null>(null);
  const zu = () => { setBild(null); setRahmen(null); setVorschlag(null); };
  // Rahmen ziehen wie beim Bildschirmfoto – in Bildpunkten des aufgenommenen Bilds
  const ziehen = (e: PointerEvent, el: HTMLElement) => {
    if (e.button !== 0) return; e.preventDefault();
    const c = bild()!, r = el.getBoundingClientRect(), f = c.width / r.width;
    const p = (x: PointerEvent) => ({ x: Math.max(0, Math.min(c.width, (x.clientX - r.left) * f)), y: Math.max(0, Math.min(c.height, (x.clientY - r.top) * f)) });
    const a = p(e);
    const bewegt = (x: PointerEvent) => { const b = p(x); setRahmen({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), b: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }); };
    const fertig = () => { removeEventListener('pointermove', bewegt); removeEventListener('pointerup', fertig); };
    addEventListener('pointermove', bewegt); addEventListener('pointerup', fertig);
  };
  const anlegen = () => {
    const v = vorschlag()!, id = neueKennung();
    const werte = Object.fromEntries(Object.entries(v).filter(([, w]) => String(w).trim()).map(([k, w]) => [k, String(w).trim()]));
    ausfuehren({ objekt: 'kontakt', art: 'anlegen', objektId: id, werte: werte as never }, 'Kontakt vom Bildschirm');
    zu(); springeZu('kontakt', id, { modul: 'adressen' });
    hinweis(`„${v.name}“ angelegt – rückgängig mit Strg+Z.`);
  };
  // ein Bild in Adressen einfügen (Strg+V) – außer in einem Eingabefeld
  const einfuegen = (e: ClipboardEvent) => {
    if (!einfuegenAn() || bild() || (e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]')) return;
    const f = [...(e.clipboardData?.items ?? [])].find((x) => x.type.startsWith('image/'))?.getAsFile();
    if (f) { e.preventDefault(); void kontaktAusBild(f); }
  };
  addEventListener('paste', einfuegen); onCleanup(() => removeEventListener('paste', einfuegen));
  const setze = (k: keyof KontaktVorschlag, w: string) => setVorschlag({ ...vorschlag()!, [k]: w } as KontaktVorschlag);
  return (
    <Show when={bild()}>{(c) => (
      <Show when={vorschlag()} fallback={
        <Dialog titel="Kontakt vom Bildschirm" unter="Rahmen um die Anschrift ziehen" gross onAbbrechen={zu} knoepfe={<>
          <button type="button" class="knopf" data-abbrechen onClick={zu}>Abbrechen</button>
          <button type="button" class="knopf haupt" disabled={liest()} onClick={() => void lesen(c(), rahmen())}>{liest() ? 'Wird gelesen …' : rahmen() ? 'Ausschnitt lesen' : 'Alles lesen'}</button></>}>
          <div class="bk-bild" onPointerDown={(e) => ziehen(e, e.currentTarget)}>
            <img src={c().toDataURL('image/png')} alt="Aufgenommener Bildschirm" draggable={false} />
            <Show when={rahmen()}>{(r) => <div class="bk-rahmen" style={{ left: `${(r().x / c().width) * 100}%`, top: `${(r().y / c().height) * 100}%`, width: `${(r().b / c().width) * 100}%`, height: `${(r().h / c().height) * 100}%` }} />}</Show>
          </div>
        </Dialog>}>
        {(v) => (
          <Dialog titel="Neuer Kontakt – Vorschau" unter="Erkannt aus dem Bildschirm – bitte prüfen" geaendert={() => true} onAbbrechen={zu} knoepfe={<>
            <button type="button" class="knopf" data-abbrechen onClick={zu}>Abbrechen</button>
            <button type="button" class="knopf" onClick={() => setVorschlag(null)}>Anderer Ausschnitt</button>
            <button type="button" class="knopf haupt" disabled={!v().name.trim()} onClick={anlegen}>Anlegen</button></>}>
            <div class="bk-felder">
              <label class="feld"><span>Art</span><span class="bk-art">
                <For each={[['firma', 'Firma'], ['bauherr', 'Bauherr:in / privat']] as const}>{([w, t]) =>
                  <button type="button" class="knopf klein" classList={{ an: v().art === w }} aria-pressed={v().art === w} onClick={() => setze('art', w)}>{t}</button>}</For></span></label>
              <For each={FELDER}>{([k, t]) => <label class="feld"><span>{t}</span><input value={String(v()[k])} onInput={(e) => setze(k, e.currentTarget.value)} /></label>}</For>
            </div>
          </Dialog>)}
      </Show>)}
    </Show>
  );
}
