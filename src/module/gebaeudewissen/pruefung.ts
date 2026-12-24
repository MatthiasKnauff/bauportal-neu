// Gebäudewissen – Prüffälle (Plan-Dokument: „Jede bestätigte Annahme wird ein Prüffall. Lag der belegte Wert in der angenommenen Spanne?“ und
// „Rückwärtsprüfung am Plan: Mengen aus wenigen Angaben gegen Mengen aus dem vollständigen Plan desselben Hauses“; Konzept, Phase 4: an realen
// Projekten validieren). Was jemand festgestellt hat oder ein Plan zeigt, steht neben dem, was die Bibliotheken für dieses Haus angenommen
// hätten – über viele Häuser zeigt sich, ob die Häufigkeiten stimmen. Reine Rechnung ohne Datenbank und ohne KI.
import type { Aussage, Wert } from './aussagen';
import { bandAus } from './varianten';

export interface Prueffall {
  element: string; eigenschaft: string;
  /** Was belegt ist (Stufe A oder B). */
  belegt: Aussage;
  /** Woher die Annahme kam. */
  quelle: string;
  /** Ein Wort (Bauart, Stein, ja/nein): wie wahrscheinlich der belegte Wert war – und was am wahrscheinlichsten schien. */
  wort?: { chance: number; erwartet: Wert; chanceErwartet: number };
  /** Eine Zahl mit Häufigkeiten: die Spanne (10 bis 90 %), ihre Mitte, und ob der belegte Wert darin liegt. */
  zahl?: { von: number; mitte: number; bis: number; drin: boolean };
  /** Eine einzelne Schätzung (Fläche, übliche Neigung): der geschätzte Wert und um wie viel er abweicht, als Anteil des belegten. */
  schaetzung?: { wert: number; abweichung: number };
}

/** Belegtes gegen Angenommenes, je Eigenschaft eines Elements ein Fall. Eine Annahme, die nur unter einer Bedingung gilt (der Stein je Bauart, die
 *  Dämmstärke nur bei gedämmter Wand), zählt, wenn die Bedingung selbst belegt ist – sonst lässt sich nicht sagen, wie wahrscheinlich sie war. */
export function prueffaelle(belegt: Aussage[], angenommen: Aussage[]): Prueffall[] {
  const wahr = new Map<string, Aussage>(), k = (element: string, eigenschaft: string) => `${element}|${eigenschaft}`;
  for (const a of belegt) if ((a.stufe === 'A' || a.stufe === 'B') && (a.zustand === 'bestand' || a.zustand === 'ursprung')) { const da = wahr.get(k(a.element, a.eigenschaft)); if (!da || a.stufe <= da.stufe) wahr.set(k(a.element, a.eigenschaft), a); }
  return [...wahr.values()].flatMap((b): Prueffall[] => {
    const hier = angenommen.filter((a) => a.element === b.element && a.eigenschaft === b.eigenschaft && (a.stufe === 'C' || a.stufe === 'D')
      && (a.wenn ?? []).every((w) => { const x = wahr.get(k(a.element, w.eigenschaft)); return x && String(x.wert) === String(w.wert); }));
    if (!hier.length) return [];
    const kopf = { element: b.element, eigenschaft: b.eigenschaft, belegt: b, quelle: hier[0]!.quelle }, summe = hier.reduce((s, a) => s + (a.gewicht ?? 0), 0);
    if (!summe) { const s = hier[0]!.wert; return typeof s === 'number' && typeof b.wert === 'number' && b.wert ? [{ ...kopf, schaetzung: { wert: s, abweichung: (s - b.wert) / b.wert } }] : []; }
    if (typeof b.wert === 'number') {
      const band = bandAus(hier.map((a) => ({ x: Number(a.wert), g: a.gewicht ?? 0 })), hier.length, 1);
      return band ? [{ ...kopf, zahl: { von: band.von, mitte: band.mitte, bis: band.bis, drin: b.wert >= band.von - 1e-9 && b.wert <= band.bis + 1e-9 } }] : [];
    }
    const chance = (w: Wert) => hier.filter((a) => String(a.wert) === String(w)).reduce((s, a) => s + (a.gewicht ?? 0), 0) / summe;
    const erwartet = hier.reduce((x, a) => ((a.gewicht ?? 0) > (x.gewicht ?? 0) ? a : x)).wert;
    return [{ ...kopf, wort: { chance: chance(b.wert), erwartet, chanceErwartet: chance(erwartet) } }];
  });
}
/** War die Annahme gut? Beim Wort: Es war das Wahrscheinlichste. Bei der Zahl: Sie lag in der Spanne. Eine einzelne Schätzung hat keine Spanne – null. */
export const getroffen = (p: Prueffall): boolean | null => (p.wort ? p.wort.chance >= p.wort.chanceErwartet - 1e-9 : p.zahl ? p.zahl.drin : null);
