// Startseite wie bisher: App-Kacheln und Widgets („Zu tun“, Bauzeitenplan, Bautagebuch) auf einem Raster, je Person und Gerät
// eingerichtet. Am Rechner „✎ Startseite einrichten“ – ziehen, an der Ecke ↘ die Größe ändern, ✕ ausblenden, „＋ App / Widget“ holt
// zurück, Haken „PC“/„Handy“ je Teil; am Handy lange drücken (dann wackeln die Kacheln), ziehen zum Umsortieren, ⤢ Größe.
// Gespeichert wird in der eigenen Darstellung (design_wahl, start_pc / start_handy) – als Befehl, also mit Rückgängig.
// Die Rechnung steckt in module/verwaltung/startraster.ts.
import type { Zeile } from '../kern/befehl';
import { For, Show, createMemo, createSignal, onCleanup, type JSX } from 'solid-js';
import { SPALTEN, STUFE_TITEL, artVon, einreihen, groesse, layout, naechsteStufe, nurAuf, projektFest, rasterLesen, sichtbar, stufeVon, verschieben, zumSpeichern,
  type Geraet, type Teil } from '../module/verwaltung/startraster';
import { AppSymbol, Zeichen } from './baukasten/zeichen';
import { zeigeMenueUnter, type Menuepunkt } from './baukasten/kontextmenue';
import { ZuTun } from './allesoffen';
import { HeuteZeile } from './zeiten';
import { BauzeitWidget, HonorarWidget, KostenWidget, TagebuchWidget, projektName } from './startkacheln';
import { handy } from './unterbau/geraet';
import { meineDarstellungSetzen, meineWahl } from './unterbau/design';
import { rueckgaengig, verlauf, wiederholen } from './unterbau/abgleich';
import { darf, ich } from './unterbau/api';
import { lebende } from './unterbau/abgleich';
import { Auswahlliste } from './baukasten/auswahlliste';

export interface StartApp { id: string; name: string; beschreibung: string; zeichen?: string; kacheln?: { ansicht: string; titel: string; beschreibung: string; zeichen: string }[] }
interface Stueck { id: string; titel: string; projekt?: string; zeichen?: string; app: string; ansicht?: string; text?: string; widget?: (p: { onApp: (modul: string, ansicht?: string) => void }) => JSX.Element }

const ZEILE = 64, LUECKE = 10, LANG = 450;   // wie bisher: Zeile 64 px, Abstand 10 px, lange drücken 450 ms

