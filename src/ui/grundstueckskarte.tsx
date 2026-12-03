// Grundstückskarte (Anforderung 43, vorgezogen 03.12.2026): aus den Projektdaten (Gruppe Grundstück) ein frei bewegliches Fenster mit den
// öffentlichen Geodaten um die Baustelle – Ebenen einzeln schaltbar (zuerst Kataster, dazu Luftbild und Bodenrichtwerte) – und daneben
// (breit) bzw. darunter (schmal) die Werte: Flurstück, Fläche, Geländehöhe, Bodenrichtwert. Klick auf einen Wert schaltet seine Ebene ein.
// „Im eigenen Fenster“ öffnet dieselbe Karte als Browserfenster (?grundstueck=<Projekt>). Die Bilder holt der Server (kern/grundstueckskarte).
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from 'solid-js';
import { EBENEN, STUFEN, STUFE_AB_WERK, ausschnitt, type Richtwert } from '../kern/grundstueckskarte';
import type { Flurstueck } from '../kern/kataster';
import { Dialog } from './baukasten/dialog';
import { ruf } from './unterbau/api';
import { sicht } from './unterbau/abgleich';
import { holen, merken } from './unterbau/speicher';

interface Werte { punkt: { e: number; n: number }; flurstuecke: Flurstueck[]; werte: Record<string, string | number>; richtwerte: Richtwert[]; hinweise: string[] }
const [offen, setOffen] = createSignal<{ projekt: string; vollbild?: boolean } | null>(null);
/** Aus den Projektdaten: die Karte zur Baustelle des Projekts öffnen. */
export const grundstueckOeffnen = (projekt: string) => setOffen({ projekt });

const zahl = (v: number, st = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });

/** Die Karte: Bilder der eingeschalteten Ebenen übereinander, verschieben mit der Maus, Maßstab mit Rad oder ＋/−. */
function Karte(p: { mitte: { e: number; n: number }; baustelle: { e: number; n: number }; stufe: number; an: Set<string>; onMitte: (m: { e: number; n: number }) => void; onStufe: (s: number) => void }) {
  let feld!: HTMLDivElement;
  const [groesse, setGroesse] = createSignal({ b: 0, h: 0 });
  const [zug, setZug] = createSignal({ x: 0, y: 0 });
  onMount(() => {
    const ro = new ResizeObserver(() => setGroesse({ b: Math.min(2048, Math.round(feld.clientWidth)), h: Math.min(2048, Math.round(feld.clientHeight)) }));
    ro.observe(feld); onCleanup(() => ro.disconnect());
  });
  const mpp = () => STUFEN[p.stufe]!;
  const bbox = createMemo(() => (groesse().b ? ausschnitt(p.mitte.e, p.mitte.n, mpp(), groesse().b, groesse().h).join(',') : ''));
  const ziehen = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault(); feld.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY;
    const bewegt = (x: PointerEvent) => setZug({ x: x.clientX - x0, y: x.clientY - y0 });
    const fertig = () => {
      feld.removeEventListener('pointermove', bewegt); feld.removeEventListener('pointerup', fertig);
      const z = zug(); setZug({ x: 0, y: 0 });
      if (z.x || z.y) p.onMitte({ e: p.mitte.e - z.x * mpp(), n: p.mitte.n + z.y * mpp() });
    };
    feld.addEventListener('pointermove', bewegt); feld.addEventListener('pointerup', fertig);
  };
  const rad = (e: WheelEvent) => { e.preventDefault(); p.onStufe(Math.max(0, Math.min(STUFEN.length - 1, p.stufe + (e.deltaY > 0 ? 1 : -1)))); };
  // Baustelle als Punkt: Lage im Bild aus dem Abstand zur Mitte
  const marke = () => ({ left: `calc(50% + ${(p.baustelle.e - p.mitte.e) / mpp() + zug().x}px)`, top: `calc(50% - ${(p.baustelle.n - p.mitte.n) / mpp() - zug().y}px)` });
  return (
    <div class="gk-karte" ref={feld} onPointerDown={ziehen} onWheel={rad} role="img" aria-label="Karte der Baustelle">
      <Show when={bbox()}>
        <For each={EBENEN.filter((x) => p.an.has(x.id))}>{(x) =>
          <Bild src={`/api/grundstueck/bild?${new URLSearchParams({ ebene: x.id, bbox: bbox(), b: String(groesse().b), h: String(groesse().h) })}`} titel={x.titel} zug={zug()} />}</For>
      </Show>
      <span class="gk-marke" style={marke()} title="Baustelle" />
      <div class="gk-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" class="knopf klein" aria-label="Näher" disabled={p.stufe === 0} onClick={() => p.onStufe(p.stufe - 1)}>＋</button>
        <button type="button" class="knopf klein" aria-label="Weiter weg" disabled={p.stufe === STUFEN.length - 1} onClick={() => p.onStufe(p.stufe + 1)}>−</button>
        <button type="button" class="knopf klein" title="Baustelle in die Mitte" aria-label="Zur Baustelle" onClick={() => p.onMitte(p.baustelle)}>◎</button>
      </div>
      <span class="gk-massstab">{zahl(mpp() * 100)} m</span>
    </div>
  );
}
/** Ein Bild einer Ebene: das alte bleibt stehen, bis das neue geladen ist (nichts springt, nichts blinkt). */
function Bild(p: { src: string; titel: string; zug: { x: number; y: number } }) {
  const [gezeigt, setGezeigt] = createSignal(p.src);
  createEffect(() => { const s = p.src, i = new Image(); i.onload = () => setGezeigt(s); i.src = s; });
  return <img class="gk-bild" src={gezeigt()} alt={p.titel} draggable={false} style={{ translate: `${p.zug.x}px ${p.zug.y}px` }} />;
}

