// Erfundene Katalogdaten für die Tests zum Gebäudewissen – in der Art der Kataloge (Bauteilvorlagen, Bestandsaufbauten nach Baualter),
// aber mit erfundenen Nummern und Preisen. Gebraucht von der reinen Rechnung (gebaeudewissen.test.ts) und vom Test mit Datenbank
// (kern.test.ts: der Server führt die Bauteile aus dem Gebäudewissen nach).
import type { VorlageDaten } from '../src/module/gebaeudemodell/baukasten';
import { BAUSTOFF } from '../src/module/gebaeudewissen/stoffe';

/** Ein Baustoff mit üblichen Rechenwerten. */
export const stoff = (name: string, lambda: number | null, mehr = {}) => ({ name, lambda, rho: 1000, mu: 5, c: 1000, ...mehr });
/** Der Außenputz der Bestandsaufbauten (Kennung im Katalog). */
export const KALKZEMENT = 'bs-putz_kalkzement';
// Baustoffe unter ihrer Kennung im Katalog „Baustoffe“, die die Rechnung selbst nennt – mit den Rechenwerten des Katalogs
export const RECHENWERTE: Record<string, ReturnType<typeof stoff>> = { [BAUSTOFF.innenputz]: stoff('Kalkgipsputz', 0.7), [BAUSTOFF.oberputz]: stoff('Kunstharzputz', 0.7), [KALKZEMENT]: stoff('Kalkzementputz', 1), [BAUSTOFF.luft]: stoff('Luftschicht ruhend', null, { luft: true }), [BAUSTOFF.gipskarton]: stoff('Gipskarton', 0.25),
  [BAUSTOFF.holz]: stoff('Nadelholz', 0.13), [BAUSTOFF.stahlbeton]: stoff('Stahlbeton', 2.3), [BAUSTOFF.mineralwolle]: stoff('Mineralwolle WLS 035', 0.035), [BAUSTOFF.daemmungAlt]: stoff('Dämmung im Bestand', 0.04), [BAUSTOFF.einblasdaemmungAlt]: stoff('Einblasdämmung im Bestand', 0.05) };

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
export const putzAussen = { id: 'aussenputz', name: 'Außenputz', optionen: [opt('Außenputz', 'aussenputz', KALKZEMENT, 2)] }, putzInnen = { id: 'innenputz', name: 'Innenputz', optionen: [opt('Innenputz', 'innenputz', BAUSTOFF.innenputz, 1.5)] };
export const reich: Record<string, VorlageDaten> = {
  einschalig: { fest: [], schichten: [putzAussen, { id: 'trag', name: 'Mauerwerk', eig: 'wandbaustoff', eigDicke: 'dicke_cm', optionen: [
    opt('Vollziegel', 'mauerwerk', 'vz', 24, [0, 1957], [[0, 1.8]]), opt('Vollziegel', 'mauerwerk', 'vz', 36.5, [0, 1948], [[0, 1.5]]),
    opt('Hohlblock', 'mauerwerk', 'hb', 24, [1949, 1968], [[0, 1.4]]), opt('Hohlblock', 'mauerwerk', 'hb', 30, [1949, 1978], [[0, 1.4], [1969, 1.0]]),
    opt('Kalksand-Lochstein', 'mauerwerk', 'ks', 24, [1958, 1978], [[0, 1.4], [1969, 1.0]])] }, putzInnen] },
  zweischalig: { fest: [], schichten: [{ id: 'verblender', name: 'Vormauerschale', optionen: [opt('Verblendmauerwerk', 'verblender', 'verblender', 11.5)] },
    { id: 'kern', name: 'Schalenzwischenraum', eig: 'zwischenraum', optionen: [opt('Luftschicht', 'luftschicht', BAUSTOFF.luft, 6, [0, 1978], [[0, 1.3], [1958, 1.4], [1969, 1.0]]), opt('Kerndämmung 3 cm', 'kerndaemmung', BAUSTOFF.daemmungAlt, 3, [1969, 1978], [[0, 0.9]])] },
    { id: 'trag', name: 'Hintermauerwerk', eig: 'wandbaustoff', optionen: [opt('Vollziegel', 'mauerwerk', 'vz', 24, [0, 1957]), opt('Hohlblock', 'mauerwerk', 'hb', 24, [1949, 1978]), opt('Kalksand-Lochstein', 'mauerwerk', 'ks', 24, [1958, 1994])] }, putzInnen] },
  fachwerk: { fest: [], schichten: [{ id: 'trag', name: 'Fachwerkwand', eig: 'wandbaustoff', optionen: [opt('Fachwerk mit Lehmausfachung', 'fachwerk', null, 16, [0, 1957], [[0, 1.5]]),
    opt('Fachwerk mit Ziegelausfachung', 'fachwerk', null, 16, [0, 1957], [[0, 2.0]]), opt('Fachwerk ab 1958', 'fachwerk', null, 16, [1958, 9999], [[0, 1.4], [1969, 0.6]])] }] },
};

