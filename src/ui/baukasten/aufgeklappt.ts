// Ein Feld, das am Seitenende hängt und seinem Knopf folgt (Auswahlliste, Farbwahl): so schneidet es kein Fenster und keine Karte ab.
// Ein Klick daneben und eine neue Fenstergröße schließen es; rollt etwas außerhalb, wandert es mit – ist der Knopf nicht mehr zu sehen, schließt es.
import { onCleanup } from 'solid-js';

export function aufgeklappt(o: { knopf: () => Element; feld: () => Element | undefined; messen: () => void; zu: () => void }): { an: () => void; weg: () => void } {
  const draussen = (e: MouseEvent) => { const t = e.target as Node; if (!o.knopf().contains(t) && !o.feld()?.contains(t)) o.zu(); };
  const gerollt = (e: Event) => { if (o.feld()?.contains(e.target as Node)) return; const r = o.knopf().getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) o.zu(); else o.messen(); };
  const weg = () => { document.removeEventListener('mousedown', draussen); document.removeEventListener('scroll', gerollt, true); removeEventListener('resize', o.zu); };
  onCleanup(weg);
  return { an: () => { document.addEventListener('mousedown', draussen); document.addEventListener('scroll', gerollt, true); addEventListener('resize', o.zu); }, weg };
}
