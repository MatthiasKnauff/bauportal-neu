// Stellschraube des Löschassistenten (ui/baukasten/loeschassistent.tsx) für das Gebäudemodell (27.12.2026): Geht ein Geschoss, gehen auch die Bauteile,
// die in ihm stehen. Sie hängen nicht als Pflicht am Geschoss – eine Wand ohne Geschoss gibt es –, deshalb trägt ihr Feld kein „eltern“. Was das Programm
// aus den Angaben zum Haus führt, steht nicht in der Kette: Es geht mit dem Gebäude von selbst.
import { istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { loeschKette } from './baukasten/loeschassistent';
import { lebendeMit } from './unterbau/abgleich';

loeschKette.geschoss = {
  kinder: (g) => lebendeMit('bauteil', 'geschoss', g.id).filter((b) => !istGefuehrt(b.werte.kennung)).map((b) => ({ objekt: 'bauteil', id: b.id })),
};