// Fenster: „Fenstertausch Bestand“ (je Stück von 1,75 m²) und „Fenster ausbauen“ in der Art des Baukastens, dazu die Bestandsaufbauten je Verglasung
export const vorlageFenster: VorlageDaten = { fest: [['FALT', 1], ['FANSCHLUSS', 5.25]], schichten: [
  { name: 'Fenster neu', optionen: [{ k: 'Kunststoff', t: 'Kunststofffenster Uw 0,95', teile: [['FKU', 1.75]], std: true }, { k: 'Holz', t: 'Holzfenster Uw 0,80', teile: [['FHO', 1.75]], std: true }, { k: 'Denkmal', t: 'Kastenfenster Holz', teile: [['FKA', 1.75]] }] },
  { name: 'Leibung', optionen: [{ k: 'beiputzen', t: 'Leibungen beiputzen', teile: [['FLEI', 3.5]], std: true }] },
  { name: 'Fensterbänke', optionen: [{ k: 'neu', t: 'Fensterbank außen erneuern', teile: [['FBANK', 1.4]], std: true }, { k: '', t: 'Fensterbänke bleiben', teile: [] }] },
] };
const ausbau = (k: string, bis: number, code: string) => ({ k, t: `Fenster ${k}`, teile: [[code, 1] as [string, number]], std: bis < 4, deckt: ['fenster', 'fensterbank_innen', 'fensterbank_aussen'], bis, mass: 'm2' });
export const vorlageFensterausbau: VorlageDaten = { fest: [], schichten: [
  { name: 'Fenster', optionen: [ausbau('bis 1,5 m²', 1.5, 'FAB1'), ausbau('bis 3,0 m²', 3, 'FAB3')] },
  { name: 'Entsorgung', optionen: ['holz', 'kunststoff', 'metall'].flatMap((m) => [1.5, 3].map((bis) => ({ k: `${m} ${bis}`, t: `${m} bis ${bis} m²`, teile: [[`FENT${m[0]!.toUpperCase()}`, bis / 50] as [string, number]], material: m, bis, mass: 'm2' }))) },
] };
const rahmen = (w: string, u: [number, number][], jahre?: [number, number]) => ({ k: w, t: `${w}fenster`, teile: [], w, art: 'fenster', u, ...(jahre ? { jahre } : {}), quelle: 'Test' });
const verglast = (...optionen: ReturnType<typeof rahmen>[]): VorlageDaten => ({ fest: [], schichten: [{ id: 'fenster', name: 'Fenster', eig: 'rahmen', optionen }] });
export const fensterReich: Record<string, VorlageDaten> = {
  einscheiben: verglast(rahmen('Holz', [[0, 5]])),
  mehrscheiben_alt: verglast(rahmen('Holz', [[0, 2.7]]), rahmen('Kunststoff', [[0, 3]]), rahmen('Metall', [[0, 4.3], [1984, 3.2]], [1979, 1994])),
  waermeschutz: verglast(rahmen('Holz', [[0, 1.6], [2002, 1.5]]), rahmen('Kunststoff', [[0, 1.9], [2002, 1.5]])),
};

