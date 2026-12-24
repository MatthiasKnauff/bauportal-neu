// Kostenrahmen in der Gebäudekarte: Brutto-Grundfläche × Gebäudekennwert, auf heute hochgerechnet (Rechnung in
// module/gebaeudemodell/kosten.ts, Kennwerte und Index aus den Katalogen). Zeigt die Spanne Standardstufe 3 bis 4.
import { Show, createMemo } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { nurGeschaetzt } from '../module/gebaeudewissen/gefuehrt';
import { kostenrahmen, type Indexwert, type Kennwert } from '../module/gebaeudemodell/kosten';
import { lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { euro0 } from '../kern/werttext';

const zahl = (w: unknown) => (w == null || w === '' ? null : Number(w));

const INDEX = () => lebende('baupreisindex').map((x): Indexwert => ({ jahr: Number(x.werte.jahr), quartal: String(x.werte.quartal ?? ''), wohn: Number(x.werte.wohn), buero: Number(x.werte.buero), gewerbe: Number(x.werte.gewerbe) }));
/** Brutto-Grundfläche eines Gebäudes: eingetragen, sonst die Summe seiner Geschosse – geschätzt, sobald eines davon nur geschätzt ist (der
 *  Generator hat es aus den Angaben geführt). Was abgebrochen wird, zählt nicht. */
export function bgfVon(g: Zeile): { m2: number; geschaetzt: boolean } {
  const eigen = zahl(g.werte.bgf); if (eigen != null) return { m2: eigen, geschaetzt: false };
  const gs = lebendeMit('geschoss', 'gebaeude', g.id).filter((x) => x.werte.zustand !== 'abbruch');
  return { m2: gs.reduce((s, x) => s + (zahl(x.werte.flaeche) ?? 0), 0), geschaetzt: gs.some((x) => nurGeschaetzt(x, 'flaeche', (id) => sicht.beleg?.[id]?.werte.stufe)) };
}
/** Kostenrahmen eines Gebäudes aus den Gebäudekennwerten der Kataloge und dem Baupreisindex (Rechnung: module/gebaeudemodell/kosten.ts). */
export const rahmenVon = (g: Zeile, bgf = bgfVon(g)) => kostenrahmen(g.werte, bgf.m2,
  lebende('gebaeudekennwert').map((k): Kennwert => ({ nummer: String(k.werte.nummer ?? ''), gebaeudeart: String(k.werte.gebaeudeart ?? ''), ausfuehrung: String(k.werte.ausfuehrung ?? ''),
    stufen: [1, 2, 3, 4, 5].map((n) => zahl(k.werte[`stufe${n}`])), kostenstand: Number(k.werte.kostenstand ?? 2010), index: String(k.werte.index ?? 'wohn') })),
  INDEX(), bgf.geschaetzt);

export function Kostenrahmen(p: { gebaeude: Zeile }) {
  const ergebnis = createMemo(() => rahmenVon(p.gebaeude));
  return (
    <section class="kostenrahmen" aria-label="Kostenrahmen">
      <h4>Kostenrahmen <span class="still-text klein-text">Bauwerk KG 300 + 400, brutto, mit Baunebenkosten</span></h4>
      <Show when={'von' in ergebnis() ? ergebnis() as Exclude<ReturnType<typeof ergebnis>, { fehlt: string }> : undefined}
        fallback={<p class="still-text klein-text">{(ergebnis() as { fehlt: string }).fehlt}</p>}>{(k) => (<>
        <p class="kostenrahmen-summe">{euro0(k().summeVon)} – {euro0(k().summeBis)}</p>
        <p class="klein-text">{euro0(k().von)} – {euro0(k().bis)} je m² · {k().bgf.toLocaleString('de-DE')} m² BGF</p>
        <p class="still-text klein-text">NHK 2010 Nr. {k().kennwert.nummer} {k().kennwert.gebaeudeart}{k().kennwert.ausfuehrung ? ` (${k().kennwert.ausfuehrung})` : ''}, Standardstufe 3 bis 4,
          × {k().faktor.toLocaleString('de-DE', { maximumFractionDigits: 2 })} Baupreisindex {k().stand}.{k().annahmen.length ? ` Angenommen: ${k().annahmen.join('; ')}.` : ''}</p>
      </>)}</Show>
    </section>
  );
}
