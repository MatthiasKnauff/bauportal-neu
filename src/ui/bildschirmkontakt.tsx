// Adressen → „Vom Bildschirm …“ (Wunsch 04.12.2026): einen beliebigen Bildschirminhalt (anderes Fenster, Browser-Tab, ganzer Bildschirm)
// einmal aufnehmen, darin wie beim Bildschirmfoto einen Rahmen um die Anschrift ziehen – die Texterkennung des Dateidienstes liest den
// Ausschnitt (gespeichert wird nichts), kern/kontaktlesen macht daraus einen Vorschlag. In der Vorschau lässt sich alles ändern; angelegt
// wird erst mit „Anlegen“, als ein Befehl wie jede Änderung. Das Bild verlässt das Bauportal nicht (keine KI).
// Unter Windows (Wunsch 04.12.2026, ohne Fensterauswahl): der Knopf öffnet den Rahmen des Ausschneide-Werkzeugs (ms-screenclip:) über dem ganzen
// Bildschirm; der Ausschnitt kommt aus der Zwischenablage, sobald das Bauportal wieder vorn ist – sonst mit Strg+V. Ein Bild, das in Adressen
// eingefügt wird, geht immer direkt in die Vorschau.
import { Show, createSignal, onCleanup, type JSX } from 'solid-js';
import { kontaktAusText, type KontaktVorschlag } from '../kern/kontaktlesen';
import { Dialog } from './baukasten/dialog';
import { NeuFenster } from './baukasten/detailkarte';
import type { Werte } from '../kern/modell';
import { springeZu } from './sprung';
import { modell, ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { bildschirmAufnehmen } from './unterbau/bildschirm';
import { ziehenAmFenster } from './unterbau/ziehen';
import { kiAnbindungen } from './baukasten/ki';
import { offenerEintrag } from './adresse';
import { kontaktErgaenzen } from './kontaktergaenzen';

type Rahmen = { x: number; y: number; b: number; h: number };
const [bild, setBild] = createSignal<HTMLCanvasElement | null>(null);
const [vorschlag, setVorschlag] = createSignal<KontaktVorschlag | null>(null);
const [liest, setLiest] = createSignal(false);
/** der gelesene Text – für „Mit der KI im Büro lesen“ */
const [roh, setRoh] = createSignal('');
/** Einfügen eines Bilds startet die Erkennung – nur in Adressen und mit Recht zum Anlegen (setzt das Portal). */
export const [einfuegenAn, setEinfuegenAn] = createSignal(false);
const WINDOWS = /Windows/i.test(navigator.userAgent);
/** der gewählte Kontakt, wenn in seiner Karte eingefügt wurde – dann ergänzt der Text ihn statt einen neuen anzulegen */
let ergaenzenFuer: string | null = null;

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
    if (!ausText(t.seiten.join('\n'))) hinweis('Im Ausschnitt habe ich keine Anschrift erkannt – Rahmen enger um die Anschrift ziehen.', { art: 'fehler' });
  } catch (e) { fehlerMelden(e); } finally { setLiest(false); }
}

/** Aus Text (gelesen oder kopiert) den Vorschlag machen – false, wenn darin keine Anschrift steckt. */
function ausText(text: string): boolean {
  if (ergaenzenFuer) { const id = ergaenzenFuer; ergaenzenFuer = null; setBild(null); return kontaktErgaenzen(id, text); }   // in der Karte eines Kontakts eingefügt
  const v = kontaktAusText(text);
  if (!v.name && !v.email && !v.plz && !v.telefon) return false;
  setRoh(text); setVorschlag(v); return true;
}
/** Adressen → „Aus kopiertem Text“ (Wunsch 07.12.2026): Mail-Signatur, Impressum … mit Strg+C kopiert – ohne Bild, ohne Texterkennung. */
export async function kontaktAusKopiertemText(): Promise<void> {
  ergaenzenFuer = null;   // der Knopf legt immer neu an
  let t = '';
  try { t = await navigator.clipboard.readText(); } catch { hinweis('Der Browser gibt die Zwischenablage nicht heraus – in Adressen einfach Strg+V drücken.', { art: 'fehler' }); return; }
  if (!ausText(t)) hinweis('Im kopierten Text habe ich keine Anschrift erkannt.', { art: 'fehler' });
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
  ergaenzenFuer = null;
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
  const c = await bildschirmAufnehmen();   // abgebrochen: nichts
  if (c) setBild(c);
}

