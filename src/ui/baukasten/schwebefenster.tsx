// Baustein „Schwebefenster“: ein frei bewegliches Fenster über der Seite – am Kopf ziehen, an der Ecke unten rechts
// die Größe ändern, × oder Esc schließt. Wie im bisherigen Bauportal öffnet der Doppelklick auf eine Zeile den Eintrag
// darin; die Liste bleibt dabei bedienbar. Lage und Größe merkt sich das Fenster je Art (schluessel), Benutzer und Gerät;
// mit „unter“ öffnet es sich stattdessen immer unter dem Element, zu dem es gehört (wie eine Auswahlliste).
import { Show, createSignal, onCleanup, onMount, type JSX } from 'solid-js';
import { Portal } from 'solid-js/web';
import { holen, merken } from '../unterbau/speicher';
import { Kreuz } from './kreuz';
import { amRandDerSeite, ausserhalbDerSeite, herausziehbar, hinausMoeglich, herausziehen, hereinholen } from '../unterbau/ausserhalb';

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
}) {
  let feld!: HTMLDivElement;
  // aus dem Browser gezogen (Wunsch 11.12.2026): das Fenster steht dann im Bild-im-Bild-Fenster (unterbau/ausserhalb)
  const [draussen, setDraussen] = createSignal(false);
  const hinaus = () => {
    const alt = feld.getAttribute('style') ?? '';
    void herausziehen(feld, { b: feld.offsetWidth, h: feld.offsetHeight }, () => { setDraussen(false); feld.setAttribute('style', alt); }).then((ok) => {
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
    // beim Ziehen folgt das Fenster der Maus auch über den Rand (Fehler 11.12.2026: es blieb am Rand stehen wie an einer Wand – niemand
    // zog die Maus weiter hinaus); erst beim Loslassen in der Seite rückt es wieder ganz ins Bild
    const bewegen = (m: PointerEvent) => {
      // am Rand der Seite angekommen: jetzt hinaus (das Ziehen endet, das Fenster steht in der Seite wieder, wo es war)
      if (!p.passend && herausziehbar() && amRandDerSeite(m.clientX, m.clientY)) { ende(); kopf.releasePointerCapture(e.pointerId); setzen(r.left, r.top); hinaus(); return; }
      feld.style.left = `${m.clientX - dx}px`; feld.style.top = `${m.clientY - dy}px`; };
    const ende = () => { kopf.removeEventListener('pointermove', bewegen); kopf.removeEventListener('pointerup', los); };
    const los = (m: PointerEvent) => { ende();
      // über den Rand des Browsers hinaus losgelassen: als eigenes Fenster außerhalb (das Fenster bleibt dabei, wo es war, gemerkt)
      if (!p.passend && ausserhalbDerSeite(m.clientX, m.clientY) && hinausMoeglich()) { setzen(r.left, r.top); hinaus(); return; }
      setzen(m.clientX - dx, m.clientY - dy); speichern(); };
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
      <Show when={!p.kopfAusInhalt}><div class="schwebefenster-kopf" onPointerDown={ziehen} title={draussen() ? 'Eigenes Fenster außerhalb des Browsers – schließen holt es zurück ins Bauportal' : 'Am Kopf ziehen, um das Fenster zu verschieben – über den Rand des Browsers hinaus: als eigenes Fenster. An der Ecke unten rechts die Größe ändern'}>
        <strong>{p.titel}</strong>{p.kopfZusatz}
        <Show when={p.blaettern}>{(b) => <>
          <button type="button" class="knopf blaetter-pfeil" aria-label="Voriger Eintrag" title="vorheriger Eintrag (↑ oder Bild↑)" disabled={!b().vor} onClick={() => b().schritt(-1)}>↑</button>
          <button type="button" class="knopf blaetter-pfeil" aria-label="Nächster Eintrag" title="nächster Eintrag (↓ oder Bild↓)" disabled={!b().nach} onClick={() => b().schritt(1)}>↓</button></>}</Show>
        <Show when={!p.ohneKreuz}><Kreuz titel="Fenster schließen" hinweis="Schließen (Esc)" onZu={p.onZu} /></Show>
      </div></Show>
      <div class="schwebefenster-inhalt">{p.children}</div>
      <Show when={p.fuss}><div class="schwebefenster-fuss">{p.fuss}</div></Show>
    </div></Portal>
  );
}