// Rückbau an Raumflächen in der Art des Baukastens (Bodenaufbau, Putz, Wandbelag) und zwei Bodenaufbauten, die sich im Belag unterscheiden
const weg = (k: string, code: string, deckt: string[], material: string, mehr = {}) => ({ k, t: k, teile: [[code, 1] as [string, number]], deckt, material, ...mehr });
export const rueckbauRaum: Record<string, VorlageDaten> = {
  '394.03': { fest: [], schichten: [
    { name: 'Belag', optionen: [weg('Fliesenbelag', 'RFLIESE', ['bodenbelag'], 'fliesen', { std: true }), weg('Teppich, PVC', 'RTEPPICH', ['bodenbelag'], 'teppich_pvc')] },
    { name: 'Estrich', optionen: [{ k: '', t: 'Estrich verbleibt', teile: [], std: true }, weg('Estrich bis 6 cm', 'RESTRICH6', ['estrich', 'trittschalldaemmung'], 'estrich', { bis: 6 }), weg('Estrich bis 10 cm', 'RESTRICH10', ['estrich', 'trittschalldaemmung'], 'estrich', { bis: 10 })] },
    { name: 'Entsorgung', optionen: [{ k: 'Container', t: 'Container', teile: [['CONTAINER', 0.02]], std: true }] }] },
  '394.10': { fest: [], schichten: [{ name: 'Putz', optionen: [weg('Innenputz', 'RPUTZ', ['innenputz'], 'putz_innen', { std: true })] }, { name: 'Entsorgung', optionen: [{ k: 'Bauschutt', t: 'Bauschutt', teile: [['BAUSCHUTT', 0.025]], std: true, material: 'putz_innen' }, { k: 'Gips', t: 'Gips', teile: [['GIPS', 0.018]], material: 'gipsputz' }] }] },
  '394.11': { fest: [], schichten: [{ name: 'Belag', optionen: [weg('Tapete', 'RTAPETE', ['tapete'], 'tapete', { std: true }), weg('Wandfliesen', 'RWFLIESE', ['wandfliesen'], 'fliesen')] }] },
};
const zeile = (material: string, code: string | null, dicke?: number): Record<string, string | number | null> => ({ material, teile: code ? JSON.stringify([[code, 1]]) : null, dicke: dicke ?? null });
export const bodenTeppich = [zeile('Dämmung: Trittschalldämmung EPS-T 30-2 mm', 'TSD', 3), zeile('Estrich: Zementestrich 50 mm', 'ZE50', 5), zeile('Belag: Teppichfliesen', 'TEPPICH'), zeile('Sockel: Sockelleiste Kunststoff 60 mm', 'SOCKEL')];
export const bodenParkett = [zeile('Dämmung: Trittschalldämmung EPS-T 30-2 mm', 'TSD', 3), zeile('Estrich: Zementestrich 50 mm', 'ZE50', 5), zeile('Parkett: Fertigparkett Eiche', 'PARKETT'), zeile('Sockel: Sockelleiste Eiche 60 mm', 'SOCKELEI')];
export const bodenFliese = [zeile('Dämmung: Trittschalldämmung EPS-T 30-2 mm', 'TSD', 3), zeile('Estrich: Zementestrich 80 mm', 'ZE80', 8), zeile('Fliesen: Bodenfliesen 30 × 30 cm', 'FLIESE')];
// … und Abbruch ganzer Bauteile: Mauerwerk nach Dicke (nimmt den Putz mit), Stahlbeton je m³, Tür
export const abbruchVorlagen: Record<string, VorlageDaten> = {
  '394.01': { fest: [], schichten: [{ name: 'Wand', optionen: [weg('Mauerwerk bis 11,5 cm', 'AMW11', ['mauerwerk', 'innenputz'], 'mauerwerk', { bis: 11.5, std: true }), weg('Mauerwerk bis 24 cm', 'AMW24', ['mauerwerk', 'innenputz'], 'mauerwerk', { bis: 24 })] }] },
  '394.02': { fest: [], schichten: [{ name: 'Bauteil', optionen: [weg('Stahlbeton bis 25 cm', 'ASTB', ['stahlbeton'], 'stahlbeton', { bis: 25, std: true })] }, { name: 'Entsorgung', optionen: [{ k: '', t: 'Beton 2,5 t', teile: [['BETON', 2.5]], std: true }] }] },
  '394.15': { fest: [], schichten: [{ name: 'Tür', optionen: [weg('Innentür Holz', 'ATUER', ['tuer', 'zarge'], 'holz', { std: true }), weg('Außentür', 'AHAUS', ['tuer', 'zarge'], 'aussentuer')] }] },
};
// Dach von innen, in der Art von „Dachausbau Schräge kompakt“: Dämmung, Dampfbremse und Bekleidung in einer Position, dazu Anschlüsse und Oberfläche
export const vorlageSchraege: VorlageDaten = { fest: [['SDICHT', 0.5]], schichten: [
  { name: 'Paket', optionen: [160, 200, 240].map((mm) => ({ k: `ZSD ${mm}`, t: `Dachschrägenbekleidung mit Zwischensparrendämmung ${mm} mm`, teile: [[`S${mm}`, 1] as [string, number]], std: true })) },
  { name: 'Untersparrendämmung', optionen: [{ k: '', t: 'ohne Untersparrendämmung', teile: [], std: true }, { k: 'USD 40', t: 'Untersparrendämmung 40 mm', teile: [['SU40', 1]], std: true }] },
  { name: 'Oberfläche', optionen: [{ k: 'Q2', t: 'Verspachtelung Q2, Anstrich', teile: [['SANSTRICH', 1]], std: true }] },
] };
// Kellerdecke und Boden: nur mit Pauschalwert, ohne Schichten · Dämmung von unten · Ausbau einer vorhandenen Dämmung
export const untenReich: Record<'kellerdecke' | 'boden', VorlageDaten> = {
  kellerdecke: { fest: [], schichten: [{ id: 'decke', name: 'Kellerdecke', eig: 'kellerdecke', optionen: [
    { k: 'SB', t: 'Stahlbetondecke', teile: [], w: 'Stahlbeton', art: 'stahlbeton', u: [[0, 1.6], [1958, 1.0]], jahre: [1919, 9999], quelle: 'Test' },
    { k: 'ZI', t: 'Kappendecke', teile: [], w: 'Ziegel', art: 'massivdecke', u: [[0, 1.2]], jahre: [0, 1957], quelle: 'Test' }] }] },
  boden: { fest: [], schichten: [{ id: 'boden', name: 'Bodenplatte', optionen: [{ k: 'SB', t: 'Stahlbetonboden', teile: [], w: 'Stahlbeton', art: 'stahlbeton', u: [[0, 1.6], [1958, 1.2]], quelle: 'Test' }] }] },
};
export const vorlageKeller: VorlageDaten = { fest: [], schichten: [
  { name: 'Dämmung', optionen: [{ k: 'EPS 100', t: 'EPS WLS 035, 100 mm', teile: [['KD100', 1]], std: true }, { k: 'HWL', t: 'Holzwolle-Mehrschichtplatte', teile: [['KDHWL', 1]], std: true }] },
  { name: 'Untergrund', optionen: [{ k: '', t: '', teile: [], std: true }] }] };
