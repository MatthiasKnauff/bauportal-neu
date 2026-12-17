// Zeitstrahl (wie bisher in „Zeiten“, Mein Tag und Woche): zwei Bahnen – oben „Erfasst“ (zählt), darunter die Vorschläge (gestrichelt).
// Blöcke in der Farbe des Projekts, die Quelle als Zeichen und Streifen unten; Stundenraster mit dem Takt des Büros, Pause schraffiert,
// Kommen/Gehen als Linie (gestrichelt = Vorschlag), die 10-Stunden-Grenze (§ 3 ArbZG) und „jetzt“.
// Ziehen: Block in der Mitte verschieben, an den Griffen der Ränder Beginn/Ende (liegen über der Kommen/Gehen-Linie) – rastet auf den Takt ein; einen Vorschlag nach oben ziehen = übernehmen;
// Kommen/Gehen-Linie ziehen. In der Woche: einen Block auf die Bahn eines anderen Tages ziehen = dorthin verschieben. Klick in eine freie Stelle: Zeit eintragen, Pause hier, Kommen/Gehen. Entf oder ✕ löscht.
// Kärtchen (Projekte, Büro, Pause) unter dem Strahl lassen sich hineinziehen. Gespeichert wird über die Aktionen von zeiten.tsx.
import { For, Show, createResource, createSignal, onCleanup, type JSX } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { vorschlagsliste } from './baukasten/vorschlagsliste';
import { ruf } from './unterbau/api';
import { hm, type Eintrag } from '../module/zeiten/rechnen';
import { zeigeMenue, type Menuepunkt } from './baukasten/kontextmenue';
import { ziehenAmFenster } from './unterbau/ziehen';
import { fokus } from './baukasten/fokus';

/** Was der Strahl zeigt – ein Tag. */
export interface StrahlTag {
  tag: string; heute: boolean; fest: boolean; takt: number;
  eintraege: Eintrag[]; vorschlaege: (Eintrag & { woher?: string })[];
  pausen: [number, number][]; pausenFest: boolean;
  kommen: number | null; gehen: number | null; kommenFest: boolean; gehenFest: boolean;
}
/** Was der Strahl tun lässt – alles mit Rückgängig (zeiten.tsx). */
export interface StrahlAktionen {
  zeit: (id: string, von: number, bis: number) => void;
  neu: (von: number, bis: number, projekt: string, art: string, notiz?: string) => void;
  loeschen: (id: string) => void;
  vorschlag: (v: Eintrag, von: number, bis: number) => void;   // übernehmen (an der Stelle, an die er gezogen wurde)
  verwerfen: (v: Eintrag) => void;
  pausen: (P: [number, number][] | null, titel: string) => void;   // null: wieder wie die Vorgabe
  kommenGehen: (k: 'kommen' | 'gehen', m: number) => void;
  /** in der Woche: eine Zeit auf einen anderen Tag gezogen (fehlt: nur innerhalb des Tages) */
  andererTag?: (id: string, tag: string, von: number, bis: number) => void;
}
/** Markierte Blöcke je Tag: Einträge (Id), Pausen (Index), Vorschläge */
export type Markierung = Record<string, { e: string[]; p: number[]; v: Eintrag[] }>;
/** Was mit mehreren markierten Blöcken geschieht – je ein Schritt mit Rückgängig, auch über mehrere Tage. */
export interface StrahlMehrere { loeschen: (m: Markierung) => void; uebernehmen: (m: Markierung) => void }
export interface Karte { id: string; titel: string; projekt: string; art: string; pause?: boolean; notiz?: string; /** × am Kärtchen (freie Einträge) */ weg?: () => void }

const PAL = ['#3f7fbf', '#d0762a', '#2f9a5a', '#9a5cc8', '#c8455f', '#2f9fb0', '#9a8f22', '#c25aa8', '#5865c9', '#8a6a3a', '#3fae8a', '#d4a020'];
/** Farbe je Projekt (fest aus der Kennung), ohne Projekt grau. */
export const projektFarbe = (id: string) => { if (!id) return '#7d8088'; let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PAL[h % PAL.length]!; };
const QUELLE: Record<string, [string, string, string]> = { puls: ['🖥', '#4a7fb5', 'aus der Arbeit in der Plattform'], vorort: ['📍', '#2f9e5a', 'vor Ort (Baustelle)'],
  fahrt: ['≈🚗', '#e0a030', 'Fahrt (geschätzt)'], unterwegs: ['🚗', '#c47f12', 'Fahrt (erfasst)'], hand: ['✍', '#8a6fd1', 'von Hand'], stoppuhr: ['⏱', '#8a6fd1', 'Stoppuhr'] };
