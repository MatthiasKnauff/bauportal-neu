// Wärmeschutz → Reiter „3D“ rechts (wie bisher, ws-modell3d): das Gebäude aus dem gültigen Gebäudemodell, gefärbt nach dem Nachweis.
// Derselbe 3D-Baustein wie im Gebäudemodell (baukasten/ansicht3d) – hier nur die Zuordnung: Bauteil des Nachweises → Aufbau →
// Bauteile des Modells mit diesem Aufbau. Klick im Modell wählt das Bauteil des Nachweises; ein gewähltes Bauteil leuchtet im Modell.
import { Show, createMemo } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { typTitel, type Zeile as WsZeile } from '../module/waermeschutz/nachweis';
import { stufe } from '../module/waermeschutz/regeln';
import { Ansicht3d, type Faerbung } from './baukasten/ansicht3d';
import { netzDerVersion } from './gebaeude3d';
import { modellBauteile, modellVersion } from './lvquelle';
import { sicht } from './unterbau/abgleich';

/** Ampel wie bisher: hält ein · bis 10 % darüber · darüber · noch ohne U-Wert */
const AMPEL = { gut: '#58b368', knapp: '#e9b949', drueber: '#d9534f', offen: '#b9b7af' };
const ARTEN = ['#d8c4a1', '#c2694b', '#b0553d', '#9fa9b3', '#7f8c99', '#8b99a6', '#a58bb5', '#c9a26b', '#e6e3dc', '#7db5da', '#8a6a4f'];
const de = (x: number, st: number) => x.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });

// dieselbe Bewertung wie in Karte und Prüfung (stufe, 19.12.2026 – vorher eigene Grenze ohne Rundung: „knapp drüber“ erschien rot)
const ampel = (z: WsZeile) => { if (z.u == null) return AMPEL.offen; if (z.ok !== false) return AMPEL.gut; const s = stufe(z.u, z.umax ?? null)?.stufe; return s === 2 ? AMPEL.knapp : AMPEL.drueber; };

export function Waermeschutz3d(p: { projekt: string; zeilen: () => WsZeile[]; gewaehlt: () => string | null; onWahl: (id: string | null) => void }) {
  const version = () => modellVersion(p.projekt)?.id ?? '';
  const [netz] = netzDerVersion(version);
  // der Aufbau eines Bauteils im Nachweis kann ein Arbeitsstand sein – im Modell steht dann sein Ursprung
  const imModell = (a: string) => String(sicht.aufbau?.[a]?.werte.ursprung || a);
  /** Kennung des Bauteils im Plan → Bauteil des Modells → Bauteil des Nachweises (über den Aufbau) */
  const zuordnung = createMemo(() => {
    const nachAufbau = new Map(p.zeilen().filter((z) => z.aufbau).map((z) => [imModell(z.aufbau), z]));
    const k = new Map<string, { modell: Zeile; ws?: WsZeile }>();
    for (const b of modellBauteile(p.projekt)) if (b.werte.kennung) k.set(String(b.werte.kennung), { modell: b, ws: nachAufbau.get(String(b.werte.aufbau ?? '')) });
    return k;
  });
  const ws = (k: string) => zuordnung().get(k)?.ws;
  const gewaehlt = () => {
    const z = p.zeilen().find((x) => x.id === p.gewaehlt()); if (!z?.aufbau) return new Set<string>();
    const a = imModell(z.aufbau); return new Set([...zuordnung()].filter(([, v]) => v.modell.werte.aufbau === a).map(([k]) => k));
  };
  const typen = () => [...new Set(p.zeilen().map((z) => z.typ))];
  const faerbungen = (): Faerbung[] => [
    { key: 'u', titel: 'U-Wert', farbe: (k) => { const z = ws(k); return z ? ampel(z) : null; },
      legende: [[AMPEL.gut, 'hält den Höchstwert ein'], [AMPEL.knapp, 'bis 10 % darüber'], [AMPEL.drueber, 'darüber'], [AMPEL.offen, 'noch ohne U-Wert'], ['#e4e2dc', 'nicht im Nachweis']] },
    { key: 'art', titel: 'Bauteilart', farbe: (k) => { const z = ws(k); return z ? ARTEN[Math.max(0, typen().indexOf(z.typ)) % ARTEN.length]! : null; },
      legende: [...typen().map((t, i): [string, string] => [ARTEN[i % ARTEN.length]!, typTitel(t)]), ['#e4e2dc', 'nicht im Nachweis']] },
  ];
  const info = (k: string) => {
    const v = zuordnung().get(k), z = v?.ws;
    if (!v) return 'nicht im Modell (z. B. Einzelteil eines Fensters)';
    if (!z) return `${String(v.modell.werte.name ?? 'Bauteil')} – nicht im Nachweis`;
    return `${[z.kurz, z.name].filter(Boolean).join(' ')} · ${z.typTitel}${z.flaeche ? ` · ${de(z.flaeche, 1)} m²` : ''} – ${z.u == null ? 'noch ohne U-Wert'
      : `U = ${de(z.u, 3)}${z.umax != null ? ` · U max ${de(z.umax, 2)} ${z.ok !== false ? '✓' : '✗'}` : ' · keine Anforderung'}`}`;
  };
  const wahl = (k: string | null) => { const z = k ? ws(k) : undefined; if (z) p.onWahl(z.id); };
  return (
    <div class="ws-3d">
      <Show when={version()} fallback={<p class="still-text">Für das Projekt gibt es noch kein Gebäudemodell.</p>}>
        <Show when={netz.state !== 'errored'} fallback={<p class="still-text">{String((netz.error as Error)?.message ?? 'Die 3D-Ansicht lässt sich nicht laden.')}</p>}>
          <Show when={netz()} keyed fallback={<p class="still-text">{netz.state === 'ready' ? 'Die 3D-Ansicht entsteht aus dem Plan – im Gebäudemodell „IFC einlesen“.' : '3D-Ansicht wird geladen …'}</p>}>
            {(n) => <Ansicht3d netz={n} faerbungen={faerbungen()} gewaehlt={gewaehlt} onWahl={wahl} info={info} />}
          </Show>
        </Show>
      </Show>
    </div>
  );
}
