// Gebäudewissen – lichte Höhe im ausgebauten Dach, als Hinweis (Entscheidung von Matthias, 24.12.2026: ohne die Rechnung anzuhalten).
// § 46 Absatz 1 BauO NRW 2018 (Fassung ab 1.9.2026, recht.nrw.de): Aufenthaltsräume im Dachraum müssen über mindestens der Hälfte ihrer
// Netto-Raumfläche 2,20 m hoch sein; Raumteile bis 1,50 m zählen dabei nicht. Gerechnet wird der ganze Dachraum im Querschnitt, von Wand zu
// Wand – ohne Kehlbalken, neue Bekleidung und Fußboden. Reine Rechnung.
export const RAUMHOEHE = { hoehe: 2.2, ohne: 1.5, anteil: 0.5, quelle: '§ 46 Absatz 1 BauO NRW 2018' };

/** Anteil der Fläche, die 2,20 m hoch ist, an der, die über 1,50 m hoch ist – im Querschnitt eines Dachs mit dieser Hausbreite (m), Neigung (°) und Drempelhöhe (m).
 *  null, wenn sich daraus nichts sagen lässt (Pultdach: eine Seite steigt, sonst zwei). */
export function anteilHoch(form: string, breite: number, neigung: number, drempel: number): number | null {
  if (!(breite > 0) || !(neigung > 0) || neigung >= 80 || drempel < 0) return null;
  const seiten = form === 'pult' ? 1 : form === 'sattel' ? 2 : 0; if (!seiten) return null;
  const tan = Math.tan((neigung * Math.PI) / 180), ab = (h: number) => Math.max(0, breite - seiten * Math.max(0, (h - drempel) / tan));
  const zaehlt = ab(RAUMHOEHE.ohne); return zaehlt > 0 ? ab(RAUMHOEHE.hoehe) / zaehlt : 0;
}
