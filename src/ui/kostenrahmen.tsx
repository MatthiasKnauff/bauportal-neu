// Kostenrahmen in der Gebäudekarte: Brutto-Grundfläche × Gebäudekennwert, auf heute hochgerechnet (Rechnung in
// module/gebaeudemodell/kosten.ts, Kennwerte und Index aus den Katalogen). Zeigt die Spanne Standardstufe 3 bis 4.
import { Show, createMemo } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { belegeAusZeilen } from '../module/gebaeudewissen/aussagen';
import { anbauFlaeche, mitNeuenGeschossen } from '../module/gebaeudewissen/anbau';
import { gebaeudeMitAussagen } from '../module/gebaeudewissen/haus';
import { WERT } from '../module/gebaeudewissen/namen';
import { ANLAGEN, istAnlage } from '../module/gebaeudewissen/technik';
import { bgfAus, kostenrahmen, type Indexwert, type Kennwert } from '../module/gebaeudemodell/kosten';
import { lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { modell } from './unterbau/api';
import { euro0 } from '../kern/werttext';

const zahl = (w: unknown) => (w == null || w === '' ? null : Number(w));

const INDEX = () => lebende('baupreisindex').map((x): Indexwert => ({ jahr: Number(x.werte.jahr), quartal: String(x.werte.quartal ?? ''), wohn: Number(x.werte.wohn), buero: Number(x.werte.buero), gewerbe: Number(x.werte.gewerbe) }));
/** Brutto-Grundfläche eines Gebäudes, das auf dem Gerät ist (Rechnung: module/gebaeudemodell/kosten.ts). */
export const bgfVon = (g: Zeile) => bgfAus(g.werte, lebendeMit('geschoss', 'gebaeude', g.id), (id) => sicht.beleg?.[id]?.werte.stufe,
  anbauFlaeche(lebendeMit('gebaeudeteil', 'gebaeude', g.id), lebendeMit('bauteil', 'gebaeude', g.id)));
/** Das Gebäude, wie es das Gebäudemodell für den geplanten Zustand beschreibt – mit dem, was „Wissen“ dazu kennt. */
export const beschrieben = (g: Zeile) => {
  const zeilen = lebendeMit('angabe', 'gebaeude', g.id).filter((z) => !z.werte.traeger), belege = belegeAusZeilen(lebendeMit('beleg', 'projekt', String(g.werte.projekt ?? ''))), im = (zustand: 'bestand' | 'ziel') => gebaeudeMitAussagen(g.werte, zeilen, belege, zustand);
  return mitNeuenGeschossen(im('ziel'), Number(im('bestand').geschosszahl) || 0, lebendeMit('gebaeudeteil', 'gebaeude', g.id)); };
/** Eine Angabe zum Gebäude im Wortlaut, z. B. „Gebäudeart: Mehrfamilienhaus“ – leer, wenn nichts dazu gesagt ist (Texte für die KI). `g`: das beschriebene Gebäude. */
export function gebaeudeAngabe(g: Werte, name: string): string {
  const w = g[name], f = modell('gebaeude').felder.find((x) => x.name === name), a = istAnlage(name) ? ANLAGEN[name] : null; if (w == null || w === '') return '';
  return `${a?.name ?? f?.titel ?? name}: ${String(w).split(',').map((x) => (a ? WERT[x] : f?.optionen?.find((o) => o.wert === x)?.titel) ?? x).join(', ')}`;
}
/** Kostenrahmen eines Gebäudes aus den Gebäudekennwerten der Kataloge und dem Baupreisindex (Rechnung: module/gebaeudemodell/kosten.ts). */
export const rahmenVon = (g: Zeile, bgf = bgfVon(g)) => kostenrahmen(beschrieben(g), bgf.m2,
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
