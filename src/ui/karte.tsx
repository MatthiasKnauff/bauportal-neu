// App „Karte“ (Wunsch 04.12.2026): oben eine Anschrift frei eingeben oder suchen – Projekte (Baustelle) und Adressen aus der Datenbank –,
// darunter die Karte mit den Ebenen von NRW und alle Baustellen als Punkte, daneben die Werte zum gewählten Ort (Flurstück, Fläche,
// Höhe, Bodenrichtwert). Dieselben Bausteine wie die Grundstückskarte der Projektdaten (Karte, Ebenenwahl, Werte).
// Datenschutz (Entscheidung 04.12.2026): gesucht wird nur im Bauportal; eine Kontaktanschrift geht erst hinaus, wenn sie gewählt ist,
// und dann nur die Anschrift – kein Name.
import { projektTitel as projektTitelVon } from '../kern/werttext';
import { For, Show, createEffect, createMemo, createRoot, createSignal, onMount, type JSX } from 'solid-js';
import { STUFEN } from '../kern/grundstueckskarte';
import { GrundstueckWerte, Karte, ebenenWahl, karteAlsPdf, type Ansicht, type Marke } from './grundstueckskarte';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Seitenliste, type SeitenAbschnitt } from './baukasten/seitenliste';
import type { Anpassung, Mitte } from './baukasten/anpassung';
import { lebende } from './unterbau/abgleich';
import { ruf } from './unterbau/api';
import { holen, merken } from './unterbau/speicher';
import { projektId } from './projekt';
import { handy } from './unterbau/geraet';
import { Kartenrahmen } from './baukasten/kartenrahmen';

type Wo = { projekt?: string; anschrift?: string; punkt?: { e: number; n: number } };
type Punkt = { e: number; n: number };
const t = (v: unknown) => String(v ?? '').trim();
const anschrift = (w: Record<string, unknown>) => [t(w.strasse), [t(w.plz), t(w.ort)].filter(Boolean).join(' ')].filter(Boolean).join(', ');

// Lage der Baustellen: einmal je Sitzung erfragt (der Server fragt den Ortsdienst und merkt sich die Antwort)
const lagen = new Map<string, Punkt | null>();
const [stand, setStand] = createSignal(0);
let laeuft = false;
async function baustellenOrten(ids: string[]) {
  if (laeuft) return; laeuft = true;
  try {
    for (const id of ids) {
      if (lagen.has(id)) continue;
      try { lagen.set(id, await ruf<Punkt>('/api/grundstueck/ort', { projekt: id })); } catch { lagen.set(id, null); }
      setStand(stand() + 1);
    }
  } finally { laeuft = false; }
}

