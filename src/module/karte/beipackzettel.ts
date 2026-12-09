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
  // Grundstückskarte über die gewohnte Druckseite (Wunsch 04.12.2026): den Ausschnitt bringt „PDF / Drucken“ mit (kern/kartendruck.ts);
  // ab Werk A4 quer, Angaben und Legende rechts – umstellbar in der Druckseite (Angaben ein/aus, Legende rechts · unten · aus, Papier).
  // frei: auch ohne Projekt (App „Karte“, eine Anschrift oder eine angeklickte Stelle)
  ausdrucke: [{
    id: 'karte.grundstueck', skizzieren: true, titel: 'Grundstückskarte', objekt: 'projekt', frei: true, ohneKarte: true, format: 'quer', rand: { oben: 12, links: 12, rechts: 12, unten: 14 },
    dateiname: '{kartentitel} {datum}', fuss: '{buero} · {kartentitel} · {datum}',
    bloecke: [
      { id: 'titel', art: 'titel', text: '{kartentitel}', unter: '{datum} · Maßstab {massstab} · ETRS89 / UTM 32' },
      { id: 'karte', art: 'karte', titel: 'Karte' },
    ],
  }],
  ansichten: [
    { id: 'baustellen', titel: 'Baustellen', abschnitt: 'Karte', zeichen: 'zielen', objekt: 'projekt',
      hilfe: 'Jede Baustelle (Anschrift des Projekts, nur in NRW) als Punkt. Punkt oder Zeile links anklicken: rechts die Projektkarte, im Reiter „Grundstück“ Flurstück, Fläche, Geländehöhe und Bodenrichtwert. Ebenen oben ein- und ausschalten; verschieben mit der Maus, Maßstab mit dem Rad oder ＋/−. Archivierte Projekte stehen nicht auf der Karte.' },
  ],
};
