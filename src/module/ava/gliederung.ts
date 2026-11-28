// Zahlen eines Gliederungspunkts (wie bisher „Details“ am Titel): Summe, Anteil am LV, Positionen, die teuersten, was davon
// aufgemessen ist, Kostengruppen und was fehlt. Vergeben zählt der EP des Auftrags, sonst die Schätzung – der Aufrufer gibt den EP.
// Reine Rechnung, ohne Oberfläche.
import type { Werte } from '../../kern/modell';
import { istText, istZuschlag } from '../../kern/lvarten';
import { lvZeilen, mitUnterzeilen } from './lvbaum';
import { gpVon, lvMenge, nachKennung, zaehlt } from './rechnung';

type E = { id: string; werte: Werte };
export interface GliederungZahlen {
  summe: number; lvSumme: number; positionen: number;
  teuerste: { id: string; gp: number }[];   // absteigend, nur mit Preis
  aufgemessen: number;                       // aufgemessene Menge × EP
  kostengruppen: [string, number][];         // Kennung der Kostengruppe → Anzahl Positionen
  ohneMenge: number; ohnePreis: number;
}

export function gliederungZahlen(titelId: string, alle: E[], ep: (q: E) => number | null, aufmass: ReadonlyMap<string, number> = new Map()): GliederungZahlen {
  const nach = nachKennung(alle), preis = (q: E) => (zaehlt(q) && ep(q) != null ? gpVon(q, nach, lvMenge, ep) : 0);
  const drin = new Set(mitUnterzeilen(lvZeilen(alle), titelId).map((z) => z.id));
  const P = alle.filter((q) => drin.has(q.id) && !istText(q.werte.art));
  const rund = (n: number) => Math.round(n * 100) / 100;
  const kg = new Map<string, number>();
  for (const q of P) { const k = String(q.werte.kostengruppe ?? ''); if (k) kg.set(k, (kg.get(k) ?? 0) + 1); }
  return {
    summe: rund(P.reduce((s, q) => s + preis(q), 0)),
    lvSumme: rund(alle.filter((q) => !istText(q.werte.art)).reduce((s, q) => s + preis(q), 0)),
    positionen: P.length,
    teuerste: P.map((q) => ({ id: q.id, gp: preis(q) })).filter((x) => x.gp > 0).sort((a, b) => b.gp - a.gp),
    aufgemessen: rund(P.reduce((s, q) => s + (zaehlt(q) && ep(q) != null ? (aufmass.get(q.id) ?? 0) * ep(q)! : 0), 0)),
    kostengruppen: [...kg].sort((a, b) => a[0].localeCompare(b[0])),
    ohneMenge: P.filter((q) => zaehlt(q) && !istZuschlag(q.werte.art) && !lvMenge(q)).length,
    ohnePreis: P.filter((q) => zaehlt(q) && ep(q) == null).length,
  };
}
