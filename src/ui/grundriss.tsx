// Gebäudemodell → Grundriss (wie im bisherigen Bauportal): je Geschoss Wände, Fenster und Türen von oben aus dem 3D-Netz des Plans, dazu die
// Räume – blau, wenn der Raum im Raumbuch steht (Klick zeigt rechts seine Karte), grau, wenn nicht. Norden oben.
// Flächen zwischen den Wänden (vom IFC-Dienst ermittelt): bringt der Plan keine Räume mit, sind sie beim Einlesen Räume geworden; sonst steht eine
// Fläche ohne Raum gelb gestrichelt da („＋ Raum“ – Klick nimmt sie als Raum an). Entf am Raum: „Kein Raum“ oder „Schacht“ – das merkt sich
// das Geschoss, die Fläche bleibt auch beim nächsten Einlesen weg; grau gestrichelt, „Doch ein Raum“ im Kontextmenü holt sie zurück.
import { For, Show, createMemo, createSignal } from 'solid-js';
import { tasteAusFenster } from './baukasten/tasten';
import type { Mitte } from './baukasten/anpassung';
import type { Netz } from './baukasten/ansicht3d';
import { Dialog } from './baukasten/dialog';
import { NeuFenster } from './baukasten/detailkarte';
import { zeigeMenue, type Menuepunkt } from './baukasten/kontextmenue';
import { netzDerVersion } from './gebaeude3d';
import { holenText, merkenText } from './unterbau/speicher';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht } from './unterbau/abgleich';
import { hinweis } from './unterbau/meldungen';
import { modell, neueKennung } from './unterbau/api';
import { imVieleck, ohneRaumLesen, punktLesen, type OhneRaum } from '../module/gebaeudemodell/grundriss';
import type { Zeile } from '../kern/befehl';
import { LeereSeite } from './baukasten/leereseite';
import { nummerUndName } from '../kern/werttext';

type Dreiecke = { v: number[]; i: number[] };
/** Dreiecke von oben als SVG-Pfad (m, y nach unten = Norden oben); senkrechte Flächen fallen weg, alle gleich herum (sonst heben sie sich auf).
 *  nurOben: nur die nach oben zeigenden (Räume: die Unterseite läge sonst darüber und die Fläche zählte doppelt). */
function vonOben(teile: Dreiecke[], nurOben = false): { d: string; box: [number, number, number, number]; mitte: [number, number]; flaeche: number; drei: [number, number][][] } {
  let d = '', x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, sx = 0, sy = 0, sf = 0;
  const drei: [number, number][][] = [];
  for (const t of teile) for (let k = 0; k + 2 < t.i.length; k += 3) {
    const p = [t.i[k]!, t.i[k + 1]!, t.i[k + 2]!].map((n) => [t.v[n * 3]! / 100, -t.v[n * 3 + 1]! / 100] as [number, number]);
    const [a, b, c] = p as [[number, number], [number, number], [number, number]];
    const kr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(kr) < 1e-4 || (nurOben && kr > 0)) continue;   // im Bild ist y gespiegelt: oben im Modell = im Uhrzeigersinn
    const [q, r] = kr > 0 ? [b, c] : [c, b];
    d += `M${a[0].toFixed(2)} ${a[1].toFixed(2)}L${q[0].toFixed(2)} ${q[1].toFixed(2)}L${r[0].toFixed(2)} ${r[1].toFixed(2)}Z`;
    if (nurOben) drei.push([a, b, c]);
    for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const f = Math.abs(kr) / 2; sf += f; sx += ((a[0] + b[0] + c[0]) / 3) * f; sy += ((a[1] + b[1] + c[1]) / 3) * f;
  }
  return { d, box: [x0, y0, x1, y1], mitte: sf ? [sx / sf, sy / sf] : [0, 0], flaeche: nurOben ? sf : sf / 2, drei };
}
/** Umriss (m, Norden = +y) als SVG-Pfad im Bild (y gespiegelt). */
const umrissPfad = (u: number[][]) => 'M' + u.map(([x, y]) => `${x!.toFixed(2)} ${(-y!).toFixed(2)}`).join('L') + 'Z';
const zahl = (x: number) => x.toLocaleString('de-DE', { maximumFractionDigits: 2 });
const nameVon = (z: Zeile) => nummerUndName(z.werte) || 'Raum';

