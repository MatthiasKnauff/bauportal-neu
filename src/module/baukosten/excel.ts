// Kostenermittlung als Excel (wie bisher „Excel ▾“ der App Kosten, gewohnter Aufbau): je Kostengruppe der 1., 2. und 3. Ebene eine
// Summenzeile, darunter die Bauteile mit Menge × Preis, am Ende Unvorhergesehenes, Baunebenkosten, netto, Umsatzsteuer, brutto.
// Reine Rechnung (Zellen) – geschrieben wird mit kern/xlsx.
import type { Zelle } from '../../kern/xlsx';
import type { Einstellungen, Ergebnis, Kostenzeile } from './rechnen';
import { rund2 } from '../../kern/werttext';


export function kostenTabelle(c: Ergebnis, e: Einstellungen, kgName: (nr: string) => string, kopf: { projekt: string; stufe: string; stand: string }): Zelle[][] {
  const aus: Zelle[][] = [['KG', 'Bezeichnung', 'Menge', 'Einheit', 'EP in €', 'Betrag in €']];
  const summe = (z: Kostenzeile[]) => rund2(z.reduce((s, x) => s + x.betrag, 0));
  const gruppe = <T>(z: Kostenzeile[], k: (x: Kostenzeile) => T) => { const m = new Map<T, Kostenzeile[]>(); for (const x of z) (m.get(k(x)) ?? m.set(k(x), []).get(k(x))!).push(x); return m; };
  const mitKg = c.zeilen.filter((z) => /^\d{3}/.test(z.kg)), ohne = c.zeilen.filter((z) => !/^\d{3}/.test(z.kg));
  const sortiert = <T extends string>(m: Map<T, Kostenzeile[]>) => [...m].sort((a, b) => a[0].localeCompare(b[0]));
  for (const [k1, z1] of sortiert(gruppe(mitKg, (x) => `${x.kg[0]}00`))) {
    aus.push([k1, kgName(k1), null, null, null, rund2(summe(z1) + (k1 === '300' ? c.be : 0))]);
    for (const [k2, z2] of sortiert(gruppe(z1, (x) => `${x.kg.slice(0, 2)}0`))) {
      if (k2 !== k1) aus.push([k2, kgName(k2), null, null, null, summe(z2)]);
      for (const [k3, z3] of sortiert(gruppe(z2, (x) => x.kg.slice(0, 3)))) {
        if (k3 !== k2) aus.push([k3, kgName(k3), null, null, null, summe(z3)]);
        for (const z of z3) aus.push([null, [z.name, z.aufbau].filter(Boolean).join(' – '), rund2(z.menge), z.einheit, z.ep, z.ep == null ? null : z.betrag]);
      }
    }
    if (k1 === '300' && c.be) aus.push(['391', `Baustelleneinrichtung (Zuschlag ${e.be} %, mindestens ${e.be_min} €)`, null, null, null, c.be]);
  }
  if (ohne.length) { aus.push([null, 'ohne Kostengruppe', null, null, null, summe(ohne)]); for (const z of ohne) aus.push([null, [z.name, z.aufbau].filter(Boolean).join(' – '), rund2(z.menge), z.einheit, z.ep, z.ep == null ? null : z.betrag]); }
  aus.push([], [null, `Unvorhergesehenes (${e.risiko} %)`, null, null, null, c.risiko], ['700', e.nk_fest != null ? 'Baunebenkosten (fest)' : `Baunebenkosten (${e.nk} %)`, null, null, null, c.nk],
    [null, 'Summe netto', null, null, null, c.total], [null, `Umsatzsteuer (${e.mwst} %)`, null, null, null, c.mwst], [null, 'Summe brutto', null, null, null, c.brutto],
    [], [null, `${kopf.stufe} · ${kopf.projekt} · Stand ${kopf.stand}`]);
  return aus;
}
