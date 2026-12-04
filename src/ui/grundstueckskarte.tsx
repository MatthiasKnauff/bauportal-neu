// Grundstückskarte (Anforderung 43, vorgezogen 03.12.2026): aus den Projektdaten (Gruppe Grundstück) ein frei bewegliches Fenster mit den
// öffentlichen Geodaten um die Baustelle – Ebenen einzeln schaltbar (zuerst Kataster, dazu Luftbild und Bodenrichtwerte) – und daneben
// (breit) bzw. darunter (schmal) die Werte: Flurstück, Fläche, Geländehöhe, Bodenrichtwert. Klick auf einen Wert schaltet seine Ebene ein.
// „Im eigenen Fenster“ öffnet dieselbe Karte als Browserfenster (?grundstueck=<Projekt>). Die Bilder holt der Server (kern/grundstueckskarte).
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from 'solid-js';
import { EBENEN, STUFEN, STUFE_AB_WERK, ausschnitt, bplanDienste, type Richtwert } from '../kern/grundstueckskarte';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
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
export interface Marke { id: string; e: number; n: number; titel: string; an?: boolean }
/** Stellschrauben: marken – Punkte auf der Karte (die Baustelle; in der App „Karte“ alle Baustellen), onMarke – Klick auf einen Punkt,
 *  ziel – wohin „◎“ zurückführt. */
export function Karte(p: { mitte: { e: number; n: number }; marken: Marke[]; ziel?: { e: number; n: number }; onMarke?: (id: string) => void; stufe: number; an: Set<string>; onMitte: (m: { e: number; n: number }) => void; onStufe: (s: number) => void }) {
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
  // Punkte: Lage im Bild aus dem Abstand zur Mitte
  const lage = (m: Marke) => ({ left: `calc(50% + ${(m.e - p.mitte.e) / mpp() + zug().x}px)`, top: `calc(50% - ${(m.n - p.mitte.n) / mpp() - zug().y}px)` });
  return (
    <div class="gk-karte" ref={feld} onPointerDown={ziehen} onWheel={rad} role="img" aria-label="Karte">
      <Show when={bbox()}>
        <For each={bilder(p.an)}>{(x) =>
          <Bild src={`/api/grundstueck/bild?${new URLSearchParams({ ebene: x.ebene.id, bbox: bbox(), b: String(groesse().b), h: String(groesse().h), ...(x.n != null ? { n: String(x.n) } : {}) })}`} titel={x.titel} zug={zug()} />}</For>
      </Show>
      <For each={p.marken}>{(m) => <span class="gk-marke" classList={{ an: !!m.an, klickbar: !!p.onMarke }} style={lage(m)} title={m.titel} role={p.onMarke ? 'button' : undefined} aria-label={p.onMarke ? m.titel : undefined}
        onPointerDown={(e) => { if (p.onMarke) e.stopPropagation(); }} onClick={() => p.onMarke?.(m.id)} />}</For>
      <div class="gk-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" class="knopf klein" aria-label="Näher" disabled={p.stufe === 0} onClick={() => p.onStufe(p.stufe - 1)}>＋</button>
        <button type="button" class="knopf klein" aria-label="Weiter weg" disabled={p.stufe === STUFEN.length - 1} onClick={() => p.onStufe(p.stufe + 1)}>−</button>
        <Show when={p.ziel}><button type="button" class="knopf klein" title="Baustelle in die Mitte" aria-label="Zur Baustelle" onClick={() => p.onMitte(p.ziel!)}>◎</button></Show>
      </div>
      <span class="gk-massstab">{zahl(mpp() * 100)} m</span>
    </div>
  );
}
/** Die Bilder der eingeschalteten Ebenen, von unten nach oben – Bebauungspläne: ein Bild je Dienst einer Stadt (Büro → Kartendienste). */
const bilder = (an: Set<string>) => EBENEN.filter((x) => an.has(x.id)).flatMap((x) => (x.basis === 'bplan'
  ? bplanDienste(sicht.buero?.[BUERO_ID]?.werte.bplan_dienste).map((d, n) => ({ ebene: x, n, titel: `${x.titel}: ${d.stadt}` }))
  : [{ ebene: x, n: undefined as number | undefined, titel: x.titel }]));
/** Ein Bild einer Ebene: das alte bleibt stehen, bis das neue geladen ist (nichts springt, nichts blinkt). */
function Bild(p: { src: string; titel: string; zug: { x: number; y: number } }) {
  const [gezeigt, setGezeigt] = createSignal(p.src);
  createEffect(() => { const s = p.src, i = new Image(); i.onload = () => setGezeigt(s); i.src = s; });
  return <img class="gk-bild" src={gezeigt()} alt={p.titel} draggable={false} style={{ translate: `${p.zug.x}px ${p.zug.y}px` }} />;
}

/** Werte zum Grundstück eines Projekts (Flurstück, Fläche, Höhe, Bodenrichtwert) – rechts neben der Karte, auch in der App „Karte“.
 *  Klick auf einen Wert schaltet seine Ebene ein (onEbene). */
