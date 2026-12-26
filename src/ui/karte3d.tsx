// App „Karte“ in 3D (Wunsch 21.12.2026): das eigene Gebäude (Gebäudemodell des Projekts – Plan oder Massenmodell) und die Nachbarbebauung genau
// wie im 3D des Gebäudemodells (derselbe Baustein Ansicht3d, dieselbe Umgebung aus LoD2), darunter die eingeschalteten Ebenen der Karte als Fläche.
// Ziehen dreht, Rad zoomt, rechte Taste verschiebt. Ohne Projekt (Anschrift, angeklickte Stelle): nur Nachbarbebauung und Karte.
import { Show, createMemo, createResource } from 'solid-js';
import { Ansicht3d, type Netz } from './baukasten/ansicht3d';
import { massenDerVersion, nachbarn, netzLaden } from './gebaeude3d';
import { bilder } from './grundstueckskarte';
import { lebende } from './unterbau/abgleich';
import { ruf } from './unterbau/api';

type Wo = { projekt?: string; anschrift?: string; punkt?: { e: number; n: number } };
type Umgebung = { teile: Netz['elemente']; boden: { bbox: number[]; ecken: number[] }; quelle: string; /** die Nachbarhäuser fehlen, weil der Dienst des Landes nicht antwortet */ fehler?: string };
const LEER: Netz = { elemente: [], geschosse: [] };
const PX = 1024;   // Kantenlänge des Kartenbilds (160 m → gut 15 cm je Bildpunkt)

const bildLaden = async (src: string): Promise<HTMLImageElement> => { const i = new Image(); i.src = src; await i.decode(); return i; };

export function Karte3d(p: { wo: Wo; reihe: string[]; an: Set<string>; deckkraft: (id: string) => number }) {
  // das Gebäudemodell des Projekts: die gültige Version (sonst die erste) – mit Plan dessen Netz, sonst das Massenmodell
  const version = createMemo(() => { const pr = p.wo.projekt; if (!pr) return '';
    const gv = lebende('version').filter((v) => v.werte.projekt === pr && v.werte.bereich === 'gebaeudemodell'); return (gv.find((v) => v.werte.gueltig) ?? gv[0])?.id ?? ''; });
  const [plan] = createResource(() => version() || false, (v) => netzLaden(v));
  const modell = createMemo((): Netz | undefined => {
    const v = version(); if (!v) return LEER;
    if (plan.loading) return undefined;
    return plan() ?? massenDerVersion(v, lebende('bauteil').filter((b) => b.werte.version === v)) ?? LEER;
  });
  // Umgebung und Boden kommen in einer Antwort (dieselben Achsen) – einmal je Ort geholt
  let holen: Promise<Umgebung> | null = null;
  const umgebung = () => (holen ??= ruf<Umgebung>('/api/grundstueck/umgebung', { ...p.wo, ...(version() ? { version: version() } : {}) }));
  // die Karte als Bild: die eingeschalteten Ebenen von unten nach oben, je mit ihrer Deckkraft (ohne die selbst gezeichneten Gebäudehöhen)
  const boden = { titel: 'Die eingeschalteten Ebenen der Karte als Fläche darunter (160 × 160 m)', laden: async () => {
    const { boden: b } = await umgebung();
    const c = document.createElement('canvas'); c.width = c.height = PX; const g = c.getContext('2d')!;
    g.fillStyle = '#f2f1ec'; g.fillRect(0, 0, PX, PX);
    for (const x of bilder(p.reihe, p.an, 160 / PX).filter((y) => y.ebene.basis !== 'zeichnung')) {
      const q = new URLSearchParams({ ebene: x.ebene.id, bbox: b.bbox.map((z) => z.toFixed(2)).join(','), b: String(PX), h: String(PX), ...(x.n != null ? { n: String(x.n) } : {}) });
      const i = await bildLaden(`/api/grundstueck/bild?${q}`).catch(() => null); if (!i) continue;
      g.globalAlpha = p.deckkraft(x.ebene.id) / 100; g.drawImage(i, 0, 0, PX, PX);
    }
    g.globalAlpha = 1;
    return { bild: c, ecken: b.ecken };
  } };
  return (
    <div class="karte-3d">
      <Show when={modell()} keyed fallback={<p class="still-text">3D-Ansicht wird geladen …</p>}>
        {(n) => <Ansicht3d netz={n} faerbungen={[]} gewaehlt={() => new Set<string>()} onWahl={() => undefined} umgebung={{ quelle: 'Geobasis NRW, 3D-Gebäudemodell LoD2', laden: async () => { const u = await umgebung(); if (u.fehler) holen = null; return nachbarn(u); } }} umgebungAn boden={boden} />}
      </Show>
    </div>
  );
}
