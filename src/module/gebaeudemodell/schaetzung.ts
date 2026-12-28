// Größenschätzung: aus wenigen Angaben zum Gebäude (Art, Größe, Dach, Keller) die Geschosse und die Flächen von Außenwand, Fenstern und Dach –
// für Gebäude, zu denen es kein Flächenschätzverfahren gibt (gebaeudewissen/haus.ts). Reine Rechnung ohne Datenbank.
import { SEITEN } from '../../kern/massenmodell';   // angenommenes Seitenverhältnis des Grundrisses (Länge : Breite) – dasselbe im 3D
import type { Werte } from '../../kern/modell';
import { rund2 } from '../../kern/werttext';

export interface Schaetzung {
  geschosse: { schluessel: string; name: string; ebene: number; hoehe: number; flaeche: number }[];
  flaechen: { art: 'aussenwand' | 'fenster' | 'dach'; geschoss: string | null; m2: number }[];   // Außenwand ohne ihre Fenster; das Dach ohne Geschoss
  bgf: number;
  annahmen: string[];   // was angenommen wurde, weil die Antwort fehlte – steht in der Vorschau
}

// Kennwerte je Gebäudeart: Anteil der Wohn-/Nutzfläche an der Brutto-Grundfläche, Fensteranteil der Fassade, übliche Raumhöhe. Richtwerte für den Anfang – der Plan ersetzt sie.
const ART: Record<string, { nutz: number; fenster: number; hoehe: number }> = {
  efh: { nutz: 0.75, fenster: 0.2, hoehe: 2.5 }, mfh: { nutz: 0.72, fenster: 0.22, hoehe: 2.5 },
  wohnung: { nutz: 0.85, fenster: 0.22, hoehe: 2.5 }, wohn_geschaeft: { nutz: 0.72, fenster: 0.28, hoehe: 2.75 },
  buero: { nutz: 0.7, fenster: 0.35, hoehe: 2.9 }, bildung: { nutz: 0.65, fenster: 0.3, hoehe: 3.1 },
  gesundheit: { nutz: 0.62, fenster: 0.25, hoehe: 2.9 }, gewerbe: { nutz: 0.9, fenster: 0.1, hoehe: 6 },
  handel: { nutz: 0.75, fenster: 0.3, hoehe: 3.2 }, garage: { nutz: 0.92, fenster: 0.02, hoehe: 2.4 },
  landwirtschaft: { nutz: 0.92, fenster: 0.05, hoehe: 4.5 }, sonder: { nutz: 0.7, fenster: 0.25, hoehe: 3 },
};
/** Wie viel eines Geschosses nutzbar ist, je Gebäudeart (derselbe Richtwert wie in der Schätzung). */
export const nutzanteil = (nutzung: unknown): number => (ART[String(nutzung ?? '')] ?? ART.sonder!).nutz;
const DECKE = 0.35;        // Deckenaufbau zwischen Raumhöhe und Geschosshöhe in m
export const DG_ANTEIL = 0.7;     // nutzbarer Anteil eines ausgebauten Dachgeschosses
const STAFFEL_ANTEIL = 0.7; // Grundfläche eines Staffelgeschosses (zurückgesetzt) im Verhältnis zum Geschoss darunter

const rund = (x: number) => Math.round(x * 10) / 10;
const zahl = (w: unknown) => (typeof w === 'number' && w > 0 ? w : null);
export const KELLERHOEHE = rund(2.3 + DECKE);   // Geschosshöhe eines Kellers in m