export const vorlageDaemmungAb: VorlageDaten = { fest: [], schichten: [{ name: 'Dämmung', optionen: [weg('EPS bis 16 cm', 'ADAE', ['daemmung'], 'eps', { bis: 16, std: true }), weg('alte Mineralwolle', 'AKMF', ['daemmung'], 'kmf_alt', { std: true, schadstoff: 'kmf' })] }] };
// Heizungen: Wärmepumpe mit Rückbau und Abgleich, Fernwärme ohne eigenen Rückbau, Gas mit dem alten Kessel
export const vorlagenHeizung: Record<string, VorlageDaten> = {
  wp_luft: { fest: [['HZFUELL', 300]], schichten: [
    { name: 'Rückbau', optionen: [{ k: 'Gaskessel', t: 'Gaskessel demontieren und entsorgen, Gasleitung stilllegen', teile: [['HZKESSEL', 1], ['HZGAS', 1]], std: true }, { k: 'Ölkessel + Tank', t: 'Ölkessel und Öltank bis 5.000 l entsorgen', teile: [['HZKESSEL', 1], ['HZTANK', 1]], std: true }] },
    { name: 'Wärmepumpe', optionen: [{ k: 'LWWP 8 kW', t: 'Monoblock 8 kW im Bestand', teile: [['HZWP8', 1]], std: true }, { k: 'LWWP 12 kW', t: 'Monoblock 12 kW im Bestand', teile: [['HZWP12', 1]], std: true }] },
    { name: 'Abgleich', optionen: [{ k: 'EFH 10 HK', t: '10 Heizflächen', teile: [['HZHK', 10]], std: true }, { k: 'ZFH 18 HK', t: '18 Heizflächen', teile: [['HZHK', 18]], std: true }] }] },
  fernwaerme: { fest: [], schichten: [{ name: 'Station', optionen: [{ k: 'FW 15 kW', t: 'Übergabestation 15 kW', teile: [['HZFW', 1]], std: true }] }] },
  gas: { fest: [], schichten: [{ name: 'Therme', optionen: [{ k: 'GBW 15 kW', t: 'Gas-Brennwerttherme 15 kW', teile: [['HZGBW', 1]], std: true }] },
    { name: 'Rückbau', optionen: [{ k: '', t: 'Neubau, ohne Rückbau', teile: [], std: true }, { k: 'Altkessel', t: 'Alten Heizkessel demontieren und entsorgen', teile: [['HZKESSEL', 1]], std: true }, { k: 'Altkessel + Tank', t: 'Altkessel und Öltank bis 5.000 l entsorgen', teile: [['HZKESSEL', 1], ['HZTANK', 1]] }] }] },
};