const min = (s: string) => { const m = /^(\d\d):(\d\d)$/.exec(s); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; };

/** Bereich in Minuten: mindestens 7–18 Uhr, sonst ganze Stunden um alles herum. */
export function bereichVon(T: StrahlTag[]): [number, number] {
  const ms = T.flatMap((d) => [...[...d.eintraege, ...d.vorschlaege].flatMap((e) => [min(e.von), min(e.bis)]), ...d.pausen.flat(), ...(d.kommen != null ? [d.kommen] : []), ...(d.gehen != null ? [d.gehen] : [])]);
  return [Math.min(7 * 60, ...ms.map((m) => Math.floor(m / 60) * 60)), Math.max(18 * 60, ...ms.map((m) => Math.ceil(m / 60) * 60))];
}
/** Uhrzeit, zu der 10 Stunden Arbeit erreicht sind (ab Kommen bzw. der ersten Zeit; Pausen zählen nicht, mindestens 45 Minuten). */
export function zehnStunden(d: StrahlTag): number | null {
  const st = d.kommen ?? (d.eintraege.length ? Math.min(...d.eintraege.map((e) => min(e.von))) : null);
  if (st == null) return null;
  let t = st, rest = 600, pz = 0;
  for (const [v, z] of d.pausen.filter(([, z]) => z > st)) { const v0 = Math.max(v, t); if (v0 - t >= rest) break; rest -= v0 - t; pz += Math.max(0, z - v0); t = Math.max(t, z); }
  return t + rest + Math.max(0, 45 - pz);
}
/** Freier Platz in „Erfasst“ ab Minute m (auf den Takt), höchstens laenge lang – null, wenn keiner frei ist. */
export function frei(d: StrahlTag, m: number, laenge: number): [number, number] | null {
  const L = [...d.eintraege.map((e) => [min(e.von), min(e.bis)] as [number, number]), ...d.pausen];
  let von = Math.floor(m / d.takt) * d.takt;
  const drin = L.find(([a, b]) => a <= von && von < b); if (drin) von = drin[1];
  const bis = Math.min(24 * 60, ...L.filter(([a]) => a > von).map(([a]) => a), von + laenge);
  return bis - von >= d.takt ? [von, bis] : null;
}

type Zug = { key: string; von: number; bis: number; oben: boolean };
// gezogenes Kärtchen (über alle Strahlen der Seite): wo der Zeiger ist
/** Tag, über dessen Bahn eine Zeit gerade gezogen wird (Woche: Ziehen zwischen Tagen) */
const [zielTag, setZielTag] = createSignal('');
/** Tag der Bahn unter dem Zeiger */
const bahnTag = (x: number, y: number) => (document.elementsFromPoint(x, y).find((el) => el.matches('.zs-bahn[data-tag]')) as HTMLElement | undefined)?.dataset.tag ?? '';
/* Markieren wie bisher (15.11.2026): in eine freie Stelle klicken und einen Rahmen aufziehen – auch über beide Bahnen und mehrere Tage;
   Strg/Umschalt + Klick auf einen Block nimmt ihn dazu oder heraus. Entf löscht, Enter übernimmt die markierten Vorschläge, Esc hebt auf. */