export function schaetzen(a: Werte, neigung: Record<string, number>): Schaetzung | { fehlt: string } {
  const annahmen: string[] = [];
  const art = String(a.nutzung ?? '');
  const k = ART[art] ?? ART.sonder!;
  if (!ART[art]) annahmen.push('Gebäudeart offen – gerechnet mit mittleren Kennwerten');
  const wohnung = art === 'wohnung';
  const n = wohnung ? 1 : Math.max(1, Math.round(zahl(a.geschosszahl) ?? 0));
  if (!wohnung && !zahl(a.geschosszahl)) annahmen.push('Geschosszahl offen – gerechnet mit einem Geschoss');
  const keller = !wohnung && ['wu', 'gemauert', 'fertig'].includes(String(a.keller));
  const staffel = !wohnung && a.dach_oben === 'staffel';   // zurückgesetztes oberstes Geschoss mit eigenem Flachdach
  const flach = a.dachform === 'flach' || a.dach_oben === 'nichts' || staffel;
  const dg = !wohnung && !flach && a.dach_oben === 'ausgebaut';
  const obenAnteil = dg ? DG_ANTEIL : staffel ? STAFFEL_ANTEIL : 0, oben1 = dg || staffel;
  const ebenen = n + (keller ? 1 : 0) + obenAnteil;
  let bgf = zahl(a.bgf);
  if (!bgf) {
    const nutz = zahl(a.wohnflaeche), grund = zahl(a.grundflaeche);
    if (!nutz && !grund) return { fehlt: 'Für die Schätzung braucht es die Grundfläche des Hauses, die Wohn-/Nutzfläche oder die Brutto-Grundfläche.' };
    // Nur die Grundfläche ist bekannt (Konzept: „Wenn nur eine Grundfläche und die Geschosszahl bekannt sind, soll es trotzdem ein erstes Modell
    // erzeugen können“): Jedes Geschoss ist so groß wie der Umriss des Hauses.
    if (!nutz) bgf = rund(grund! * ebenen);
    // Die Wohn-/Nutzfläche liegt in den Geschossen und im ausgebauten Dach, der Keller kommt dazu
    else {
      bgf = rund(nutz / k.nutz * ebenen / (n + obenAnteil));
      annahmen.push(`Brutto-Grundfläche aus der Wohn-/Nutzfläche geschätzt (${Math.round(k.nutz * 100)} % davon nutzbar)`);
    }
  }
  const gr = bgf / ebenen;                          // Grundfläche eines Geschosses
  const breite = Math.sqrt(gr / SEITEN), umfang = 2 * (breite + breite * SEITEN);
  const raumhoehe = zahl(a.raumhoehe) ?? k.hoehe;
  if (!zahl(a.raumhoehe)) annahmen.push(`Raumhöhe offen – gerechnet mit ${String(raumhoehe).replace('.', ',')} m`);
  const hoehe = rund(raumhoehe + DECKE);
  annahmen.push(`Grundriss als Rechteck ${String(rund(breite * SEITEN)).replace('.', ',')} × ${String(rund(breite)).replace('.', ',')} m angenommen`);

  const geschosse: Schaetzung['geschosse'] = [];
  const name = (e: number) => (e < 0 ? 'Keller' : e === 0 ? (wohnung ? 'Wohnung' : 'Erdgeschoss') : e === n && dg ? 'Dachgeschoss' : e === n && staffel ? 'Staffelgeschoss' : `${e}. Obergeschoss`);
  for (let e = keller ? -1 : 0; e < n + (oben1 ? 1 : 0); e++) {
    geschosse.push({ schluessel: `geschoss:${e}`, name: name(e), ebene: e, hoehe: e < 0 ? KELLERHOEHE : hoehe, flaeche: rund(e === n && oben1 ? gr * obenAnteil : gr) });
  }

  const flaechen: Schaetzung['flaechen'] = [];
  for (const g of geschosse) {
    // Wohnung: etwa die halbe Hülle; Dachgeschoss: nur Giebel und Drempel; Staffelgeschoss: der kleinere Umfang
    const fassade = umfang * g.hoehe * (wohnung ? 0.5 : g.ebene === n && dg ? 0.4 : g.ebene === n && staffel ? Math.sqrt(STAFFEL_ANTEIL) : 1);
    // Fensterflächen (Angabe am Gebäude, 20.12.2026): „groß, bodentiefe Fenster“ = 1,4-facher üblicher Anteil
    const fenster = g.ebene < 0 ? 0 : k.fenster * (a.fensteranteil === 'gross' ? 1.4 : 1);
    flaechen.push({ art: 'aussenwand', geschoss: g.schluessel, m2: rund(fassade * (1 - fenster)) }, { art: 'fenster', geschoss: g.schluessel, m2: rund(fassade * fenster) });
  }
  if (!wohnung) {
    const grad = flach ? 0 : neigung[String(a.dachform)] ?? neigung.sattel ?? 0;
    if (!flach && !neigung[String(a.dachform)]) annahmen.push(`Dachform offen – gerechnet als Satteldach mit ${grad}°`);
    flaechen.push({ art: 'dach', geschoss: null, m2: rund(flach ? gr * 1.05 : (gr * 1.1) / Math.cos((grad * Math.PI) / 180)) });   // 5 % Attika bzw. 10 % Dachüberstand
  }
  return { geschosse, flaechen, bgf: rund(bgf), annahmen };
}

/** Traufhöhe näherungsweise (für die Wahl von Katalog-Varianten wie „TH≤12m“): Summe der Geschosshöhen ab dem Erdgeschoss, bei bekannter
 *  Geschosszahl (ohne Keller und Dach) nur so viele – ein ausgebautes Dach liegt über der Traufe. Ohne Geschosse: null. */
export function traufhoehe(geschosse: { ebene: number; hoehe: number }[], geschosszahl?: number | null): number | null {
  const ueber = geschosse.filter((g) => g.ebene >= 0 && g.hoehe > 0).sort((a, b) => a.ebene - b.ebene);
  const n = geschosszahl && geschosszahl > 0 ? Math.min(geschosszahl, ueber.length) : ueber.length;
  return n ? rund2(ueber.slice(0, n).reduce((s, g) => s + g.hoehe, 0)) : null;
}
