// Gebäudemodell → Grundriss (wie im bisherigen Bauportal): je Geschoss Wände, Fenster und Türen von oben aus dem 3D-Netz des Plans, dazu die
// Räume des Plans als Flächen – blau, wenn der Raum im Raumbuch steht (Klick zeigt rechts seine Karte), grau, wenn nicht. Norden oben.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Mitte } from './baukasten/anpassung';
import type { Netz } from './baukasten/ansicht3d';
import { netzDerVersion } from './gebaeude3d';
import { holenText, merkenText } from './unterbau/speicher';

type Dreiecke = { v: number[]; i: number[] };
/** Dreiecke von oben als SVG-Pfad (m, y nach unten = Norden oben); senkrechte Flächen fallen weg, alle gleich herum (sonst heben sie sich auf).
 *  nurOben: nur die nach oben zeigenden (Räume: die Unterseite läge sonst darüber und die Fläche zählte doppelt). */
function vonOben(teile: Dreiecke[], nurOben = false): { d: string; box: [number, number, number, number]; mitte: [number, number]; flaeche: number } {
  let d = '', x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, sx = 0, sy = 0, sf = 0;
  for (const t of teile) for (let k = 0; k + 2 < t.i.length; k += 3) {
    const p = [t.i[k]!, t.i[k + 1]!, t.i[k + 2]!].map((n) => [t.v[n * 3]! / 100, -t.v[n * 3 + 1]! / 100] as [number, number]);
    const [a, b, c] = p as [[number, number], [number, number], [number, number]];
    const kr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(kr) < 1e-4 || (nurOben && kr > 0)) continue;   // im Bild ist y gespiegelt: oben im Modell = im Uhrzeigersinn
    const [q, r] = kr > 0 ? [b, c] : [c, b];
    d += `M${a[0].toFixed(2)} ${a[1].toFixed(2)}L${q[0].toFixed(2)} ${q[1].toFixed(2)}L${r[0].toFixed(2)} ${r[1].toFixed(2)}Z`;
    for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const f = Math.abs(kr) / 2; sf += f; sx += ((a[0] + b[0] + c[0]) / 3) * f; sy += ((a[1] + b[1] + c[1]) / 3) * f;
  }
  return { d, box: [x0, y0, x1, y1], mitte: sf ? [sx / sf, sy / sf] : [0, 0], flaeche: nurOben ? sf : sf / 2 };
}

export function Grundriss(p: Mitte) {
  const version = () => String(p.fest().version ?? '');
  const [netz] = netzDerVersion(version);
  const [wahl, setWahl] = createSignal(holenText('bp.grundriss.geschoss') ?? '');
  const geschosse = () => netz()?.geschosse ?? [];
  // ab Werk das Erdgeschoss (Ebene am nächsten an 0), sonst das gemerkte
  const geschoss = () => geschosse().find((g) => g.k === wahl()) ?? [...geschosse()].sort((a, b) => Math.abs(a.ebene) - Math.abs(b.ebene))[0];
  const waehlen = (k: string) => { setWahl(k); merkenText('bp.grundriss.geschoss', k); };
  const raumVon = createMemo(() => new Map(p.alle().filter((z) => z.werte.kennung).map((z) => [String(z.werte.kennung), z])));
  const bild = createMemo(() => {
    const n: Netz | null | undefined = netz(), g = geschoss();
    if (!n || !g) return null;
    const art = (t: string) => vonOben(n.elemente.filter((e) => e.g === g.k && e.t === t));
    const waende = vonOben(n.elemente.filter((e) => e.g === g.k && (e.t === 'w' || e.t === 'x'))), fenster = art('f'), tueren = art('d');
    const raeume = (n.raeume ?? []).filter((r) => r.g === g.k).map((r) => ({ r, o: vonOben([r], true), z: raumVon().get(r.k) }));
    const boxen = [waende, fenster, tueren, ...raeume.map((x) => x.o)].map((x) => x.box).filter((b) => isFinite(b[0]));
    if (!boxen.length) return { leer: true as const };
    const x0 = Math.min(...boxen.map((b) => b[0])), y0 = Math.min(...boxen.map((b) => b[1])), x1 = Math.max(...boxen.map((b) => b[2])), y1 = Math.max(...boxen.map((b) => b[3]));
    const rand = 1.2, w = x1 - x0 + 2 * rand, h = y1 - y0 + 2 * rand;
    return { leer: false as const, waende, fenster, tueren, raeume, viewBox: `${(x0 - rand).toFixed(2)} ${(y0 - rand).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`, schrift: Math.max(0.28, Math.min(w, h) / 45) };
  });
  return (
    <div class="grundriss">
      <Show when={netz.state !== 'errored'} fallback={<p class="still-text">{String((netz.error as Error)?.message ?? 'Der Grundriss lässt sich nicht laden.')}</p>}>
        <Show when={netz()} fallback={<Show when={netz.state === 'ready'} fallback={<p class="still-text">Grundriss wird geladen …</p>}>
          <div class="leer-seite"><h2>Noch kein Grundriss</h2><p class="still-text">Den Grundriss gibt es mit einem eingelesenen Plan: „IFC einlesen“ in der Menüleiste. Nach dem Einlesen rechnet der IFC-Dienst ihn nebenher – er erscheint dann hier von selbst.</p></div></Show>}>
          <div class="grundriss-kopf">
            <div class="auswahl" role="tablist" aria-label="Geschoss">
              <For each={geschosse()}>{(g) => <button type="button" role="tab" aria-selected={geschoss()?.k === g.k} classList={{ aktiv: geschoss()?.k === g.k }} onClick={() => waehlen(g.k)}>{g.name}</button>}</For>
            </div>
            <Show when={bild() && !bild()!.leer && !(bild() as { raeume: unknown[] }).raeume.length}><span class="still-text klein-text">Im Plan stehen für dieses Geschoss keine Räume mit Fläche.</span></Show>
          </div>
          <Show when={bild()} keyed>{(b) => b.leer ? <p class="still-text">In diesem Geschoss ist im Plan nichts mit Grundriss.</p> : (
            <svg class="grundriss-bild" viewBox={b.viewBox} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Grundriss ${geschoss()?.name ?? ''}`}>
              <For each={b.raeume}>{(x) => (
                <g class="gr-raum" classList={{ frei: !x.z, an: !!x.z && p.gewaehlt() === x.z.id }} data-raum={x.r.k} onClick={() => { if (x.z) p.onWahl(x.z.id); }}>
                  <title>{x.z ? `${[x.z.werte.nummer, x.z.werte.name].filter(Boolean).join(' ')} – ${x.o.flaeche.toLocaleString('de-DE', { maximumFractionDigits: 2 })} m²` : 'Raum aus dem Plan, nicht im Raumbuch'}</title>
                  <path d={x.o.d} />
                  <text x={x.o.mitte[0]} y={x.o.mitte[1]} font-size={String(b.schrift)} text-anchor="middle" dominant-baseline="middle">{x.z ? String(x.z.werte.nummer || x.z.werte.name || '') : ''}</text>
                </g>
              )}</For>
              <path class="gr-wand" d={b.waende.d} /><path class="gr-fenster" d={b.fenster.d} /><path class="gr-tuer" d={b.tueren.d} />
            </svg>)}
          </Show>
        </Show>
      </Show>
    </div>
  );
}
