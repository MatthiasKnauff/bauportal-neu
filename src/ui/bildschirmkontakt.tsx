// Adressen → „Vom Bildschirm …“ (Wunsch 04.12.2026): einen beliebigen Bildschirminhalt (anderes Fenster, Browser-Tab, ganzer Bildschirm)
// einmal aufnehmen, darin wie beim Bildschirmfoto einen Rahmen um die Anschrift ziehen – die Texterkennung des Dateidienstes liest den
// Ausschnitt (gespeichert wird nichts), kern/kontaktlesen macht daraus einen Vorschlag. In der Vorschau lässt sich alles ändern; angelegt
// wird erst mit „Anlegen“, als ein Befehl wie jede Änderung. Das Bild verlässt das Bauportal nicht (keine KI).
import { For, Show, createSignal, type JSX } from 'solid-js';
import { kontaktAusText, type KontaktVorschlag } from '../kern/kontaktlesen';
import { Dialog } from './baukasten/dialog';
import { springeZu } from './sprung';
import { ausfuehren } from './unterbau/abgleich';
import { neueKennung, ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

type Rahmen = { x: number; y: number; b: number; h: number };
const [bild, setBild] = createSignal<HTMLCanvasElement | null>(null);
const [vorschlag, setVorschlag] = createSignal<KontaktVorschlag | null>(null);

/** Den Bildschirm einmal aufnehmen (der Browser fragt, welches Fenster) – danach den Rahmen ziehen. */
export async function kontaktVomBildschirm(): Promise<void> {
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
  const [liest, setLiest] = createSignal(false);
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
  const lesen = async () => {
    const c = bild()!, r = rahmen() && rahmen()!.b > 20 && rahmen()!.h > 10 ? rahmen()! : { x: 0, y: 0, b: c.width, h: c.height };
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
  };
  const anlegen = () => {
    const v = vorschlag()!, id = neueKennung();
    const werte = Object.fromEntries(Object.entries(v).filter(([, w]) => String(w).trim()).map(([k, w]) => [k, String(w).trim()]));
    ausfuehren({ objekt: 'kontakt', art: 'anlegen', objektId: id, werte: werte as never }, 'Kontakt vom Bildschirm');
    zu(); springeZu('kontakt', id, { modul: 'adressen' });
    hinweis(`„${v.name}“ angelegt – rückgängig mit Strg+Z.`);
  };
  const setze = (k: keyof KontaktVorschlag, w: string) => setVorschlag({ ...vorschlag()!, [k]: w } as KontaktVorschlag);
  return (
    <Show when={bild()}>{(c) => (
      <Show when={vorschlag()} fallback={
        <Dialog titel="Kontakt vom Bildschirm" unter="Rahmen um die Anschrift ziehen" gross onAbbrechen={zu} knoepfe={<>
          <button type="button" class="knopf" data-abbrechen onClick={zu}>Abbrechen</button>
          <button type="button" class="knopf haupt" disabled={liest()} onClick={() => void lesen()}>{liest() ? 'Wird gelesen …' : rahmen() ? 'Ausschnitt lesen' : 'Alles lesen'}</button></>}>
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