/** Lüftung, Solarthermie, Photovoltaik: dieselbe Form wie im Baukasten (431.01, 421.08, 442.01), erfundene Nummern. */
const solar: VorlageDaten = { fest: [['SM', 1]], schichten: [
  { name: 'Kollektoren', optionen: [{ k: 'Koll. 6', t: 'Flachkollektoren Aufdach 6 m² (Warmwasser)', teile: [['K6', 1]], std: true }, { k: 'Koll. 10', t: 'Flachkollektoren Aufdach 10 m² (WW + Heizung)', teile: [['K10', 1]], std: true }] },
  { name: 'Speicher', optionen: [{ k: 'Speicher 300', t: 'Trinkwasserspeicher 300 l (bivalent)', teile: [['SP300', 1]], std: true }, { k: 'Hygiene 800', t: 'Kombispeicher (Hygienespeicher) 800 l', teile: [['SP800', 1]], std: true }] }] };
const pv: VorlageDaten = { fest: [['PVM', 1]], schichten: [
  { name: 'Generator', optionen: [{ k: 'Aufdach 8', t: 'PV Aufdach 8 kWp', teile: [['PV8', 1]], std: true }, { k: 'Flachdach 20', t: 'PV Flachdach aufgeständert 20 kWp', teile: [['PV20', 1]], std: true }] },
  { name: 'Speicher', optionen: [{ k: '', t: 'ohne Batteriespeicher', teile: [], std: true }, { k: 'Speicher 10', t: 'Batteriespeicher LFP nutzbar 10 kWh', teile: [['BAT', 1]], std: true }] },
  { name: 'Zählerplatz/EMS', optionen: [{ k: 'Zählerplatz', t: 'Zählerplatz-Erweiterung im Bestand', teile: [['ZP', 1]], std: true }] }] };
export const vorlagenAnlagen = { solarthermie: { solar_ww: solar, solar_hz: solar }, photovoltaik: { pv, pv_speicher: pv }, lueftung: { zentral: { fest: [['LM', 1]], schichten: [
  { name: 'Gerät', optionen: [{ k: 'WRG 200', t: 'Lüftungsgerät mit WRG bis 200 m³/h (Wohnung bis ca. 100 m²)', teile: [['LG200', 1]], std: true }, { k: 'WRG 300', t: 'Lüftungsgerät mit WRG bis 300 m³/h', teile: [['LG300', 1]], std: true }] },
  { name: 'Luftverteilung', optionen: [{ k: '8 Ventile', t: 'Flexrohr, 8 Ventile', teile: [['LV', 1]], std: true }] },
  { name: 'Brandschutz', optionen: [{ k: '', t: 'ohne (Einfamilienhaus)', teile: [], std: true }, { k: 'K90', t: '2 Brandschutz-Absperrvorrichtungen K90-18017 (MFH)', teile: [['LBS', 1]], std: true }] }] } as VorlageDaten } };
