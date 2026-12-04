// App „Karte“ (Wunsch 04.12.2026): alle Baustellen auf einer Karte mit den öffentlichen Geodaten von NRW (Topographische Karte,
// Luftbild, Kataster, Boden, Hochwasser, Bodenrichtwerte). Eigene Daten hat die App nicht – sie zeigt die Projekte; rechts steht
// die Projektkarte mit dem Reiter „Grundstück“ (Flurstück, Fläche, Höhe, Bodenrichtwert), wie in der Grundstückskarte der Projektdaten.
import type { Beipackzettel } from '../../kern/modul';

export const karteModul: Beipackzettel = {
  id: 'karte',
  zeichen: 'zielen',
  farbe: '#0f766e',
  name: 'Karte',
  version: '0.1.0',
  beschreibung: 'Alle Baustellen auf der Karte – mit Kataster, Luftbild, Boden, Hochwasser und Bodenrichtwerten von NRW.',
  braucht: ['projekte'],
  handy: 'voll',   // die Karte ändert nichts – am Handy ohne den Hinweis „nur zum Ansehen“
  objekte: [],
  ansichten: [
    { id: 'baustellen', titel: 'Baustellen', abschnitt: 'Karte', zeichen: 'zielen', objekt: 'projekt',
      hilfe: 'Jede Baustelle (Anschrift des Projekts, nur in NRW) als Punkt. Punkt oder Zeile links anklicken: rechts die Projektkarte, im Reiter „Grundstück“ Flurstück, Fläche, Geländehöhe und Bodenrichtwert. Ebenen oben ein- und ausschalten; verschieben mit der Maus, Maßstab mit dem Rad oder ＋/−. Archivierte Projekte stehen nicht auf der Karte.' },
  ],
};