export function GrundstueckWerte(p: { wo: { projekt?: string; anschrift?: string }; onEbene?: (id: string) => void }) {
  const [werte, setWerte] = createSignal<Werte | null>(null);
  const [fehler, setFehler] = createSignal('');
  // gilt nur die Antwort zum zuletzt gewählten Ort (verglichen am Inhalt – der Ort kann jedes Mal ein neues Objekt sein)
  const schluessel = createMemo(() => JSON.stringify(p.wo));
  createEffect(() => { const k = schluessel(); setWerte(null); setFehler('');
    ruf<Werte>('/api/grundstueck/werte', JSON.parse(k)).then((w) => { if (k === schluessel()) setWerte(w); }, (e: Error) => { if (k === schluessel()) setFehler(e.message); }); });
  const fs = () => werte()?.flurstuecke ?? [];   // schon die der Baustelle (unter dem Punkt, gleiche Anschrift)
  const ein = (id: string) => p.onEbene?.(id);
  return (
    <div class="gk-werte">
      <h3>Werte</h3>
      <Show when={werte()} fallback={<p class="still-text">{fehler() || 'Werte werden abgefragt …'}</p>}>{(w) => <>
        <table class="kos-summen klein" aria-label="Werte zum Grundstück"><tbody>
          <For each={fs()}>{(f) => <tr class="gk-wert" onClick={() => ein('kataster')} title="Ebene Kataster einschalten">
            <td>Flurstück<div class="still-text klein-text">{f.gemarkung}, Flur {f.flur}</div></td><td class="z">{f.flurstueck}</td></tr>}</For>
          <Show when={fs().some((f) => f.flaeche != null)}><tr class="gk-wert" onClick={() => ein('kataster')}><td>Fläche</td><td class="z">{zahl(fs().reduce((s, f) => s + (f.flaeche ?? 0), 0))} m²</td></tr></Show>
          <Show when={w().werte.hoehe_nhn != null}><tr><td>Geländehöhe</td><td class="z">{zahl(Number(w().werte.hoehe_nhn), 2)} m ü. NHN</td></tr></Show>
          <For each={w().richtwerte}>{(r) => <tr class="gk-wert" onClick={() => ein('bodenrichtwert')} title="Ebene Bodenrichtwerte einschalten">
            <td>Bodenrichtwert<div class="still-text klein-text">{[r.nutzung, r.zone, r.stichtag && `Stichtag ${r.stichtag.split('-').reverse().join('.')}`].filter(Boolean).join(' · ')}</div></td>
            <td class="z">{r.wert != null ? `${zahl(r.wert)} ${r.einheit}` : '–'}</td></tr>}</For>
        </tbody></table>
        <Show when={!w().richtwerte.length}><p class="still-text klein-text">Kein Bodenrichtwert am Punkt.</p></Show>
        <For each={w().hinweise}>{(h) => <p class="still-text klein-text">{h}</p>}</For>
      </>}</Show>
    </div>
  );
}

/** Ebenen ein/aus (gemerkt je Browser unter schluessel) – dieselbe Wahl in der Grundstückskarte und in der App „Karte“. */
export function ebenenWahl(schluessel: string, vorgabe: string[]) {
  const [an, setAn] = createSignal(new Set(holen<string[]>(schluessel, vorgabe)));
  const schalten = (id: string, ein?: boolean) => { const s = new Set(an()); if (ein ?? !s.has(id)) s.add(id); else s.delete(id); setAn(s); merken(schluessel, [...s]); };
  const Wahl = () => <div class="gk-ebenen" role="group" aria-label="Ebenen">
    <For each={[...EBENEN].reverse()}>{(x) => <label class="druck-haken"><input type="checkbox" checked={an().has(x.id)} onChange={() => schalten(x.id)} /> {x.titel}</label>}</For>
  </div>;
  const quelle = () => <><Show when={an().has('bplan') && !bplanDienste(sicht.buero?.[BUERO_ID]?.werte.bplan_dienste).length}>
    <p class="still-text klein-text">Bebauungspläne: noch kein Kartendienst einer Stadt hinterlegt – Verwaltung → Büro → Kartendienste („Stadt | https://…WMS-Adresse | Layer“).</p></Show>
    <p class="still-text klein-text">{EBENEN.filter((x) => an().has(x.id)).map((x) => x.quelle).join(' · ') || 'Keine Ebene eingeschaltet'} – Datenlizenz Deutschland (Zero bzw. Namensnennung 2.0). Keine amtliche Auskunft.</p></>;
  return { an, schalten, Wahl, quelle };
}

function Inhalt(p: { projekt: string }) {
  const [fehler, setFehler] = createSignal('');
  const [mitte, setMitte] = createSignal<{ e: number; n: number } | null>(null);
  const [stufe, setStufe] = createSignal(holen<number>('grundstueck.stufe', STUFE_AB_WERK));
  const eb = ebenenWahl('grundstueck.ebenen', EBENEN.filter((x) => x.vorgabe).map((x) => x.id));
  onMount(async () => {
    try { setMitte(await ruf<{ e: number; n: number }>('/api/grundstueck/ort', { projekt: p.projekt })); }
    catch (e) { setFehler((e as Error).message); }
  });
  const stufeSetzen = (s: number) => { setStufe(s); merken('grundstueck.stufe', s); };
  // die Baustelle bleibt, wo sie ist; die Mitte wandert beim Verschieben
  const [baustelle, setBaustelle] = createSignal<{ e: number; n: number } | null>(null);
  createEffect(() => { if (mitte() && !baustelle()) setBaustelle(mitte()); });
  return (
    <div class="gk">
      <div class="gk-links">
        <eb.Wahl />
        <Show when={mitte() && baustelle()} fallback={<div class="gk-karte gk-leer"><p class="still-text">{fehler() || 'Die Baustelle wird gesucht …'}</p></div>}>
          <Karte mitte={mitte()!} marken={[{ id: 'baustelle', ...baustelle()!, titel: 'Baustelle', an: true }]} ziel={baustelle()!} stufe={stufe()} an={eb.an()} onMitte={setMitte} onStufe={stufeSetzen} />
        </Show>
        {eb.quelle()}
      </div>
      <GrundstueckWerte wo={{ projekt: p.projekt }} onEbene={(id) => eb.schalten(id, true)} />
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
