// App „Karte“ (Wunsch 04.12.2026): oben eine Anschrift frei eingeben oder suchen – Projekte (Baustelle) und Adressen aus der Datenbank –,
// darunter die Karte mit den Ebenen von NRW und alle Baustellen als Punkte, daneben die Werte zum gewählten Ort (Flurstück, Fläche,
// Höhe, Bodenrichtwert). Dieselben Bausteine wie die Grundstückskarte der Projektdaten (Karte, Ebenenwahl, Werte).
// Datenschutz (Entscheidung 04.12.2026): gesucht wird nur im Bauportal; eine Kontaktanschrift geht erst hinaus, wenn sie gewählt ist,
// und dann nur die Anschrift – kein Name.
import { Show, createEffect, createMemo, createSignal, onMount } from 'solid-js';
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
const projektTitel = (w: Record<string, unknown>) => [t(w.nummer), t(w.name)].filter(Boolean).join(' · ');
const [wahl, setWahl] = createSignal<{ wert: string; wo: Wo; titel: string } | null>(null);

/** links wie in den anderen Apps: die Baustellen als Liste – ein Klick wählt sie (dieselbe Wahl wie oben und auf der Karte) */
function Baustellen(p: Mitte) {
  const abschnitte = (): SeitenAbschnitt[] => [{ titel: 'Baustellen', suche: true, eintraege: baustellen().map((x) => ({ id: x.id, titel: projektTitel(x.werte),
    marke: (stand(), lagen.get(x.id) === null) ? { text: 'nicht gefunden', offen: true } : undefined })) }];
  return <Seitenliste name="Baustellen" abschnitte={abschnitte()} aktiv={wahl()?.wo.projekt ?? ''} onWahl={(id) => { const z = baustellen().find((x) => x.id === id); if (z) { setWahl({ wert: `p:${id}`, wo: { projekt: id }, titel: projektTitel(z.werte) }); p.onWahl(id); } }} />;
}

