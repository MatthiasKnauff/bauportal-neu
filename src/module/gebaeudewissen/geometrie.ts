// Gebäudewissen – der Umriss eines Elements: ein geschlossenes Vieleck in Metern, geschrieben als WKT („POLYGON((x y, x y, …))“).
// Hier nur Lesen und Prüfen (ohne Datenbank); gerechnet wird mit den Umrissen in der Datenbank (PostGIS, server/gebaeudewissen.ts).
export type Punkt = [number, number];
export const UMRISS_BEISPIEL = 'POLYGON((0 0, 10 0, 10 8, 0 8, 0 0))';

/** Die Ecken des Umrisses – oder null, wenn der Text kein geschlossenes Vieleck mit mindestens drei Ecken ist. */
export function umrissLesen(text: string): Punkt[] | null {
  const m = /^\s*POLYGON\s*\(\(([^()]+)\)\)\s*$/i.exec(text);
  if (!m) return null;
  const punkte: Punkt[] = [];
  for (const teil of m[1]!.split(',')) {
    const z = /^\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*$/.exec(teil);
    if (!z) return null;
    punkte.push([Number(z[1]), Number(z[2])]);
  }
  const a = punkte[0], e = punkte.at(-1);
  return punkte.length >= 4 && a && e && a[0] === e[0] && a[1] === e[1] ? punkte : null;
}
/** Der Umriss als WKT – der Ring wird geschlossen, wenn die letzte Ecke nicht die erste ist. */
export function umrissSchreiben(punkte: Punkt[]): string {
  const a = punkte[0], e = punkte.at(-1), ring = a && e && (a[0] !== e[0] || a[1] !== e[1]) ? [...punkte, a] : punkte;
  return `POLYGON((${ring.map(([x, y]) => `${x} ${y}`).join(', ')}))`;
}
/** Rechteck mit der Ecke unten links bei (x, y). */
export const rechteck = (x: number, y: number, breite: number, tiefe: number): string => umrissSchreiben([[x, y], [x + breite, y], [x + breite, y + tiefe], [x, y + tiefe]]);
