// Ein Feld, das am Seitenende hängt und seinem Knopf folgt (Auswahlliste, Farbwahl): so schneidet es kein Fenster und keine Karte ab.
// Ein Klick daneben schließt es; rollt etwas außerhalb oder ändert sich die Fenstergröße, wandert es mit – ist der Knopf nicht mehr zu sehen, schließt es.
import { tippen } from '../unterbau/geraet';
import { onCleanup } from 'solid-js';

export function aufgeklappt(o: { knopf: () => Element; feld: () => Element | undefined; messen: () => void; zu: () => void }): { an: () => void; weg: () => void } {
  // im Dokument des Knopfs – auch in einem aus dem Browser gezogenen Fenster (unterbau/ausserhalb)
  let d: Document = document, w: Window = window;
  const draussen = (e: MouseEvent) => { const t = e.target as Node; if (!o.knopf().contains(t) && !o.feld()?.contains(t)) o.zu(); };
  // Rollen und eine neue Fenstergröße heißen nicht „weg von der Liste“: Am Handy ändert sich die Höhe, sobald die Tastatur oder die Leiste des
  // Browsers kommt und geht – die Liste ging dabei zu, bevor der Fingertipp auf einer Firma ankam (Fehler 15.12.2026, Bautagebuch am iPhone).
  // Sie zieht mit und geht erst zu, wenn ihr Knopf nicht mehr zu sehen ist.
  // Am Handy (Finger) schließt Rollen nie – iOS rollt die Seite selbst, wenn die Tastatur kommt; dort schließt nur ein Tipp daneben (15.12.2026, zweiter Anlauf).
  const gerollt = (e: Event) => { if (e.type === 'scroll' && o.feld()?.contains(e.target as Node)) return; const r = o.knopf().getBoundingClientRect(); if (!tippen(w) && (r.bottom < 0 || r.top > w.innerHeight)) o.zu(); else o.messen(); };
  const weg = () => { d.removeEventListener('mousedown', draussen); d.removeEventListener('scroll', gerollt, true); w.removeEventListener('resize', gerollt); };
  onCleanup(weg);
  return { an: () => { d = o.knopf().ownerDocument; w = d.defaultView ?? window; d.addEventListener('mousedown', draussen); d.addEventListener('scroll', gerollt, true); w.addEventListener('resize', gerollt); }, weg };
}
