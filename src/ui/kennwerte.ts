// Kennwerte eines Projekts: NHK 2010 je Gebäude und die eigenen Projekte des Büros als Vergleich – für die Ansicht Kennwerte und die Kostenprüfung.
import { createMemo, createSignal } from 'solid-js';
import { projektTitel } from '../kern/werttext';
import { STUFEN } from '../module/baukosten/beipackzettel';
import { ausKostenliste, vergleichswerte } from '../module/baukosten/kennwerte';
import type { Projektgroesse } from '../module/gebaeudemodell/kosten';
import { indexHeute, indexZu } from '../module/kataloge/umrechnung';
import { bgfVon, rahmenVon } from './kostenrahmen';
import { festerStand } from './kostenstand';
import { modellVersion } from './lvquelle';
import { reihe } from './umrechnung';
import { lebende, lebendeMit } from './unterbau/abgleich';
import { modell, ruf } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';

/** Größe und Gebäudeart aller Projekte – vom Server, denn auf dem Gerät sind nur die Gebäudemodelle der geöffneten Projekte (Punkt 41). null: noch nicht da. */
const [groessen, setGroessen] = createSignal<Record<string, Projektgroesse> | null>(null);
export const groessenHolen = () => ruf<Record<string, Projektgroesse>>('/api/gebaeudemodell/groessen').then(setGroessen).catch(fehlerMelden);
/** Kennwerte des Projekts (Entscheidung 02.12.2026) – Gegenprobe über NHK 2010 je Gebäude und über eigene Projekte des Büros als Vergleichswerte;
 *  für die Ansicht Kennwerte und die Kostenprüfung der KI. */
export function kennwerteVon(projekt: () => string) {
  const version = () => modellVersion(projekt());
  const gebaeude = () => lebendeMit('gebaeude', 'version', version()?.id);
  const bgf = () => gebaeude().reduce((x, g) => x + bgfVon(g).m2, 0), bgfGeschaetzt = () => gebaeude().some((g) => bgfVon(g).geschaetzt);
  const art = () => String(gebaeude()[0]?.werte.nutzung ?? '');
  const artName = (a: string) => modell('gebaeude').felder.find((f) => f.name === 'nutzung')?.optionen?.find((o) => o.wert === a)?.titel ?? (a || '–');
  const nhk = createMemo(() => gebaeude().map((g) => ({ g, r: rahmenVon(g) })));
  const nhkSumme = () => { const ok = nhk().map((x) => x.r).filter((r): r is Exclude<typeof r, { fehlt: string }> => 'von' in r); return ok.length ? { von: ok.reduce((a, r) => a + r.summeVon, 0), bis: ok.reduce((a, r) => a + r.summeBis, 0) } : null; };
  // eigene Projekte: gültige Kostenermittlung (festgehaltener Stand) und BGF der gültigen Version des Gebäudemodells (groessenHolen)
  const eigene = createMemo(() => vergleichswerte(lebende('projekt').filter((pr) => pr.id !== projekt()).flatMap((pr) => {
    const k = festerStand(pr.id), g = groessen()?.[pr.id];
    if (!k || !g) return [];
    return [{ projekt: pr.id, name: projektTitel(pr.werte), art: g.art, bgf: g.geschaetzt ? 0 /* ein geschätztes Maß ist kein Vergleichswert */ : g.m2,
      bauwerk: k.ergebnis.bauwerk, stufe: STUFEN.find((t) => t.wert === k.e.stufe)?.titel ?? '' }];
  }).concat(
    // Vergleichsprojekte aus Kostenlisten (Kataloge → Eigene Projekte): netto, vom Jahr auf heute indexiert
    lebende('vergleichsprojekt').map((v) => { const r = reihe(), h = indexHeute(r), b = v.werte.jahr ? indexZu(r, String(v.werte.jahr)) : null;
      return ausKostenliste({ id: v.id, ...v.werte } as never, h && b && b.wohn > 0 ? h.wohn / b.wohn : 1); }).filter((x): x is NonNullable<typeof x> => !!x)), art()));
  return { version, gebaeude, bgf, bgfGeschaetzt, art, artName, nhk, nhkSumme, eigene };
}
