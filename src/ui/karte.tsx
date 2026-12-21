// App „Karte“ (Wunsch 04.12.2026): oben eine Anschrift frei eingeben oder suchen – Projekte (Baustelle) und Adressen aus der Datenbank –,
// darunter die Karte mit den Ebenen von NRW und alle Baustellen als Punkte, daneben die Werte zum gewählten Ort (Flurstück, Fläche,
// Höhe, Bodenrichtwert). Dieselben Bausteine wie die Grundstückskarte der Projektdaten (Karte, Ebenenwahl, Werte).
// Datenschutz (Entscheidung 04.12.2026): gesucht wird nur im Bauportal; eine Kontaktanschrift geht erst hinaus, wenn sie gewählt ist,
// und dann nur die Anschrift – kein Name.
import { projektTitel as projektTitelVon } from '../kern/werttext';
import { Show, createEffect, createMemo, createRoot, createSignal, onMount, type JSX } from 'solid-js';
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
import { textVon as t } from '../kern/werttext';
import { Knopfreihe } from './baukasten/knopfreihe';
import { Karte3d } from './karte3d';

type Wo = { projekt?: string; anschrift?: string; punkt?: { e: number; n: number } };
type Punkt = { e: number; n: number };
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
// 2D oder 3D (Wunsch 21.12.2026): in 3D das Gebäude und die Nachbarbebauung wie im Gebäudemodell, die Karte als Fläche darunter – gemerkt
const [raum, setRaum] = createSignal<'2d' | '3d'>(holen<'2d' | '3d'>('karte.raum', '2d'));
const mpp = () => ansicht()?.mpp ?? STUFEN[Math.min(stufe(), STUFEN.length - 1)]!;
// Gebäudehöhen: früher ein eigener Schalter über der Liste, seit 09.12.2026 eine Ebene wie die anderen – wer sie an hatte, behält sie an
if (holen<boolean>('karte.hoehen', false)) { eb.schalten('hoehen', true); merken('karte.hoehen', false); }

/** Werte zum gewählten Ort, PDF und die Ebenen mit Legende – rechts (am Handy unter der Karte) */
const Werte = (): JSX.Element => (
  <Show when={wahl() && ziel()} fallback={<div class="gk-werte"><h3>Werte</h3><p class="still-text">{fehler() ? '' : 'Noch kein Ort gewählt – oben suchen oder in die Karte klicken.'}</p></div>}>
    <GrundstueckWerte wo={wahl()!.wo} onEbene={(id) => eb.schalten(id, true)} an={eb.an()} />
  </Show>);
const Ebenen = (): JSX.Element => <eb.Liste mpp={mpp()} />;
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

  const optionen = () => projekte().map((x) => ({ wert: `p:${x.id}`, titel: `${projektTitel(x.werte)} – ${anschrift(x.werte)}` }));
  return (
    <div class="blatt kt">
      <div class="kt-kopf">
        <Auswahlliste titel="Anschrift, Projekt oder Adresse" platzhalter="Anschrift eingeben oder Projekt bzw. Adresse suchen …" optionen={optionen()} wert={wahl()?.wert || null} onWert={waehlen}
          weitere={{ titel: 'Adressen', optionen: kontakte().map((k) => ({ wert: `k:${k.id}`, titel: `${t(k.werte.name)} – ${anschrift(k.werte)}` })) }}
          neu={{ titel: 'auf der Karte suchen', tun: frei }} />
        <Show when={wahl() && !wahl()!.wert}><span class="still-text">{wahl()!.titel}</span></Show>
        <span class="luecke" />
        <Knopfreihe segment klein titel="Darstellung" optionen={[{ wert: '2d', titel: '2D' }, { wert: '3d', titel: '3D', hinweis: 'Gebäude und Nachbarbebauung in 3D, die Karte darunter – ziehen dreht, Rad zoomt, rechte Taste verschiebt' }]}
          wert={raum()} onWert={(w) => { setRaum(w as '2d' | '3d'); merken('karte.raum', w); }} />
        <span class="still-text klein-text">{marken().filter((m) => m.id).length} von {projekte().length} Baustellen auf der Karte</span>
      </div>
      <Show when={fehler()}><p class="feld-fehler">{fehler()}</p></Show>
      <div class="gk" classList={{ 'ohne-rechts': !handy(), 'am-handy': handy() }}>
        <div class="gk-links">
          <Show when={raum() === '3d'}>
            <Show when={wahl() && ziel() ? `${JSON.stringify(wahl()!.wo)}|${eb.reihe().filter((x) => eb.an().has(x)).join(',')}` : ''} keyed fallback={<div class="gk-karte gk-leer"><p class="still-text">{wahl() ? 'Der Ort wird gesucht …' : 'Oben eine Anschrift eingeben oder ein Projekt bzw. eine Adresse wählen.'}</p></div>}>
              {(_k) => <Karte3d wo={wahl()!.wo} reihe={eb.reihe()} an={eb.an()} deckkraft={eb.deckkraft} />}
            </Show>
          </Show>
          <Show when={raum() === '2d' && mitte()} fallback={raum() === '3d' ? undefined :<div class="gk-karte gk-leer"><p class="still-text">{wahl() ? 'Der Ort wird gesucht …' : 'Oben eine Anschrift eingeben oder ein Projekt bzw. eine Adresse wählen.'}</p></div>}>
            <Karte mitte={mitte()!} marken={marken()} ziel={ziel() ?? undefined} stufe={Math.min(stufe(), STUFEN.length - 1)} an={eb.an()} reihe={eb.reihe()} deckkraft={eb.deckkraft} onMitte={setMitte} onStufe={stufeSetzen}
              onMarke={(id) => { if (id) projektWaehlen(id); }} onPunkt={stelle} onAnsicht={setAnsicht} />
          </Show>
          {eb.quelle(ansicht()?.mpp ?? STUFEN[stufe()]!)}
        </div>
        <Show when={handy()}><HandyLeisten /></Show>
      </div>
    </div>
  );
}

export const KARTE_MITTE: Record<string, Anpassung> = {
  'karte.baustellen': { mitte: (p) => <KartenApp {...p} />, links: (p) => <Baustellen {...p} />, linksTitel: 'Baustellen', ohneNeu: true, menueMitte: () => <></>,
    detailsOhneWahl: (heftzwecke) => handy() ? undefined : <Kartenrahmen klasse="gk-rechts" label="Werte und Ebenen" titel={wahl()?.titel ?? 'Werte'} heftzwecke={heftzwecke()}><WerteUndEbenen /></Kartenrahmen> },
};
