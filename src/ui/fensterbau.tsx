// Baustein Fensterbau (Entscheidung 06.12.2026, wie Schüco Polyplan) in der Karte einer Zeile der Fenster- & Türliste: Elementtyp, Form,
// Teilungsvorlage, dann Feld für Feld – anklicken, Öffnungsart, Füllung (Glas/Paneel), Sprossen, senkrecht/waagerecht teilen,
// Teilung aufheben, Stulp, Feldmaß; Pfosten und Kämpfer mit der Maus ziehen. Gespeichert wird der Aufbau als ein Befehl (Rückgängig).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { ARTEN, ARTEN_JE_TYP, FORMEN, LA_TITEL, SPROSSEN, TYPEN, aufbauVon, vorlagenFuer, aufheben, blattAendern, blaetter, feldMass, fensterMasse, finde, istBlatt, ohneIds, stulpMoeglich,
  stulpUm, teilen, typSetzen, typenZurArt, zeichne, type Art, type Aufbau, type Form, type Massziel, type Typ, type Zeichnung } from '../module/ava/fensterbau';
import { ausfuehren } from './unterbau/abgleich';
import { ElementZubehoer } from './fensterzubehoer';
import { istFensterArt } from '../module/ava/tueren';
import { darf } from './unterbau/api';