const baustellen = () => lebende('projekt').filter((x) => t(x.werte.status) !== 'archiviert' && t(x.werte.strasse) && (t(x.werte.plz) || t(x.werte.ort)));
const projektTitel = (w: Record<string, unknown>) => projektTitelVon(w, ' · ');
type Wahl = { wert: string; wo: Wo; titel: string };
const [wahl, setWahl] = createSignal<Wahl | null>(null);
// geteilt von der Karte in der Mitte und den Werten rechts (Wunsch 04.12.2026: Werte und Ebenen in der rechten Seite – angeheftet,
// schwebend oder im eigenen Fenster); die Ebenenwahl gleicht sich mit dem eigenen Fenster über den Speicher ab
const eb = createRoot(() => ebenenWahl('karte.ebenen', ['karte', 'kataster']));
const [ziel, setZiel] = createSignal<Punkt | null>(null);
const [fehler, setFehler] = createSignal('');
const [stufe, setStufe] = createSignal(holen<number>('karte.stufe', 3));
const [ansicht, setAnsicht] = createSignal<Ansicht | null>(null);
const mpp = () => ansicht()?.mpp ?? STUFEN[Math.min(stufe(), STUFEN.length - 1)]!;
// Gebäudehöhen aus dem 3D-Gebäudemodell (Wunsch 05.12.2026: die Nachbarn wie im 3D des Gebäudemodells auch hier) – als eigene Zeichnung
// über der Karte (Baustein Karte, Stellschraube „ueber“), je Gebäude die Grundfläche nach Höhe getönt, nah dran mit der Höhe in m
const [hoehenAn, setHoehenAn] = createSignal<boolean>(holen('karte.hoehen', false));
const HOEHEN_BIS = 1.6;   // Meter je Bildpunkt: weiter weg wären es zu viele Gebäude
type Hoehe = { k: string; ring: [number, number][]; hoehe: number };
const hoehenGeladen = new Map<string, Hoehe[]>();
const [hoehenStand, setHoehenStand] = createSignal(0);
const hoehenHolen = (e: number, n: number) => {
  const k = `${Math.round(e / 100) * 100}|${Math.round(n / 100) * 100}`;
  if (hoehenGeladen.has(k)) return;
  hoehenGeladen.set(k, []);
  ruf<{ gebaeude: Hoehe[] }>('/api/grundstueck/hoehen', { e, n }).then((r) => { hoehenGeladen.set(k, r.gebaeude); setHoehenStand(hoehenStand() + 1); }, () => hoehenGeladen.delete(k));
};
const flaecheVon = (ring: [number, number][]) => Math.abs(ring.reduce((s, [x, y], i) => { const [x2, y2] = ring[(i + 1) % ring.length]!; return s + x * y2 - x2 * y; }, 0) / 2);
/** Die Zeichnung: alle geladenen Gebäude (doppelte aus benachbarten Abschnitten nur einmal), Farbe von hell (niedrig) bis dunkel (30 m und mehr) */
function Hoehen(q: { bild: (e: number, n: number) => [number, number] }): JSX.Element {
  const alle = createMemo(() => { hoehenStand(); const m = new Map<string, Hoehe>(); for (const L of hoehenGeladen.values()) for (const g of L) m.set(g.k, g); return [...m.values()]; });
  const ton = (h: number) => `hsl(220 45% ${Math.round(88 - Math.min(1, h / 30) * 50)}%)`;
  return <For each={alle()}>{(g) => { const pkt = () => g.ring.map(([e, n]) => q.bild(e, n));
    const mitte = () => { const p = pkt(); return [p.reduce((s, x) => s + x[0], 0) / p.length, p.reduce((s, x) => s + x[1], 0) / p.length]; };
    return <g><polygon class="gk-hoehe" points={pkt().map((x) => x.join(',')).join(' ')} fill={ton(g.hoehe)} />
      <Show when={mpp() <= 0.4 && flaecheVon(g.ring) > 40}><text class="gk-hoehe-text" x={mitte()[0]} y={mitte()[1]}>{String(g.hoehe).replace('.', ',')} m</text></Show></g>; }}</For>;
}

/** Werte zum gewählten Ort, PDF und die Ebenen mit Legende – rechts (am Handy unter der Karte) */
const Werte = (): JSX.Element => (
  <Show when={wahl() && ziel()} fallback={<div class="gk-werte"><h3>Werte</h3><p class="still-text">{fehler() ? '' : 'Noch kein Ort gewählt – oben suchen oder in die Karte klicken.'}</p></div>}>
    <GrundstueckWerte wo={wahl()!.wo} onEbene={(id) => eb.schalten(id, true)} an={eb.an()} />
  </Show>);
const Ebenen = (): JSX.Element => (<>
  <label class="gk-hoehen-schalter" title={mpp() > HOEHEN_BIS ? 'Erst näher heranzoomen' : 'Gebäude aus dem 3D-Gebäudemodell (LoD2) nach Höhe getönt – wie die Nachbarn im 3D des Gebäudemodells'}>
    <input type="checkbox" checked={hoehenAn()} onChange={(e) => { setHoehenAn(e.currentTarget.checked); merken('karte.hoehen', e.currentTarget.checked); }} />
    Gebäudehöhen (3D-Gebäudemodell){mpp() > HOEHEN_BIS ? ' – näher heran' : ''}</label>
  <eb.Liste mpp={mpp()} />
</>);
const PdfKnopf = (): JSX.Element => (
  <div class="gk-knoepfe"><button type="button" class="knopf klein" disabled={!ansicht()} onClick={() => karteAlsPdf({ ansicht: ansicht()!, reihe: eb.reihe(), an: eb.an(), deckkraft: eb.deckkraft,
    titel: `Karte ${wahl()?.titel ?? ''}`.trim(), wo: wahl()?.wo, punkt: ziel() ?? undefined })}>PDF / Drucken</button></div>);
