// Startseite wie bisher: App-Kacheln und Widgets („Zu tun“, Bauzeitenplan, Bautagebuch) auf einem Raster, je Person und Gerät
// eingerichtet. Am Rechner „✎ Startseite einrichten“ – ziehen, an der Ecke ↘ die Größe ändern, ✕ ausblenden, „＋ App / Widget“ holt
// zurück, Haken „PC“/„Handy“ je Teil; am Handy lange drücken (dann wackeln die Kacheln), ziehen zum Umsortieren, ⤢ Größe.
// Ordner (Wunsch 05.12.2026): eine App auf einen Ordner ziehen oder 📁 an der Kachel; „Ordner-Vorschlag“ gruppiert, was zusammengehört.
// Ein Klick auf den Ordner öffnet ihn darunter (Baustein Schwebefenster) – beim Einrichten mit Namen, ✕ heraus, „Ordner auflösen“.
// Gespeichert wird in der eigenen Darstellung (design_wahl, start_pc / start_handy) – als Befehl, also mit Rückgängig.
// Die Rechnung steckt in module/verwaltung/startraster.ts.
import { Haken } from './baukasten/haken';
import { projektTitel } from '../kern/werttext';
import type { Zeile } from '../kern/befehl';
import { For, Show, createMemo, createSignal, onCleanup, type JSX } from 'solid-js';
import { SPALTEN, STUFE_TITEL, artVon, aufDemRaster, einreihen, inOrdner, ordnerVorschlag, groesse, handyReihe, layout, naechsteStufe, nurAuf, projektFest, rasterLesen, sichtbar, stufeVon, verschieben, zumSpeichern,
  type Geraet, type Ordner, type Teil } from '../module/verwaltung/startraster';
import { AppSymbol, Zeichen } from './baukasten/zeichen';
import { zeigeMenueUnter, type Menuepunkt } from './baukasten/kontextmenue';
import { ZuTun, kleinesFenster } from './allesoffen';
import { HeuteZeile } from './zeiten';
import { BauzeitWidget, HandgriffeWidget, HonorarWidget, KostenWidget, MailWidget, TagebuchWidget, projektName } from './startkacheln';
import { handy } from './unterbau/geraet';
import { meineDarstellungSetzen, meineWahl } from './unterbau/design';
import { darf, ich } from './unterbau/api';
import { lebende } from './unterbau/abgleich';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Schwebefenster } from './baukasten/schwebefenster';
import { FeldEingabe } from './baukasten/feld';
import { ziehenAmFenster } from './unterbau/ziehen';
import { naechsterName } from '../kern/modell';

export interface StartApp { id: string; name: string; beschreibung: string; zeichen?: string; kacheln?: { ansicht: string; titel: string; beschreibung: string; zeichen: string }[] }
interface Stueck { id: string; titel: string; projekt?: string; zeichen?: string; app: string; ansicht?: string; text?: string; widget?: (p: { onApp: (modul: string, ansicht?: string) => void }) => JSX.Element }

const ZEILE = 64, LUECKE = 10, LANG = 450;   // wie bisher: Zeile 64 px, Abstand 10 px, lange drücken 450 ms

/** Eine App als Kachel: Symbol, Name und kurze Beschreibung (auf der Fläche und im Ordner gleich); symbol: am Handy nur großes Symbol und Name */
function AppKachel(p: { s: Stueck; onClick: () => void; symbol?: boolean }) {
  return <button type="button" class="kachel app-kachel" onClick={() => p.onClick()}><AppSymbol id={p.s.app} zeichen={p.s.zeichen} mass={p.symbol ? 56 : undefined} />
    <span class="app-kachel-text"><strong>{p.s.titel}</strong><span title={p.s.text}>{p.s.text}</span></span></button>;
}

