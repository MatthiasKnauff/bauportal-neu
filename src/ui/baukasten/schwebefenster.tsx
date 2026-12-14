// Baustein „Schwebefenster“: ein frei bewegliches Fenster über der Seite – am Kopf ziehen, an der Ecke unten rechts
// die Größe ändern, × oder Esc schließt. Wie im bisherigen Bauportal öffnet der Doppelklick auf eine Zeile den Eintrag
// darin; die Liste bleibt dabei bedienbar. Lage und Größe merkt sich das Fenster je Art (schluessel), Benutzer und Gerät;
// mit „unter“ öffnet es sich stattdessen immer unter dem Element, zu dem es gehört (wie eine Auswahlliste).
import { Show, createSignal, onCleanup, onMount, type JSX } from 'solid-js';
import { Portal } from 'solid-js/web';
import { holen, merken } from '../unterbau/speicher';
import { Kreuz } from './kreuz';
import { herausziehen, hereinholen, type Loesart } from '../unterbau/ausserhalb';
import { FensterHinaus, HinausKnopf } from './hinausknopf';

/** hg: Höhe, an der Ecke gezogen (05.12.2026 – vorher „h“, gemerkt auch ohne Ziehen; das alte gilt nicht mehr) */
interface Lage { x: number; y: number; b?: number; hg?: number }