const [markiert, setMarkiert] = createSignal<Set<string>>(new Set());   // „<tag>|<key>“
const strahlen = new Set<{ d: () => StrahlTag; mehrere?: StrahlMehrere }>();   // je Strahl; der Tag kann wechseln (Mein Tag ◀ ▶)
let lassoBis = 0;
const markierung = (): Markierung => {
  const m: Markierung = {};
  for (const k of markiert()) {
    const [t, key] = k.split('|') as [string, string], s = [...strahlen].find((x) => x.d().tag === t); if (!s) continue;
    const g = (m[t] ??= { e: [], p: [], v: [] });
    if (key[0] === 'e') g.e.push(key.slice(1)); else if (key[0] === 'p') g.p.push(Number(key.slice(1)));
    else { const v = s.d().vorschlaege[Number(key.slice(1))]; if (v) g.v.push(v); }
  }
  return m;
};
const mehrereVon = () => [...strahlen.values()].find((x) => x.mehrere)?.mehrere;
addEventListener('keydown', (e) => {
  if (!markiert().size || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return;
  if (e.key === 'Escape') setMarkiert(new Set<string>());
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const m = markierung(); setMarkiert(new Set<string>()); mehrereVon()?.loeschen(m); }
  else if (e.key === 'Enter') { e.preventDefault(); const m = markierung(); setMarkiert(new Set<string>()); mehrereVon()?.uebernehmen(m); }
});
/** Rahmen aufziehen ab einer freien Stelle einer Bahn */
function lasso(e: PointerEvent) {
  if (e.button !== 0) return;
  const x0 = e.clientX, y0 = e.clientY, dazu = e.ctrlKey || e.metaKey || e.shiftKey, vorher = dazu ? new Set(markiert()) : new Set<string>();
  let box: HTMLDivElement | null = null;
  const mv = (ev: PointerEvent) => {
    if (!box && Math.abs(ev.clientX - x0) < 5 && Math.abs(ev.clientY - y0) < 5) return;
    if (!box) { box = document.createElement('div'); box.className = 'zs-lasso'; document.body.appendChild(box); }
    const l = Math.min(x0, ev.clientX), t = Math.min(y0, ev.clientY), r = Math.max(x0, ev.clientX), u = Math.max(y0, ev.clientY);
    Object.assign(box.style, { left: `${l}px`, top: `${t}px`, width: `${r - l}px`, height: `${u - t}px` });
    const neu = new Set(vorher);
    document.querySelectorAll<HTMLElement>('.zs:not(.fest) .zs-b[data-mark]').forEach((b) => { const q = b.getBoundingClientRect(); if (q.right > l && q.left < r && q.bottom > t && q.top < u) neu.add(b.dataset.mark!); });
    setMarkiert(neu);
  };
    ziehenAmFenster(mv, () => { if (box) { box.remove(); lassoBis = Date.now(); } else if (!dazu) setMarkiert(new Set<string>()); }, e);
}
const [kartenZug, setKartenZug] = createSignal<{ karte: Karte; x: number; y: number } | null>(null);

const TAG = 24 * 60, ENG = 60;
/** Ausschnitt setzen: mindestens eine Stunde, innerhalb des Tages, auf 5 Minuten gerundet. */
export function ausschnitt(a: number, b: number): [number, number] {
  let l = Math.max(ENG, Math.min(TAG, b - a)); a = Math.max(0, Math.min(TAG - l, a));
  a = Math.round(a / 5) * 5; l = Math.round(l / 5) * 5;
  return [a, a + l];
}
/** f < 1 vergrößert; um = Minute, die stehen bleibt (ohne: die Mitte). */
export const zoomen = ([a, b]: [number, number], f: number, um?: number): [number, number] => {
  const l = Math.max(ENG, Math.min(TAG, (b - a) * f)), m = um ?? (a + b) / 2, v = m - ((m - a) / (b - a)) * l;
  return ausschnitt(v, v + l);
};
/** Zoom-Leiste über dem Strahl („Mein Tag“, wie bisher): − ＋ Arbeitszeit, Ganzer Tag; darunter der Tag als Übersicht – das Fenster ziehen
 *  verschiebt, Tippen daneben springt dorthin. Strg + Mausrad zoomt am Zeiger, Umschalt + Mausrad verschiebt (am Strahl, onAusschnitt). */
export function Ausschnitt(p: { bereich: [number, number]; setzen: (x: [number, number] | null) => void }) {
  let leiste!: HTMLDivElement;
  const pz = (m: number) => `${((m / TAG) * 100).toFixed(3)}%`;
  const ziehen = (e: PointerEvent) => {
    if (e.button !== 0) return; e.preventDefault();
    const r = leiste.getBoundingClientRect(), [a, b] = p.bereich, m0 = ((e.clientX - r.left) / r.width) * TAG;
    const a0 = m0 >= a && m0 <= b ? a : m0 - (b - a) / 2, x0 = e.clientX;
    if (a0 !== a) p.setzen(ausschnitt(a0, a0 + b - a));
    const mv = (ev: PointerEvent) => { const v = a0 + ((ev.clientX - x0) / r.width) * TAG; p.setzen(ausschnitt(v, v + b - a)); };
        ziehenAmFenster(mv, undefined, e);
  };
  return <div class="zs-zoom">
    <button type="button" class="knopf klein" title="Mehr vom Tag zeigen (Strg + Mausrad)" aria-label="Verkleinern" onClick={() => p.setzen(zoomen(p.bereich, 1 / 0.6))}>−</button>
    <button type="button" class="knopf klein" title="Ausschnitt vergrößern (Strg + Mausrad)" aria-label="Vergrößern" onClick={() => p.setzen(zoomen(p.bereich, 0.6))}>＋</button>
    <button type="button" class="knopf klein" title="Arbeitszeit und alles Eingetragene" onClick={() => p.setzen(null)}>Arbeitszeit</button>
    <button type="button" class="knopf klein" onClick={() => p.setzen([0, TAG])}>Ganzer Tag</button>
    <small>{hm(p.bereich[0])}–{hm(Math.min(p.bereich[1], TAG - 1))} · verschieben: Balken ziehen oder Umschalt + Mausrad</small>
    <div class="zs-ueb" ref={leiste} title="Ausschnitt des Tages – ziehen verschiebt" onPointerDown={ziehen}>
      <span class="zs-uebf" style={{ left: pz(p.bereich[0]), width: pz(p.bereich[1] - p.bereich[0]) }} />
      <For each={[6, 12, 18]}>{(h) => <i style={{ left: pz(h * 60) }}>{h}</i>}</For>
    </div>
  </div>;
}

