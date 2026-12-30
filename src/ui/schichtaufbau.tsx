// Baustein Schichtaufbau (wie bisher im Wärmeschutz, Mock „Schichtaufbau neu – mit Gefachen“ SA-1 … SA-17, Vergleich 17.12.2026):
// · Ergebnisleiste: U groß, Balken gegen das Soll mit den Stufen als Striche, „fehlt: x cm → Dämmung dicker“ mit einem Klick.
// · Querschnitt im Maßstab (innen links): Fuge ziehen = Dicke der Schicht davor, Schicht ziehen = umsortieren, ＋ an der Fuge = neue Schicht
//   an dieser Stelle, dazu „innen ↔ außen tauschen“. Jede Änderung ist ein Befehl (ein Rückgängig); während des Ziehens zeichnet er nur.
// Die Schichten stehen am Aufbau wie im Plan (außen → innen, Decken oben → unten); gerechnet und gezeigt wird innen → außen (regeln.ts).
import { rundAuf } from '../kern/werttext';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { de, type Zeile as WsZeile } from '../module/waermeschutz/nachweis';
import { OBEN_INNEN, STUFEN, daemmungFehlt } from '../module/waermeschutz/regeln';
import { ausfuehren, ausfuehrenMehrere } from './unterbau/abgleich';
import { neueKennung } from './unterbau/api';
import { reiheSetzen } from './baukasten/unterliste';
import { ziehenAmFenster } from './unterbau/ziehen';

const KLASSE = ['gut', 'gut', 'warn', 'gefahr', 'gefahr'] as const;
/** Die Schichten innen → außen (so rechnet und zeichnet der Wärmeschutz) und zurück in die Reihenfolge am Aufbau */
const innenZuerst = (typ: string, l: Zeile[]) => (OBEN_INNEN.includes(typ) ? [...l] : [...l].reverse());
const alsReihe = innenZuerst;   // dieselbe Umkehrung führt zurück
const cm = (z: Zeile) => Number(z.werte.dicke) || 0;

/** U gegen das Soll: Balken bis 160 % des Höchstwerts, Striche an den Grenzen der Stufen (80 · 100 · 110 · 150 %). */
export function Ergebnisleiste(p: { z: WsZeile; schichten: Zeile[]; schreiben: boolean }) {
  const q = () => (p.z.u != null && p.z.umax ? p.z.u / p.z.umax : null);
  const fehlt = createMemo(() => (p.z.modell ? daemmungFehlt(p.z.modell, p.z.u, p.z.umax) : null));
  // die Dämmschicht im Rechenmodell → ihre Zeile am Aufbau (das Rechenmodell lässt Schichten ohne Dicke weg)
  const zeile = () => { const f = fehlt(); return f ? innenZuerst(p.z.typ, p.schichten.filter((s) => cm(s) > 0))[f.index] : undefined; };
  const dicker = () => { const f = fehlt(), s = zeile(); if (!f || !s) return;
    ausfuehren({ objekt: 'aufbau_schicht', art: 'aendern', objektId: s.id, werte: { dicke: rundAuf(cm(s) + f.cm, 1) } }, `${f.name} um ${de(f.cm, 1)} cm dicker`); };
  return (
    <div class="ws-leiste" aria-label="Ergebnis gegen das Soll">
      <b class="ws-leiste-u">U = {p.z.u == null ? '–' : de(p.z.u, 3)}</b><span class="still-text"> W/(m²K){p.z.umax != null ? ` · Soll ≤ ${de(p.z.umax)}` : ''}</span>
      <Show when={q() != null}>
        <div class="ws-balken" title={`${Math.round(q()! * 100)} % vom Soll`}>
          <div class={`ws-balken-wert ${KLASSE[p.z.stufe?.stufe ?? 1]}`} style={{ width: `${Math.min(q()! / 1.6, 1) * 100}%` }} />
          <For each={[0.8, 1, 1.1, 1.5]}>{(g) => <span class="ws-balken-strich" classList={{ soll: g === 1 }} style={{ left: `${(g / 1.6) * 100}%` }} />}</For>
        </div>
        <span class={`kos-ampel ${KLASSE[p.z.stufe?.stufe ?? 1]}`}>{p.z.stufe ? `${STUFEN[p.z.stufe.stufe]!.zeichen} ${p.z.stufe.text} (${p.z.stufe.prozent} %)` : ''}</span>
      </Show>
      <Show when={fehlt()}>{(f) => <span class="ws-fehlt">fehlt: {de(f().cm, 1)} cm {f().name}
        <Show when={p.schreiben && zeile()}> <button type="button" class="knopf klein" onClick={dicker}>→ Dämmung {de(f().cm, 1)} cm dicker</button></Show></span>}</Show>
    </div>
  );
}

