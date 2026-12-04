// Grundriss: Flächen zwischen den Wänden (vom IFC-Dienst aus dem Plan ermittelt) und was zu ihnen gehört – ein Raum aus dem Plan,
// ein aus den Wänden ermittelter oder im Grundriss angenommener Raum, „kein Raum“ oder „Schacht“. Reine Rechnung für Server und Oberfläche.

export type OhneRaum = { k: string; p: [number, number]; art: 'kein' | 'schacht' };

/** Das Feld „ohne_raum“ am Geschoss lesen (JSON); Unlesbares zählt als leer. */
export function ohneRaumLesen(text: unknown): OhneRaum[] {
  try {
    const l = JSON.parse(String(text || '[]'));
    return Array.isArray(l) ? l.filter((x) => x && typeof x.k === 'string' && Array.isArray(x.p)).map((x) => ({ k: x.k, p: [Number(x.p[0]), Number(x.p[1])], art: x.art === 'schacht' ? 'schacht' : 'kein' })) : [];
  } catch { return []; }
}

/** Das Feld „punkt“ am Raum („x,y“ in m) lesen. */
export function punktLesen(text: unknown): [number, number] | null {
  const t = String(text ?? '').split(',').map(Number);
  return t.length === 2 && t.every(Number.isFinite) ? [t[0]!, t[1]!] : null;
}

/** Liegt der Punkt im Vieleck (Umriss in m)? */
export function imVieleck(p: [number, number], u: number[][]): boolean {
  let drin = false;
  for (let i = 0, j = u.length - 1; i < u.length; j = i++) {
    const [xi, yi] = u[i]!, [xj, yj] = u[j]!;
    if ((yi! > p[1]) !== (yj! > p[1]) && p[0] < ((xj! - xi!) * (p[1] - yi!)) / (yj! - yi!) + xi!) drin = !drin;
  }
  return drin;
}
