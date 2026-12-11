// Ein Feld, das am Seitenende hängt und seinem Knopf folgt (Auswahlliste, Farbwahl): so schneidet es kein Fenster und keine Karte ab.
// Ein Klick daneben und eine neue Fenstergröße schließen es; rollt etwas außerhalb, wandert es mit – ist der Knopf nicht mehr zu sehen, schließt es.
import { onCleanup } from 'solid-js';

export function aufgeklappt(o: { knopf: () => Element; feld: () => Element | undefined; messen: () => void; zu: () => void }): { an: () => void; weg: () => void } {
  // im Dokument des Knopfs – auch in einem aus dem Browser gezogenen Fenster (unterbau/ausserhalb)
  let d: Document = document, w: Window = window;
  const draussen = (e: MouseEvent) => { const t = e.target as Node; if (!o.knopf().contains(t) && !o.feld()?.contains(t)) o.zu(); };
  const gerollt = (e: Event) => { if (o.feld()?.contains(e.target as Node)) return; const r = o.knopf().getBoundingClientRect(); if (r.bottom < 0 || r.top > w.innerHeight) o.zu(); else o.messen(); };
  const weg = () => { d.removeEventListener('mousedown', draussen); d.removeEventListener('scroll', gerollt, true); w.removeEventListener('resize', o.zu); };
  onCleanup(weg);
  return { an: () => { d = o.knopf().ownerDocument; w = d.defaultView ?? window; d.addEventListener('mousedown', draussen); d.addEventListener('scroll', gerollt, true); w.addEventListener('resize', o.zu); }, weg };
}
