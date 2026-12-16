// Ordnungszahlen (OZ) sortieren – ein Baustein für LV-Ansicht, Rechnung, Druck und GAEB.
import type { Werte } from './modell';

type E = { werte: Werte };
const teile = (oz: unknown) => String(oz ?? '').split(/[.\s]+/).filter((t, i, l) => t !== '' || l.length === 1);
/** Ein Teil der OZ: erst die Zahl vorn, dann der Rest – „2a“ steht hinter „2“ und vor „3“, „9a“ vor „10“ (Hinweistexte aus GAEB, 13.12.2026). */
const teilVergleich = (p: string, q: string) => {
  const a = /^(\d*)(.*)$/.exec(p)!, b = /^(\d*)(.*)$/.exec(q)!;
  if (a[1] && b[1] && Number(a[1]) !== Number(b[1])) return Number(a[1]) - Number(b[1]);
  return a[1] && b[1] ? a[2]!.localeCompare(b[2]!, 'de') : p.localeCompare(q, 'de');
};

/** Ordnungszahlen natürlich sortieren: „01.2.10“ nach „01.2.9“, ein Titel vor allem, was unter ihm steht. */
export function ozVergleich(a: unknown, b: unknown): number {
  const x = teile(a), y = teile(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    const d = teilVergleich(x[i]!, y[i]!);
    if (d) return d;
  }
  return 0;
}

/** LV-Reihenfolge: nach OZ; stehen in einem Titel Positionen und Untertitel nebeneinander (01.0010 und 01.01), kommen die
 *  Positionen zuerst – sonst entschiede die zufällige Stellenzahl; gleich lange Nummern stehen in ihrer Folge. Bei gleicher OZ die Reihenfolge des Eintrags. */
export function lvVergleich(a: E, b: E): number {
  const x = teile(a.werte.oz), y = teile(b.werte.oz);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    if (x[i] === y[i]) continue;
    const breite = (t: string) => /^\d*/.exec(t)![0].length;   // Stellen der Zahl vorn (ohne Indexstelle und Hinweis-Zusatz)
    const blattX = i === x.length - 1 && a.werte.art !== 'titel', blattY = i === y.length - 1 && b.werte.art !== 'titel';
    // Hinweistexte (ohne eigene Nummer) tragen die OZ der Zeile davor mit „~“ und Buchstaben („01.0010~a“; „0~a“ vorn im Titel) –
    // sie stehen dort, wo ihre Zeile steht, gleich hinter ihr und allem darunter (16.12.2026; „0030a“ ist eine echte Indexstelle)
    const hx = x[i]!.includes('~'), hy = y[i]!.includes('~');
    if (hx || hy) {
      const ax = x[i]!.split('~')[0]!, ay = y[i]!.split('~')[0]!;
      if (ax === '0' || ay === '0') return ax === ay ? teilVergleich(x[i]!, y[i]!) : ax === '0' ? -1 : 1;
      if (ax === ay) return hx && hy ? teilVergleich(x[i]!, y[i]!) : hx ? 1 : -1;   // hinter ihrer Zeile und deren Inhalt
      // deutlich verschieden breit (Titel „01“ neben Position „0010“): die Position steht vor dem Untertitel – ein Hinweis gehört zu seiner
      // Zeile; sonst nach der Zahl (GAEB ohne führende Nullen: „9~a“ vor „10“)
      if (Math.abs(breite(ax) - breite(ay)) >= 2) return breite(ax) > breite(ay) ? -1 : 1;
      return teilVergleich(ax, ay);
    }
    if (blattX !== blattY && breite(x[i]!) !== breite(y[i]!)) return blattX ? -1 : 1;
    return teilVergleich(x[i]!, y[i]!);
  }
  return Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0);
}
export const nachOz = <T extends E>(l: T[]) => [...l].sort(lvVergleich);