function KartenApp(p: Mitte) {
  const projekte = createMemo(baustellen);
  const kontakte = createMemo(() => lebende('kontakt').filter((x) => t(x.werte.strasse) && (t(x.werte.plz) || t(x.werte.ort))));
  const [mitte, setMitte] = createSignal<Punkt | null>(null);
  const [ziel, setZiel] = createSignal<Punkt | null>(null);
  const [fehler, setFehler] = createSignal('');
  const [stufe, setStufe] = createSignal(holen<number>('karte.stufe', 3));
  const eb = ebenenWahl('karte.ebenen', ['karte', 'kataster']);
  const stufeSetzen = (s: number) => { setStufe(s); merken('karte.stufe', s); };

  // die Projektkarte rechts nur, wenn man selbst wählt – und nicht am Handy: dort bliebe sonst von der Karte nichts zu sehen
  const projektWaehlen = (id: string, karteRechts = true) => {
    const z = projekte().find((x) => x.id === id); if (!z) return;
    setWahl({ wert: `p:${id}`, wo: { projekt: id }, titel: projektTitel(z.werte) });
    if (karteRechts && !handy()) p.onWahl(id);
  };
  const waehlen = (w: string) => {
    if (w.startsWith('p:')) projektWaehlen(w.slice(2));
    else if (w.startsWith('k:')) { const k = kontakte().find((x) => x.id === w.slice(2)); if (k) { setWahl({ wert: w, wo: { anschrift: anschrift(k.werte) }, titel: t(k.werte.name) }); p.onWahl(null); } }
  };
  const frei = (text: string) => { setWahl({ wert: '', wo: { anschrift: text }, titel: text }); p.onWahl(null); };
  // Klick auf eine Stelle der Karte (Wunsch 04.12.2026): diese Stelle wählen – Werte dazu, die Karte bleibt, wo sie ist
  const stelle = (pt: Punkt) => { setWahl({ wert: '', wo: { punkt: pt }, titel: 'angeklickte Stelle' }); p.onWahl(null); };
  const [ansicht, setAnsicht] = createSignal<Ansicht | null>(null);

  // der gewählte Ort: Punkt holen, dorthin; Fehler (nicht gefunden, nicht in NRW) stehen über der Karte
  createEffect(() => { const w = wahl(); if (!w) return; setFehler('');
    if (w.wo.punkt) { setZiel(w.wo.punkt); return; }
    ruf<Punkt>('/api/grundstueck/ort', w.wo).then((m) => { if (wahl() === w) { setZiel(m); setMitte(m); } }, (e: Error) => { if (wahl() === w) { setZiel(null); setFehler(e.message); } }); });
  // vorgewählt: das Projekt, in dem man gerade ist (sonst das erste); die übrigen Baustellen nach und nach
  onMount(() => {
    const start = projekte().find((x) => x.id === projektId()) ?? projekte()[0];
    if (!wahl() && start) projektWaehlen(start.id, false);
    void baustellenOrten(projekte().map((x) => x.id));
  });
  const marken = createMemo((): Marke[] => { stand();
    const L: Marke[] = projekte().flatMap((x) => { const l = lagen.get(x.id); return l ? [{ id: x.id, ...l, titel: `${[t(x.werte.nummer), t(x.werte.name)].filter(Boolean).join(' · ')}\n${anschrift(x.werte)}`, an: wahl()?.wo.projekt === x.id }] : []; });
    const z = ziel(); if (z && !wahl()?.wo.projekt) L.push({ id: '', ...z, titel: wahl()?.titel ?? 'Anschrift', an: true });
    return L; });

  const optionen = () => projekte().map((x) => ({ wert: `p:${x.id}`, titel: `${[t(x.werte.nummer), t(x.werte.name)].filter(Boolean).join(' · ')} – ${anschrift(x.werte)}` }));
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
      <div class="gk">
        <div class="gk-links">
          <Show when={mitte()} fallback={<div class="gk-karte gk-leer"><p class="still-text">{wahl() ? 'Der Ort wird gesucht …' : 'Oben eine Anschrift eingeben oder ein Projekt bzw. eine Adresse wählen.'}</p></div>}>
            <Karte mitte={mitte()!} marken={marken()} ziel={ziel() ?? undefined} stufe={Math.min(stufe(), STUFEN.length - 1)} an={eb.an()} reihe={eb.reihe()} onMitte={setMitte} onStufe={stufeSetzen}
              onMarke={(id) => { if (id) projektWaehlen(id); }} onPunkt={stelle} onAnsicht={setAnsicht} />
          </Show>
          {eb.quelle(ansicht()?.mpp ?? STUFEN[stufe()]!)}
        </div>
        <div class="gk-rechts">
          <Show when={wahl() && ziel()} fallback={<div class="gk-werte"><h3>Werte</h3><p class="still-text">{fehler() ? '' : 'Noch kein Ort gewählt – oben suchen oder in die Karte klicken.'}</p></div>}>
            <GrundstueckWerte wo={wahl()!.wo} onEbene={(id) => eb.schalten(id, true)} />
          </Show>
          <div class="gk-knoepfe"><button type="button" class="knopf klein" disabled={!ansicht()} onClick={() => void karteAlsPdf({ ansicht: ansicht()!, reihe: eb.reihe(), an: eb.an(),
            titel: `Karte ${wahl()?.titel ?? ''}`.trim(), wo: wahl()?.wo, punkt: ziel() ?? undefined })}>PDF / Drucken</button></div>
          <h3>Ebenen</h3>
          <eb.Liste mpp={ansicht()?.mpp ?? STUFEN[stufe()]!} />
        </div>
      </div>
    </div>
  );
}

export const KARTE_MITTE: Record<string, Anpassung> = {
  'karte.baustellen': { mitte: (p) => <KartenApp {...p} />, links: (p) => <Baustellen {...p} />, linksTitel: 'Baustellen', ohneNeu: true, menueMitte: () => <></>,
    detailsHinweis: 'Ein Projekt wählen (oben oder einen Punkt auf der Karte) – hier steht dann seine Karte.' },
};