/** Am Handy (Wunsch 09.12.2026): die Karte bekommt den Platz – darunter nur zwei zugeklappte Leisten: Ebenen mit Legende, Werte zum Ort. */
function HandyLeisten(): JSX.Element {
  return (<div class="gk-handy">
    <details><summary>Ebenen und Legende</summary><div class="gk-rechts"><Ebenen /><PdfKnopf /></div></details>
    <details><summary>Werte zum Ort</summary><div class="gk-rechts"><Werte /></div></details>
  </div>);
}
function WerteUndEbenen(): JSX.Element {
  return (<>
    <Werte />
    <PdfKnopf />
    <h3>Ebenen</h3>
    <Ebenen />
  </>);
}

/** links wie in den anderen Apps: die Baustellen als Liste – ein Klick wählt sie (dieselbe Wahl wie oben und auf der Karte) */
function Baustellen(p: Mitte) {
  const abschnitte = (): SeitenAbschnitt[] => [{ titel: 'Baustellen', suche: true, eintraege: baustellen().map((x) => ({ id: x.id, titel: projektTitel(x.werte),
    marke: (stand(), lagen.get(x.id) === null) ? { text: 'nicht gefunden', offen: true } : undefined })) }];
  return <Seitenliste name="Baustellen" abschnitte={abschnitte()} aktiv={wahl()?.wo.projekt ?? ''} onWahl={(id) => { const z = baustellen().find((x) => x.id === id); if (z) setWahl({ wert: `p:${id}`, wo: { projekt: id }, titel: projektTitel(z.werte) }); }} />;
}