function Inhalt(p: { projekt: string }) {
  const [werte, setWerte] = createSignal<Werte | null>(null);
  const [fehler, setFehler] = createSignal('');
  const [mitte, setMitte] = createSignal<{ e: number; n: number } | null>(null);
  const [stufe, setStufe] = createSignal(holen<number>('grundstueck.stufe', STUFE_AB_WERK));
  const [an, setAn] = createSignal(new Set(holen<string[]>('grundstueck.ebenen', EBENEN.filter((x) => x.vorgabe).map((x) => x.id))));
  // erst die Mitte (schnell), dann die Werte (Kataster, Höhe, Bodenrichtwert)
  onMount(async () => {
    try { const m = await ruf<{ e: number; n: number }>('/api/grundstueck/ort', { projekt: p.projekt }); setMitte(m);
      setWerte(await ruf<Werte>('/api/grundstueck/werte', { projekt: p.projekt })); }
    catch (e) { setFehler((e as Error).message); }
  });
  const schalten = (id: string, ein?: boolean) => { const s = new Set(an()); if (ein ?? !s.has(id)) s.add(id); else s.delete(id); setAn(s); merken('grundstueck.ebenen', [...s]); };
  const stufeSetzen = (s: number) => { setStufe(s); merken('grundstueck.stufe', s); };
  const fs = () => werte()?.flurstuecke ?? [];   // schon die der Baustelle (unter dem Punkt, gleiche Anschrift)
  // die Baustelle bleibt, wo sie ist; die Mitte wandert beim Verschieben
  const [baustelle, setBaustelle] = createSignal<{ e: number; n: number } | null>(null);
  createEffect(() => { if (mitte() && !baustelle()) setBaustelle(mitte()); });
  return (
    <div class="gk">
      <div class="gk-links">
        <div class="gk-ebenen" role="group" aria-label="Ebenen">
          <For each={[...EBENEN].reverse()}>{(x) => <label class="druck-haken"><input type="checkbox" checked={an().has(x.id)} onChange={() => schalten(x.id)} /> {x.titel}</label>}</For>
        </div>
        <Show when={mitte() && baustelle()} fallback={<div class="gk-karte gk-leer"><p class="still-text">{fehler() || 'Die Baustelle wird gesucht …'}</p></div>}>
          <Karte mitte={mitte()!} baustelle={baustelle()!} stufe={stufe()} an={an()} onMitte={setMitte} onStufe={stufeSetzen} />
        </Show>
        <p class="still-text klein-text">{EBENEN.filter((x) => an().has(x.id)).map((x) => x.quelle).join(' · ') || 'Keine Ebene eingeschaltet'} – Datenlizenz Deutschland – Zero 2.0. Keine amtliche Auskunft.</p>
      </div>
      <div class="gk-werte">
        <h3>Werte</h3>
        <Show when={werte()} fallback={<p class="still-text">{fehler() ? '' : 'Werte werden abgefragt …'}</p>}>{(w) => <>
          <table class="kos-summen klein" aria-label="Werte zum Grundstück"><tbody>
            <For each={fs()}>{(f) => <tr class="gk-wert" onClick={() => schalten('kataster', true)} title="Ebene Kataster einschalten">
              <td>Flurstück<div class="still-text klein-text">{f.gemarkung}, Flur {f.flur}</div></td><td class="z">{f.flurstueck}</td></tr>}</For>
            <Show when={fs().some((f) => f.flaeche != null)}><tr class="gk-wert" onClick={() => schalten('kataster', true)}><td>Fläche</td><td class="z">{zahl(fs().reduce((s, f) => s + (f.flaeche ?? 0), 0))} m²</td></tr></Show>
            <Show when={w().werte.hoehe_nhn != null}><tr><td>Geländehöhe</td><td class="z">{zahl(Number(w().werte.hoehe_nhn), 2)} m ü. NHN</td></tr></Show>
            <For each={w().richtwerte}>{(r) => <tr class="gk-wert" onClick={() => schalten('bodenrichtwert', true)} title="Ebene Bodenrichtwerte einschalten">
              <td>Bodenrichtwert<div class="still-text klein-text">{[r.nutzung, r.zone, r.stichtag && `Stichtag ${r.stichtag.split('-').reverse().join('.')}`].filter(Boolean).join(' · ')}</div></td>
              <td class="z">{r.wert != null ? `${zahl(r.wert)} ${r.einheit}` : '–'}</td></tr>}</For>
          </tbody></table>
          <Show when={!w().richtwerte.length}><p class="still-text klein-text">Kein Bodenrichtwert am Punkt.</p></Show>
          <For each={w().hinweise}>{(h) => <p class="still-text klein-text">{h}</p>}</For>
        </>}</Show>
      </div>
    </div>
  );
}