/** Die Zeichnung als SVG-Elemente; mit felder/pfosten anklickbar bzw. ziehbar. */
export function FensterAnsicht(p: { z: Zeichnung; kennung: string; hoehe?: number; gewaehlt?: string; onFeld?: (id: string) => void;
  onZiehen?: (e: PointerEvent, x: Zeichnung['pfosten'][number]) => void; onMass?: (ziel: Massziel, mm: number) => void; titel: string }): JSX.Element {
  const clip = () => `fb-${p.kennung}`;
  let platz!: HTMLDivElement;
  // Maß der Kette direkt ändern (Wunsch 07.12.2026): Klick auf die Zahl → Eingabe an ihrer Stelle; Enter oder Verlassen übernimmt, Esc verwirft
  const [bearb, setBearb] = createSignal<{ ziel: Massziel; x: number; y: number } | null>(null);
  const oeffnen = (e: MouseEvent, ziel: Massziel) => { const r = (e.currentTarget as SVGTextElement).getBoundingClientRect(), o = platz.getBoundingClientRect();
    setBearb({ ziel, x: r.left + r.width / 2 - o.left, y: r.top + r.height / 2 - o.top }); };
  const fertig = (el: HTMLInputElement, uebernehmen: boolean) => { const b = bearb(); if (!b) return; setBearb(null);
    const v = Math.round(Number(el.value.replace(',', '.'))); if (uebernehmen && v > 0 && v !== Math.round(b.ziel.mm)) p.onMass!(b.ziel, v); };
  return (
    <div class="fb-ansicht-platz" ref={platz}>
      <svg viewBox={`0 0 ${p.z.breite} ${p.z.hoehe}`} width="100%" height={p.hoehe ?? p.z.hoehe} role="img" aria-label={p.titel} class="fb-ansicht">
        <defs><clipPath id={clip()}><path d={p.z.innen} /></clipPath></defs>
        <For each={p.z.rahmen}>{(x) => <path d={x.d} fill={x.fill} stroke="#333" stroke-width={x.sw} />}</For>
        <g clip-path={`url(#${clip()})`}>
          <For each={p.z.flaechen}>{(x) => <path d={x.d} fill={x.fill} stroke="#333" stroke-width={x.sw} />}</For>
          <For each={p.z.symbole}>{(l) => <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={l.farbe} stroke-width={l.sw} />}</For>
          <Show when={p.onFeld}><For each={p.z.felder}>{(f) => <rect x={f.x} y={f.y} width={f.w} height={f.h} class="fb-feld" classList={{ an: p.gewaehlt === f.id }}
            onClick={() => p.onFeld!(f.id)}><title>{`Feld ${f.nr}`}</title></rect>}</For></Show>
        </g>
        <For each={p.z.linien}>{(l) => <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#333" stroke-width={l.sw} />}</For>
        <For each={p.z.texte}>{(t) => <text x={t.x} y={t.y} font-size={String(t.size)} text-anchor="middle" transform={t.drehen || undefined} font-weight={String(t.gewicht)} fill="#1e1e1e"
          class={p.onMass && t.mass ? 'fb-masszahl' : undefined} onClick={p.onMass && t.mass ? (e) => oeffnen(e, t.mass!) : undefined}>{t.t}<Show when={p.onMass && t.mass}><title>Klicken: Maß ändern</title></Show></text>}</For>
        <Show when={p.onZiehen}><For each={p.z.pfosten}>{(x) => <rect x={x.x} y={x.y} width={x.w} height={x.h} class="fb-pfosten" classList={{ senkrecht: x.richtung === 'v' }}
          onPointerDown={(e) => p.onZiehen!(e, x)}><title>Ziehen: Pfosten verschieben</title></rect>}</For></Show>
      </svg>
      <Show when={bearb()}>{(b) => (
        <input type="number" step="10" class="fb-zahl fb-masseingabe" aria-label="Maß in mm" style={{ left: `${b().x}px`, top: `${b().y}px` }} value={Math.round(b().ziel.mm)}
          ref={(el) => queueMicrotask(() => { el.focus(); el.select(); })}
          onKeyDown={(e) => { if (e.key === 'Enter') fertig(e.currentTarget, true); else if (e.key === 'Escape') { e.stopPropagation(); fertig(e.currentTarget, false); } }}
          onBlur={(e) => fertig(e.currentTarget, true)} />)}</Show>
    </div>
  );
}

/** Eine Zeile zum Anklicken: Titel und Auswahl als Chips – auch für den Türbauer (ui/tuerbau.tsx). */
export function Wahl<T extends string>(p: { titel: string; werte: [T, string][]; wert: T; gesperrt?: boolean; onWert: (w: T) => void }): JSX.Element {
  return (
    <div class="fb-zeile"><span class="fb-titel">{p.titel}</span>
      <div class="wahl-chips" role="radiogroup" aria-label={p.titel}>
        <For each={p.werte}>{([w, t]) => <button type="button" role="radio" aria-checked={p.wert === w} classList={{ aktiv: p.wert === w }} disabled={p.gesperrt} onClick={() => p.onWert(w)}>{t}</button>}</For>
      </div>
    </div>
  );
}

/** Gewähltes Feld und Entwurf beim Ziehen je Element – gemeinsam für die Ansicht (links neben den Angaben) und die Werkzeuge (bei den Maßen). */
const zustaende = new Map<string, { sel: () => string | null; setSel: (v: string | null) => void; entwurf: () => Aufbau | null; setEntwurf: (v: Aufbau | null) => void }>();
function zustand(id: string) {
  let x = zustaende.get(id);
  if (!x) { const [sel, setSel] = createSignal<string | null>(null), [entwurf, setEntwurf] = createSignal<Aufbau | null>(null); x = { sel, setSel, entwurf, setEntwurf }; zustaende.set(id, x); }
  return x;
}

/** Rechenweg eines Elements – einmal für Ansicht und Werkzeuge. */
function fensterLogik(p: { zeile: Zeile }) {
  const darfIch = () => darf('tuer', 'schreiben');
  const gespeichert = createMemo(() => aufbauVon(p.zeile.werte));
  const zu = createMemo(() => zustand(p.zeile.id));
  const entwurf = () => zu().entwurf(), setEntwurf = (v: Aufbau | null) => zu().setEntwurf(v);   // während des Ziehens: erst beim Loslassen gespeichert
  const a = () => entwurf() ?? gespeichert();
  const b = () => fensterMasse(p.zeile.werte).b, h = () => fensterMasse(p.zeile.werte).h;
  const sel = () => zu().sel(), setSel = (v: string | null) => zu().setSel(v);
  const bauarten = () => { const l = typenZurArt(p.zeile.werte.art); return l.includes(a().typ) ? l : [...l, a().typ]; };
  const z = createMemo(() => zeichne(a(), b(), h(), 420, 380, true));
  const fsel = () => { const L = blaetter(a().feld); return L.find((x) => x.id === sel())?.id ?? L[0]!.id; };
  const fund = () => finde(a().feld, fsel());
  const blatt = () => { const k = fund()?.k; return k && istBlatt(k) ? k : null; };
  // Haustür: der Anschlag der Liste (DIN L/R) folgt dem ersten Türflügel – eine Stelle, an der er gewählt wird
  const din = (n: Aufbau): Record<string, string> => { if (n.typ !== 'haustuer') return {}; const t = blaetter(n.feld).find((x) => x.art === 'tuer_l' || x.art === 'tuer_r'); return t ? { din: t.art === 'tuer_r' ? 'DIN R' : 'DIN L' } : {}; };
  const speichern = ({ blatt: _blatt, klingel: _klingel, ...n }: Aufbau, titel: string) => ausfuehren({ objekt: 'tuer', art: 'aendern', objektId: p.zeile.id, werte: { aufbau: JSON.stringify(n), ...din(n) } }, `${String(p.zeile.werte.nr || 'Element')}: ${titel}`);
  const vorlageAn = (v: ReturnType<typeof vorlagenFuer>[number]) => JSON.stringify(ohneIds(v.bau(a().typ, h()))) === JSON.stringify(ohneIds(a().feld));
  // Feldmaß: Breite (senkrecht geteilt) bzw. Höhe (waagerecht) des gewählten Felds in seiner Teilung
  const mass = () => {
    const e = fund()?.eltern; if (!e) return null;
    const i = e.teile.findIndex((x) => x.k.id === fsel()), s = e.teile.reduce((x, y) => x + y.g, 0) || 1, laenge = z().laengen[e.id] ?? 0;
    return { e, i, laenge, mm: Math.round(laenge * e.teile[i]!.g / s), titel: e.t === 'v' ? 'Breite des Felds' : 'Höhe des Felds' };
  };
  const massSetzen = (mm: number) => { const m = mass(); if (m && mm > 0) speichern(feldMass(a(), m.e.id, m.i, mm, m.laenge), 'Feldmaß'); };
  /** Maß aus der Maßkette: Breite/Höhe des Elements oder ein Teil der obersten Teilung (ohne Rahmen bzw. halben Pfosten = Feldmaß). */
  const massAendern = (ziel: Massziel, mm: number) => {
    if (!darfIch()) return;
    if (ziel.art === 'teil') speichern(feldMass(a(), ziel.teilung, ziel.i, mm - ziel.rand, ziel.laenge), 'Maß der Teilung');
    else ausfuehren({ objekt: 'tuer', art: 'aendern', objektId: p.zeile.id, werte: { [ziel.art]: mm } }, `${String(p.zeile.werte.nr || 'Element')}: ${ziel.art === 'b' ? 'Breite' : 'Höhe'}`);
  };
  // Pfosten ziehen: der Nachbar gleicht aus; ein Befehl beim Loslassen
  const ziehen = (e: PointerEvent, x: Zeichnung['pfosten'][number]) => {
    if (!darfIch()) return;
    e.preventDefault();
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!, faktor = svg.viewBox.baseVal.width / svg.getBoundingClientRect().width;
    const start = x.richtung === 'v' ? e.clientX : e.clientY, a0 = a(), r = finde(a0.feld, x.teilung), laenge = z().laengen[x.teilung] ?? 0, s0 = z().massstab;
    if (!r || istBlatt(r.k)) return;
    const summe = r.k.teile.reduce((u, v) => u + v.g, 0) || 1, ist = laenge * r.k.teile[x.i]!.g / summe;
    const weiter = (ev: PointerEvent) => setEntwurf(feldMass(a0, x.teilung, x.i, ist + ((x.richtung === 'v' ? ev.clientX : ev.clientY) - start) * faktor / s0, laenge));
    const los = () => { window.removeEventListener('pointermove', weiter); window.removeEventListener('pointerup', los); const n = entwurf(); setEntwurf(null); if (n) speichern(n, 'Pfosten verschoben'); };
    window.addEventListener('pointermove', weiter); window.addEventListener('pointerup', los);
  };
  return { darfIch, a, b, h, sel, setSel, bauarten, z, fsel, fund, blatt, speichern, vorlageAn, mass, massSetzen, massAendern, ziehen };
}

/** Ergebnis links neben den Angaben (Entscheidung 07.12.2026): Ansicht mit Maßkette, darunter die Kennzahlen; Felder anklicken wählt das Feld für die Werkzeuge. */
export function FensterErgebnis(p: { zeile: Zeile }): JSX.Element {
  const l = fensterLogik(p);
  const oeffnungen = () => [...new Set(blaetter(l.a().feld).map((k) => ARTEN[k.art]))].join(' / ');
  const flaeche = () => (l.b() * l.h() / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 2 });
  return (
    <section class="fb-ergebnis" aria-label="Ansicht des Elements">
      <FensterAnsicht z={l.z()} kennung={`g${p.zeile.id}`} gewaehlt={l.fsel()} onFeld={l.setSel} onZiehen={l.darfIch() ? l.ziehen : undefined} onMass={l.darfIch() ? l.massAendern : undefined} titel={`Ansicht ${String(p.zeile.werte.nr ?? '')} von innen`} />
      <div class="fb-kennzahlen">
        <div><span>Breite × Höhe</span><b>{l.b().toLocaleString('de-DE')} × {l.h().toLocaleString('de-DE')} mm</b></div>
        <div><span>Öffnung</span><b>{oeffnungen()}</b></div>
        <div><span>Fläche</span><b>{flaeche()} m²</b></div>
      </div>
      <p class="still-text klein-text">Feld anklicken zum Bearbeiten; Pfosten und Kämpfer mit der Maus ziehen, Maße der Kette anklicken und eintippen. Spitze des Öffnungszeichens zur Griffseite, „+“ = Festverglasung.</p>
    </section>
  );
}