function KartenApp(p: Mitte) {
  const projekte = createMemo(baustellen);
  const kontakte = createMemo(() => lebende('kontakt').filter((x) => t(x.werte.strasse) && (t(x.werte.plz) || t(x.werte.ort))));
  const [mitte, setMitte] = createSignal<Punkt | null>(null);
  const stufeSetzen = (s: number) => { setStufe(s); merken('karte.stufe', s); };

  // rechts stehen die Werte des gewählten Orts – keine Projektkarte (Wunsch 04.12.2026)
  const projektWaehlen = (id: string) => {
    const z = projekte().find((x) => x.id === id); if (!z) return;
    setWahl({ wert: `p:${id}`, wo: { projekt: id }, titel: projektTitel(z.werte) });
  };
  const waehlen = (w: string) => {
    if (w.startsWith('p:')) projektWaehlen(w.slice(2));
    else if (w.startsWith('k:')) { const k = kontakte().find((x) => x.id === w.slice(2)); if (k) setWahl({ wert: w, wo: { anschrift: anschrift(k.werte) }, titel: t(k.werte.name) }); }
  };
  const frei = (text: string) => setWahl({ wert: '', wo: { anschrift: text }, titel: text });
  // Klick auf eine Stelle der Karte (Wunsch 04.12.2026): diese Stelle wählen – Werte dazu, die Karte bleibt, wo sie ist
  const stelle = (pt: Punkt) => setWahl({ wert: '', wo: { punkt: pt }, titel: 'angeklickte Stelle' });

  // der gewählte Ort: Punkt holen, dorthin; Fehler (nicht gefunden, nicht in NRW) stehen über der Karte
  createEffect(() => { const w = wahl(); if (!w) return; setFehler('');
    if (w.wo.punkt) { setZiel(w.wo.punkt); return; }
    ruf<Punkt>('/api/grundstueck/ort', w.wo).then((m) => { if (wahl() === w) { setZiel(m); setMitte(m); } }, (e: Error) => { if (wahl() === w) { setZiel(null); setFehler(e.message); } }); });
  // vorgewählt: das Projekt, in dem man gerade ist (sonst das erste); die übrigen Baustellen nach und nach
  onMount(() => {
    const start = projekte().find((x) => x.id === projektId()) ?? projekte()[0];
    if (!wahl() && start) projektWaehlen(start.id);
    void baustellenOrten(projekte().map((x) => x.id));
  });
  const marken = createMemo((): Marke[] => { stand();
    const L: Marke[] = projekte().flatMap((x) => { const l = lagen.get(x.id); return l ? [{ id: x.id, ...l, titel: `${projektTitel(x.werte)}\n${anschrift(x.werte)}`, an: wahl()?.wo.projekt === x.id }] : []; });
    const z = ziel(); if (z && !wahl()?.wo.projekt) L.push({ id: '', ...z, titel: wahl()?.titel ?? 'Anschrift', an: true });
    return L; });

  // Gebäudehöhen: je 100-m-Abschnitt der Mitte einmal geholt (der Server liefert 250 m ringsum)
  createEffect(() => { const m = mitte(); if (m && hoehenAn() && mpp() <= HOEHEN_BIS) hoehenHolen(m.e, m.n); });
  const optionen = () => projekte().map((x) => ({ wert: `p:${x.id}`, titel: `${projektTitel(x.werte)} – ${anschrift(x.werte)}` }));
  return (
    <div class="blatt kt">
      <div class="kt-kopf">
        <Auswahlliste titel="Anschrift, Projekt oder Adresse" platzhalter="Anschrift eingeben oder Projekt bzw. Adresse suchen …" optionen={optionen()} wert={wahl()?.wert || null} onWert={waehlen}
          weitere={{ titel: 'Adressen', optionen: kontakte().map((k) => ({ wert: `k:${k.id}`, titel: `${t(k.werte.name)} – ${anschrift(k.werte)}` })) }}
          neu={{ titel: 'auf der Karte suchen', tun: frei }} />
        <Show when={wahl() && !wahl()!.wert}><span class="still-text">{wahl()!.titel}</span></Show>
        <span class="luecke" />
        <span class="still-text klein-text">{marken().filter((m) => m.id).length} von {projekte().length} Baustellen auf der Karte</span>
      </div>
      <Show when={fehler()}><p class="feld-fehler">{fehler()}</p></Show>
      <div class="gk" classList={{ 'ohne-rechts': !handy(), 'am-handy': handy() }}>
        <div class="gk-links">
          <Show when={mitte()} fallback={<div class="gk-karte gk-leer"><p class="still-text">{wahl() ? 'Der Ort wird gesucht …' : 'Oben eine Anschrift eingeben oder ein Projekt bzw. eine Adresse wählen.'}</p></div>}>
            <Karte mitte={mitte()!} marken={marken()} ziel={ziel() ?? undefined} stufe={Math.min(stufe(), STUFEN.length - 1)} an={eb.an()} reihe={eb.reihe()} deckkraft={eb.deckkraft} onMitte={setMitte} onStufe={stufeSetzen}
              onMarke={(id) => { if (id) projektWaehlen(id); }} onPunkt={stelle} onAnsicht={setAnsicht}
              ueber={hoehenAn() && mpp() <= HOEHEN_BIS ? (bild) => <Hoehen bild={bild} /> : undefined} />
          </Show>
          {eb.quelle(ansicht()?.mpp ?? STUFEN[stufe()]!)}
          <Show when={hoehenAn() && mpp() <= HOEHEN_BIS}><p class="still-text klein-text">Gebäudehöhen: Geobasis NRW, 3D-Gebäudemodell LoD2 – Datenlizenz Deutschland Zero 2.0</p></Show>
        </div>
        <Show when={handy()}><HandyLeisten /></Show>
      </div>
    </div>
  );
}

export const KARTE_MITTE: Record<string, Anpassung> = {
  'karte.baustellen': { mitte: (p) => <KartenApp {...p} />, links: (p) => <Baustellen {...p} />, linksTitel: 'Baustellen', ohneNeu: true, menueMitte: () => <></>,
    detailsOhneWahl: (heftzwecke) => handy() ? undefined : <Kartenrahmen klasse="gk-rechts" label="Werte und Ebenen" titel={wahl()?.titel ?? 'Werte'} heftzwecke={heftzwecke()}><WerteUndEbenen /></Kartenrahmen>,
    // im eigenen Fenster: Ort, Punkt und Ausschnitt kommen von der Karte
    fensterStand: { lesen: () => ({ wahl: wahl(), ziel: ziel(), ansicht: ansicht(), fehler: fehler() }),
      setzen: (v) => { const x = (v ?? {}) as { wahl?: Wahl | null; ziel?: Punkt | null; ansicht?: Ansicht | null; fehler?: string };
        setWahl(x.wahl ?? null); setZiel(x.ziel ?? null); setAnsicht(x.ansicht ?? null); setFehler(x.fehler ?? ''); } } },
};
