// Bieter:innen aus dem Netz (16.12.2026, OpenStreetMap): Die Freitextsuche von OpenStreetMap kennt nur Orte und Anschriften, keine Berufe –
// „Dachdeckung in Essen“ ergab nie etwas (Meldung 18.12.2026). Deshalb: das Gewerk auf die Berufe übersetzen, wie OSM sie führt
// (craft=roofer, painter …), und die Firmen dieser Berufe im Umkreis des Orts über die OSM-Datenabfrage (Overpass) holen.

/** Wörter im Gewerk → Berufe in OSM (craft=…). Reihenfolge egal, alle Treffer zählen zusammen. */
const BERUFE: [RegExp, string[]][] = [
  [/dach/i, ['roofer']],
  [/maler|anstrich|lackier|tapezier/i, ['painter']],
  [/tischler|schreiner|innent[üu]r|m[öo]bel|zimmer|holzbau/i, ['carpenter']],
  [/elektr/i, ['electrician']],
  [/sanit[äa]r|heizung|l[üu]ftung|klima|installat|gas|wasser|tga|hls/i, ['plumber', 'hvac', 'heating_engineer']],
  [/klempner|spengler|blech/i, ['plumber', 'roofer']],
  [/fliese|platten/i, ['tiler']],
  [/putz|stuck|trockenbau|gips/i, ['plasterer', 'drywall']],
  [/glas|verglas/i, ['glaziery']],
  [/fenster|rollladen|sonnenschutz/i, ['window_construction', 'glaziery']],
  [/metall|schlosser|stahlbau|gel[äa]nder/i, ['metal_construction', 'blacksmith']],
  [/estrich|bodenbel|parkett|belag/i, ['floorer', 'parquet_layer']],
  [/naturstein|werkstein|steinmetz/i, ['stonemason']],
  [/ger[üu]st/i, ['scaffolder']],
  [/rohbau|maurer|beton|abbruch|r[üu]ckbau|erdarbeit|tiefbau|kanal|bauunternehm/i, ['builder', 'bricklayer']],
  [/garten|landschaft|au[ßs]enanlage/i, ['gardener', 'landscaper']],
  [/d[äa]mm|wdvs/i, ['insulation']],
];

/** Die OSM-Berufe zu einem Gewerk (leer: kein bekannter Beruf). */
export const osmBerufe = (gewerk: string): string[] => [...new Set(BERUFE.filter(([r]) => r.test(gewerk)).flatMap(([, b]) => b))];

/** Die Abfrage an Overpass: Firmen dieser Berufe mit Namen im Umkreis (Meter) um den Punkt. */
export const overpassAbfrage = (berufe: string[], lat: number, lon: number, umkreis = 25000) =>
  `[out:json][timeout:25];nwr["craft"~"^(${berufe.join('|')})$"]["name"](around:${umkreis},${lat},${lon});out tags center 200;`;

export interface OsmElement { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }
export interface NetzFirma { name: string; strasse: string; plz: string; ort: string; telefon: string; email: string; web: string }

/** Treffer → Firmen, die nächsten zuerst, ohne doppelte (gleicher Name und Straße), höchstens „anzahl“. */
export function firmenAusOsm(el: OsmElement[], lat: number, lon: number, anzahl = 25): NetzFirma[] {
  const weit = (e: OsmElement) => { const p = e.center ?? (e.lat != null && e.lon != null ? { lat: e.lat, lon: e.lon } : null); return p ? (p.lat - lat) ** 2 + ((p.lon - lon) * Math.cos(lat * Math.PI / 180)) ** 2 : Infinity; };
  const aus: NetzFirma[] = [];
  for (const e of [...el].filter((x) => x.tags?.name).sort((a, b) => weit(a) - weit(b))) {
    const t = e.tags!;
    const f = { name: t.name!, strasse: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), plz: t['addr:postcode'] ?? '', ort: t['addr:city'] ?? '',
      telefon: t.phone ?? t['contact:phone'] ?? '', email: t.email ?? t['contact:email'] ?? '', web: t.website ?? t['contact:website'] ?? '' };
    if (!aus.some((x) => x.name === f.name && x.strasse === f.strasse)) aus.push(f);
    if (aus.length >= anzahl) break;
  }
  return aus;
}
