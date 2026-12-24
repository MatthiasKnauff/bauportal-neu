// Maße eines Hauses aus dem 3D-Gebäudemodell des Landes (Geobasis NRW, LoD2) – ein Eingang ins Gebäudemodell (Plan-Dokument: „Adresse und Geodaten“,
// Belegstufe B): holen, ansehen, übernehmen. Übernommen wird nur mit Klick. Rechnung: kern/landeshaus.ts.
import { For, Match, Switch, createResource } from 'solid-js';
import type { LandesHaus } from '../kern/landeshaus';
import { WERT } from '../module/gebaeudewissen/namen';
import { Dialog } from './baukasten/dialog';
import { ruf } from './unterbau/api';

const zahl = (n: number, stellen = 0) => n.toLocaleString('de-DE', { maximumFractionDigits: stellen });
/** Der Umriss von oben, Norden oben – damit man sieht, ob es das richtige Haus ist. */
function Umriss(p: { haus: LandesHaus }) {
  const alle = p.haus.umrisse.flat(), x0 = Math.min(...alle.map((q) => q[0])), x1 = Math.max(...alle.map((q) => q[0])), y0 = Math.min(...alle.map((q) => q[1])), y1 = Math.max(...alle.map((q) => q[1]));
  const rand = Math.max(x1 - x0, y1 - y0) * 0.06;
  return <figure class="lh-umriss"><svg viewBox={`${-rand} ${-rand} ${x1 - x0 + 2 * rand} ${y1 - y0 + 2 * rand}`} role="img" aria-label="Umriss des Hauses, Norden oben">
    <For each={p.haus.umrisse}>{(r) => <polygon points={r.map((q) => `${(q[0] - x0).toFixed(2)},${(y1 - q[1]).toFixed(2)}`).join(' ')} vector-effect="non-scaling-stroke" />}</For></svg>
    <figcaption class="still-text klein-text">von oben, Norden oben</figcaption></figure>;
}
/** `dachform`, `neigung`: was am Gebäude schon steht – weicht das Landesmodell ab, steht es daneben. */
export function LandeshausFenster(p: { projekt: string; dachform: string; onZu: () => void; onWahl: (h: LandesHaus) => void }) {
  const [r] = createResource(() => ruf<{ haus: LandesHaus | null; quelle: string }>('/api/grundstueck/haus', { projekt: p.projekt }));
  const haus = () => (r.error ? null : r()?.haus ?? null);
  const zeilen = (h: LandesHaus): [string, string][] => [
    ['Grundfläche', `${zahl(h.grundflaeche, 1)} m²`], ['Außenwände', `${zahl(h.umfang, 1)} m frei${h.amNachbarn > 0 ? `, ${zahl(h.amNachbarn, 1)} m am Nachbarhaus` : ''}`],
    ['Fassade bis zur Traufe', `${zahl(h.fassade)} m², mit Fenstern`], ...(h.giebel > 0 ? [['Giebel darüber', `${zahl(h.giebel)} m²`] as [string, string]] : []), ['Dachfläche', `${zahl(h.dachflaeche)} m², ohne Überstand`],
    ['Traufe / First', `${zahl(h.traufe, 1)} m / ${zahl(h.first, 1)} m über dem Gelände`],
    ['Dach', `${h.dachform ? WERT[h.dachform] ?? h.dachform : 'keine einheitliche Form'}${h.neigung != null ? `, ${h.neigung}°` : ''}${h.dachform && p.dachform && h.dachform !== p.dachform ? ` – am Gebäude steht: ${WERT[p.dachform] ?? p.dachform}` : ''}`],
    ...(h.teile > 1 ? [['Gebäudeteile', String(h.teile)] as [string, string]] : []), ...(h.stand ? [['Stand', h.stand.split('-').reverse().join('.')] as [string, string]] : [])];
  return (
    <Dialog titel="Maße vom Land holen" unter="3D-Gebäudemodell, Geobasis NRW" breit onAbbrechen={p.onZu}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!haus()} onClick={() => p.onWahl(haus()!)}>Übernehmen</button></>}>
      <Switch>
        <Match when={r.loading}><p class="still-text">Das Haus an der Adresse des Projekts wird gesucht …</p></Match>
        <Match when={r.error}><p class="gefahr-text">{(r.error as Error).message}</p></Match>
        <Match when={!haus()}><p>An der Adresse des Projekts steht im 3D-Gebäudemodell kein Haus. Es wird keines aus der Nachbarschaft genommen – bitte die Anschrift des Projekts prüfen.</p></Match>
        <Match when={haus()}>{(h) => <>
          <div class="lh-reihe"><Umriss haus={h()} /><table class="matrix lh-werte" aria-label="Maße des Hauses"><tbody><For each={zeilen(h())}>{([t, w]) => <tr><th scope="row">{t}</th><td>{w}</td></tr>}</For></tbody></table></div>
          <p class="still-text klein-text">Der Umriss ist der des Liegenschaftskatasters. Die Höhen sind laut Produktstandard der Vermessungsverwaltungen auf etwa 1 m genau, das Dach ist eine vereinfachte Form. Wände am Nachbarhaus zählen nicht zur Fassade; ein Sockel über dem Gelände zählt mit.</p>
          <p class="still-text klein-text">Die Maße kommen als Aussagen mit Belegstufe B ans Gebäude. Die Schätzung aus der Wohnfläche bleibt daneben stehen, ein eingelesener Plan geht vor.</p>
        </>}</Match>
      </Switch>
    </Dialog>
  );
}
