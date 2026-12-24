// Gebäudewissen – womit eine Schicht rechnet (Plan-Dokument, Punkt 13: Rechenwerte gehören in die Bibliotheken): der Baustoff des Katalogs
// „Baustoffe (Wärmeschutz)“, den die Schicht nennt, oder die Wärmeleitstufe aus dem Wortlaut der Position, die sie herstellt („… WLS 032 …“).
// Hier stehen nur Namen und Regeln, keine Zahlen. Fehlt ein Rechenwert, wird nicht still mit einem anderen gerechnet: Es ist eine Lücke.
import { uWert, type Schicht, type Stoff } from '../waermeschutz/physik';
import type { Wandlage } from './bestand';
import type { Katalog, Preis } from './wand';

/** Baustoffe des Katalogs (Kennung) für Schichten, die die Rechnung selbst vergibt. Vorhandene Dämmung, deren Stoff niemand kennt, hat den
 *  amtlichen Rechenwert (Bekanntmachung vom 8.10.2020, Nr. 3.3) – für eingeblasene Dämmung ist es ein eigener. */
export const BAUSTOFF = { innenputz: 'bs-putz_kalkgips', oberputz: 'bs-putz_kunstharz', luft: 'bs-luft_ruhend', gipskarton: 'bs-gkb', holz: 'bs-holz_nadel', stahlbeton: 'bs-beton_stb1',
  mineralwolle: 'bs-mw_035', daemmungAlt: 'bs-daemm_unbekannt', einblasdaemmungAlt: 'bs-einblas_unbekannt' } as const;

/** Ein Baustoff des Katalogs. undefined: Er fehlt dort – das steht dann als Lücke am Ergebnis. */
export const baustoffVon = (k: Katalog, kennung: string, text: string): Stoff | undefined => { const s = k.stoffe[kennung]; if (!s) k.luecke?.(`Baustoff „${kennung}“ (${text}) fehlt im Katalog der Baustoffe`); return s; };

/** Die Wärmeleitstufe aus einem Text: „EPS WLS 035 weiß beschichtet, 100 mm“ → 0,035 W/(m·K). */
export const waermeleitstufe = (text: string): number | undefined => { const m = /WL[SG] ?0?(\d{2})(?!\d)/.exec(text); return m ? Number(m[1]) / 1000 : undefined; };
/** Der Rechenwert einer neuen Dämmung: was die Position sagt, die sie herstellt (die erste, die eine Wärmeleitstufe nennt). null: Keine tut es. */
export function lambdaAus(k: Katalog, positionen: (Preis | null)[], name: string): number | null {
  const l = positionen.map((p) => p?.lambda).find((x) => x != null) ?? null;
  if (l == null) k.luecke?.(`„${name}“: Die Position nennt keine Wärmeleitstufe`);
  return l;
}

/** Die Schichten für den U-Wert, von innen nach außen (gegeben sind sie von außen nach innen). Was der Katalog nur mit dem amtlichen Pauschalwert
 *  führt, rechnet mit seinem Wärmedurchlasswiderstand. null: Ein Baustoff, den die Schichten nennen, fehlt im Katalog der Baustoffe. */
function rechenschichten(k: Katalog, lagen: Wandlage[]): Schicht[] | null {
  const aus: Schicht[] = [], nur = (l: Wandlage, lambda: number) => ({ name: l.text, lambda, rho: 0, mu: 1, c: 1000 });
  for (const l of [...lagen].reverse()) {
    if (!l.d) continue;
    const bs = l.stoff ? baustoffVon(k, l.stoff, l.text) : null, stoff = l.stoff ? bs && l.lambda != null ? { ...bs, lambda: l.lambda } : bs : l.lambda != null ? nur(l, l.lambda) : l.r != null ? nur(l, l.d / l.r) : null;
    if (stoff === undefined) return null;
    if (!stoff) continue;
    const holz = l.gefach ? baustoffVon(k, l.gefach.stoff, `${l.text}, Sparren`) : null;
    if (holz === undefined) return null;
    aus.push({ stoff, d: l.d, ...(l.gefach && holz ? { gefach: { stoff: holz, anteil: l.gefach.breite / l.gefach.abstand, flucht: !l.gefach.kreuz } } : {}) });
  }
  return aus;
}
/** U-Wert aus den Schichten (DIN EN ISO 6946). null: keine Schicht, die zählt, oder ein Baustoff fehlt. */
export function schichtenU(k: Katalog, typ: string, lagen: Wandlage[]): number | null {
  const schichten = rechenschichten(k, lagen);
  return schichten?.length ? uWert({ typ, schichten }).u : null;
}
