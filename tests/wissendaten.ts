// Erfundene Katalogdaten für die Tests zum Gebäudewissen – in der Art der Kataloge (Bauteilvorlagen, Bestandsaufbauten nach Baualter),
// aber mit erfundenen Nummern und Preisen. Gebraucht von der reinen Rechnung (gebaeudewissen.test.ts) und vom Test mit Datenbank
// (kern.test.ts: der Server führt die Bauteile aus dem Gebäudewissen nach).
import type { VorlageDaten } from '../src/module/gebaeudemodell/baukasten';

/** Ein Baustoff mit üblichen Rechenwerten. */
export const stoff = (name: string, lambda: number | null, mehr = {}) => ({ name, lambda, rho: 1000, mu: 5, c: 1000, ...mehr });

// Bauteilvorlagen in der Art des Katalogs: WDVS (Untergrund nach dem Bestand, Dämmung je Stärke, Oberfläche im System) und Rückbau WDVS/Fassade
export const vorlageWdvs: VorlageDaten = { fest: [], schichten: [
  { name: 'Untergrund', optionen: [{ k: '', t: 'Neubau-Mauerwerk, keine Vorbereitung', teile: [], std: true }, { k: 'Altputz', t: 'Bestand: Altputz prüfen, ausbessern, grundieren', teile: [['ALT', 1]] }] },
  { name: 'Dämmung', optionen: [6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30].map((cm) => ({ k: `EPS ${cm}`, t: `EPS 032, ${cm} cm`, teile: [[`WDVS${cm}`, 1] as [string, number]] })) },
  { name: 'Oberfläche', optionen: [{ k: '', t: 'Silikonharzputz hell (im System)', teile: [], std: true }] },
] };
export const vorlageRueckbau: VorlageDaten = { fest: [], schichten: [
  { name: 'Fassade', optionen: [{ k: '', t: 'WDVS EPS bis 10 cm', teile: [['RB', 1]], deckt: ['wdvs_daemmung', 'wdvs_putz'], material: 'eps', bis: 10 }, { k: '', t: 'WDVS EPS bis 20 cm', teile: [['RB', 1]], deckt: ['wdvs_daemmung', 'wdvs_putz'], material: 'eps', bis: 20 },
    { k: '', t: 'WDVS EPS bis 30 cm', teile: [['RB', 1]], deckt: ['wdvs_daemmung', 'wdvs_putz'], material: 'eps', bis: 30 }] },
  { name: 'Entsorgung', optionen: [{ k: '', t: 'im Abbruch enthalten', teile: [], std: true }] },
] };

// Erfundene Einträge in der Art des Katalogs: Steine und Dicken je Bauzeit, amtliche Pauschalwerte als Paare „ab Baujahr, Wert“
export const opt = (w: string, art: string, stoff: string | null, d: number, jahre?: [number, number], u?: [number, number][]) =>
  ({ k: `${w} ${d}`, t: stoff ? `${w} ${String(d).replace('.', ',')} cm` : w, teile: [], w, art, ...(stoff ? { stoff } : {}), d, ...(jahre ? { jahre } : {}), ...(u ? { u } : {}), quelle: 'Test' });
export const putzAussen = { id: 'aussenputz', name: 'Außenputz', optionen: [opt('Außenputz', 'aussenputz', 'aussenputz', 2)] }, putzInnen = { id: 'innenputz', name: 'Innenputz', optionen: [opt('Innenputz', 'innenputz', 'innenputz', 1.5)] };
export const reich: Record<string, VorlageDaten> = {
  einschalig: { fest: [], schichten: [putzAussen, { id: 'trag', name: 'Mauerwerk', eig: 'wandbaustoff', eigDicke: 'dicke_cm', optionen: [
    opt('Vollziegel', 'mauerwerk', 'vz', 24, [0, 1957], [[0, 1.8]]), opt('Vollziegel', 'mauerwerk', 'vz', 36.5, [0, 1948], [[0, 1.5]]),
    opt('Hohlblock', 'mauerwerk', 'hb', 24, [1949, 1968], [[0, 1.4]]), opt('Hohlblock', 'mauerwerk', 'hb', 30, [1949, 1978], [[0, 1.4], [1969, 1.0]]),
    opt('Kalksand-Lochstein', 'mauerwerk', 'ks', 24, [1958, 1978], [[0, 1.4], [1969, 1.0]])] }, putzInnen] },
  zweischalig: { fest: [], schichten: [{ id: 'verblender', name: 'Vormauerschale', optionen: [opt('Verblendmauerwerk', 'verblender', 'verblender', 11.5)] },
    { id: 'kern', name: 'Schalenzwischenraum', eig: 'zwischenraum', optionen: [opt('Luftschicht', 'luftschicht', 'luft', 6, [0, 1978], [[0, 1.3], [1958, 1.4], [1969, 1.0]]), opt('Kerndämmung 3 cm', 'kerndaemmung', 'daemmung_alt', 3, [1969, 1978], [[0, 0.9]])] },
    { id: 'trag', name: 'Hintermauerwerk', eig: 'wandbaustoff', optionen: [opt('Vollziegel', 'mauerwerk', 'vz', 24, [0, 1957]), opt('Hohlblock', 'mauerwerk', 'hb', 24, [1949, 1978]), opt('Kalksand-Lochstein', 'mauerwerk', 'ks', 24, [1958, 1994])] }, putzInnen] },
  fachwerk: { fest: [], schichten: [{ id: 'trag', name: 'Fachwerkwand', eig: 'wandbaustoff', optionen: [opt('Fachwerk mit Lehmausfachung', 'fachwerk', null, 16, [0, 1957], [[0, 1.5]]),
    opt('Fachwerk mit Ziegelausfachung', 'fachwerk', null, 16, [0, 1957], [[0, 2.0]]), opt('Fachwerk ab 1958', 'fachwerk', null, 16, [1958, 9999], [[0, 1.4], [1969, 0.6]])] }] },
};
