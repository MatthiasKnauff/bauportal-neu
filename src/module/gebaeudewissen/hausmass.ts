// Die Maße des ganzen Hauses, die jemand gesagt hat – aus dem 3D-Gebäudemodell des Landes (kern/landeshaus.ts) oder aus einem Plan (planhaus.ts): der Umriss,
// die freie Außenwand bis zur Traufe und darüber (Giebel), die Dachfläche. Sie stehen als Aussagen am Gebäude; auf Geschosse und Bauteile verteilt sie die
// Rechnung (haus.ts). Eine eigene Datei, damit Eingänge die Namen kennen, ohne die ganze Rechnung einzubinden.
export const HAUSMASS = { grund: 'haus_grundflaeche_m2', fassade: 'haus_fassade_m2', giebel: 'haus_giebel_m2', dach: 'haus_dachflaeche_m2' } as const;