export function Startseite(p: { name: string; apps: StartApp[]; projekt?: string; onApp: (modul: string, ansicht?: string) => void; onSuche: () => void }) {
  const geraet = (): Geraet => (handy() ? 'handy' : 'pc');
  const feld = () => (geraet() === 'handy' ? 'start_handy' : 'start_pc');
  const hat = (id: string) => p.apps.some((a) => a.id === id);
  const gespeichert = () => rasterLesen(meineWahl()?.werte[feld()]);
  // Projekt-Widgets (wie bisher): je Widget das Projekt oben oder ein fest gewähltes („▾“) – ohne beides gibt es das Widget gerade nicht
  const fest = (id: string) => gespeichert()?.items.find((t) => t.i === id)?.p;
  type W = (w: { onApp: (m: string, a?: string) => void }) => JSX.Element;
  const PW: { id: string; titel: string; app: string; ansicht?: string; darf: () => boolean; widget: (pr: string) => W }[] = [
    { id: 'w:bauzeit', titel: 'Bauzeitenplan', app: 'bauzeitenplan', darf: () => darf('vorgang', 'lesen'), widget: (pr) => (w) => <BauzeitWidget projekt={pr} onApp={w.onApp} /> },
    { id: 'w:tagebuch', titel: 'Bautagebuch', app: 'bautagebuch', darf: () => darf('tagesbericht', 'lesen'), widget: (pr) => (w) => <TagebuchWidget projekt={pr} onApp={w.onApp} /> },
    { id: 'w:kosten', titel: 'Kostenstand', app: 'ava', ansicht: 'kostenkontrolle', darf: () => darf('lv', 'lesen'), widget: (pr) => (w) => <KostenWidget projekt={pr} onApp={w.onApp} /> },
    { id: 'w:honorar', titel: 'Honorarstand', app: 'honorar', darf: () => darf('honorar_auftrag', 'lesen'), widget: (pr) => (w) => <HonorarWidget projekt={pr} onApp={w.onApp} /> },
  ];
  const projektWidgets = (): Stueck[] => PW.flatMap((x) => {
    const pr = (fest(x.id) && lebende('projekt').some((y) => y.id === fest(x.id)) ? fest(x.id) : undefined) ?? p.projekt;
    return pr && hat(x.app) && x.darf() ? [{ id: x.id, titel: x.titel, projekt: pr, app: x.app, ansicht: x.ansicht, widget: x.widget(pr) }] : [];
  });
  // was es gibt: Apps (mit ihren Zusatzkacheln), dann die Widgets
  const stuecke = createMemo((): Stueck[] => [
    ...p.apps.map((a) => ({ id: `a:${a.id}`, titel: a.name, zeichen: a.zeichen, app: a.id, text: a.beschreibung })),
    ...p.apps.flatMap((a) => (a.kacheln ?? []).map((k) => ({ id: `a:${a.id}.${k.ansicht}`, titel: k.titel, zeichen: k.zeichen, app: a.id, ansicht: k.ansicht, text: k.beschreibung }))),
    ...(hat('post') && darf('aufgabe', 'lesen') ? [{ id: 'w:zutun', titel: 'Zu tun', app: 'post', ansicht: 'offen', widget: (w: { onApp: (m: string, a?: string) => void }) => <ZuTun onAlle={() => w.onApp('post', 'offen')} oben={hat('zeiten') ? <HeuteZeile onKlick={() => w.onApp('zeiten')} /> : undefined} /> }] : []),
    ...projektWidgets(),
  ]);
  const stueck = (id: string) => stuecke().find((s) => s.id === id);
  const weg = () => gespeichert()?.weg ?? [];
  const [einrichten, setEinrichten] = createSignal(false);
  const [vorschau, setVorschau] = createSignal<Teil[] | null>(null);   // während des Ziehens
  const teile = createMemo(() => vorschau() ?? layout(gespeichert(), stuecke().map((s) => s.id), geraet()));
  const zuSehen = createMemo(() => sichtbar(teile(), geraet(), !einrichten()).slice().sort((a, b) => a.y - b.y || a.x - b.x));

  /** Speichern – was gerade nicht da ist (Projekt-Widget ohne Projekt, App ohne Recht), behält seinen Platz. */
  const speichern = (L: Teil[], w = weg(), titel = 'Startseite eingerichtet') => {
    const da = new Set(L.map((t) => t.i)), alt = (gespeichert()?.items ?? []).filter((t) => !da.has(t.i));
    meineDarstellungSetzen({ [feld()]: JSON.stringify(zumSpeichern([...L, ...alt], w, true)) }, titel);
  };
  const ausblenden = (id: string) => speichern(teile().filter((t) => t.i !== id), [...weg(), id], `„${stueck(id)?.titel ?? ''}“ von der Startseite genommen`);
  const zurueckHolen = (id: string) => speichern(teile(), weg().filter((x) => x !== id), `„${stueck(id)?.titel ?? ''}“ wieder auf der Startseite`);
  const versteckt = () => weg().filter((id) => stueck(id));
  const plusMenue = (el: Element) => zeigeMenueUnter(el, versteckt().length
    ? versteckt().map((id): Menuepunkt => ({ titel: `${artVon(id) === 'w' ? 'Widget' : 'App'}: ${stueck(id)!.titel}`, tun: () => zurueckHolen(id) }))
    : [{ titel: 'Alles ist schon auf der Startseite', gesperrt: true }]);
  const standard = () => meineDarstellungSetzen({ [feld()]: null }, 'Startseite: Standard-Anordnung');

  // ---------- Ziehen ----------
  let raster!: HTMLDivElement;
  let druck: { id: string; art: 'ziehen' | 'groesse'; x0: number; y0: number; t: Teil; dx: number; dy: number; bewegt: boolean } | null = null;
  let langTimer: ReturnType<typeof setTimeout> | undefined;
  const masse = () => { const b = raster.getBoundingClientRect(), sp = (b.width - (SPALTEN - 1) * LUECKE) / SPALTEN; return { b, sp }; };
  const runter = (e: PointerEvent, id: string, art: 'ziehen' | 'groesse') => {
    if (e.button !== 0) return;
    if (!einrichten()) {   // am Handy: lange drücken → einrichten (wie bisher)
      if (geraet() === 'handy' && art === 'ziehen') { const x = e.clientX, y = e.clientY; langTimer = setTimeout(() => { setEinrichten(true); navigator.vibrate?.(20); }, LANG);
        const weg = (m: PointerEvent) => { if (m.type !== 'pointermove' || Math.hypot(m.clientX - x, m.clientY - y) > 8) { clearTimeout(langTimer); removeEventListener('pointermove', weg); removeEventListener('pointerup', weg); } };
        addEventListener('pointermove', weg); addEventListener('pointerup', weg); }
      return;
    }
    const t = teile().find((x) => x.i === id); if (!t) return;
    const el = (e.currentTarget as HTMLElement).closest('.st-teil') as HTMLElement, r = el.getBoundingClientRect();
    druck = { id, art, x0: e.clientX, y0: e.clientY, t: { ...t }, dx: e.clientX - r.left, dy: e.clientY - r.top, bewegt: false };
    // am Fenster lauschen: beim Ziehen wird das Teil neu gezeichnet, und losgelassen wird oft außerhalb des Rasters
    addEventListener('pointermove', bewegen); addEventListener('pointerup', los); addEventListener('pointercancel', los);
    e.preventDefault(); e.stopPropagation();
  };
  const bewegen = (e: PointerEvent) => {
    if (!druck) return;
    if (!druck.bewegt && Math.hypot(e.clientX - druck.x0, e.clientY - druck.y0) < 5) return;
    druck.bewegt = true;
    const basis = layout(gespeichert(), stuecke().map((s) => s.id), geraet());
    if (geraet() === 'handy') {   // am Handy zählt die Reihenfolge: auf ein anderes Teil gezogen = dort einreihen
      const ziel = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.st-teil')?.dataset.id;
      if (ziel && ziel !== druck.id) setVorschau(einreihen(basis, druck.id, ziel));
      return;
    }
    const { b, sp } = masse();
    if (druck.art === 'ziehen') setVorschau(verschieben(basis, druck.id, (e.clientX - druck.dx - b.left) / (sp + LUECKE), (e.clientY - druck.dy - b.top) / (ZEILE + LUECKE)));
    else setVorschau(groesse(basis, druck.id, druck.t.w + (e.clientX - druck.x0) / (sp + LUECKE), druck.t.h + (e.clientY - druck.y0) / (ZEILE + LUECKE)));
  };
  const los = () => {
    removeEventListener('pointermove', bewegen); removeEventListener('pointerup', los); removeEventListener('pointercancel', los);
    const d = druck; druck = null;
    if (d?.bewegt && vorschau()) speichern(vorschau()!);
    setVorschau(null);
  };
  onCleanup(() => { clearTimeout(langTimer); los(); });

  // ---------- Darstellung ----------
  const lage = (t: Teil): JSX.CSSProperties => {
    if (geraet() === 'pc') return { 'grid-column': `${t.x + 1} / span ${t.w}`, 'grid-row': `${t.y + 1} / span ${t.h}` };
    const s = stufeVon(t, 'handy'), w = artVon(t.i) === 'w';   // Handy: 2 Spalten, Widgets breit, Apps halb (wie bisher)
    return { 'grid-column': `span ${s === 'k' && !w ? 1 : 2}`, 'grid-row': `span ${w ? (s === 'g' ? 8 : 4) : s === 'g' ? 2 : 1}` };
  };
  const oeffnen = (s: Stueck) => { if (!einrichten()) p.onApp(s.app, s.ansicht); };
  /** „▾“ am Projekt-Widget (wie bisher): „aktuell: …“ folgt der Projektwahl oben, sonst ein festes Projekt – erst die eigenen, dann die anderen. */
  const ProjektDesWidgets = (q: { id: string; titel: string }) => {
    const titel = (y: { werte: Record<string, unknown> }) => [y.werte.nummer, y.werte.name].filter(Boolean).join(' · ');
    const mein = createMemo(() => new Set(lebende('projekt_mitglied').filter((m) => m.werte.benutzer === ich().id).map((m) => String(m.werte.projekt))));
    const alle = createMemo(() => lebende('projekt').filter((y) => y.werte.status !== 'archiviert').sort((a, b) => titel(a).localeCompare(titel(b), 'de', { numeric: true })));
    const opt = (L: Zeile[]) => L.map((y) => ({ wert: y.id, titel: titel(y) }));
    const eigene = () => (mein().size ? alle().filter((y) => mein().has(y.id)) : alle());   // ohne eigene Projekte: alle oben (wie bisher)
    return <Auswahlliste titel={`Projekt für „${q.titel}“`} aussehen="kapsel" platzhalter="Projekt suchen …" wert={fest(q.id) ?? ''}
      optionen={[{ wert: '', titel: `aktuell: ${p.projekt ? projektName(p.projekt) : 'kein Projekt'}` }, ...opt(eigene())]}
      weitere={mein().size ? { titel: 'Andere Projekte', optionen: opt(alle().filter((y) => !mein().has(y.id))) } : undefined}
      onWert={(w) => speichern(projektFest(teile(), q.id, w || null), weg(), w ? `„${q.titel}“ zeigt fest ${projektName(w)}` : `„${q.titel}“ folgt wieder dem Projekt oben`)} />;
  };

  return (
    <div class="startseite" classList={{ 'st-einrichten': einrichten(), 'st-handy': geraet() === 'handy' }}>
      <Show when={geraet() === 'handy' && !einrichten()}>
        <button type="button" class="st-suche" onClick={() => p.onSuche()}>🔍 <span>Suchen …</span></button>
      </Show>
      <div class="st-gruss">
        <h1>Guten Tag, {p.name}</h1>
        <span class="still-text st-hinweis">{einrichten()
          ? (geraet() === 'handy' ? 'Ziehen zum Umsortieren · ⤢ Größe · ✕ ausblenden' : 'Ziehen zum Verschieben · Ecke ↘ für die Größe · ✕ ausblenden · Haken: auf welchem Gerät')
          : (geraet() === 'handy' ? 'Lange drücken zum Einrichten' : 'Womit möchtest du arbeiten?')}</span>
        <span class="st-knoepfe">
          <Show when={einrichten()}>   {/* Zurück/Wieder nur beim Einrichten – nur dort ändert sich auf der Startseite etwas (Strg+Z geht immer) */}
            <button type="button" class="kopf-rund st-rund" aria-label="Zurück" title="Zurück (Strg+Z)" disabled={!verlauf().zurueck} onClick={() => rueckgaengig()}><Zeichen name="zurueck" groesse={16} /></button>
            <button type="button" class="kopf-rund st-rund" aria-label="Wieder" title="Wieder (Strg+Y)" disabled={!verlauf().vor} onClick={() => wiederholen()}><Zeichen name="wieder" groesse={16} /></button>
            <button type="button" class="knopf klein" onClick={(e) => plusMenue(e.currentTarget)}>＋ App / Widget</button>
            <button type="button" class="knopf klein still" onClick={standard}>Standard-Anordnung</button>
          </Show>
          <Show when={einrichten() || geraet() === 'pc'}>
            <button type="button" class="knopf klein" classList={{ haupt: einrichten() }} onClick={() => setEinrichten(!einrichten())}>{einrichten() ? 'Fertig' : '✎ Startseite einrichten'}</button>
          </Show>
        </span>
      </div>
      <div class="st-raster" ref={raster} role="list" aria-label="Startseite" style={{ '--st-zeile': `${ZEILE}px`, '--st-luecke': `${LUECKE}px` }}>
        <For each={zuSehen()}>{(t) => {
          const s = () => stueck(t.i)!;
          return (
            <Show when={stueck(t.i)}>
              <div class="st-teil" role="listitem" data-id={t.i} style={lage(t)} classList={{ 'st-widget': artVon(t.i) === 'w', 'st-blass': geraet() === 'pc' && t.nur === 'handy', 'st-zieht': !!vorschau() && druck?.id === t.i }}
                onPointerDown={(e) => runter(e, t.i, 'ziehen')}>
                <Show when={artVon(t.i) === 'a'} fallback={
                  <section class="sw" aria-label={s().titel}>
                    <Show when={t.i !== 'w:zutun'}><span class="sw-kopfzeile"><button type="button" class="sw-kopf" onClick={() => oeffnen(s())}>{s().titel}</button>
                      <Show when={s().projekt}><span class="sw-projekt" onPointerDown={(e) => e.stopPropagation()}><ProjektDesWidgets id={t.i} titel={s().titel} /></span></Show></span></Show>
                    <div class="sw-rumpf">{s().widget!({ onApp: (m, a) => { if (!einrichten()) p.onApp(m, a); } })}</div>
                  </section>}>
                  <button type="button" class="kachel app-kachel" onClick={() => oeffnen(s())}><AppSymbol id={s().app} zeichen={s().zeichen} />
                    <span class="app-kachel-text"><strong>{s().titel}</strong><span title={s().text}>{s().text}</span></span></button>
                </Show>
                <Show when={einrichten()}>
                  <span class="st-werkzeug">
                    <Show when={geraet() === 'handy'}><button type="button" class="st-mini" title={`Größe: ${STUFE_TITEL[stufeVon(t, 'handy')]}`} aria-label="Größe ändern" onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => speichern(naechsteStufe(teile(), t.i, 'handy'))}>⤢</button></Show>
                    <button type="button" class="st-mini" title="Ausblenden" aria-label={`${s().titel} ausblenden`} onPointerDown={(e) => e.stopPropagation()} onClick={() => ausblenden(t.i)}>✕</button>
                  </span>
                  <Show when={geraet() === 'pc'}>
                    <span class="st-geraete" onPointerDown={(e) => e.stopPropagation()}>
                      <label><input type="checkbox" checked={t.nur !== 'handy'} onChange={(e) => speichern(nurAuf(teile(), t.i, e.currentTarget.checked, t.nur !== 'pc'))} /> PC</label>
                      <label><input type="checkbox" checked={t.nur !== 'pc'} onChange={(e) => speichern(nurAuf(teile(), t.i, t.nur !== 'handy', e.currentTarget.checked))} /> Handy</label>
                    </span>
                    <span class="st-ecke" title="Größe ändern" aria-hidden="true" onPointerDown={(e) => runter(e, t.i, 'groesse')}>↘</span>
                  </Show>
                </Show>
              </div>
            </Show>
          );
        }}</For>
      </div>
    </div>
  );
}
