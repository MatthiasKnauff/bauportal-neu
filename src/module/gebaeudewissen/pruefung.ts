// Gebäudewissen – Prüffälle (Plan-Dokument: „Jede bestätigte Annahme wird ein Prüffall. Lag der belegte Wert in der angenommenen Spanne?“ und
// „Rückwärtsprüfung am Plan: Mengen aus wenigen Angaben gegen Mengen aus dem vollständigen Plan desselben Hauses“; Konzept, Phase 4: an realen
// Projekten validieren). Was jemand festgestellt hat oder ein Plan zeigt, steht neben dem, was die Bibliotheken für dieses Haus angenommen
// hätten – über viele Häuser zeigt sich, ob die Häufigkeiten stimmen. Reine Rechnung ohne Datenbank und ohne KI.
import type { Werte } from '../../kern/modell';
import type { Aussage, Wert } from './aussagen';
import type { Haeufigkeiten } from './haeufigkeiten';
import type { Bestandsbibliothek } from './bestand';
import { angenommenFuer, type Haus } from './haus';
import { bandAus } from './varianten';
import { type Element } from './wand';
import { BRUTTO, FLAECHE } from './groessen';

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
/** Die Prüffälle eines Hauses: seine Aussagen gegen die Annahmen, die für es gelten, und je Wand und Dach gegen die geschätzte Fläche. Gerät und Server rechnen damit. */
export const prueffaelleAmHaus = (g: Werte, huelle: string, haus: Pick<Haus, 'aussagen'>, eigen: { id: string; werte: Werte }[], bibliothek: Bestandsbibliothek | null, h: Haeufigkeiten): Prueffall[] =>
  prueffaelle(haus.aussagen, [...angenommenFuer(g, huelle, eigen, bibliothek, h), ...haus.aussagen.filter((x) => x.eigenschaft === FLAECHE || x.eigenschaft === BRUTTO)]);

/** Ein Haus mit seinen Prüffällen, je Fall die Art des Teils, an dem er hängt. */
export interface Pruefhaus { faelle: (Prueffall & { art?: Element['art'] })[] }
/** Eine Eigenschaft über alle Häuser. */
export interface Auswertung {
  eigenschaft: string;
  /** Bei Flächen: an welcher Art von Teil (Außenwand, Dach …) – ihre Schätzungen haben verschiedene Formeln. */
  art?: Element['art'];
  faelle: number; haeuser: number;
  /** Mit Häufigkeiten: wie oft die Annahme traf und wie oft sie es hätte tun sollen (beim Wort die angegebene Chance, bei der Zahl die 80 % der Spanne), als Anteil. */
  treffer?: { getroffen: number; erwartet: number; urteil: 'wenige' | 'stimmt' | 'zu_sicher' | 'zu_vorsichtig' };
  /** Einzelne Schätzungen: im Mittel daneben (mit Vorzeichen: zu groß oder zu klein) und mittlere Größe der Abweichung, als Anteil des Belegten. */
  abweichung?: { mittel: number; betrag: number };
}
/** Die Spanne reicht von 10 bis 90 % – darin sollen 80 % der Fälle liegen. */
export const SOLL_SPANNE = 0.8;
/** So weit darf die Trefferquote daneben liegen (Forschungsdokument, Hypothese H2: 80-%-Spannen treffen in 70 bis 90 % der Fälle). */
export const TOLERANZ = 0.1;
/** Ab so vielen Häusern gibt es ein Urteil: „einige Dutzend“ (Forschungsdokument A6) – die Zahl 30 ist eine eigene Festlegung. Mehrere Fälle an einem Haus zählen als eines. */
export const HAEUSER_AB = 30;
/** Alle Prüffälle zusammen, je Eigenschaft: Treffen die Annahmen so oft zu, wie sie es behaupten (Gneiting u. a. 2007: erst Verlässlichkeit, dann Schärfe)? */
export function auswerten(haeuser: Pruefhaus[]): Auswertung[] {
  const je = new Map<string, { eigenschaft: string; art?: Element['art']; faelle: Prueffall[]; haeuser: Set<number> }>();
  haeuser.forEach((h, i) => { for (const p of h.faelle) {
    const art = p.eigenschaft === FLAECHE || p.eigenschaft === BRUTTO ? p.art : undefined, k = `${p.eigenschaft}|${art ?? ''}|${p.schaetzung ? 's' : 'h'}`;
    const x = je.get(k) ?? je.set(k, { eigenschaft: p.eigenschaft, ...(art ? { art } : {}), faelle: [], haeuser: new Set() }).get(k)!; x.faelle.push(p); x.haeuser.add(i);
  } });
  const mittel = (l: number[]) => l.reduce((s, x) => s + x, 0) / l.length;
  return [...je.values()].map(({ faelle, haeuser: h, ...kopf }): Auswertung => {
    const aus = { ...kopf, faelle: faelle.length, haeuser: h.size };
    if (faelle[0]!.schaetzung) { const a = faelle.map((p) => p.schaetzung!.abweichung); return { ...aus, abweichung: { mittel: mittel(a), betrag: mittel(a.map(Math.abs)) } }; }
    const traf = mittel(faelle.map((p) => (getroffen(p) ? 1 : 0))), erwartet = mittel(faelle.map((p) => (p.wort ? p.wort.chanceErwartet : SOLL_SPANNE)));
    return { ...aus, treffer: { getroffen: traf, erwartet, urteil: h.size < HAEUSER_AB ? 'wenige' : traf < erwartet - TOLERANZ - 1e-9 ? 'zu_sicher' : traf > erwartet + TOLERANZ + 1e-9 ? 'zu_vorsichtig' : 'stimmt' } };
  }).sort((a, b) => b.haeuser - a.haeuser || b.faelle - a.faelle || (a.eigenschaft < b.eigenschaft ? -1 : 1));
}