export function Zeitstrahl(p: { d: StrahlTag; bereich: [number, number]; klein?: boolean; projektName: (id: string) => string; artName: (a: string) => string;
  projekte: () => Karte[]; aktionen: StrahlAktionen; onTag?: () => void; onAusschnitt?: (x: [number, number]) => void; mehrere?: StrahlMehrere }) {
  { const eintrag = { d: () => p.d, mehrere: p.mehrere }; strahlen.add(eintrag); onCleanup(() => strahlen.delete(eintrag)); }
  const [a, b] = [() => p.bereich[0], () => p.bereich[1]];
  const pz = (m: number) => `${(((m - a()) / (b() - a())) * 100).toFixed(3)}%`;
  const breite = (v: number, z: number) => `calc(${(((z - v) / (b() - a())) * 100).toFixed(3)}% - 2px)`;
  const [zug, setZug] = createSignal<Zug | null>(null);
  let oben!: HTMLDivElement;
  const minute = (x: number) => { const r = oben.getBoundingClientRect(); return a() + Math.max(0, Math.min(1, (x - r.left) / r.width)) * (b() - a()); };
  const raste = (m: number) => Math.round(m / p.d.takt) * p.d.takt;

  /** Ziehen eines Blocks (Eintrag, Vorschlag, Pause) oder einer Linie (Kommen/Gehen). */
  const ziehen = (e: PointerEvent, key: string, von: number, bis: number, art: 'e' | 'v' | 'p' | 'k' | 'g', klick?: (e: PointerEvent) => void) => {
    if (p.d.fest || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if ((e.ctrlKey || e.metaKey || e.shiftKey) && art !== 'k' && art !== 'g') { const k = `${p.d.tag}|${key}`, n = new Set(markiert()); if (n.has(k)) n.delete(k); else n.add(k); setMarkiert(n); return; }
    if (!markiert().has(`${p.d.tag}|${key}`)) setMarkiert(new Set<string>());
    const el = e.currentTarget as HTMLElement, x0 = e.clientX, y0 = e.clientY;
    const rand = (e.target as HTMLElement).dataset.rand;
    const modus = art === 'k' || art === 'g' ? 'linie' : rand === 'links' || rand === 'rechts' ? rand : 'mitte';
    const proPx = (b() - a()) / oben.getBoundingClientRect().width;
    let bewegt = false;
    const mv = (ev: PointerEvent) => {
      const dx = ev.clientX - x0; if (!bewegt && Math.abs(dx) + Math.abs(ev.clientY - y0) < 4) return; bewegt = true;
      const d = raste(dx * proPx), lang = bis - von;
      let v = von, z = bis;
      if (modus === 'mitte' || modus === 'linie') { v = Math.max(0, Math.min(24 * 60 - lang, raste(von) + d)); z = v + lang; }
      else if (modus === 'links') v = Math.min(bis - p.d.takt, Math.max(0, raste(von + d)));
      else z = Math.max(von + p.d.takt, Math.min(24 * 60, raste(bis + d)));
      if (art === 'e' && modus === 'mitte' && p.aktionen.andererTag) setZielTag(bahnTag(ev.clientX, ev.clientY));
      const ro = oben.getBoundingClientRect();
      setZug({ key, von: v, bis: z, oben: ev.clientY >= ro.top - 6 && ev.clientY <= ro.bottom + 6 });
    };
    ziehenAmFenster(mv, (ev: PointerEvent) => {
      const z = zug(); setZug(null); setZielTag('');
      if (!bewegt || !z) { klick?.(ev); return; }
      const ziel = art === 'e' && modus === 'mitte' && p.aktionen.andererTag ? bahnTag(ev.clientX, ev.clientY) : '';
      if (ziel && ziel !== p.d.tag) p.aktionen.andererTag!(key.slice(1), ziel, z.von, z.bis);
      else if (art === 'e') p.aktionen.zeit(key.slice(1), z.von, z.bis);
      else if (art === 'v') { if (z.oben) p.aktionen.vorschlag(p.d.vorschlaege[Number(key.slice(1))]!, z.von, z.bis); }
      else if (art === 'p') { const P = p.d.pausen.map((x) => [...x] as [number, number]); P[Number(key.slice(1))] = [z.von, z.bis]; p.aktionen.pausen(P, 'Pause verschoben'); }
      else p.aktionen.kommenGehen(art === 'k' ? 'kommen' : 'gehen', z.von);
    }, e);
    void el;
  };
  const lage = (key: string, von: number, bis: number) => { const z = zug(); return z && z.key === key ? [z.von, z.bis] as const : [von, bis] as const; };

  /** Klick in eine freie Stelle von „Erfasst“: Zeit eintragen (Projekt wählen), Pause, Kommen/Gehen. */
  const leerKlick = (e: MouseEvent) => {
    if (p.d.fest || (e.target as HTMLElement).closest('.zs-b, .zs-linie') || Date.now() - lassoBis < 350) return;
    const m = minute(e.clientX), f = frei(p.d, m, 60), mr = raste(m);
    const punkte: Menuepunkt[] = [];
    if (f) punkte.push({ titel: `＋ Zeit ${hm(f[0])}–${hm(f[1])}`, unter: [...p.projekte().filter((k) => !k.pause).slice(0, 8).map((k) => ({ titel: k.titel, tun: () => p.aktionen.neu(f[0], f[1], k.projekt, k.art) }))] },
      { titel: `☕ Pause hier ${hm(f[0])}–${hm(Math.min(f[1], f[0] + 30))}`, tun: () => p.aktionen.pausen([...p.d.pausen, [f[0], Math.min(f[1], f[0] + 30)]], 'Pause eingetragen') });
    punkte.push({ titel: `Kommen auf ${hm(mr)}`, tun: () => p.aktionen.kommenGehen('kommen', mr) }, { titel: `Gehen auf ${hm(mr)}`, tun: () => p.aktionen.kommenGehen('gehen', mr) });
    zeigeMenue(e, punkte);
  };
  const pauseKlick = (i: number) => (e: PointerEvent) => {
    const [von] = p.d.pausen[i]!;
    zeigeMenue(e, [{ titel: 'Pause entfernen', gefahr: true, tun: () => p.aktionen.pausen(p.d.pausen.filter((_, k) => k !== i), 'Pause entfernt') },
      ...[15, 30, 45, 60].map((n) => ({ titel: `${n} Minuten`, tun: () => p.aktionen.pausen(p.d.pausen.map((x, k) => (k === i ? [von, von + n] as [number, number] : x)), 'Pause geändert') })),
      ...(p.d.pausenFest ? [{ titel: 'Wie in der Arbeitszeit', tun: () => p.aktionen.pausen(null, 'Pause wie in der Arbeitszeit') }] : [])]);
  };
  const taste = (e: KeyboardEvent, loeschen: () => void) => { if ((e.key === 'Delete' || e.key === 'Backspace') && !p.d.fest) { e.preventDefault(); loeschen(); } };

  const Block = (q: { e: Eintrag & { woher?: string }; key: string; vorschlag?: boolean }) => {
    const v = () => lage(q.key, min(q.e.von), min(q.e.bis));
    const qu = () => QUELLE[q.e.quelle] ?? QUELLE.hand!;
    const name = () => (q.e.projekt ? p.projektName(q.e.projekt) : q.e.notiz || 'Büro');
    const titel = () => `${hm(v()[0])}–${hm(v()[1])} · ${q.e.projekt ? p.projektName(q.e.projekt) : 'ohne Projekt'} · ${p.artName(q.e.art)} · ${qu()[2]}${q.e.notiz ? ` · ${q.e.notiz}` : ''}${q.vorschlag ? ` · Vorschlag${q.e.woher ? ` – ${q.e.woher}` : ''}` : ''}`;
    const loeschen = () => (q.vorschlag ? p.aktionen.verwerfen(q.e) : p.aktionen.loeschen(q.e.id!));
    return <div class="zs-b" data-mark={`${p.d.tag}|${q.key}`} classList={{ mark: markiert().has(`${p.d.tag}|${q.key}`), v: !!q.vorschlag, zieh: zug()?.key === q.key, aus: !!q.vorschlag && zug()?.key === q.key && !zug()!.oben }} tabindex="0" role="button"
      style={{ left: pz(v()[0]), width: breite(v()[0], v()[1]), '--pf': projektFarbe(q.e.projekt), '--qf': qu()[1] }} title={`${titel()}${p.d.fest ? '' : ' – ziehen: verschieben, Ränder: Beginn/Ende, Entf: löschen'}`}
      aria-label={titel()} onPointerDown={(e) => ziehen(e, q.key, min(q.e.von), min(q.e.bis), q.vorschlag ? 'v' : 'e')} onKeyDown={(e) => taste(e, loeschen)}>
      <Show when={!p.d.fest}><span class="zs-griff l" data-rand="links" title="Beginn ziehen" /><span class="zs-griff r" data-rand="rechts" title="Ende ziehen" /></Show>
      <span class="zs-n">{qu()[0]} {name().slice(0, 26)}</span>
      <Show when={!p.klein}><small>{hm(v()[0])}–{hm(v()[1])} · {p.artName(q.e.art)}</small></Show>
      <Show when={!p.d.fest && !p.klein}><button type="button" class="zs-x" title={q.vorschlag ? 'Vorschlag verwerfen' : 'Löschen (Entf)'} aria-label="Löschen" onPointerDown={(e) => e.stopPropagation()} onClick={loeschen}>✕</button></Show>
    </div>;
  };
  const stunden = () => { const L: number[] = []; for (let s = Math.ceil(a() / 60) * 60; s <= b(); s += 60) L.push(s); return L; };
  const takte = () => { const L: number[] = []; if (p.d.takt < 60 && !p.klein) for (let s = Math.floor(a() / p.d.takt) * p.d.takt + p.d.takt; s < b(); s += p.d.takt) if (s % 60) L.push(s); return L; };
  const jetzt = () => { if (!p.d.heute) return null; const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  const Raster = () => <><For each={stunden()}>{(s) => <span class="zs-hl" style={{ left: pz(s) }} />}</For><For each={takte()}>{(s) => <span class="zs-tq" style={{ left: pz(s) }} />}</For>
    <Show when={jetzt() != null && jetzt()! >= a() && jetzt()! <= b()}><span class="zs-jetzt" style={{ left: pz(jetzt()!) }} title="jetzt" /></Show></>;
  const Linie = (q: { k: 'k' | 'g' }) => {
    const m = () => (q.k === 'k' ? p.d.kommen : p.d.gehen), fest = () => (q.k === 'k' ? p.d.kommenFest : p.d.gehenFest);
    const lage_ = () => lage(q.k, m()!, m()!)[0];
    return <Show when={m() != null && m()! >= a() && m()! <= b()}><span class="zs-linie" classList={{ v: !fest(), g: q.k === 'g' }} style={{ left: pz(lage_()) }}
      title={`${q.k === 'k' ? 'Kommen' : 'Gehen'} ${hm(lage_())}${fest() ? '' : ' (Vorschlag)'}${p.d.fest ? '' : ' – ziehen zum Ändern'}`}
      onPointerDown={(e) => ziehen(e, q.k, m()!, m()!, q.k)}><Show when={zug()?.key === q.k}><i class="zs-lab">{hm(lage_())}</i></Show></span></Show>;
  };
  const zehn = () => zehnStunden(p.d);
  // ein Kärtchen wird über diesem Strahl losgelassen
  const ueber = () => { const k = kartenZug(); if (!k || !oben) return false; const r = oben.getBoundingClientRect(); return k.x >= r.left && k.x <= r.right && k.y >= r.top - 10 && k.y <= r.bottom + 10; };
  const ablegen = () => {
    const k = kartenZug(); if (!k || !ueber() || p.d.fest) return;
    const f = frei(p.d, minute(k.x), k.karte.pause ? 30 : 60);
    if (!f) return;
    if (k.karte.pause) p.aktionen.pausen([...p.d.pausen, f], 'Pause eingetragen'); else p.aktionen.neu(f[0], f[1], k.karte.projekt, k.karte.art, k.karte.notiz);
  };
  ablageZiele.add(ablegen); onCleanup(() => ablageZiele.delete(ablegen));
  return (
    <div class="zs" classList={{ klein: !!p.klein, fest: p.d.fest }} onWheel={(e) => {
      if (!p.onAusschnitt) return;
      const quer = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (e.ctrlKey) { e.preventDefault(); p.onAusschnitt(zoomen(p.bereich, Math.exp(e.deltaY * 0.004), minute(e.clientX))); }
      else if (quer) { e.preventDefault(); const w = oben.getBoundingClientRect().width, d = (quer / w) * (b() - a()); p.onAusschnitt(ausschnitt(a() + d, b() + d)); }
    }}>
      <Show when={!p.klein}><div class="zs-stunden"><For each={stunden()}>{(s) => <span style={{ left: pz(s) }}>{s / 60}</span>}</For></div></Show>
      <div class="zs-zeile"><Show when={!p.klein}><small>Erfasst</small></Show>
        <div class="zs-bahn" data-tag={p.d.tag} classList={{ hoch: ueber() || (!!zug() && zug()!.key.startsWith('v') && zug()!.oben) || (zielTag() === p.d.tag && !zug()) }} ref={oben} onPointerDown={(e) => { if (!p.d.fest && !(e.target as HTMLElement).closest('.zs-b, .zs-linie')) lasso(e); }} onClick={leerKlick} aria-label={`Erfasst ${p.d.tag}`}>
          <Raster />
          <For each={p.d.pausen}>{([von, bis], i) => { const v = () => lage(`p${i()}`, von, bis); return <div class="zs-b zs-p" data-mark={`${p.d.tag}|p${i()}`} classList={{ mark: markiert().has(`${p.d.tag}|p${i()}`), vorgabe: !p.d.pausenFest, zieh: zug()?.key === `p${i()}` }} tabindex="0" role="button"
            style={{ left: pz(v()[0]), width: breite(v()[0], v()[1]) }} title={`Pause ${hm(v()[0])}–${hm(v()[1])} – ${p.d.pausenFest ? 'selbst gesetzt' : 'Vorgabe der Arbeitszeit'}; Klick: ändern, ziehen: verschieben`}
            onPointerDown={(e) => ziehen(e, `p${i()}`, von, bis, 'p', pauseKlick(i()))} onKeyDown={(e) => taste(e, () => p.aktionen.pausen(p.d.pausen.filter((_, k) => k !== i()), 'Pause entfernt'))}><Show when={!p.d.fest}><span class="zs-griff l" data-rand="links" title="Beginn ziehen" /><span class="zs-griff r" data-rand="rechts" title="Ende ziehen" /></Show><Show when={!p.klein}><span class="zs-n">☕</span></Show></div>; }}</For>
          <For each={p.d.eintraege}>{(e) => <Block e={e} key={`e${e.id}`} />}</For>
          <Show when={zug()?.key.startsWith('v') && zug()!.oben}>{(() => { const z = zug()!; return <div class="zs-b zs-vor" style={{ left: pz(z.von), width: breite(z.von, z.bis) }} />; })()}</Show>
          <Linie k="k" /><Linie k="g" />
          <Show when={zehn() != null && zehn()! >= a() && zehn()! <= b()}><span class="zs-zehn" style={{ left: pz(zehn()!) }} title={`10 Stunden Arbeitszeit um ${hm(zehn()!)} erreicht – Höchstgrenze nach § 3 ArbZG (Pausen nicht mitgezählt, mindestens 45 Minuten nach § 4)`}>{p.klein ? '' : '10 h'}</span></Show>
        </div>
      </div>
      <div class="zs-zeile"><Show when={!p.klein}><small>Vorschläge</small></Show>
        <div class="zs-bahn zs-vb" title="Vorschläge – nach oben ziehen oder ✓ in der Liste übernehmen; Rahmen aufziehen markiert mehrere (Enter übernimmt, Entf verwirft)" onPointerDown={(e) => { if (!p.d.fest && !(e.target as HTMLElement).closest('.zs-b')) lasso(e); }}>
          <Raster />
          <For each={p.d.vorschlaege}>{(v, i) => <Block e={v} key={`v${i()}`} vorschlag />}</For>
        </div>
      </div>
    </div>
  );
}

/** „Frei …“ als kleines Fenster (Wunsch 16.12.2026): Text tippen, darunter was im ganzen Büro schon frei eingetragen wurde (Baustein Vorschlagsliste) */
function FreiFenster(p: { onText: (t: string) => void; onZu: () => void }): JSX.Element {
  const [text, setText] = createSignal('');
  const [texte] = createResource(() => ruf<{ texte: { text: string; anzahl: number }[] }>('/api/zeiten/freitexte').then((r) => r.texte, () => []));
  const treffer = () => { const q = text().trim().toLocaleLowerCase('de'); return (texte() ?? []).filter((x) => x.text.toLocaleLowerCase('de').includes(q) && x.text.toLocaleLowerCase('de') !== q).slice(0, 8); };
  const v = vorschlagsliste({ eintraege: treffer, nehmen: (x: { text: string }) => p.onText(x.text) });
  const ok = () => { const t = text().trim(); if (t) p.onText(t); };
  return (
    <Dialog titel="Freier Eintrag" onAbbrechen={p.onZu}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!text().trim()} onClick={ok}>OK</button></>}>
      <div class="zs-frei-fenster">
        <input placeholder="z. B. Fortbildung, Akquise, Büroorga …" aria-label="Freier Text" value={text()} ref={fokus}
          onInput={(e) => { setText(e.currentTarget.value); v.getippt(); }} onFocus={v.oeffnen} onBlur={v.schliessen}
          onKeyDown={(e) => { if (v.taste(e)) return; if (e.key === 'Enter') { e.preventDefault(); ok(); } }} />
        <Show when={v.offen() && treffer().length}>
          <ul class="filter-vorschlaege" {...v.kasten} aria-label="Vorschläge aus dem Büro"><For each={treffer()}>{(x, i) => <li {...v.eintrag(i())}><span>{x.text}</span><span class="anzahl">{x.anzahl}</span></li>}</For></ul>
        </Show>
      </div>
    </Dialog>
  );
}
// Ablage: Kärtchen zum Hineinziehen (wie bisher) – eigene und heutige Projekte, Büro, Pause
const ablageZiele = new Set<() => void>();
/** frei: ein Feld wie das Kärtchen „Büro“ für eigenen Text – Enter legt ein Kärtchen dazu (Wunsch 14.12.2026) */
/** projektKarte: Knopf „＋ Projekt …“ – eigenes Kärtchen mit Projekt und Tätigkeit anlegen (das Fenster bringt die App mit) */
export function Ablage(p: { karten: Karte[]; frei?: (text: string) => void; projektKarte?: () => void }): JSX.Element {
  const [freiOffen, setFreiOffen] = createSignal(false);
  const zieh = (k: Karte) => (e: PointerEvent) => {
    if (e.button !== 0) return; e.preventDefault();
    setKartenZug({ karte: k, x: e.clientX, y: e.clientY });
    const mv = (ev: PointerEvent) => setKartenZug({ karte: k, x: ev.clientX, y: ev.clientY });
        ziehenAmFenster(mv, () => { for (const f of ablageZiele) f(); setKartenZug(null); }, e);
  };
  return <div class="zs-ablage" aria-label="In den Strahl ziehen"><small>In den Strahl ziehen:</small>
    <For each={p.karten}>{(k) => <span class="zs-karte" classList={{ pause: !!k.pause }} style={{ '--pf': k.pause ? 'var(--text-still)' : projektFarbe(k.projekt) }} onPointerDown={zieh(k)} title={`${k.titel} – in den Strahl ziehen`}><span class="zs-karte-text">{k.pause ? '☕ ' : ''}{k.titel}</span>
      <Show when={k.weg}><button type="button" class="zs-karte-weg" title={`„${k.titel}“ nicht mehr anbieten`} aria-label={`${k.titel} entfernen`} onPointerDown={(e) => e.stopPropagation()} onClick={() => k.weg!()}>×</button></Show></span>}</For>
    <Show when={p.frei}><button type="button" class="zs-karte zs-frei" title="Eigenes Kärtchen mit freiem Text – mit Vorschlägen aus dem ganzen Büro" onClick={() => setFreiOffen(true)}>Frei …</button></Show>
    <Show when={freiOffen() && p.frei}><FreiFenster onText={(t) => { p.frei!(t); setFreiOffen(false); }} onZu={() => setFreiOffen(false)} /></Show>
    <Show when={p.projektKarte}><button type="button" class="zs-karte zs-frei" title="Eigenes Kärtchen mit Projekt und Tätigkeit (z. B. A498 · LPh 5)" onClick={() => p.projektKarte!()}>＋ Projekt …</button></Show>
    <Show when={kartenZug()}>{(z) => <span class="zs-karte zs-geist" style={{ left: `${z().x}px`, top: `${z().y}px`, '--pf': z().karte.pause ? 'var(--text-still)' : projektFarbe(z().karte.projekt) }}>{z().karte.titel}</span>}</Show>
  </div>;
}