/** Querschnitt (Winter −5/20 °C, innen links) – mit „schreiben“ zum Bearbeiten. fest: woran neue Schichten hängen (Projekt, Version, Aufbau). */
export function Querschnitt(p: { z: WsZeile; schichten: Zeile[]; schreiben: boolean; fest: Werte }) {
  const B = 420, H = 180, L = 36, R = 36, MIN = 0.5;
  const [entwurf, setEntwurf] = createSignal<{ id: string; cm: number } | null>(null);   // Dicke beim Ziehen an der Fuge
  const [ziel, setZiel] = createSignal<{ id: string; nach: number } | null>(null);        // Schicht beim Umsortieren
  const innen = createMemo(() => innenZuerst(p.z.typ, p.schichten));
  const dickeVon = (s: Zeile) => (entwurf()?.id === s.id ? entwurf()!.cm : cm(s));
  const summe = () => Math.max(innen().reduce((a, s) => a + dickeVon(s), 0), 1);
  const breite = B - L - R, x = (zm: number) => L + (zm / summe()) * breite;
  const lagen = createMemo(() => { let a = 0; return innen().map((s) => { const v = a; a += dickeVon(s); return { s, von: v, bis: a }; }); });
  const y = (t: number) => 12 + ((20 - t) / 25) * (H - 30);
  const r = () => p.z.r;
  let svg!: SVGSVGElement;
  const proPx = () => (B / svg.getBoundingClientRect().width) * (summe() / breite);   // Bildpunkt am Schirm → cm
  /** in der Reihenfolge innen → außen schreiben (neu: noch anzulegende Schicht) – ein Schritt */
  const schreibe = (l: (Zeile | { neu: Werte })[], titel: string) => {
    const reihe = alsReihe(p.z.typ, l as Zeile[]) as (Zeile | { neu: Werte })[];
    ausfuehrenMehrere(reihe.flatMap((s, i): Parameters<typeof ausfuehrenMehrere>[0] => ('neu' in s ? [{ objekt: 'aufbau_schicht', art: 'anlegen' as const, objektId: neueKennung(), werte: { ...s.neu, ...p.fest, reihe: i + 1 } }]
      : Number(s.werte.reihe) === i + 1 ? [] : [{ objekt: 'aufbau_schicht', art: 'aendern' as const, objektId: s.id, werte: { reihe: i + 1 } }])), titel);
  };
  const fuge = (e: PointerEvent, s: Zeile) => {
    e.preventDefault(); const x0 = e.clientX, d0 = cm(s);
    ziehenAmFenster((ev) => setEntwurf({ id: s.id, cm: Math.max(MIN, Math.round((d0 + (ev.clientX - x0) * proPx()) * 2) / 2) }), () => {
      const d = entwurf()?.cm; setEntwurf(null);
      if (d != null && d !== d0) ausfuehren({ objekt: 'aufbau_schicht', art: 'aendern', objektId: s.id, werte: { dicke: d } }, `${String(s.werte.material || 'Schicht')}: ${de(d0, 1)} → ${de(d, 1)} cm`);
    }, e);
  };
  const schieben = (e: PointerEvent, s: Zeile) => {
    if (e.button !== 0) return; e.preventDefault();
    const pos = (ev: PointerEvent) => { const b = svg.getBoundingClientRect(), vx = ((ev.clientX - b.left) / b.width) * B;
      return lagen().filter((l) => l.s.id !== s.id).filter((l) => x((l.von + l.bis) / 2) < vx).length; };
    ziehenAmFenster((ev) => setZiel({ id: s.id, nach: pos(ev) }), () => {
      const z = ziel(); setZiel(null); if (!z) return;
      const l = innen().filter((x) => x.id !== s.id); l.splice(z.nach, 0, s);
      if (l.some((x, i) => x.id !== innen()[i]!.id)) reiheSetzen('aufbau_schicht', alsReihe(p.z.typ, l), `${String(s.werte.material || 'Schicht')} verschoben`);
    }, e);
  };
  const neuBei = (i: number) => { const l: (Zeile | { neu: Werte })[] = [...innen()]; l.splice(i, 0, { neu: { material: 'Neue Schicht', dicke: 1 } }); schreibe(l, 'Schicht eingefügt'); };
  return (
    <div class="ws-querschnitt">
      <svg ref={svg} class="ws-grafik" classList={{ bearbeiten: p.schreiben }} viewBox={`0 0 ${B} ${H}`} role="img" aria-label="Querschnitt mit Temperaturverlauf">
        <For each={lagen()}>{(l, i) => <rect x={x(l.von)} y={6} width={Math.max(1, x(l.bis) - x(l.von))} height={H - 22} class="ws-lage" classList={{ wandert: ziel()?.id === l.s.id }}
          fill={i() % 2 ? 'var(--still-hell)' : 'var(--flaeche)'} stroke="var(--rand)" onPointerDown={p.schreiben ? (e) => schieben(e, l.s) : undefined}>
          <title>{String(l.s.werte.material || 'Schicht')} {de(dickeVon(l.s), 1)} cm{p.schreiben ? ' – ziehen = verschieben' : ''}</title></rect>}</For>
        <Show when={r() && !entwurf() && !ziel()}>{(_) => <>
          <polyline fill="none" stroke="var(--gefahr)" stroke-width="2" points={r()!.winter.punkte.map((q) => `${x(q.x * 100)},${y(q.t)}`).join(' ')} />
          <line x1={x(0) - 30} x2={x(0)} y1={y(20)} y2={y(r()!.winter.tsi)} stroke="var(--gefahr)" stroke-dasharray="3 3" />
          <line x1={x(summe())} x2={x(summe()) + 30} y1={y(r()!.winter.tse)} y2={y(-5)} stroke="var(--gefahr)" stroke-dasharray="3 3" />
          <text x={x(0) + 3} y={H - 4} class="ws-klein">innen {de(r()!.winter.tsi, 1)} °C</text><text x={x(summe()) - 3} y={H - 4} text-anchor="end" class="ws-klein">außen {de(r()!.winter.tse, 1)} °C</text>
        </>}</Show>
        <text x={4} y={y(20) - 4} class="ws-klein">20 °C</text><text x={B - 34} y={y(-5) - 4} class="ws-klein">−5 °C</text>
        <Show when={ziel()}>{(z) => { const l = lagen().filter((q) => q.s.id !== z().id); const bx = z().nach < l.length ? x(l[z().nach]!.von) : x(summe());
          return <line x1={bx} x2={bx} y1={2} y2={H - 14} stroke="var(--akzent)" stroke-width="3" />; }}</Show>
        <Show when={p.schreiben}>
          <For each={lagen()}>{(l) => <rect x={x(l.bis) - 4} y={6} width={8} height={H - 22} class="ws-fuge" onPointerDown={(e) => fuge(e, l.s)}>
            <title>Ziehen = Dicke von „{String(l.s.werte.material || 'Schicht')}“ ({de(dickeVon(l.s), 1)} cm)</title></rect>}</For>
          <For each={[...lagen().map((l) => l.von), summe()]}>{(bx, i) => <g class="ws-plus" role="button" aria-label="Neue Schicht an dieser Stelle" onClick={() => neuBei(i())}>
            <circle cx={x(bx)} cy={6} r={6} /><text x={x(bx)} y={9.5} text-anchor="middle">＋</text><title>Neue Schicht an dieser Stelle</title></g>}</For>
        </Show>
      </svg>
      <Show when={p.schreiben && innen().length > 1}>
        <button type="button" class="knopf klein still" title="Reihenfolge innen ↔ außen tauschen" onClick={() => reiheSetzen('aufbau_schicht', [...p.schichten].reverse(), 'Schichten umgedreht')}>innen ↔ außen tauschen</button>
      </Show>
    </div>
  );
}