export function Schwebefenster(p: { titel: string; onZu: () => void; children: JSX.Element; schluessel?: string; breite?: number; hoehe?: number; kopfZusatz?: JSX.Element;
  unter?: HTMLElement;   // öffnet sich direkt unter diesem Element (z. B. unter dem Projektnamen) – die Größe bleibt gemerkt
  /** so groß wie der Inhalt (Breite aus „breite“, Höhe nach Inhalt) – nichts gemerkt, keine Ecke zum Ziehen (z. B. App-Ordner der Startseite) */
  passend?: boolean;
  ohneKreuz?: boolean;   // ohne × oben (geschlossen wird unten, z. B. „Schließen“)
  /** ohne eigenen Kopf: der Kopf der Karte darin (.karte-kopf, sonst ihre Reiterzeile) ist der Griff – sonst stünde der Titel doppelt (z. B. abgedockte Details) */
  kopfAusInhalt?: boolean;
  fuss?: JSX.Element;    // Knöpfe unten (wie bisher z. B. „Neu · Rückgängig … Schließen“ bei den Eigenschaften einer Position)
  /** blättern wie bisher: ↑ ↓ im Kopf; ↑ ↓ (nicht in Feldern), Bild↑/Bild↓ und Alt + ← → */
  blaettern?: { schritt: (s: -1 | 1) => void; vor: boolean; nach: boolean };
  /** gleich als freies Fenster außerhalb des Browsers öffnen (z. B. die rechte Seite über ⧉, 12.12.2026) */
  gleichHinaus?: Loesart;   // gleich gelöst öffnen, auf diese Art
  /** das freie Fenster wurde zurückgeholt („Zurück zum Tab“ des Browsers) – z. B. die rechte Seite wieder andocken statt als bewegliches Fenster */
  onHereinholen?: () => void;
}) {
  let feld!: HTMLDivElement;
  // losgelöst über „Loslösen“ im Kopf (11.12.2026): das Fenster steht dann als freies Fenster außerhalb des Browsers (unterbau/ausserhalb)
  const [draussen, setDraussen] = createSignal(false);
  const hinaus = (art: Loesart = 'oben') => {
    const alt = feld.getAttribute('style') ?? '';
    void herausziehen(feld, { b: feld.offsetWidth, h: feld.offsetHeight }, () => { setDraussen(false); feld.setAttribute('style', alt); p.onHereinholen?.(); }, art).then((ok) => {
      if (!ok) return;
      setDraussen(true); feld.removeAttribute('style');   // draußen füllt es das eigene Fenster (CSS .schwebefenster.draussen)
      feld.ownerDocument.addEventListener('keydown', taste, true);
    });
  };
  const merk = `bp.schwebefenster${p.schluessel ? '.' + p.schluessel : ''}`;
  const gemerkt = (): Lage => {
    return holen<Lage | null>(merk, null) ?? { x: Math.max(20, innerWidth - (p.breite ?? 460) - 40), y: 90 };
  };
  /** groesse: an der Ecke gezogen – dann auch Breite und Höhe; sonst nur, wo das Fenster steht */
  const speichern = (groesse = false) => {
    if (p.passend) return;
    const r = feld.getBoundingClientRect(), alt = gemerkt();
    merken(merk, { x: Math.round(r.left), y: Math.round(r.top), b: groesse ? Math.round(r.width) : alt.b, hg: groesse ? Math.round(r.height) : alt.hg });
  };
  const setzen = (x: number, y: number) => {
    feld.style.left = `${Math.max(0, Math.min(innerWidth - 120, x))}px`;
    const oben = Math.max(0, Math.min(innerHeight - 40, y));
    feld.style.top = `${oben}px`;
    feld.style.maxHeight = `${Math.max(160, innerHeight - oben - 10)}px`;   // unten bleibt das Fenster im Bild (sonst sind die Knöpfe am Ende nicht erreichbar)
  };
  const ziehen = (e: PointerEvent) => {
    if (draussen() || (e.target as HTMLElement).closest('button, input')) return;   // draußen verschiebt man das Fenster selbst
    const kopf = p.kopfAusInhalt ? (e.target as HTMLElement).closest('.karte-kopf, .karte-reiter') as HTMLElement | null : e.currentTarget as HTMLElement;
    if (!kopf) return;
    e.preventDefault();
    const r = feld.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    kopf.setPointerCapture(e.pointerId);
    const bewegen = (m: PointerEvent) => setzen(m.clientX - dx, m.clientY - dy);
    const los = (m: PointerEvent) => { kopf.removeEventListener('pointermove', bewegen); kopf.removeEventListener('pointerup', los); setzen(m.clientX - dx, m.clientY - dy); speichern(); };
    kopf.addEventListener('pointermove', bewegen); kopf.addEventListener('pointerup', los);
  };
  const taste = (e: KeyboardEvent) => {
    if (!feld.contains(feld.ownerDocument.activeElement) || e.defaultPrevented) return;
    if (e.key === 'Escape') { e.stopPropagation(); p.onZu(); return; }
    const b = p.blaettern; if (!b) return;
    const imFeld = !!(e.target as Element).closest?.('input, textarea, select, [contenteditable="true"], [role="listbox"]');
    const vor = e.key === 'PageUp' || (e.key === 'ArrowLeft' && e.altKey) || (e.key === 'ArrowUp' && !imFeld);
    const nach = e.key === 'PageDown' || (e.key === 'ArrowRight' && e.altKey) || (e.key === 'ArrowDown' && !imFeld);
    if ((vor && b.vor) || (nach && b.nach)) { e.preventDefault(); e.stopPropagation(); b.schritt(vor ? -1 : 1); }
  };
  onMount(() => {
    const l: Lage = p.passend ? { x: 0, y: 0 } : gemerkt();
    feld.style.width = `${Math.min(innerWidth - 20, l.b ?? p.breite ?? 460)}px`;
    if (!p.passend && (l.hg ?? p.hoehe)) feld.style.height = `${Math.min(innerHeight - 20, (l.hg ?? p.hoehe)!)}px`;
    if (p.unter) { const r = p.unter.getBoundingClientRect(); setzen(Math.min(r.left, innerWidth - feld.offsetWidth - 10), r.bottom + 4); }
    else setzen(Math.min(l.x, innerWidth - 140), l.y);
    document.addEventListener('keydown', taste, true);
    if (p.gleichHinaus) hinaus(p.gleichHinaus);
    // Größe an der Ecke geändert (CSS resize): merken
    if (p.passend) return;
    // Größe an der Ecke geändert: nur merken, solange jemand mit der Maus zieht – sonst merkte sich das Fenster die Höhe seines Inhalts,
    // und ein kürzerer Inhalt beim nächsten Mal hatte Leerraum unten (05.12.2026)
    let zieht = false;
    const los = () => { zieht = false; };
    feld.addEventListener('pointerdown', (e) => { const r = feld.getBoundingClientRect(); zieht = e.clientX > r.right - 20 && e.clientY > r.bottom - 20; });   // nur an der Ecke
    addEventListener('pointerup', los); onCleanup(() => removeEventListener('pointerup', los));
    const ro = new ResizeObserver(() => { if (feld.isConnected && zieht) speichern(true); });
    ro.observe(feld); onCleanup(() => ro.disconnect());
  });
  onCleanup(() => { document.removeEventListener('keydown', taste, true); feld.ownerDocument.removeEventListener('keydown', taste, true); hereinholen(feld); });
  // Im Portal: das Fenster liegt über der Seite und erbt nichts von der Stelle, an der es geöffnet wird (z. B. aus der Kopfleiste)
  return (
    <Portal><div class="schwebefenster" classList={{ 'kopf-aus-inhalt': !!p.kopfAusInhalt, passend: !!p.passend, draussen: draussen() }} ref={feld} role="dialog" aria-label={p.titel} onPointerDown={p.kopfAusInhalt ? ziehen : undefined}>
      <Show when={!p.kopfAusInhalt}><div class="schwebefenster-kopf" onPointerDown={ziehen} title={draussen() ? 'Freies Fenster außerhalb des Browsers – schließen holt es zurück ins Bauportal' : 'Am Kopf ziehen, um das Fenster zu verschieben. An der Ecke unten rechts die Größe ändern'}>
        <strong>{p.titel}</strong>{p.kopfZusatz}
        <Show when={p.blaettern}>{(b) => <>
          <button type="button" class="knopf blaetter-pfeil" aria-label="Voriger Eintrag" title="vorheriger Eintrag (↑ oder Bild↑)" disabled={!b().vor} onClick={() => b().schritt(-1)}>↑</button>
          <button type="button" class="knopf blaetter-pfeil" aria-label="Nächster Eintrag" title="nächster Eintrag (↓ oder Bild↓)" disabled={!b().nach} onClick={() => b().schritt(1)}>↓</button></>}</Show>
        <Show when={!draussen() && !p.passend}><HinausKnopf hinaus={hinaus} /></Show>
        <Show when={!p.ohneKreuz}><Kreuz titel="Fenster schließen" hinweis="Schließen (Esc)" onZu={p.onZu} /></Show>
      </div></Show>
      <div class="schwebefenster-inhalt"><FensterHinaus.Provider value={p.kopfAusInhalt && !p.passend && !draussen() ? hinaus : undefined}>{p.children}</FensterHinaus.Provider></div>
      <Show when={p.fuss}><div class="schwebefenster-fuss">{p.fuss}</div></Show>
    </div></Portal>
  );
}