export function Startseite(p: { name: string; apps: StartApp[]; projekt?: string; onApp: (modul: string, ansicht?: string) => void; onSuche: () => void }) {
  const geraet = (): Geraet => (handy() ? 'handy' : 'pc');
  const feld = () => (geraet() === 'handy' ? 'start_handy' : 'start_pc');
  const hat = (id: string) => p.apps.some((a) => a.id === id);
  // am Handy ohne eigene Einrichtung (wie bisher): die vom Rechner, in Handy-Reihenfolge – „Zu tun“ oben, dann die Apps, dann die Widgets
  const gespeichert = () => { const r = rasterLesen(meineWahl()?.werte[feld()]); if (r || geraet() === 'pc') return r;
    const pc = rasterLesen(meineWahl()?.werte.start_pc); return pc && { ...pc, items: handyReihe(pc.items.filter((t) => t.nur !== 'pc')) }; };
  const gruss = () => { const h = new Date().getHours(); return h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend'; };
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
    ...(hat('post') && darf('aufgabe', 'lesen') ? [{ id: 'w:zutun', titel: 'Zu tun', app: 'post', ansicht: 'offen', widget: (w: { onApp: (m: string, a?: string) => void }) => <ZuTun onAlle={() => w.onApp('post', 'offen')} oben={hat('zeiten') ? <HeuteZeile onKlick={() => w.onApp('zeiten')} /> : undefined}
      kopf={<button type="button" class="knopf mini still" title="Als kleines Fenster auf den Desktop – bleibt im Vordergrund" aria-label="Als kleines Fenster" onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => zeigeMenueUnter(e.currentTarget, [{ titel: '„Zu tun“ als kleines Fenster', tun: () => void kleinesFenster('zutun') }, { titel: '„Meine To-dos“ als kleines Fenster', tun: () => void kleinesFenster('todos') }])}>⧉</button>} /> }] : []),
    // Handgriffe nur am Handy (Entscheidung 15.12.2026): ganz oben, über „Zu tun“
    ...(geraet() === 'handy' ? [{ id: 'w:griffe', titel: 'Handgriffe', app: 'bautagebuch', widget: (w: { onApp: (m: string, a?: string) => void }) => <HandgriffeWidget projekt={p.projekt} onApp={w.onApp} /> }] : []),
    ...(hat('post') && darf('eingang', 'lesen') ? [{ id: 'w:mail', titel: 'Mail', app: 'post', ansicht: 'offen', widget: (w: { onApp: (m: string, a?: string) => void }) => <MailWidget onApp={w.onApp} /> }] : []),
    ...projektWidgets(),
  ]);
  const stueck = (id: string) => stuecke().find((s) => s.id === id);
  const weg = () => gespeichert()?.weg ?? [];
  const ordner = () => gespeichert()?.ordner ?? [];
  const ordnerVon = (i: string) => ordner().find((o) => `o:${o.id}` === i);
  const ids = () => aufDemRaster(stuecke().map((s) => s.id), ordner());
  const [offen, setOffen] = createSignal<{ id: string; el: HTMLElement } | null>(null);   // der geöffnete Ordner
  const [einrichten, setEinrichten] = createSignal(false);
  const [vorschau, setVorschau] = createSignal<Teil[] | null>(null);   // während des Ziehens
  const teile = createMemo(() => vorschau() ?? layout(gespeichert(), ids(), geraet()));
  const zuSehen = createMemo(() => sichtbar(teile(), geraet(), !einrichten()).slice().sort((a, b) => a.y - b.y || a.x - b.x));

  /** Speichern – was gerade nicht da ist (Projekt-Widget ohne Projekt, App ohne Recht), behält seinen Platz. */
  const speichern = (L: Teil[], w = weg(), titel = 'Startseite eingerichtet', O: Ordner[] = ordner()) => {
    const da = new Set(L.map((t) => t.i)), alt = (gespeichert()?.items ?? []).filter((t) => !da.has(t.i));
    meineDarstellungSetzen({ [feld()]: JSON.stringify(zumSpeichern([...L, ...alt], w, true, O)) }, titel);
  };
  /** Ordner ändern: die Kacheln rücken nach (wer herauskommt, bekommt einen Platz; ein leerer Ordner geht vom Raster). */
  const ordnerSetzen = (O: Ordner[], titel: string) => {
    const r = gespeichert() ?? { items: teile(), weg: weg() };
    speichern(layout({ ...r, items: teile(), ordner: O }, aufDemRaster(stuecke().map((s) => s.id), O), geraet()), weg(), titel, O);
  };
  const titelVon = (i: string) => ordnerVon(i)?.titel ?? stueck(i)?.titel ?? '';
  const hinein = (app: string, ziel: string) => ordnerSetzen(inOrdner(ordner(), app, ziel), `„${titelVon(app)}“ in den Ordner „${ordner().find((o) => o.id === ziel)?.titel ?? ''}“`);
  const neuerOrdner = (app: string, el: HTMLElement) => {
    const id = Math.random().toString(36).slice(2, 8), titel = naechsterName('Ordner', ordner().map((o) => o.titel));
    ordnerSetzen([...inOrdner(ordner(), app, null), { id, titel, apps: [app] }], `Neuer Ordner mit „${titelVon(app)}“`);
    setOffen({ id: `o:${id}`, el });
  };
  const ordnerMenue = (app: string, el: HTMLElement) => zeigeMenueUnter(el, [
    ...ordner().slice(0, 8).map((o): Menuepunkt => ({ titel: `In „${o.titel}“`, tun: () => hinein(app, o.id) })),
    { titel: '＋ Neuer Ordner', tun: () => neuerOrdner(app, el.closest<HTMLElement>('.st-teil') ?? el) },
  ]);
  // Vorschlag: die Kacheln neu legen – erst die Ordner, dann die einzelnen Apps; die Widgets behalten Platz und Größe
  const vorschlag = () => {
    setOffen(null);
    const O = ordnerVorschlag(stuecke().map((s) => s.id)), da = aufDemRaster(stuecke().map((s) => s.id), O);
    const reihe = [...da.filter((i) => i.startsWith('o:')), ...da.filter((i) => !i.startsWith('o:'))];
    speichern(layout({ items: teile().filter((t) => artVon(t.i) === 'w'), weg: weg(), ordner: O }, reihe, geraet()), weg(), 'Startseite: Ordner-Vorschlag', O);
  };
  const ausblenden = (id: string) => speichern(teile().filter((t) => t.i !== id), [...weg(), id], `„${stueck(id)?.titel ?? ''}“ von der Startseite genommen`);
  const zurueckHolen = (id: string) => speichern(teile(), weg().filter((x) => x !== id), `„${stueck(id)?.titel ?? ''}“ wieder auf der Startseite`);
  const versteckt = () => weg().filter((id) => stueck(id));
  const plusMenue = (el: Element) => zeigeMenueUnter(el, versteckt().length
    ? versteckt().map((id): Menuepunkt => ({ titel: `${artVon(id) === 'w' ? 'Widget' : 'App'}: ${stueck(id)!.titel}`, tun: () => zurueckHolen(id) }))
    : [{ titel: 'Alles ist schon auf der Startseite', gesperrt: true }]);
  const standard = () => { setOffen(null); meineDarstellungSetzen({ [feld()]: null }, 'Startseite: Standard-Anordnung'); };

  // ---------- Ziehen ----------
  let raster!: HTMLDivElement;
  let druck: { id: string; art: 'ziehen' | 'groesse'; x0: number; y0: number; t: Teil; dx: number; dy: number; bewegt: boolean } | null = null;
  const [ordnerZiel, setOrdnerZiel] = createSignal<string | null>(null);   // App über einem Ordner: loslassen legt sie hinein
  let langTimer: ReturnType<typeof setTimeout> | undefined;
  const RAND = 48;   // px vom Rand der Startseite, ab da rollt sie beim Ziehen mit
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
    // am Fenster lauschen (Baustein): beim Ziehen wird das Teil neu gezeichnet, und losgelassen wird oft außerhalb des Rasters
    ziehenAmFenster(bewegen, los, e);
    e.preventDefault(); e.stopPropagation();
  };
  // Am oberen/unteren Rand rollt die Seite mit (05.12.2026: nach unten ziehen ging nicht weiter als bis zum Fensterrand)
  let rollen: ReturnType<typeof setInterval> | undefined, letztes: PointerEvent | null = null;
  const randRollen = (e: PointerEvent) => {
    const flaeche = raster.closest<HTMLElement>('.start'), r = flaeche?.getBoundingClientRect();
    const schritt = !r ? 0 : e.clientY > r.bottom - RAND ? 14 : e.clientY < r.top + RAND ? -14 : 0;
    letztes = e;
    if (!schritt) { clearInterval(rollen); rollen = undefined; return; }
    if (rollen === undefined) rollen = setInterval(() => { const f = raster.closest<HTMLElement>('.start'); if (!f || !letztes) return; const vor = f.scrollTop;
      f.scrollTop += schritt; if (f.scrollTop !== vor) ziehenRechnen(letztes); }, 30);
  };
  const bewegen = (e: PointerEvent) => {
    if (!druck) return;
    if (!druck.bewegt && Math.hypot(e.clientX - druck.x0, e.clientY - druck.y0) < 5) return;
    druck.bewegt = true;
    if (geraet() === 'pc') randRollen(e);
    ziehenRechnen(e);
  };
  const ziehenRechnen = (e: PointerEvent) => {
    if (!druck) return;
    if (druck.art === 'ziehen' && druck.id.startsWith('a:')) {
      const ziel = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest<HTMLElement>('.st-teil')?.dataset.id).find((i) => i?.startsWith('o:') && i !== druck!.id);
      setOrdnerZiel(ziel ?? null);
      if (ziel) return;
    }
    const basis = layout(gespeichert(), ids(), geraet());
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
    clearInterval(rollen); rollen = undefined; letztes = null;
    const d = druck; druck = null;
    const ziel = ordnerZiel(); setOrdnerZiel(null);
    if (d && !d.bewegt && d.art === 'ziehen' && d.id.startsWith('o:')) { const el = document.querySelector<HTMLElement>(`.st-teil[data-id="${d.id}"]`); if (el) setOffen(offen()?.id === d.id ? null : { id: d.id, el }); }   // beim Einrichten: Klick öffnet den Ordner (Name, ✕ heraus)
    else if (d?.bewegt && ziel) hinein(d.id, ziel.slice(2));
    else if (d?.bewegt && vorschau()) speichern(vorschau()!);
    setVorschau(null);
  };
  onCleanup(() => { clearTimeout(langTimer); los(); });

  // ---------- Darstellung ----------
  const lage = (t: Teil): JSX.CSSProperties => {
    if (geraet() === 'pc') return { 'grid-column': `${t.x + 1} / span ${t.w}`, 'grid-row': `${t.y + 1} / span ${t.h}` };
    const s = stufeVon(t, 'handy'), w = artVon(t.i) === 'w';   // Handy: 2 Spalten, Widgets breit, Apps halb (wie bisher)
    // vier Spalten (15.12.2026): Symbol eine, klein zwei, breit und groß alle vier; Höhe aus dem Inhalt (Widgets höchstens 65 % der Höhe)
    return { 'grid-column': `span ${w ? 4 : s === 's' ? 1 : s === 'k' ? 2 : 4}`, ...(w ? { 'max-height': s === 'g' ? 'none' : '65vh' } : s === 's' ? {} : { 'min-height': `calc(${s === 'g' ? 140 : 62} * var(--px))` }) };
  };
  const oeffnen = (s: Stueck) => { if (!einrichten()) p.onApp(s.app, s.ansicht); };
  /** „▾“ am Projekt-Widget (wie bisher): „aktuell: …“ folgt der Projektwahl oben, sonst ein festes Projekt – erst die eigenen, dann die anderen. */
  const ProjektDesWidgets = (q: { id: string; titel: string }) => {
    const titel = (y: { werte: Record<string, unknown> }) => projektTitel(y.werte, ' · ');
    const mein = createMemo(() => new Set(lebende('projekt_mitglied').filter((m) => m.werte.benutzer === ich().id).map((m) => String(m.werte.projekt))));
    const alle = createMemo(() => lebende('projekt').filter((y) => y.werte.status !== 'archiviert').sort((a, b) => titel(a).localeCompare(titel(b), 'de', { numeric: true })));
    const opt = (L: Zeile[]) => L.map((y) => ({ wert: y.id, titel: titel(y) }));
    const eigene = () => (mein().size ? alle().filter((y) => mein().has(y.id)) : alle());   // ohne eigene Projekte: alle oben (wie bisher)
    return <Auswahlliste titel={`Projekt für „${q.titel}“`} aussehen="kapsel" platzhalter="Projekt suchen …" wert={fest(q.id) ?? ''}
      optionen={[{ wert: '', titel: `aktuell: ${p.projekt ? projektName(p.projekt) : 'kein Projekt'}` }, ...opt(eigene())]}
      weitere={mein().size ? { titel: 'Andere Projekte', optionen: opt(alle().filter((y) => !mein().has(y.id))) } : undefined}
      onWert={(w) => speichern(projektFest(teile(), q.id, w || null), weg(), w ? `„${q.titel}“ zeigt fest ${projektName(w)}` : `„${q.titel}“ folgt wieder dem Projekt oben`)} />;
  };

  /** Die Kachel eines Ordners: bis zu vier Symbole seiner Apps, Name, Anzahl – ein Klick öffnet ihn. */
  const OrdnerTeil = (q: { t: Teil }) => {
    const o = () => ordnerVon(q.t.i)!, da = () => o().apps.filter((a) => stueck(a));
    return <div class="st-teil" role="listitem" data-id={q.t.i} style={lage(q.t)} classList={{ 'st-blass': geraet() === 'pc' && q.t.nur === 'handy', 'st-zieht': !!vorschau() && druck?.id === q.t.i, 'st-ordner-ziel': ordnerZiel() === q.t.i, 'st-symbol': geraet() === 'handy' && stufeVon(q.t, 'handy') === 's' }}
      onPointerDown={(e) => runter(e, q.t.i, 'ziehen')}>
      <button type="button" class="kachel app-kachel st-ordner" aria-haspopup="dialog" aria-expanded={offen()?.id === q.t.i}
        onClick={(e) => setOffen(offen()?.id === q.t.i ? null : { id: q.t.i, el: e.currentTarget })}>
        <span class="st-ordner-symbole" aria-hidden="true"><For each={da().slice(0, 4)}>{(a) => <AppSymbol id={stueck(a)!.app} zeichen={stueck(a)!.zeichen} groesse={11} mass={18} />}</For></span>
        <span class="app-kachel-text"><strong>{o().titel}</strong><span>{da().map((a) => stueck(a)!.titel).join(' · ')}</span></span></button>
      <Show when={einrichten()}>
        <span class="st-werkzeug">
          <Show when={geraet() === 'handy'}><button type="button" class="st-mini" title={`Größe: ${STUFE_TITEL[stufeVon(q.t, 'handy')]}`} aria-label="Größe ändern" onPointerDown={(e) => e.stopPropagation()}
            onClick={() => speichern(naechsteStufe(teile(), q.t.i, 'handy'))}>⤢</button></Show>
        </span>
        <Show when={geraet() === 'pc'}><span class="st-ecke" title="Größe ändern" aria-hidden="true" onPointerDown={(e) => runter(e, q.t.i, 'groesse')}>↘</span></Show>
      </Show>
    </div>;
  };
  /** Der geöffnete Ordner unter seiner Kachel: die Apps wie auf der Startseite; beim Einrichten Name, ✕ heraus, auflösen. */
  const OrdnerAuf = (q: { o: Ordner }) => {
    const zu = () => setOffen(null);
    const raus = (a: string) => ordnerSetzen(inOrdner(ordner(), a, null), `„${titelVon(a)}“ aus dem Ordner`);
    // die Apps im Ordner so groß wie die Kacheln auf der Startseite (Breite der Ordner-Kachel), bis zu drei nebeneinander
    // nie mehr Spalten, als nebeneinander passen (am Handy sonst zu schmal, die Namen brachen Silbe für Silbe – 05.12.2026)
    const kachel = offen()!.el.offsetWidth, passen = Math.max(1, Math.floor((innerWidth - 20 - 2 * 20 - 2 + 8) / (kachel + 8)));
    // am Handy wie auf der Startseite: Symbole mit dem Namen darunter (15.12.2026 – in der schmalen Symbolbreite war der Text nicht lesbar), bis zu vier nebeneinander
    const n = q.o.apps.filter((a) => stueck(a)).length, spalten = Math.min(passen, geraet() === 'handy' ? Math.min(4, n) : n <= 3 ? Math.max(1, n) : n === 4 ? 2 : 3);
    const breite = spalten * kachel + (spalten - 1) * 8 + 2 * 20 + 2;
    return <Schwebefenster titel={q.o.titel} onZu={zu} unter={offen()!.el} passend breite={breite}
      fuss={einrichten() ? <div class="reihe"><button type="button" class="knopf klein still" onClick={() => { zu(); ordnerSetzen(ordner().filter((o) => o.id !== q.o.id), `Ordner „${q.o.titel}“ aufgelöst`); }}>Ordner auflösen</button></div> : undefined}>
      <div class="st-ordner-auf" style={{ '--spalten': spalten }}>
      <Show when={einrichten()}>
        <FeldEingabe feld={{ name: 'ordner', titel: 'Name des Ordners', art: 'text' }} wert={q.o.titel}
          onWert={(w) => { const t = String(w ?? '').trim(); if (t && t !== q.o.titel) ordnerSetzen(ordner().map((o) => (o.id === q.o.id ? { ...o, titel: t } : o)), `Ordner heißt „${t}“`); }} />
      </Show>
      <div class="st-ordner-inhalt" role="list" aria-label={`Ordner ${q.o.titel}`}>
        <For each={q.o.apps.filter((a) => stueck(a))}>{(a) => <div class="st-ordner-app" classList={{ 'st-symbol': geraet() === 'handy' }} role="listitem">
          <AppKachel s={stueck(a)!} symbol={geraet() === 'handy'} onClick={() => { if (!einrichten()) { zu(); oeffnen(stueck(a)!); } }} />
          <Show when={einrichten()}><button type="button" class="st-mini" title="Aus dem Ordner" aria-label={`${stueck(a)!.titel} aus dem Ordner`} onClick={() => raus(a)}>✕</button></Show>
        </div>}</For>
      </div>
      </div>
    </Schwebefenster>;
  };

  return (
    <div class="startseite" classList={{ 'st-einrichten': einrichten(), 'st-handy': geraet() === 'handy' }}>
      <div class="st-gruss">
        {/* wie bisher: Gruß nach der Tageszeit; am Handy ohne Untertitel, daneben „✎ Startseite einrichten“, darunter das große Suchfeld */}
        <h1>{gruss()}, {p.name}</h1>
        <Show when={einrichten() || geraet() === 'pc'}><span class="still-text st-hinweis">{einrichten()
          ? (geraet() === 'handy' ? 'Ziehen zum Umsortieren · auf einen Ordner: hinein · ⤢ Größe · ✕ ausblenden' : 'Ziehen · auf einen Ordner: hinein · Ecke ↘ Größe · ✕ ausblenden · Haken: Gerät')
          : 'Womit möchtest du arbeiten?'}</span></Show>
        <span class="st-knoepfe">
          <Show when={einrichten()}>   {/* ohne Zurück/Wieder (Wunsch 05.12.2026) – Strg+Z / Strg+Y gehen weiter */}
            <button type="button" class="knopf klein" onClick={(e) => plusMenue(e.currentTarget)}>＋ App / Widget</button>
            <button type="button" class="knopf klein" title="Was zusammengehört in Ordner: Projekt, Kosten & Vergabe, Büro" onClick={vorschlag}>Ordner-Vorschlag</button>
            <button type="button" class="knopf klein still" onClick={standard}>Standard-Anordnung</button>
          </Show>
          <button type="button" class="knopf klein" classList={{ haupt: einrichten() }} onClick={() => setEinrichten(!einrichten())}>{einrichten() ? 'Fertig' : '✎ Startseite einrichten'}</button>
        </span>
      </div>
      <Show when={geraet() === 'handy' && !einrichten()}>
        <button type="button" class="st-suche" onClick={() => p.onSuche()}><Zeichen name="suche" groesse={20} /><span>Suchen – Projekt, Adresse, Befehl …</span></button>
      </Show>
      <div class="st-raster" ref={raster} role="list" aria-label="Startseite" style={{ '--st-zeile': `${ZEILE}px`, '--st-luecke': `${LUECKE}px` }}>
        <For each={zuSehen()}>{(t) => {
          const s = () => stueck(t.i)!;
          return (<Show when={!ordnerVon(t.i)} fallback={<OrdnerTeil t={t} />}>
            <Show when={stueck(t.i)}>
              <div class="st-teil" role="listitem" data-id={t.i} style={lage(t)} classList={{ 'st-widget': artVon(t.i) === 'w', 'st-symbol': geraet() === 'handy' && artVon(t.i) === 'a' && stufeVon(t, 'handy') === 's', 'st-griffe': t.i === 'w:griffe', 'st-blass': geraet() === 'pc' && t.nur === 'handy', 'st-zieht': !!vorschau() && druck?.id === t.i }}
                onPointerDown={(e) => runter(e, t.i, 'ziehen')}>
                <Show when={artVon(t.i) === 'a'} fallback={
                  <section class="sw" aria-label={s().titel}>
                    <Show when={t.i !== 'w:zutun' && t.i !== 'w:griffe'}><span class="sw-kopfzeile"><button type="button" class="sw-kopf" onClick={() => oeffnen(s())}>{s().titel}</button>
                      <Show when={s().projekt}><span class="sw-projekt" onPointerDown={(e) => e.stopPropagation()}><ProjektDesWidgets id={t.i} titel={s().titel} /></span></Show></span></Show>
                    <div class="sw-rumpf">{s().widget!({ onApp: (m, a) => { if (!einrichten()) p.onApp(m, a); } })}</div>
                  </section>}>
                  <AppKachel s={s()} symbol={geraet() === 'handy' && stufeVon(t, 'handy') === 's'} onClick={() => oeffnen(s())} />
                </Show>
                <Show when={einrichten()}>
                  <span class="st-werkzeug">
                    <Show when={geraet() === 'handy'}><button type="button" class="st-mini" title={`Größe: ${STUFE_TITEL[stufeVon(t, 'handy')]}`} aria-label="Größe ändern" onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => speichern(naechsteStufe(teile(), t.i, 'handy'))}>⤢</button></Show>
                    <Show when={artVon(t.i) === 'a'}><button type="button" class="st-mini" title="In einen Ordner" aria-label={`${s().titel} in einen Ordner`} onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => ordnerMenue(t.i, e.currentTarget)}>📁</button></Show>
                    <button type="button" class="st-mini" title="Ausblenden" aria-label={`${s().titel} ausblenden`} onPointerDown={(e) => e.stopPropagation()} onClick={() => ausblenden(t.i)}>✕</button>
                  </span>
                  <Show when={geraet() === 'pc'}>
                    <span class="st-geraete" onPointerDown={(e) => e.stopPropagation()}>
                      <Haken text titel="PC" wert={t.nur !== 'handy'} onWert={(an) => speichern(nurAuf(teile(), t.i, an, t.nur !== 'pc'))} />
                      <Haken text titel="Handy" wert={t.nur !== 'pc'} onWert={(an) => speichern(nurAuf(teile(), t.i, t.nur !== 'handy', an))} />
                    </span>
                    <span class="st-ecke" title="Größe ändern" aria-hidden="true" onPointerDown={(e) => runter(e, t.i, 'groesse')}>↘</span>
                  </Show>
                </Show>
              </div>
            </Show>
          </Show>);
        }}</For>
      </div>
      <Show when={offen() && ordnerVon(offen()!.id)}>{(o) => <OrdnerAuf o={o()} />}</Show>
    </div>
  );
}