type Flaeche = NonNullable<Netz['flaechen']>[number];
type Stueck = { f: Flaeche; z?: Zeile; weg?: OhneRaum };

export function Grundriss(p: Mitte) {
  const version = () => String(p.fest().version ?? '');
  const [netz] = netzDerVersion(version);
  const [wahl, setWahl] = createSignal(holenText('bp.grundriss.geschoss') ?? '');
  const [flaecheGewaehlt, setFlaecheGewaehlt] = createSignal<string | null>(null);   // graue Fläche (kein Raum / Schacht): nur gewählt
  const [annehmen, setAnnehmen] = createSignal<Record<string, unknown> | null>(null);
  const [wegFrage, setWegFrage] = createSignal<{ s: Stueck } | null>(null);
  const geschosse = () => netz()?.geschosse ?? [];
  // ab Werk das Erdgeschoss (Ebene am nächsten an 0), sonst das gemerkte
  const geschoss = () => geschosse().find((g) => g.k === wahl()) ?? [...geschosse()].sort((a, b) => Math.abs(a.ebene) - Math.abs(b.ebene))[0];
  const waehlen = (k: string) => { setWahl(k); merkenText('bp.grundriss.geschoss', k); setFlaecheGewaehlt(null); };
  const raumVon = createMemo(() => new Map(p.alle().filter((z) => z.werte.kennung).map((z) => [String(z.werte.kennung), z])));
  // die Geschoss-Zeile der Version zum Geschoss des Plans (merkt sich die Flächen ohne Raum)
  const geschossZeile = () => { const g = geschoss(); return g ? lebende('geschoss').find((z) => z.werte.version === version() && z.werte.kennung === g.k) : undefined; };
  const ohneRaum = () => ohneRaumLesen(geschossZeile()?.werte.ohne_raum);
  const ohnePlanraeume = () => !(netz()?.raeume ?? []).length;   // der Plan bringt keine Räume mit: die Flächen sind die Räume
  const bild = createMemo(() => {
    const n: Netz | null | undefined = netz(), g = geschoss();
    if (!n || !g) return null;
    const art = (t: string) => vonOben(n.elemente.filter((e) => e.g === g.k && e.t === t));
    const waende = vonOben(n.elemente.filter((e) => e.g === g.k && (e.t === 'w' || e.t === 'x'))), fenster = art('f'), tueren = art('d');
    const raeume = (n.raeume ?? []).filter((r) => r.g === g.k).map((r) => ({ r, o: vonOben([r], true), z: raumVon().get(r.k) }));
    // Flächen: ein Raum des Plans darüber → der zählt; sonst der Raum aus der Fläche (Kennung oder Punkt), „kein Raum“/„Schacht“ oder frei
    const imPlanraum = (q: [number, number]) => raeume.some((x) => x.o.drei.some((t) => imVieleck([q[0], -q[1]], t)));
    const angenommen = p.alle().filter((z) => !z.werte.kennung && punktLesen(z.werte.punkt));
    const weg = ohneRaum();
    const stuecke: Stueck[] = (n.flaechen ?? []).filter((f) => f.g === g.k && !imPlanraum(f.p)).map((f) => ({
      f, z: raumVon().get(f.k) ?? angenommen.find((z) => imVieleck(punktLesen(z.werte.punkt)!, f.u)), weg: weg.find((w) => w.k === f.k || imVieleck(w.p, f.u)),
    }));
    const boxen = [waende, fenster, tueren, ...raeume.map((x) => x.o)].map((x) => x.box).filter((b) => isFinite(b[0]));
    if (!boxen.length) return { leer: true as const };
    const x0 = Math.min(...boxen.map((b) => b[0])), y0 = Math.min(...boxen.map((b) => b[1])), x1 = Math.max(...boxen.map((b) => b[2])), y1 = Math.max(...boxen.map((b) => b[3]));
    const rand = 1.2, w = x1 - x0 + 2 * rand, h = y1 - y0 + 2 * rand;
    return { leer: false as const, waende, fenster, tueren, raeume, stuecke, viewBox: `${(x0 - rand).toFixed(2)} ${(y0 - rand).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`, schrift: Math.max(0.28, Math.min(w, h) / 45) };
  });

  // nächste freie Raumnummer im Geschoss: die höchste „EG.03“ → „EG.04“
  const naechsteNummer = (): string => {
    const gz = geschossZeile(); if (!gz) return '';
    let vor = '', hoch = 0, breite = 2;
    for (const z of p.alle()) if (z.werte.geschoss === gz.id) {
      const m = /^(.*?)(\d+)$/.exec(String(z.werte.nummer ?? '')); if (!m) continue;
      if (Number(m[2]) >= hoch) { hoch = Number(m[2]); vor = m[1]!; breite = m[2]!.length; }
    }
    return hoch ? vor + String(hoch + 1).padStart(breite, '0') : '';
  };
  const raumAnnehmen = (f: Flaeche) => {
    const gz = geschossZeile(); if (!gz) return;
    setAnnehmen({ ...p.fest(), geschoss: gz.id, nummer: naechsteNummer(), name: '', flaeche: f.f, umfang: f.l ?? null, hoehe: f.h, punkt: f.p.join(',') });
  };
  const ohneRaumSetzen = (l: OhneRaum[]) => ({ objekt: 'geschoss', art: 'aendern' as const, objektId: geschossZeile()!.id, werte: { ohne_raum: l.length ? JSON.stringify(l) : '' } });
  const wegNehmen = (s: Stueck, art: OhneRaum['art']) => {
    const text = `${s.z ? `„${nameVon(s.z)}“` : 'Fläche'} ist ${art === 'schacht' ? 'ein Schacht' : 'kein Raum'}`;
    ausfuehrenMehrere([ohneRaumSetzen([...ohneRaum().filter((w) => w.k !== s.f.k), { k: s.f.k, p: s.f.p, art }]), ...(s.z ? [{ objekt: 'raum', art: 'loeschen' as const, objektId: s.z.id }] : [])], text);
    setWegFrage(null); setFlaecheGewaehlt(s.f.k); p.onWahl(null);
  };
  const dochRaum = (s: Stueck) => {
    const l = ohneRaum().filter((w) => w.k !== s.weg!.k);
    const gz = geschossZeile()!;
    // ohne Räume im Plan war die Fläche ein ermittelter Raum: derselbe Raum kommt zurück (mit allem, was an ihm eingetragen war), sonst ein neuer
    // mit der Kennung der Fläche – so findet ihn das nächste Einlesen
    const alt = Object.values(sicht.raum ?? {}).find((z) => z.geloescht && z.werte.version === version() && z.werte.kennung === s.f.k);
    ausfuehrenMehrere([ohneRaumSetzen(l), ...(!ohnePlanraeume() ? [] : alt ? [{ objekt: 'raum', art: 'wiederherstellen' as const, objektId: alt.id }] : [{ objekt: 'raum', art: 'anlegen' as const, objektId: neueKennung(),
      werte: { ...p.fest(), geschoss: gz.id, kennung: s.f.k, nummer: naechsteNummer(), name: 'Raum', flaeche: s.f.f, umfang: s.f.l ?? null, hoehe: s.f.h, punkt: s.f.p.join(',') } }])], 'Fläche ist wieder ein Raum');
    setFlaecheGewaehlt(null);
  };
  /** Entf am gewählten Raum: aus dem Plan → bitte dort; ermittelt oder angenommen → „Kein Raum“ / „Schacht“ (angenommen: nur weg). */
  const entfernen = (s: Stueck | undefined, planraum?: Zeile) => {
    if (planraum) { hinweis(`„${nameVon(planraum)}“ steht so im Plan – bitte dort ändern und den Plan neu einlesen.`); return; }
    if (!s || s.weg) return;
    if (s.z && !s.z.werte.kennung) { ausfuehren({ objekt: 'raum', art: 'loeschen', objektId: s.z.id }, `Raum „${nameVon(s.z)}“ entfernen`); p.onWahl(null); return; }
    setWegFrage({ s });
  };
  const gewaehltesStueck = () => { const b = bild(); return b && !b.leer ? b.stuecke.find((s) => (s.z && s.z.id === p.gewaehlt()) || (!s.z && s.weg && s.f.k === flaecheGewaehlt())) : undefined; };
  const gewaehlterPlanraum = () => { const b = bild(); return b && !b.leer ? b.raeume.find((x) => x.z && x.z.id === p.gewaehlt())?.z : undefined; };
  const taste = (e: KeyboardEvent) => { if (e.key === 'Delete' && !tasteAusFenster(e)) { e.preventDefault(); entfernen(gewaehltesStueck(), gewaehlterPlanraum()); } };
  const menue = (e: MouseEvent, s: Stueck) => {
    e.preventDefault();
    const punkte: Menuepunkt[] = s.weg ? [{ titel: 'Doch ein Raum', tun: () => dochRaum(s) }]
      : s.z ? [{ titel: 'Karte zeigen', tun: () => p.onWahl(s.z!.id) }, { titel: s.z.werte.kennung ? 'Kein Raum / Schacht …' : 'Raum entfernen', kuerzel: 'Entf', gefahr: true, tun: () => entfernen(s) }]
      : [{ titel: '＋ Als Raum annehmen …', tun: () => raumAnnehmen(s.f) }, { titel: 'Kein Raum / Schacht …', gefahr: true, tun: () => setWegFrage({ s }) }];
    zeigeMenue(e, punkte);
  };
  const klick = (s: Stueck) => {
    if (s.z) { setFlaecheGewaehlt(null); p.onWahl(s.z.id); return; }
    if (s.weg) { setFlaecheGewaehlt(s.f.k); p.onWahl(null); return; }   // grau: nur wählen – „Doch ein Raum“ steht im Kontextmenü
    raumAnnehmen(s.f);
  };

  return (
    <div class="grundriss" tabindex="0" onKeyDown={taste}>
      <Show when={netz.state !== 'errored'} fallback={<p class="still-text">{String((netz.error as Error)?.message ?? 'Der Grundriss lässt sich nicht laden.')}</p>}>
        <Show when={netz()} fallback={<Show when={netz.state === 'ready'} fallback={<p class="still-text">Grundriss wird geladen …</p>}>
          <LeereSeite titel="Noch kein Grundriss"><p class="still-text">Den Grundriss gibt es mit einem eingelesenen Plan: „IFC einlesen“ in der Menüleiste. Nach dem Einlesen rechnet der IFC-Dienst ihn nebenher – er erscheint dann hier von selbst.</p></LeereSeite></Show>}>
          <div class="grundriss-kopf">
            <div class="auswahl" role="tablist" aria-label="Geschoss">
              <For each={geschosse()}>{(g) => <button type="button" role="tab" aria-selected={geschoss()?.k === g.k} classList={{ aktiv: geschoss()?.k === g.k }} onClick={() => waehlen(g.k)}>{g.name}</button>}</For>
            </div>
            <Show when={bild() && !bild()!.leer && !(bild() as { raeume: unknown[]; stuecke: unknown[] }).raeume.length && !(bild() as { stuecke: unknown[] }).stuecke.length}><span class="still-text klein-text">In diesem Geschoss gibt es keine geschlossenen Flächen zwischen den Wänden.</span></Show>
          </div>
          <Show when={bild()} keyed>{(b) => b.leer ? <p class="still-text">In diesem Geschoss ist im Plan nichts mit Grundriss.</p> : (
            <svg class="grundriss-bild" viewBox={b.viewBox} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Grundriss ${geschoss()?.name ?? ''}`}>
              <For each={b.raeume}>{(x) => (
                <g class="gr-raum" classList={{ frei: !x.z, an: !!x.z && p.gewaehlt() === x.z.id }} data-raum={x.r.k} onClick={() => { if (x.z) { setFlaecheGewaehlt(null); p.onWahl(x.z.id); } }}>
                  <title>{x.z ? `${nameVon(x.z)} – ${zahl(x.o.flaeche)} m²` : 'Raum aus dem Plan, nicht im Raumbuch'}</title>
                  <path d={x.o.d} />
                  <text x={x.o.mitte[0]} y={x.o.mitte[1]} font-size={String(b.schrift)} text-anchor="middle" dominant-baseline="middle">{x.z ? String(x.z.werte.nummer || x.z.werte.name || '') : ''}</text>
                </g>
              )}</For>
              <For each={b.stuecke}>{(s) => (
                <g class={s.z ? 'gr-raum' : 'gr-flaeche'} classList={{ weg: !s.z && !!s.weg, an: s.z ? p.gewaehlt() === s.z.id : flaecheGewaehlt() === s.f.k }} data-flaeche={s.f.k}
                  onClick={() => klick(s)} onContextMenu={(e) => menue(e, s)}>
                  <title>{s.z ? `${nameVon(s.z)} – ${zahl(Number(s.z.werte.flaeche) || s.f.f)} m²${s.z.werte.kennung ? ' (aus den Wänden ermittelt)' : ' (angenommen)'} – Entf: ${s.z.werte.kennung ? 'kein Raum / Schacht' : 'Raum entfernen'}`
                    : s.weg ? `${s.weg.art === 'schacht' ? 'Schacht' : 'Kein Raum'} – ${zahl(s.f.f)} m² · „Doch ein Raum“ im Kontextmenü` : `Fläche ohne Raum – ${zahl(s.f.f)} m² · Klick nimmt sie als Raum an`}</title>
                  <path d={umrissPfad(s.f.u)} />
                  <text x={s.f.p[0]} y={-s.f.p[1]} font-size={String(b.schrift)} text-anchor="middle" dominant-baseline="middle">
                    {s.z ? String(s.z.werte.nummer || s.z.werte.name || '') : s.weg ? (s.weg.art === 'schacht' ? 'Schacht' : '') : '＋ Raum'}</text>
                </g>
              )}</For>
              <path class="gr-wand" d={b.waende.d} /><path class="gr-fenster" d={b.fenster.d} /><path class="gr-tuer" d={b.tueren.d} />
            </svg>)}
          </Show>
        </Show>
      </Show>
      <Show when={annehmen()}>{(start) => <NeuFenster modell={modell('raum')} start={start() as never} verborgen={[...Object.keys(p.fest()), 'geschoss', 'punkt', 'kennung']}
        unter="Fläche zwischen den Wänden als Raum annehmen – steht dann im Raumbuch" onZu={(id) => { setAnnehmen(null); if (id) p.onWahl(id); }} />}</Show>
      <Show when={wegFrage()}>{(w) => (
        <Dialog titel={`${w().s.z ? `„${nameVon(w().s.z!)}“` : 'Die Fläche'} (${zahl(w().s.f.f)} m²) ist kein Raum?`} onAbbrechen={() => setWegFrage(null)}
          knoepfe={<><button class="knopf" data-abbrechen onClick={() => setWegFrage(null)}>Abbrechen</button>
            <button class="knopf" onClick={() => wegNehmen(w().s, 'schacht')}>Schacht</button>
            <button class="knopf haupt gefahr" onClick={() => wegNehmen(w().s, 'kein')}>Kein Raum</button></>}>
          <p>Die Fläche zählt dann nicht mehr bei Räumen und Raumbuch – auch nicht, wenn der Plan neu eingelesen wird. „Doch ein Raum“ im Kontextmenü holt sie zurück.</p>
        </Dialog>)}</Show>
    </div>
  );
}