/** Werkzeuge bei den Maßen: Bauart, Form, Teilung und das gewählte Feld. */
export function Fensterbau(p: { zeile: Zeile }): JSX.Element {
  const { darfIch, a, b, h, setSel, bauarten, z, fsel, fund, blatt, speichern, vorlageAn, mass, massSetzen } = fensterLogik(p);
  return (
    <section class="fensterbau" aria-label="Fensterbau">
      <h3 class="fb-kopf">Ansicht und Teilung <small class="still-text">von innen gesehen</small></h3>
      {/* Bauart nur, wenn zur Art mehrere passen (Wunsch 07.12.2026) – eine früher gewählte, unpassende bleibt sichtbar */}
      <Show when={bauarten().length > 1}>
        <Wahl titel="Bauart" werte={bauarten().map((t) => [t, TYPEN[t]] as [Typ, string])} wert={a().typ} gesperrt={!darfIch()} onWert={(t) => speichern(typSetzen(a(), t), 'Bauart')} />
      </Show>
      <Wahl titel="Form" werte={Object.entries(FORMEN) as [Form, string][]} wert={a().form} gesperrt={!darfIch()} onWert={(f) => speichern({ ...a(), form: f, fm: undefined }, 'Form')} />
      <Show when={a().form === 'schraeg' || a().form === 'segment'}>
        <label class="fb-zeile"><span class="fb-titel">{a().form === 'schraeg' ? 'Höhe links (mm)' : 'Stichhöhe (mm)'}</span>
          <input type="number" step="10" class="fb-zahl" value={a().fm ?? (a().form === 'schraeg' ? Math.round(h() * 0.6) : Math.round(b() / 6))} disabled={!darfIch()}
            onChange={(e) => { const v = Number(e.currentTarget.value); if (v > 0) speichern({ ...a(), fm: v }, 'Formmaß'); }} /></label>
      </Show>
      <div class="fb-zeile"><span class="fb-titel">Teilung</span>
        <div class="fb-vorlagen">
          <For each={vorlagenFuer(a().typ)}>{(v) => { const bild = zeichne({ typ: a().typ, form: 'rechteck', feld: v.bau(a().typ, 1400) }, 1200, 1400, 40, 40);
            return <button type="button" class="fb-vorlage" classList={{ aktiv: vorlageAn(v) }} title={v.titel} aria-label={`Teilung ${v.titel}`} disabled={!darfIch()}
              onClick={() => { setSel(null); speichern({ ...a(), feld: v.bau(a().typ, h()) }, `Teilung ${v.titel}`); }}>
              <FensterAnsicht z={bild} kennung={`v${v.k}`} hoehe={40} titel={v.titel} /><span>{v.titel}</span></button>; }}</For>
        </div>
      </div>
      <Show when={blatt()}>{(k) => (
        <div class="fb-feldkarte">
          <b>Feld {z().felder.find((f) => f.id === fsel())?.nr ?? 1}</b>
          <Wahl titel="Öffnungsart" werte={ARTEN_JE_TYP[a().typ].map((x) => [x, ARTEN[x]] as [Art, string])} wert={k().art} gesperrt={!darfIch()} onWert={(w) => speichern(blattAendern(a(), k().id, { art: w }), 'Öffnungsart')} />
          {/* Haustür (09.12.2026): nur die Wahl, die zum Feld passt – Türflügel: Türblatt mit Lichtausschnitt und Briefeinwurf oder Ganzglas;
              festes Feld: Glas, Paneel oder Briefkastenanlage mit Fächern. Fenster wie bisher: Glas oder Paneel, dazu Sprossen. */}
          <Show when={a().typ === 'haustuer' && (k().art === 'tuer_l' || k().art === 'tuer_r')} fallback={
            <Wahl titel="Füllung" werte={a().typ === 'haustuer' ? [['glas', 'Glas'], ['paneel', 'Paneel'], ['brief', 'Briefkastenanlage']] : [['glas', 'Glas'], ['paneel', 'Paneel']]} wert={k().fuell ?? 'glas'} gesperrt={!darfIch()}
              onWert={(w) => speichern(blattAendern(a(), k().id, { fuell: w === 'paneel' || w === 'brief' ? w : undefined, bk: w === 'brief' ? k().bk ?? 1 : undefined }), 'Füllung')} />}>
            <Wahl titel="Türblatt" werte={[['', 'Türblatt'], ['glas', 'Ganzglas']]} wert={k().fuell === 'glas' ? 'glas' : ''} gesperrt={!darfIch()} onWert={(w) => speichern(blattAendern(a(), k().id, { fuell: w === 'glas' ? 'glas' : undefined }), 'Türblatt')} />
            <Show when={k().fuell !== 'glas'}>
              <Wahl titel="Lichtausschnitt" werte={[['', 'ohne'], ...Object.entries(LA_TITEL)] as [string, string][]} wert={k().la ?? ''} gesperrt={!darfIch()} onWert={(w) => speichern(blattAendern(a(), k().id, { la: w || undefined }), 'Lichtausschnitt')} />
              <Wahl titel="Briefeinwurf im Türblatt" werte={[['', 'ohne'], ['ja', 'mit Briefeinwurf']]} wert={k().einwurf ? 'ja' : ''} gesperrt={!darfIch()} onWert={(w) => speichern(blattAendern(a(), k().id, { einwurf: w === 'ja' || undefined }), 'Briefeinwurf')} />
            </Show>
          </Show>
          <Show when={k().fuell === 'brief'}>
            <label class="fb-zeile"><span class="fb-titel">Anzahl Brieffächer</span><input type="number" min="1" step="1" class="fb-zahl" value={k().bk ?? 1} disabled={!darfIch()}
              onChange={(e) => { const v = Math.max(1, Math.round(Number(e.currentTarget.value) || 1)); speichern(blattAendern(a(), k().id, { bk: v }), 'Brieffächer'); }} /></label>
          </Show>
          <Show when={a().typ !== 'haustuer' && k().fuell !== 'paneel'}>
            <Wahl titel="Sprossen" werte={SPROSSEN as [string, string][]} wert={k().sprossen ?? ''} gesperrt={!darfIch()} onWert={(w) => speichern(blattAendern(a(), k().id, { sprossen: w || undefined }), 'Sprossen')} />
          </Show>
          <Show when={darfIch()}>
            <div class="fb-knoepfe">
              <button type="button" class="knopf klein" onClick={() => speichern(teilen(a(), k().id, 'v'), 'Feld senkrecht geteilt')}>Senkrecht teilen</button>
              <button type="button" class="knopf klein" onClick={() => speichern(teilen(a(), k().id, 'h'), 'Feld waagerecht geteilt')}>Waagerecht teilen</button>
              <Show when={fund()?.eltern}><button type="button" class="knopf klein" onClick={() => { setSel(null); speichern(aufheben(a(), k().id), 'Teilung aufgehoben'); }}>Teilung aufheben</button></Show>
              <Show when={stulpMoeglich(a(), k().id)}><button type="button" class="knopf klein" aria-pressed={!!fund()?.eltern?.stulp} classList={{ haupt: !!fund()?.eltern?.stulp }}
                onClick={() => speichern(stulpUm(a(), k().id), 'Stulp')}>Stulp (ohne Pfosten)</button></Show>
            </div>
            <Show when={mass()}>{(m) => (
              <div class="fb-mass"><span>{m().titel}</span>
                <button type="button" class="knopf klein" aria-label="50 mm weniger" onClick={() => massSetzen(m().mm - 50)}>−</button>
                <input type="number" step="10" class="fb-zahl" aria-label={m().titel} value={m().mm} onChange={(e) => massSetzen(Number(e.currentTarget.value))} />
                <button type="button" class="knopf klein" aria-label="50 mm mehr" onClick={() => massSetzen(m().mm + 50)}>+</button>
                <span class="still-text">mm – der Nachbar gleicht aus</span></div>)}</Show>
          </Show>
        </div>)}</Show>
      <Show when={!p.zeile.werte.art || istFensterArt(p.zeile.werte.art)}><ElementZubehoer zeile={p.zeile} /></Show>   {/* Fensterbank, Rollladen … nur bei Fenstern */}
    </section>
  );
}
