// Gebäudewissen – Dachgeometrie, Stufe 1: geneigte Dächer auf rechteckigem Grundriss nach Formel (ohne Geometriekern).
// Länge = Traufseite, Breite = Giebelseite (beim Pultdach: die Seite, über die das Dach steigt). Maße in Metern, Neigung in Grad.
// Verwinkelte Grundrisse (Dachausmittlung) und echte Verschneidungen (Gauben, Anbauten) sind die Stufen 2 und 3.
export type Dachform = 'sattel' | 'walm' | 'pult' | 'flach';
export interface Dach {
  firsthoehe: number;      // über der Oberkante des Drempels
  giebel: number;          // Wandfläche über dem Drempel: Giebeldreiecke, beim Pultdach dazu die hohe Wand
  drempel: number;         // Wandfläche des Drempels ringsum
  dachflaeche: number;     // geneigte Fläche einschließlich der Überstände
  first: number; traufe: number; ortgang: number; grat: number;   // Längen
  volumen: number;         // Dachraum über dem Drempel
}
/** Trauflänge aus Form und Hausmaßen – sie hängt nicht an der Neigung. */
export const trauflaenge = (form: Dachform, L: number, B: number): number => ({ flach: 0, pult: L, sattel: 2 * L, walm: 2 * (L + B) })[form];
export function dach(form: Dachform, laenge: number, breite: number, neigungGrad: number, drempel = 0, ueberstand = 0): Dach {
  const umfang = 2 * (laenge + breite), wand = Math.max(0, drempel) * umfang, L = laenge + 2 * ueberstand, B = breite + 2 * ueberstand;
  if (form === 'flach' || !(neigungGrad > 0)) return { firsthoehe: 0, giebel: 0, drempel: wand, dachflaeche: L * B, first: 0, traufe: 0, ortgang: 0, grat: 0, volumen: 0 };
  const a = (neigungGrad * Math.PI) / 180, tan = Math.tan(a), cos = Math.cos(a);
  if (form === 'pult') {
    const h = breite * tan;   // eine hohe Wand über die ganze Länge, zwei Dreiecke an den Seiten
    return { firsthoehe: h, giebel: breite * h + laenge * h, drempel: wand, dachflaeche: (L * B) / cos, first: L, traufe: trauflaenge(form, L, B), ortgang: (2 * B) / cos, grat: 0, volumen: (laenge * breite * h) / 2 };
  }
  const h = (breite / 2) * tan;
  if (form === 'sattel') return { firsthoehe: h, giebel: breite * h, drempel: wand, dachflaeche: (L * B) / cos, first: L, traufe: trauflaenge(form, L, B), ortgang: (2 * B) / cos, grat: 0, volumen: (laenge * breite * h) / 2 };
  // Walmdach mit gleicher Neigung auf allen vier Seiten: kein Giebel; der First ist um die Breite kürzer als das Haus (quadratisch: Zeltdach)
  const kurz = Math.min(laenge, breite), lang = Math.max(laenge, breite), hw = (kurz / 2) * tan, halb = (Math.min(L, B)) / 2;
  return { firsthoehe: hw, giebel: 0, drempel: wand, dachflaeche: (L * B) / cos, first: lang - kurz, traufe: trauflaenge(form, L, B), ortgang: 0,
    grat: 4 * Math.sqrt(2 * halb * halb + (halb * tan) ** 2), volumen: (kurz * hw * (3 * lang - kurz)) / 6 };
}