/** Einmal in der App eingehängt (wie die anderen Fenster); im eigenen Browserfenster füllt es das Fenster. */
export function Grundstueckskarte() {
  return <Show when={offen()} keyed>{(o) => {
    const pr = () => sicht.projekt?.[o.projekt]?.werte;
    const titel = () => `Grundstückskarte – ${[pr()?.nummer, pr()?.name].filter(Boolean).join(' ')}`;
    const eigenesFenster = () => { window.open(`${location.pathname}?grundstueck=${o.projekt}`, `bp-grundstueck-${o.projekt}`, 'popup,width=1200,height=800'); setOffen(null); };
    if (o.vollbild) document.title = titel();
    return <Dialog titel={titel()} gross vollbild={o.vollbild} onAbbrechen={o.vollbild ? undefined : () => setOffen(null)}
      knoepfe={<Show when={!o.vollbild} fallback={<button type="button" class="knopf" onClick={() => window.close()}>Schließen</button>}>
        <button type="button" class="knopf" onClick={eigenesFenster}>Im eigenen Fenster</button><button type="button" class="knopf haupt" onClick={() => setOffen(null)}>Schließen</button></Show>}>
      <div class="gk-rahmen"><Inhalt projekt={o.projekt} /></div>
    </Dialog>;
  }}</Show>;
}
/** Im eigenen Browserfenster (?grundstueck=<Projekt>). */
export function GrundstueckAllein(p: { projekt: string }) {
  setOffen({ projekt: p.projekt, vollbild: true });
  return <></>;
}