/** Draufsicht der Gefache (wie bisher neben dem Querschnitt): Sparren/Ständer im Achsmaß, ein zweites Gefach kreuzweise, dazu die Teilflächen
 *  mit ihrem Anteil – daraus rechnet der U-Wert mit Gefachen (obere/untere Grenze). Ohne Gefach: nichts. */
export function Gefachdraufsicht(p: { z: WsZeile; schichten: Zeile[] }) {
  const P = 150, f = 1.4;
  const gefache = () => innenZuerst(p.z.typ, p.schichten.filter((s) => cm(s) > 0)).filter((s) => Number(s.werte.gefach_abstand) > 0 && Number(s.werte.gefach_breite) > 0).slice(0, 2);
  const teile = () => p.z.r?.u.teilflaechen ?? [];
  const reihen = (abstand: number) => Array.from({ length: Math.ceil(P / (abstand * f)) }, (_, i) => i * abstand * f);
  const name = (m: boolean[]) => m.map((h) => (h ? 'Holz' : 'Dämmung')).join(' / ');
  return (
    <Show when={p.z.r?.u.inhomogen && gefache().length}>
      <div class="ws-drauf">
        <b>Draufsicht der Gefache</b>
        <svg viewBox={`0 0 ${P} ${P}`} role="img" aria-label="Draufsicht der Gefache">
          <rect width={P} height={P} fill="var(--warn-hell)" />
          <For each={reihen(Number(gefache()[0]!.werte.gefach_abstand))}>{(x) => <rect x={x + 8} y={0} width={Number(gefache()[0]!.werte.gefach_breite) * f} height={P} fill="#c8a165" />}</For>
          <Show when={gefache()[1]}>{(g) => <For each={reihen(Number(g().werte.gefach_abstand))}>{(y) => <rect x={0} y={y + 5} width={P} height={Number(g().werte.gefach_breite) * f} fill="#a8834d" fill-opacity="0.85" />}</For>}</Show>
        </svg>
        <table class="ws-drauf-tabelle"><tbody>
          <For each={teile()}>{(t) => <tr><td>{name(t.gefach)}</td><td class="zahl">{de(t.anteil * 100, 1)} %</td></tr>}</For>
        </tbody></table>
        <span class="still-text klein-text">{gefache().length > 1 ? 'innen → außen; Gefache kreuzweise' : 'ein Gefach'}</span>
      </div>
    </Show>
  );
}
