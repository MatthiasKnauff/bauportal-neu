// Gebäudewissen: ob sich die Luftschicht der Außenwand ausblasen lässt – für die Auswahl am ganzen Haus und je Geschoss dieselbe Antwort.
import { LUFT_MIN } from '../../module/gebaeudewissen/planwand';
import { KERNDAEMMUNG } from '../../module/gebaeudewissen/wand';
import type { WissenRechnung } from './rechnung';

export function kernWahl(w: WissenRechnung) {
  const luft = () => Number(w.eigene('luftschicht_cm')?.werte.zahl ?? w.planSagt().find((x) => x.eigenschaft === 'luftschicht_cm')?.wert) || 0;
  const nicht = () => (luft() > 0 && luft() < LUFT_MIN ? `Die Luftschicht ist schmaler als ${LUFT_MIN} cm – das lässt sich nicht ausblasen, die Wand bleibt in der Rechnung, wie sie ist.` : w.wort('schalen_trocken') === 'nein' ? 'Das Mauerwerk ist feucht – erst trocknen, dann ausblasen. Bis dahin bleibt die Wand in der Rechnung, wie sie ist.' : '');
  return { /** am ganzen Haus gewählt */ kern: () => w.eigene('kerndaemmung', 'ziel')?.werte.wort === 'ja', nicht,
    /** nur an einer zweischaligen Wand mit Luftschicht (oder solange die Bauart offen ist), die noch nicht gedämmt ist */
    geht: () => !!w.preise()?.je.has(KERNDAEMMUNG) && ['', 'zweischalig'].includes(w.bauart()) && w.gedaemmt() !== 'ja' && !nicht() };
}