/** Das Fenster dazu – einmal im Portal eingehängt (App.tsx). */
export function KontaktVomBildschirm(): JSX.Element {
  const [rahmen, setRahmen] = createSignal<Rahmen | null>(null);
  const zu = () => { setBild(null); setRahmen(null); setVorschlag(null); setRoh(''); };
  // KI im Büro (Ollama): liest den Text noch einmal – nur als Vorschlag, die Vorschau baut sich damit neu auf
  const buero = () => kiAnbindungen().find((z) => z.werte.art === 'ollama');
  const [kiLaeuft, setKiLaeuft] = createSignal(false);
  const mitKi = async () => {
    const a = buero(); if (!a || !roh().trim()) return;
    setKiLaeuft(true);
    try {
      const r = await ruf<{ vorschlag: string }>('/api/ki/text', { anbindung: a.id, aufgabe: 'kontakt_lesen', text: roh().slice(0, 4000) });
      const j = JSON.parse(r.vorschlag.replace(/^```(json)?|```$/g, '')) as Partial<Record<keyof KontaktVorschlag, unknown>>;
      const v = Object.fromEntries(Object.keys(vorschlag()!).map((k) => [k, String(j[k as keyof KontaktVorschlag] ?? '').trim()])) as unknown as KontaktVorschlag;
      if (v.art !== 'firma' && v.art !== 'bauherr') v.art = 'firma';
      setVorschlag(v); hinweis('Die KI im Büro hat die Anschrift gelesen – bitte prüfen.');
    } catch (e) { hinweis(e instanceof SyntaxError ? 'Die Antwort der KI ließ sich nicht lesen.' : (e as Error).message, { art: 'fehler' }); }
    finally { setKiLaeuft(false); }
  };
  // Rahmen ziehen wie beim Bildschirmfoto – in Bildpunkten des aufgenommenen Bilds
  const ziehen = (e: PointerEvent, el: HTMLElement) => {
    if (e.button !== 0) return; e.preventDefault();
    const c = bild()!, r = el.getBoundingClientRect(), f = c.width / r.width;
    const p = (x: PointerEvent) => ({ x: Math.max(0, Math.min(c.width, (x.clientX - r.left) * f)), y: Math.max(0, Math.min(c.height, (x.clientY - r.top) * f)) });
    const a = p(e);
    const bewegt = (x: PointerEvent) => { const b = p(x); setRahmen({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), b: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }); };
    // beim Loslassen gleich lesen (Wunsch 07.12.2026) – kein zweiter Klick
    ziehenAmFenster(bewegt, () => { const r = rahmen(); if (r && r.b > 20 && r.h > 10) void lesen(c, r); });
  };
  // ein Bild in Adressen einfügen (Strg+V) – außer in einem Eingabefeld; ist ein Kontakt gewählt, ergänzt es ihn (Entscheidung 18.12.2026)
  const einfuegen = (e: ClipboardEvent) => {
    if (!einfuegenAn() || bild() || (e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]')) return;
    const o = offenerEintrag(); ergaenzenFuer = o?.objekt === 'kontakt' ? o.id : null;
    const f = [...(e.clipboardData?.items ?? [])].find((x) => x.type.startsWith('image/'))?.getAsFile();
    if (f) { e.preventDefault(); void kontaktAusBild(f); return; }
    // kopierter Text (Signatur, Impressum): gleich in die Vorschau, wenn eine Anschrift darin steckt
    const t = e.clipboardData?.getData('text/plain') ?? '';
    if (t.trim() && ausText(t)) e.preventDefault();
  };
  addEventListener('paste', einfuegen); onCleanup(() => removeEventListener('paste', einfuegen));
  return (
    <Show when={vorschlag()} keyed fallback={<Show when={bild()}>{(c) => (
        <Dialog titel="Kontakt vom Bildschirm" unter="Rahmen um die Anschrift ziehen – gelesen wird beim Loslassen" gross onAbbrechen={zu} knoepfe={<>
          <button type="button" class="knopf" data-abbrechen onClick={zu}>Abbrechen</button>
          <button type="button" class="knopf haupt" disabled={liest()} onClick={() => void lesen(c(), rahmen())}>{liest() ? 'Wird gelesen …' : rahmen() ? 'Ausschnitt lesen' : 'Alles lesen'}</button></>}>
          <div class="bk-bild" onPointerDown={(e) => ziehen(e, e.currentTarget)}>
            <img src={c().toDataURL('image/png')} alt="Aufgenommener Bildschirm" draggable={false} />
            <Show when={rahmen()}>{(r) => <div class="bk-rahmen" style={{ left: `${(r().x / c().width) * 100}%`, top: `${(r().y / c().height) * 100}%`, width: `${(r().b / c().width) * 100}%`, height: `${(r().h / c().height) * 100}%` }} />}</Show>
          </div>
        </Dialog>)}</Show>}>
      {(v) => (
        // die Vorschau ist das übliche Anlegen-Fenster, vorbelegt mit dem Erkannten – mit dem Hinweis auf ähnliche vorhandene Kontakte
        <NeuFenster modell={modell('kontakt')} start={Object.fromEntries(Object.entries(v).map(([k, w]) => [k, String(w).trim()]).filter(([, w]) => w)) as Werte}
          unter={bild() ? 'Erkannt aus dem Bildschirm – bitte prüfen' : 'Erkannt aus dem kopierten Text – bitte prüfen'}
          knopf={<>
            <Show when={buero()}><button type="button" class="knopf" disabled={kiLaeuft()} title="Die KI im Büro liest den Text noch einmal – nichts verlässt das Büro" onClick={() => void mitKi()}>{kiLaeuft() ? 'KI liest …' : 'Mit der KI im Büro lesen'}</button></Show>
            <Show when={bild()}><button type="button" class="knopf" onClick={() => { setVorschlag(null); setRahmen(null); }}>Anderer Ausschnitt</button></Show></>}
          onZu={(id, neu) => { const name = v.name; zu(); if (!id) return; springeZu('kontakt', id, { modul: 'adressen' }); if (neu !== false) hinweis(`„${name}“ angelegt – rückgängig mit Strg+Z.`); }} />)}
    </Show>
  );
}
